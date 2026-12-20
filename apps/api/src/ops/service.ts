import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import {
  defaultFeedbackPriority,
  feedbackCreateSchema,
  feedbackListQuerySchema,
  feedbackUpdateSchema,
  incidentCreateSchema,
  incidentListQuerySchema,
  incidentUpdateSchema,
  opsIdSchema,
  type IncidentSeverity,
  type IncidentSource,
} from "../../../../packages/shared/src/ops.ts";
import { decodeTimeCursor, encodeCursor, toIso } from "../admin/cursor.ts";
import type { AuthResult } from "../auth/service.ts";
import { RateLimiter } from "../auth/rate-limit.ts";
import type { Actor } from "../auth/rbac.ts";
import { exportBackup, restoreBackup } from "../backup.ts";
import type { FieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { openPglite } from "../db.ts";
import { getHealth, getReady } from "../health.ts";
import { logInfo } from "../log.ts";
import { applyMigrations } from "../migrate.ts";
import type { OpsMetrics } from "./metrics.ts";

const PERF_BUDGET_MS = 300;
const BACKUP_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const AUDIT_KEEP_MONTHS = 24;
const INCIDENT_DEDUPE_MS = 60 * 60 * 1000;

type TimeRow = { id: string; createdAt: Date | string };

export type FeedbackView = {
  id: string;
  category: string;
  priority: string;
  status: string;
  body: string;
  createdAt: string;
};

export type IncidentView = {
  id: string;
  severity: string;
  status: string;
  source: string;
  title: string;
  detail: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

function appVersion(): string {
  try {
    const parsed = JSON.parse(readFileSync("package.json", "utf8")) as {
      version?: unknown;
    };
    return typeof parsed.version === "string" ? parsed.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function sanitizeText(value: string): string {
  return value.replaceAll("<", "").replaceAll(">", "").trim();
}

export class OpsService {
  private readonly db: Db;
  private readonly crypto: FieldCrypto;
  private readonly metrics: OpsMetrics;
  private readonly limiter: RateLimiter;

  constructor(
    db: Db,
    crypto: FieldCrypto,
    metrics: OpsMetrics,
    limiter?: RateLimiter,
  ) {
    this.db = db;
    this.crypto = crypto;
    this.metrics = metrics;
    this.limiter = limiter ?? new RateLimiter();
  }

  recordHttp(status: number): void {
    this.metrics.record(status);
  }

  async noteServerError(): Promise<void> {
    await this.openIncident({
      severity: "p1",
      source: "error",
      title: "Sunucu hatası",
      detail: "İstek 500 ile bitti. Ayrıntı logda, kişisel veri yok.",
    });
  }

  async noteReadyState(ready: boolean): Promise<void> {
    if (ready) {
      return;
    }
    await this.openIncident({
      severity: "p0",
      source: "health",
      title: "Veritabanı hazır değil",
      detail: "GET /health/ready degraded döndü.",
    });
  }

  async submitFeedback(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<FeedbackView>> {
    if (!this.limiter.hit(`feedback:${actor.id}`, 10, 60 * 60 * 1000)) {
      return {
        ok: false,
        status: 429,
        error: "Çok fazla geri bildirim. Biraz sonra dene.",
      };
    }
    const parsed = feedbackCreateSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Geri bildirim geçersiz." };
    }
    const body = sanitizeText(parsed.data.body);
    if (body.length < 8) {
      return { ok: false, status: 400, error: "Geri bildirim geçersiz." };
    }
    const id = randomUUID();
    const priority = defaultFeedbackPriority(parsed.data.category);
    await this.db.query(
      `INSERT INTO "UserFeedback"
        ("id", "userId", "category", "priority", "status", "body", "updatedAt")
       VALUES ($1, $2, $3, $4, 'new', $5, CURRENT_TIMESTAMP)`,
      [id, actor.id, parsed.data.category, priority, body],
    );
    logInfo("feedback_saved", { category: parsed.data.category, priority });
    const row = await this.findFeedback(id);
    if (!row) {
      return { ok: false, status: 500, error: "İşlem tamamlanamadı." };
    }
    return { ok: true, status: 201, body: row };
  }

  async listOwnFeedback(
    actor: Actor,
  ): Promise<AuthResult<{ items: FeedbackView[] }>> {
    const rows = await this.db.query<FeedbackRow>(
      `SELECT "id", "category", "priority", "status", "body", "createdAt"
       FROM "UserFeedback"
       WHERE "userId" = $1
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT 20`,
      [actor.id],
    );
    return {
      ok: true,
      status: 200,
      body: { items: rows.map((row) => this.toFeedback(row)) },
    };
  }

  async listFeedback(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<{ items: FeedbackView[]; nextCursor: string | null }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = feedbackListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Arama bilgileri geçersiz." };
    }
    const { status, priority, limit, cursor } = parsed.data;
    const params: Array<string | number> = [];
    const where: string[] = [];
    if (status) {
      params.push(status);
      where.push(`"status" = $${params.length}`);
    }
    if (priority) {
      params.push(priority);
      where.push(`"priority" = $${params.length}`);
    }
    if (cursor) {
      const clause = this.timeCursorClause(cursor, params);
      if (!clause) {
        return { ok: false, status: 400, error: "Sayfa imleci geçersiz." };
      }
      where.push(clause);
    }
    params.push(limit + 1);
    const rows = await this.db.query<FeedbackRow>(
      `SELECT "id", "category", "priority", "status", "body", "createdAt"
       FROM "UserFeedback"
       ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    return this.page(rows, limit, (row) => this.toFeedback(row));
  }

  async updateFeedback(
    actor: Actor,
    feedbackId: string,
    input: unknown,
  ): Promise<AuthResult<FeedbackView>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const id = opsIdSchema.safeParse(feedbackId);
    const parsed = feedbackUpdateSchema.safeParse(input);
    if (!id.success || !parsed.success) {
      return { ok: false, status: 400, error: "Geri bildirim geçersiz." };
    }
    const current = await this.findFeedback(id.data);
    if (!current) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    await this.db.query(
      `UPDATE "UserFeedback"
       SET "status" = $2, "priority" = $3, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [
        id.data,
        parsed.data.status ?? current.status,
        parsed.data.priority ?? current.priority,
      ],
    );
    await this.writeAudit(actor.id, "feedback.update", "UserFeedback", id.data);
    const updated = await this.findFeedback(id.data);
    if (!updated) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    return { ok: true, status: 200, body: updated };
  }

  async getStatus(actor: Actor): Promise<
    AuthResult<{
      health: { status: string };
      ready: { status: string; db: string };
      version: string;
      metrics: ReturnType<OpsMetrics["snapshot"]>;
      openIncidents: number;
      lastBackupCheck: { result: string; createdAt: string } | null;
      lastRetention: { deletedRows: number; createdAt: string } | null;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const ready = await getReady(this.db);
    await this.noteReadyState(ready.status === "ok");
    const open = await this.db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM "OpsIncident" WHERE "status" <> 'resolved'`,
    );
    const backup = await this.db.query<{
      result: string;
      createdAt: Date | string;
    }>(
      `SELECT "result", "createdAt" FROM "BackupCheck"
       ORDER BY "createdAt" DESC, "id" DESC LIMIT 1`,
    );
    const retention = await this.db.query<{
      deletedRows: number;
      createdAt: Date | string;
    }>(
      `SELECT "deletedRows", "createdAt" FROM "RetentionRun"
       ORDER BY "createdAt" DESC LIMIT 1`,
    );
    return {
      ok: true,
      status: 200,
      body: {
        health: getHealth(),
        ready,
        version: appVersion(),
        metrics: this.metrics.snapshot(),
        openIncidents: Number(open[0]?.count ?? 0),
        lastBackupCheck: backup[0]
          ? {
              result: backup[0].result,
              createdAt: toIso(backup[0].createdAt),
            }
          : null,
        lastRetention: retention[0]
          ? {
              deletedRows: Number(retention[0].deletedRows),
              createdAt: toIso(retention[0].createdAt),
            }
          : null,
      },
    };
  }

  async listIncidents(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<{ items: IncidentView[]; nextCursor: string | null }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = incidentListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Arama bilgileri geçersiz." };
    }
    const { status, limit, cursor } = parsed.data;
    const params: Array<string | number> = [];
    const where: string[] = [];
    if (status) {
      params.push(status);
      where.push(`"status" = $${params.length}`);
    }
    if (cursor) {
      const clause = this.timeCursorClause(cursor, params);
      if (!clause) {
        return { ok: false, status: 400, error: "Sayfa imleci geçersiz." };
      }
      where.push(clause);
    }
    params.push(limit + 1);
    const rows = await this.db.query<IncidentRow>(
      `SELECT "id", "severity", "status", "source", "title", "detail", "createdAt", "resolvedAt"
       FROM "OpsIncident"
       ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    return this.page(rows, limit, (row) => this.toIncident(row));
  }

  async createIncident(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<IncidentView>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = incidentCreateSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Olay bilgileri geçersiz." };
    }
    const id = await this.openIncident({
      severity: parsed.data.severity,
      source: "manual",
      title: sanitizeText(parsed.data.title),
      detail: parsed.data.detail ? sanitizeText(parsed.data.detail) : null,
      force: true,
    });
    await this.writeAudit(actor.id, "incident.create", "OpsIncident", id);
    const row = await this.findIncident(id);
    if (!row) {
      return { ok: false, status: 500, error: "İşlem tamamlanamadı." };
    }
    return { ok: true, status: 201, body: row };
  }

  async updateIncident(
    actor: Actor,
    incidentId: string,
    input: unknown,
  ): Promise<AuthResult<IncidentView>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const id = opsIdSchema.safeParse(incidentId);
    const parsed = incidentUpdateSchema.safeParse(input);
    if (!id.success || !parsed.success) {
      return { ok: false, status: 400, error: "Olay bilgileri geçersiz." };
    }
    const current = await this.findIncident(id.data);
    if (!current) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    await this.db.query(
      `UPDATE "OpsIncident"
       SET "status" = $2,
           "resolvedAt" = CASE WHEN $2 = 'resolved' THEN CURRENT_TIMESTAMP ELSE NULL END,
           "resolverId" = CASE WHEN $2 = 'resolved' THEN $3 ELSE NULL END
       WHERE "id" = $1`,
      [id.data, parsed.data.status, actor.id],
    );
    await this.writeAudit(actor.id, "incident.update", "OpsIncident", id.data);
    const updated = await this.findIncident(id.data);
    if (!updated) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    return { ok: true, status: 200, body: updated };
  }

  async runBackupCheck(
    actor: Actor | null,
  ): Promise<
    AuthResult<{ result: "pass" | "fail"; durationMs: number; note: string }>
  > {
    if (actor) {
      const denied = this.requireAdmin(actor);
      if (denied) {
        return denied;
      }
    }
    const started = Date.now();
    let result: "pass" | "fail";
    let note: string;
    const target = await openPglite();
    try {
      const packed = await exportBackup(this.db, this.crypto);
      await applyMigrations(target);
      await restoreBackup(target, this.crypto, packed);
      await target.query("SELECT 1 AS ok");
      const users = await target.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "User"`,
      );
      result = "pass";
      note = `İzole geri yükleme tamam; kullanıcı sayısı ${users[0]?.count ?? "0"}.`;
    } catch {
      result = "fail";
      note = "Yedek çözülemedi veya geri yüklenemedi.";
      await this.openIncident({
        severity: "p0",
        source: "backup",
        title: "Yedek doğrulaması başarısız",
        detail: note,
      });
    } finally {
      await target.close();
    }
    const durationMs = Date.now() - started;
    await this.db.query(
      `INSERT INTO "BackupCheck" ("id", "result", "durationMs", "note")
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), result, durationMs, note],
    );
    if (actor) {
      await this.writeAudit(actor.id, "backup.check", "BackupCheck", result);
    }
    logInfo("backup_check", { result, durationMs: String(durationMs) });
    return {
      ok: true,
      status: 200,
      body: { result, durationMs, note },
    };
  }

  async listBackupChecks(actor: Actor): Promise<
    AuthResult<{
      items: Array<{
        id: string;
        result: string;
        durationMs: number;
        note: string | null;
        createdAt: string;
      }>;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const rows = await this.db.query<{
      id: string;
      result: string;
      durationMs: number;
      note: string | null;
      createdAt: Date | string;
    }>(
      `SELECT "id", "result", "durationMs", "note", "createdAt"
       FROM "BackupCheck"
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT 20`,
    );
    return {
      ok: true,
      status: 200,
      body: {
        items: rows.map((row) => ({
          id: row.id,
          result: row.result,
          durationMs: Number(row.durationMs),
          note: row.note,
          createdAt: toIso(row.createdAt),
        })),
      },
    };
  }

  async recordPerfSample(
    metric: string,
    p95Ms: number,
    version = appVersion(),
  ): Promise<{
    metric: string;
    p95Ms: number;
    budgetMs: number;
    alarm: boolean;
  }> {
    const safeMetric = metric.slice(0, 40);
    const rounded = Math.max(0, Math.round(p95Ms));
    await this.db.query(
      `INSERT INTO "PerfSnapshot" ("id", "version", "metric", "p95Ms", "budgetMs")
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), version, safeMetric, rounded, PERF_BUDGET_MS],
    );
    const previous = await this.db.query<{ p95Ms: number; version: string }>(
      `SELECT "p95Ms", "version" FROM "PerfSnapshot"
       WHERE "metric" = $1 AND "version" <> $2
       ORDER BY "createdAt" DESC
       LIMIT 1`,
      [safeMetric, version],
    );
    const overBudget = rounded > PERF_BUDGET_MS;
    const prev = previous[0] ? Number(previous[0].p95Ms) : null;
    const jumped = prev !== null && rounded > Math.max(prev * 1.5, prev + 50);
    const alarm = overBudget || jumped;
    if (alarm) {
      await this.openIncident({
        severity: overBudget ? "p1" : "p2",
        source: "perf",
        title: "Performans bütçesi aşıldı",
        detail: `${safeMetric} p95 ${rounded} ms.`,
      });
    }
    return {
      metric: safeMetric,
      p95Ms: rounded,
      budgetMs: PERF_BUDGET_MS,
      alarm,
    };
  }

  async comparePerf(actor: Actor): Promise<
    AuthResult<{
      version: string;
      budgetMs: number;
      items: Array<{
        metric: string;
        currentP95Ms: number;
        previousP95Ms: number | null;
        previousVersion: string | null;
        alarm: boolean;
      }>;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const version = appVersion();
    const current = await this.db.query<{
      metric: string;
      p95Ms: number;
    }>(
      `SELECT DISTINCT ON ("metric") "metric", "p95Ms"
       FROM "PerfSnapshot"
       WHERE "version" = $1
       ORDER BY "metric", "createdAt" DESC`,
      [version],
    );
    const items = [];
    for (const row of current) {
      const previous = await this.db.query<{ p95Ms: number; version: string }>(
        `SELECT "p95Ms", "version" FROM "PerfSnapshot"
         WHERE "metric" = $1 AND "version" <> $2
         ORDER BY "createdAt" DESC
         LIMIT 1`,
        [row.metric, version],
      );
      const currentP95Ms = Number(row.p95Ms);
      const previousP95Ms = previous[0] ? Number(previous[0].p95Ms) : null;
      const alarm =
        currentP95Ms > PERF_BUDGET_MS ||
        (previousP95Ms !== null &&
          currentP95Ms > Math.max(previousP95Ms * 1.5, previousP95Ms + 50));
      items.push({
        metric: row.metric,
        currentP95Ms,
        previousP95Ms,
        previousVersion: previous[0]?.version ?? null,
        alarm,
      });
    }
    return {
      ok: true,
      status: 200,
      body: { version, budgetMs: PERF_BUDGET_MS, items },
    };
  }

  async getCosts(actor: Actor): Promise<
    AuthResult<{
      aiCalls: number;
      promptTokens: number;
      completionTokens: number;
      mediaBytes: number;
      backupFiles: number;
      backupBytes: number;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const ai = await this.db.query<{
      calls: string;
      prompt: string;
      completion: string;
    }>(
      `SELECT COUNT(*)::text AS calls,
              COALESCE(SUM("promptTokens"), 0)::text AS prompt,
              COALESCE(SUM("completionTokens"), 0)::text AS completion
       FROM "AiUsage"`,
    );
    const media = await this.db.query<{ bytes: string }>(
      `SELECT COALESCE(SUM("byteSize"), 0)::text AS bytes FROM "PostMedia"`,
    );
    const backups = this.backupUsage();
    return {
      ok: true,
      status: 200,
      body: {
        aiCalls: Number(ai[0]?.calls ?? 0),
        promptTokens: Number(ai[0]?.prompt ?? 0),
        completionTokens: Number(ai[0]?.completion ?? 0),
        mediaBytes: Number(media[0]?.bytes ?? 0),
        backupFiles: backups.files,
        backupBytes: backups.bytes,
      },
    };
  }

  async getAccessReview(actor: Actor): Promise<
    AuthResult<{
      admins: number;
      coaches: number;
      members: number;
      closed: number;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const rows = await this.db.query<{
      role: string;
      closed: boolean;
      count: string;
    }>(
      `SELECT "role", ("deletedAt" IS NOT NULL) AS closed, COUNT(*)::text AS count
       FROM "User"
       GROUP BY "role", ("deletedAt" IS NOT NULL)`,
    );
    let admins = 0;
    let coaches = 0;
    let members = 0;
    let closed = 0;
    for (const row of rows) {
      const count = Number(row.count);
      if (row.closed) {
        closed += count;
        continue;
      }
      if (row.role === "ADMIN") {
        admins += count;
      } else if (row.role === "COACH") {
        coaches += count;
      } else {
        members += count;
      }
    }
    return {
      ok: true,
      status: 200,
      body: { admins, coaches, members, closed },
    };
  }

  async runRetention(
    actor: Actor | null,
  ): Promise<AuthResult<{ deletedRows: number }>> {
    if (actor) {
      const denied = this.requireAdmin(actor);
      if (denied) {
        return denied;
      }
    }
    let deletedRows = 0;
    deletedRows += await this.deleteCount(
      `DELETE FROM "AuditLog"
       WHERE "createdAt" < (CURRENT_TIMESTAMP - INTERVAL '${AUDIT_KEEP_MONTHS} months')`,
    );
    deletedRows += await this.deleteCount(
      `DELETE FROM "RefreshToken"
       WHERE "expiresAt" < CURRENT_TIMESTAMP
          OR ("revokedAt" IS NOT NULL AND "revokedAt" < (CURRENT_TIMESTAMP - INTERVAL '7 days'))`,
    );
    deletedRows += await this.deleteCount(
      `DELETE FROM "AuthToken"
       WHERE "expiresAt" < CURRENT_TIMESTAMP OR "usedAt" IS NOT NULL`,
    );
    deletedRows += this.purgeOldBackups();
    await this.db.query(
      `INSERT INTO "RetentionRun" ("id", "deletedRows") VALUES ($1, $2)`,
      [randomUUID(), deletedRows],
    );
    if (actor) {
      await this.writeAudit(
        actor.id,
        "retention.run",
        "RetentionRun",
        "policy",
      );
    }
    logInfo("retention_run", { deletedRows: String(deletedRows) });
    return { ok: true, status: 200, body: { deletedRows } };
  }

  async purgeUser(userId: string): Promise<void> {
    await this.db.query(`DELETE FROM "UserFeedback" WHERE "userId" = $1`, [
      userId,
    ]);
  }

  private async openIncident(input: {
    severity: IncidentSeverity;
    source: IncidentSource;
    title: string;
    detail: string | null;
    force?: boolean;
  }): Promise<string> {
    if (!input.force) {
      const recent = await this.db.query<{
        id: string;
        createdAt: Date | string;
      }>(
        `SELECT "id", "createdAt" FROM "OpsIncident"
         WHERE "source" = $1 AND "title" = $2 AND "status" <> 'resolved'
         ORDER BY "createdAt" DESC
         LIMIT 1`,
        [input.source, input.title],
      );
      const created = recent[0] ? new Date(recent[0].createdAt).getTime() : 0;
      if (recent[0] && Date.now() - created < INCIDENT_DEDUPE_MS) {
        return recent[0].id;
      }
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "OpsIncident"
        ("id", "severity", "status", "source", "title", "detail")
       VALUES ($1, $2, 'open', $3, $4, $5)`,
      [id, input.severity, input.source, input.title, input.detail],
    );
    logInfo("incident_opened", {
      source: input.source,
      severity: input.severity,
    });
    return id;
  }

  private async deleteCount(sql: string): Promise<number> {
    const rows = await this.db.query<{ id: string }>(`${sql} RETURNING "id"`);
    return rows.length;
  }

  private purgeOldBackups(): number {
    let removed = 0;
    let names: string[];
    try {
      names = readdirSync(".backups");
    } catch {
      return 0;
    }
    const cutoff = Date.now() - BACKUP_MAX_AGE_MS;
    for (const name of names) {
      if (!name.endsWith(".bak")) {
        continue;
      }
      const filePath = join(".backups", name);
      try {
        if (statSync(filePath).mtimeMs < cutoff) {
          unlinkSync(filePath);
          removed += 1;
        }
      } catch {
        continue;
      }
    }
    return removed;
  }

  private backupUsage(): { files: number; bytes: number } {
    let files = 0;
    let bytes = 0;
    try {
      for (const name of readdirSync(".backups")) {
        if (!name.endsWith(".bak")) {
          continue;
        }
        files += 1;
        bytes += statSync(join(".backups", name)).size;
      }
    } catch {
      return { files: 0, bytes: 0 };
    }
    return { files, bytes };
  }

  private timeCursorClause(
    cursor: string,
    params: Array<string | number>,
  ): string | null {
    const decoded = decodeTimeCursor(cursor);
    if (!decoded) {
      return null;
    }
    params.push(decoded.createdAt, decoded.id);
    return `("createdAt", "id") < ($${params.length - 1}::timestamp, $${params.length})`;
  }

  private page<T extends TimeRow, V>(
    rows: T[],
    limit: number,
    map: (row: T) => V,
  ): AuthResult<{ items: V[]; nextCursor: string | null }> {
    const extra = rows.length > limit;
    const page = extra ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map(map),
        nextCursor:
          extra && last
            ? encodeCursor({ createdAt: toIso(last.createdAt), id: last.id })
            : null,
      },
    };
  }

  private async findFeedback(id: string): Promise<FeedbackView | null> {
    const rows = await this.db.query<FeedbackRow>(
      `SELECT "id", "category", "priority", "status", "body", "createdAt"
       FROM "UserFeedback" WHERE "id" = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ? this.toFeedback(rows[0]) : null;
  }

  private async findIncident(id: string): Promise<IncidentView | null> {
    const rows = await this.db.query<IncidentRow>(
      `SELECT "id", "severity", "status", "source", "title", "detail", "createdAt", "resolvedAt"
       FROM "OpsIncident" WHERE "id" = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ? this.toIncident(rows[0]) : null;
  }

  private toFeedback(row: FeedbackRow): FeedbackView {
    return {
      id: row.id,
      category: row.category,
      priority: row.priority,
      status: row.status,
      body: row.body,
      createdAt: toIso(row.createdAt),
    };
  }

  private toIncident(row: IncidentRow): IncidentView {
    return {
      id: row.id,
      severity: row.severity,
      status: row.status,
      source: row.source,
      title: row.title,
      detail: row.detail,
      createdAt: toIso(row.createdAt),
      resolvedAt: row.resolvedAt ? toIso(row.resolvedAt) : null,
    };
  }

  private requireAdmin(actor: Actor): AuthResult<never> | null {
    if (actor.role !== "ADMIN") {
      return { ok: false, status: 403, error: "Bu işlem için yetkin yok." };
    }
    return null;
  }

  private async writeAudit(
    actorId: string,
    action: string,
    entity: string,
    entityId: string,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO "AuditLog" ("id", "actorId", "action", "entity", "entityId")
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), actorId, action, entity, entityId],
    );
  }
}

type FeedbackRow = {
  id: string;
  category: string;
  priority: string;
  status: string;
  body: string;
  createdAt: Date | string;
};

type IncidentRow = {
  id: string;
  severity: string;
  status: string;
  source: string;
  title: string;
  detail: string | null;
  createdAt: Date | string;
  resolvedAt: Date | string | null;
};

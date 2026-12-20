import { randomUUID } from "node:crypto";
import {
  measurementChartQuerySchema,
  measurementCreateSchema,
  measurementIdSchema,
  measurementListQuerySchema,
  measurementUpdateSchema,
} from "../../../../packages/shared/src/measurement.ts";
import type { AuthResult } from "../auth/service.ts";
import {
  canAccessMember,
  canWriteMemberResource,
  type Actor,
} from "../auth/rbac.ts";
import { FieldCrypto, loadFieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import {
  decodeMeasurementCursor,
  encodeMeasurementCursor,
  toIso,
} from "./cursor.ts";

const MAX_RANGE_DAYS = 366;
const DEFAULT_CHART_DAYS = 90;
const FUTURE_SKEW_MS = 60_000;

const CHART_ROW_LIMIT = 2000;

export type MeasurementRecord = {
  id: string;
  memberId: string;
  recordedAt: string;
  weightKg: number;
  waistCm: number | null;
};

export type ChartPoint = {
  bucket: string;
  value: number;
  count: number;
};

type MeasurementRow = {
  id: string;
  memberId: string;
  recordedAt: Date | string;
  weightKg: unknown;
  waistCm: unknown;
};

type MemberRow = {
  id: string;
  displayName: string | null;
};

function deny(status: number, error: string): AuthResult<never> {
  return { ok: false, status, error };
}

function startOfUtcDay(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function endOfUtcDay(isoDate: string): Date {
  return new Date(`${isoDate}T23:59:59.999Z`);
}

function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / 86_400_000);
}

function parseRecordedAt(raw: string | undefined): Date | AuthResult<never> {
  const value = raw ? new Date(raw) : new Date();
  if (Number.isNaN(value.getTime())) {
    return deny(400, "Ölçüm tarihi geçersiz.");
  }
  if (value.getTime() > Date.now() + FUTURE_SKEW_MS) {
    return deny(400, "Ölçüm tarihi gelecekte olamaz.");
  }
  return value;
}

function utcDay(iso: string): string {
  return iso.slice(0, 10);
}

function utcWeekStart(iso: string): string {
  const date = new Date(iso);
  const day = date.getUTCDay();
  const offset = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

export class MeasurementService {
  private readonly db: Db;
  private readonly crypto: FieldCrypto;

  constructor(
    db: Db,
    crypto = loadFieldCrypto({
      nodeEnv: process.env.NODE_ENV ?? "development",
      secret: process.env.DATA_ENCRYPTION_KEY,
    }),
  ) {
    this.db = db;
    this.crypto = crypto;
  }

  private toRecord(row: MeasurementRow): MeasurementRecord {
    return {
      id: row.id,
      memberId: row.memberId,
      recordedAt: toIso(row.recordedAt),
      weightKg: this.crypto.decryptNumber(row.weightKg),
      waistCm: this.crypto.decryptOptionalNumber(row.waistCm),
    };
  }

  async listMembers(actor: Actor): Promise<AuthResult<{ items: MemberRow[] }>> {
    if (actor.role === "MEMBER") {
      const self = await this.findActiveUser(actor.id);
      return {
        ok: true,
        status: 200,
        body: { items: self ? [self] : [] },
      };
    }
    if (actor.role === "COACH") {
      const items = await this.db.query<MemberRow>(
        `SELECT u."id", u."displayName"
         FROM "CoachAssignment" a
         JOIN "User" u ON u."id" = a."memberId"
         WHERE a."coachId" = $1 AND u."deletedAt" IS NULL
         ORDER BY COALESCE(u."displayName", ''), u."id"
         LIMIT 50`,
        [actor.id],
      );
      return { ok: true, status: 200, body: { items } };
    }
    const items = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "role" = 'MEMBER' AND "deletedAt" IS NULL
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT 50`,
    );
    return { ok: true, status: 200, body: { items } };
  }

  async list(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{ items: MeasurementRecord[]; nextCursor: string | null }>
  > {
    const parsed = measurementListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Ölçüm listesi bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const range = this.resolveRange(parsed.data.from, parsed.data.to, false);
    if (!range.ok) {
      return range;
    }

    const params: Array<string | number> = [memberId.body];
    const where = [`"memberId" = $1`];
    if (range.body.from) {
      params.push(range.body.from.toISOString());
      where.push(`"recordedAt" >= $${params.length}::timestamptz`);
    }
    if (range.body.to) {
      params.push(range.body.to.toISOString());
      where.push(`"recordedAt" <= $${params.length}::timestamptz`);
    }
    if (parsed.data.waist === "yes") {
      where.push(`"waistCm" IS NOT NULL`);
    } else if (parsed.data.waist === "no") {
      where.push(`"waistCm" IS NULL`);
    }
    if (parsed.data.cursor) {
      const cursor = decodeMeasurementCursor(parsed.data.cursor);
      if (!cursor) {
        return deny(400, "Sayfa imleci geçersiz.");
      }
      params.push(cursor.recordedAt, cursor.id);
      where.push(
        `("recordedAt", "id") < ($${params.length - 1}::timestamptz, $${params.length})`,
      );
    }
    params.push(parsed.data.limit + 1);
    const rows = await this.db.query<MeasurementRow>(
      `SELECT "id", "memberId", "recordedAt", "weightKg", "waistCm"
       FROM "Measurement"
       WHERE ${where.join(" AND ")}
       ORDER BY "recordedAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    const extra = rows.length > parsed.data.limit;
    const page = extra ? rows.slice(0, parsed.data.limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => this.toRecord(row)),
        nextCursor:
          extra && last
            ? encodeMeasurementCursor({
                recordedAt: toIso(last.recordedAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async chart(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{ metric: string; bucket: string; points: ChartPoint[] }>
  > {
    const parsed = measurementChartQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Grafik bilgileri geçersiz.");
    }
    const memberId = await this.resolveReadableMember(
      actor,
      parsed.data.memberId,
    );
    if (!memberId.ok) {
      return memberId;
    }
    const range = this.resolveRange(parsed.data.from, parsed.data.to, true);
    if (!range.ok) {
      return range;
    }
    if (!range.body.from || !range.body.to) {
      return deny(400, "Tarih aralığı geçersiz.");
    }
    const rows = await this.db.query<MeasurementRow>(
      `SELECT "id", "memberId", "recordedAt", "weightKg", "waistCm"
       FROM "Measurement"
       WHERE "memberId" = $1
         AND "recordedAt" >= $2::timestamptz
         AND "recordedAt" <= $3::timestamptz
       ORDER BY "recordedAt" ASC, "id" ASC
       LIMIT $4`,
      [
        memberId.body,
        range.body.from.toISOString(),
        range.body.to.toISOString(),
        CHART_ROW_LIMIT,
      ],
    );
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const row of rows) {
      const record = this.toRecord(row);
      const value =
        parsed.data.metric === "waist" ? record.waistCm : record.weightKg;
      if (value === null) {
        continue;
      }
      const key =
        parsed.data.bucket === "week"
          ? utcWeekStart(record.recordedAt)
          : utcDay(record.recordedAt);
      const current = buckets.get(key) ?? { sum: 0, count: 0 };
      current.sum += value;
      current.count += 1;
      buckets.set(key, current);
    }
    const points: ChartPoint[] = [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 366)
      .map(([bucket, item]) => ({
        bucket,
        value: Math.round((item.sum / item.count) * 100) / 100,
        count: item.count,
      }));
    return {
      ok: true,
      status: 200,
      body: {
        metric: parsed.data.metric,
        bucket: parsed.data.bucket,
        points,
      },
    };
  }

  async get(
    actor: Actor,
    measurementId: string,
  ): Promise<AuthResult<MeasurementRecord>> {
    const parsed = measurementIdSchema.safeParse(measurementId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findById(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const allowed = await canAccessMember(this.db, actor, row.memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    return { ok: true, status: 200, body: this.toRecord(row) };
  }

  async create(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<MeasurementRecord>> {
    const parsed = measurementCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Ölçüm bilgileri geçersiz.");
    }
    const memberId = parsed.data.memberId ?? actor.id;
    if (!canWriteMemberResource(actor, memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const recordedAt = parseRecordedAt(parsed.data.recordedAt);
    if (!(recordedAt instanceof Date)) {
      return recordedAt;
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "Measurement" ("id", "memberId", "recordedAt", "weightKg", "waistCm")
       VALUES ($1, $2, $3::timestamptz, $4, $5)`,
      [
        id,
        memberId,
        recordedAt.toISOString(),
        this.crypto.encryptNumber(parsed.data.weightKg),
        this.crypto.encryptOptionalNumber(parsed.data.waistCm ?? null),
      ],
    );
    logInfo("measurement_created", { measurementId: id, memberId });
    const row = await this.findById(id);
    if (!row) {
      return deny(400, "Ölçüm kaydedilemedi.");
    }
    return { ok: true, status: 201, body: this.toRecord(row) };
  }

  async update(
    actor: Actor,
    measurementId: string,
    input: unknown,
  ): Promise<AuthResult<MeasurementRecord>> {
    const parsedId = measurementIdSchema.safeParse(measurementId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = measurementUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Ölçüm bilgileri geçersiz.");
    }
    const row = await this.findById(parsedId.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, row.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    const current = this.toRecord(row);
    const nextWeight =
      parsed.data.weightKg !== undefined
        ? parsed.data.weightKg
        : current.weightKg;
    const nextWaist =
      parsed.data.waistCm !== undefined ? parsed.data.waistCm : current.waistCm;
    const recordedAt =
      parsed.data.recordedAt !== undefined
        ? parseRecordedAt(parsed.data.recordedAt)
        : new Date(toIso(row.recordedAt));
    if (!(recordedAt instanceof Date)) {
      return recordedAt;
    }
    await this.db.query(
      `UPDATE "Measurement"
       SET "weightKg" = $2, "waistCm" = $3, "recordedAt" = $4::timestamptz
       WHERE "id" = $1`,
      [
        row.id,
        this.crypto.encryptNumber(nextWeight),
        this.crypto.encryptOptionalNumber(nextWaist),
        recordedAt.toISOString(),
      ],
    );
    logInfo("measurement_updated", {
      measurementId: row.id,
      memberId: row.memberId,
    });
    const updated = await this.findById(row.id);
    if (!updated) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: this.toRecord(updated) };
  }

  async remove(
    actor: Actor,
    measurementId: string,
  ): Promise<AuthResult<{ ok: true }>> {
    const parsed = measurementIdSchema.safeParse(measurementId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const row = await this.findById(parsed.data);
    if (!row) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (!canWriteMemberResource(actor, row.memberId)) {
      return deny(403, "Bu kayda yazma yetkin yok.");
    }
    await this.db.query(`DELETE FROM "Measurement" WHERE "id" = $1`, [row.id]);
    logInfo("measurement_deleted", {
      measurementId: row.id,
      memberId: row.memberId,
    });
    return { ok: true, status: 200, body: { ok: true } };
  }

  private async resolveReadableMember(
    actor: Actor,
    requested: string | undefined,
  ): Promise<AuthResult<string>> {
    const memberId = requested ?? actor.id;
    const allowed = await canAccessMember(this.db, actor, memberId);
    if (!allowed) {
      return deny(403, "Bu kayda erişimin yok.");
    }
    const owner = await this.findActiveUser(memberId);
    if (!owner) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: memberId };
  }

  private resolveRange(
    fromRaw: string | undefined,
    toRaw: string | undefined,
    requiredDefault: boolean,
  ): AuthResult<{ from: Date | null; to: Date | null }> {
    if (!fromRaw && !toRaw && !requiredDefault) {
      return { ok: true, status: 200, body: { from: null, to: null } };
    }
    const to = toRaw ? endOfUtcDay(toRaw) : new Date();
    const from = fromRaw
      ? startOfUtcDay(fromRaw)
      : new Date(to.getTime() - DEFAULT_CHART_DAYS * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return deny(400, "Tarih aralığı geçersiz.");
    }
    if (from.getTime() > to.getTime()) {
      return deny(400, "Başlangıç tarihi bitişten sonra olamaz.");
    }
    if (daysBetween(from, to) > MAX_RANGE_DAYS) {
      return deny(400, "Tarih aralığı en fazla 366 gün olabilir.");
    }
    return { ok: true, status: 200, body: { from, to } };
  }

  private async findById(id: string): Promise<MeasurementRow | null> {
    const rows = await this.db.query<MeasurementRow>(
      `SELECT "id", "memberId", "recordedAt", "weightKg", "waistCm"
       FROM "Measurement"
       WHERE "id" = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findActiveUser(id: string): Promise<MemberRow | null> {
    const rows = await this.db.query<MemberRow>(
      `SELECT "id", "displayName"
       FROM "User"
       WHERE "id" = $1 AND "deletedAt" IS NULL
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }
}

import { randomUUID } from "node:crypto";
import {
  adminAssignmentSchema,
  adminAuditListQuerySchema,
  adminCreateUserSchema,
  adminSettingsSchema,
  adminUpdateUserSchema,
  adminUserListQuerySchema,
  assignmentIdSchema,
  userIdSchema,
} from "../../../../packages/shared/src/admin.ts";
import type { Role } from "../../../../packages/shared/src/auth.ts";
import type { AuthResult, AuthService } from "../auth/service.ts";
import { hashPassword, type ArgonParams } from "../auth/password.ts";
import type { Actor } from "../auth/rbac.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import type { AiService } from "../ai/service.ts";
import type { OpsService } from "../ops/service.ts";
import type { SocialService } from "../social/service.ts";
import {
  decodeTextCursor,
  decodeTimeCursor,
  encodeCursor,
  toIso,
} from "./cursor.ts";

const SORT_COLUMN = {
  createdAt: `"createdAt"`,
  email: `"email"`,
  displayName: `"displayName"`,
} as const;

type UserListRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  emailVerifiedAt: Date | string | null;
  deletedAt: Date | string | null;
  createdAt: Date | string;
};

type AuditRow = {
  id: string;
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  createdAt: Date | string;
};

export type AdminUser = {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  status: "active" | "closed";
  emailVerified: boolean;
  createdAt: string;
};

export class AdminService {
  private readonly db: Db;
  private readonly auth: AuthService;
  private readonly argon: ArgonParams;
  private social: SocialService | null = null;
  private ai: AiService | null = null;
  private ops: OpsService | null = null;

  constructor(db: Db, auth: AuthService, argon: ArgonParams) {
    this.db = db;
    this.auth = auth;
    this.argon = argon;
  }

  setSocial(social: SocialService): void {
    this.social = social;
  }

  setAi(ai: AiService): void {
    this.ai = ai;
  }

  setOps(ops: OpsService): void {
    this.ops = ops;
  }

  async listUsers(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<AuthResult<{ items: AdminUser[]; nextCursor: string | null }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = adminUserListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Arama bilgileri geçersiz." };
    }
    const { q, role, status, sort, order, limit, cursor } = parsed.data;
    const params: Array<string | number> = [];
    const where: string[] = [];

    if (status === "active") {
      where.push(`"deletedAt" IS NULL`);
    } else if (status === "closed") {
      where.push(`"deletedAt" IS NOT NULL`);
    }
    if (role) {
      params.push(role);
      where.push(`"role" = $${params.length}`);
    }
    if (q) {
      params.push(`${q}%`);
      const idx = params.length;
      where.push(
        `("email" ILIKE $${idx} OR COALESCE("displayName", '') ILIKE $${idx})`,
      );
    }
    if (cursor) {
      const clause = this.userCursorClause(sort, order, cursor, params);
      if (!clause) {
        return { ok: false, status: 400, error: "Sayfa imleci geçersiz." };
      }
      where.push(clause);
    }

    const direction = order === "asc" ? "ASC" : "DESC";
    const column = SORT_COLUMN[sort];
    params.push(limit + 1);
    const sql = `SELECT "id", "email", "displayName", "role", "emailVerifiedAt", "deletedAt", "createdAt"
      FROM "User"
      ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY ${column} ${direction}, "id" ${direction}
      LIMIT $${params.length}`;
    const rows = await this.db.query<UserListRow>(sql, params);
    const extra = rows.length > limit;
    const page = extra ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => this.toPublicUser(row)),
        nextCursor: extra && last ? this.userCursor(sort, last) : null,
      },
    };
  }

  async getUser(
    actor: Actor,
    userId: string,
  ): Promise<AuthResult<AdminUser & { assignments: AssignmentView[] }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = userIdSchema.safeParse(userId);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Kayıt bulunamadı." };
    }
    const user = await this.findUser(parsed.data);
    if (!user) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    const assignments = await this.listAssignmentsFor(user.id);
    return {
      ok: true,
      status: 200,
      body: { ...this.toPublicUser(user), assignments },
    };
  }

  async createUser(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<AdminUser>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = adminCreateUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error:
          parsed.error.issues[0]?.message ?? "Kullanıcı bilgileri geçersiz.",
      };
    }
    const existing = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "User" WHERE "email" = $1 AND "deletedAt" IS NULL LIMIT 1`,
      [parsed.data.email],
    );
    if (existing[0]) {
      return { ok: false, status: 409, error: "Bu e-posta zaten kayıtlı." };
    }
    const id = randomUUID();
    const passwordHash = await hashPassword(parsed.data.password, this.argon);
    await this.db.query(
      `INSERT INTO "User"
        ("id", "email", "passwordHash", "displayName", "role", "emailVerifiedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        id,
        parsed.data.email,
        passwordHash,
        parsed.data.displayName ?? null,
        parsed.data.role,
      ],
    );
    await this.writeAudit(actor.id, "user.create", "User", id);
    logInfo("admin_user_create");
    const created = await this.findUser(id);
    if (!created) {
      return { ok: false, status: 400, error: "Kullanıcı oluşturulamadı." };
    }
    return { ok: true, status: 201, body: this.toPublicUser(created) };
  }

  async updateUser(
    actor: Actor,
    userId: string,
    input: unknown,
  ): Promise<AuthResult<AdminUser>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const idParsed = userIdSchema.safeParse(userId);
    const parsed = adminUpdateUserSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return {
        ok: false,
        status: 400,
        error: parsed.success
          ? "Kayıt bulunamadı."
          : (parsed.error.issues[0]?.message ?? "Güncelleme geçersiz."),
      };
    }
    const user = await this.findUser(idParsed.data);
    if (!user || user.deletedAt) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    if (parsed.data.role && parsed.data.role !== user.role) {
      const roleError = await this.assertRoleChange(
        actor,
        user,
        parsed.data.role,
      );
      if (roleError) {
        return roleError;
      }
    }
    const nextName =
      parsed.data.displayName === undefined
        ? user.displayName
        : parsed.data.displayName;
    const nextRole = parsed.data.role ?? user.role;
    await this.db.query(
      `UPDATE "User"
       SET "displayName" = $2, "role" = $3, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [user.id, nextName, nextRole],
    );
    if (parsed.data.role && parsed.data.role !== user.role) {
      await this.auth.dropUserCache(user.id);
    }
    await this.writeAudit(actor.id, "user.update", "User", user.id);
    logInfo("admin_user_update");
    const updated = await this.findUser(user.id);
    if (!updated) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    return { ok: true, status: 200, body: this.toPublicUser(updated) };
  }

  async closeUser(
    actor: Actor,
    userId: string,
  ): Promise<AuthResult<{ message: string }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = userIdSchema.safeParse(userId);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Kayıt bulunamadı." };
    }
    if (parsed.data === actor.id) {
      return { ok: false, status: 400, error: "Kendi hesabını kapatamazsın." };
    }
    const user = await this.findUser(parsed.data);
    if (!user || user.deletedAt) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    if (user.role === "ADMIN" && (await this.adminCount()) <= 1) {
      return {
        ok: false,
        status: 400,
        error: "Son yönetici hesabı kapatılamaz.",
      };
    }
    await this.db.query(
      `UPDATE "User"
       SET "deletedAt" = CURRENT_TIMESTAMP,
           "email" = $2,
           "displayName" = NULL,
           "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [user.id, `deleted+${user.id}@invalid.local`],
    );
    await this.auth.dropUserSessions(user.id);
    await this.db.query(`DELETE FROM "InsightFeedback" WHERE "memberId" = $1`, [
      user.id,
    ]);
    await this.db.query(
      `DELETE FROM "InsightPreference" WHERE "memberId" = $1`,
      [user.id],
    );
    await this.db.query(`DELETE FROM "NutritionEntry" WHERE "memberId" = $1`, [
      user.id,
    ]);
    await this.db.query(
      `DELETE FROM "NutritionPreference" WHERE "memberId" = $1`,
      [user.id],
    );
    if (this.social) {
      await this.social.purgeUser(user.id);
    }
    if (this.ai) {
      await this.ai.purgeUser(user.id);
    }
    if (this.ops) {
      await this.ops.purgeUser(user.id);
    }
    await this.db.query(
      `DELETE FROM "SessionSet"
       WHERE "sessionId" IN (SELECT "id" FROM "WorkoutSession" WHERE "memberId" = $1)`,
      [user.id],
    );
    await this.db.query(`DELETE FROM "Measurement" WHERE "memberId" = $1`, [
      user.id,
    ]);
    await this.writeAudit(actor.id, "user.close", "User", user.id);
    logInfo("admin_user_close");
    return {
      ok: true,
      status: 200,
      body: { message: "Hesap kapatıldı." },
    };
  }

  async createAssignment(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<AssignmentView>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = adminAssignmentSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Atama bilgileri geçersiz." };
    }
    if (parsed.data.coachId === parsed.data.memberId) {
      return { ok: false, status: 400, error: "Antrenör ve üye aynı olamaz." };
    }
    const coach = await this.findUser(parsed.data.coachId);
    const member = await this.findUser(parsed.data.memberId);
    if (
      !coach ||
      coach.deletedAt ||
      coach.role !== "COACH" ||
      !member ||
      member.deletedAt ||
      member.role !== "MEMBER"
    ) {
      return {
        ok: false,
        status: 400,
        error: "Atama için rol veya durum uygun değil.",
      };
    }
    const existing = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "CoachAssignment"
       WHERE "coachId" = $1 AND "memberId" = $2 LIMIT 1`,
      [coach.id, member.id],
    );
    if (existing[0]) {
      return { ok: false, status: 409, error: "Bu atama zaten var." };
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "CoachAssignment" ("id", "coachId", "memberId")
       VALUES ($1, $2, $3)`,
      [id, coach.id, member.id],
    );
    await this.writeAudit(actor.id, "assignment.create", "CoachAssignment", id);
    logInfo("admin_assignment_create");
    return {
      ok: true,
      status: 201,
      body: { id, coachId: coach.id, memberId: member.id },
    };
  }

  async deleteAssignment(
    actor: Actor,
    assignmentId: string,
  ): Promise<AuthResult<{ message: string }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = assignmentIdSchema.safeParse(assignmentId);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Kayıt bulunamadı." };
    }
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "CoachAssignment" WHERE "id" = $1 LIMIT 1`,
      [parsed.data],
    );
    if (!rows[0]) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    await this.db.query(`DELETE FROM "CoachAssignment" WHERE "id" = $1`, [
      parsed.data,
    ]);
    await this.writeAudit(
      actor.id,
      "assignment.delete",
      "CoachAssignment",
      parsed.data,
    );
    logInfo("admin_assignment_delete");
    return { ok: true, status: 200, body: { message: "Atama kaldırıldı." } };
  }

  async listAudit(
    actor: Actor,
    query: Record<string, string | undefined>,
  ): Promise<
    AuthResult<{
      items: Array<{
        id: string;
        actorId: string;
        action: string;
        entity: string;
        entityId: string;
        createdAt: string;
      }>;
      nextCursor: string | null;
    }>
  > {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = adminAuditListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return { ok: false, status: 400, error: "Arama bilgileri geçersiz." };
    }
    const { action, entity, limit, cursor } = parsed.data;
    const params: Array<string | number> = [];
    const where: string[] = [];
    if (action) {
      params.push(action);
      where.push(`"action" = $${params.length}`);
    }
    if (entity) {
      params.push(entity);
      where.push(`"entity" = $${params.length}`);
    }
    if (cursor) {
      const decoded = decodeTimeCursor(cursor);
      if (!decoded) {
        return { ok: false, status: 400, error: "Sayfa imleci geçersiz." };
      }
      params.push(decoded.createdAt, decoded.id);
      where.push(
        `("createdAt", "id") < ($${params.length - 1}::timestamp, $${params.length})`,
      );
    }
    params.push(limit + 1);
    const rows = await this.db.query<AuditRow>(
      `SELECT "id", "actorId", "action", "entity", "entityId", "createdAt"
       FROM "AuditLog"
       ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT $${params.length}`,
      params,
    );
    const extra = rows.length > limit;
    const page = extra ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => ({
          id: row.id,
          actorId: row.actorId,
          action: row.action,
          entity: row.entity,
          entityId: row.entityId,
          createdAt: toIso(row.createdAt),
        })),
        nextCursor:
          extra && last
            ? encodeCursor({ createdAt: toIso(last.createdAt), id: last.id })
            : null,
      },
    };
  }

  async getSettings(
    actor: Actor,
  ): Promise<AuthResult<{ studioName: string; allowPublicRegister: boolean }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    return { ok: true, status: 200, body: await this.readSettings() };
  }

  async updateSettings(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<{ studioName: string; allowPublicRegister: boolean }>> {
    const denied = this.requireAdmin(actor);
    if (denied) {
      return denied;
    }
    const parsed = adminSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error: parsed.error.issues[0]?.message ?? "Ayarlar geçersiz.",
      };
    }
    if (parsed.data.studioName !== undefined) {
      await this.upsertSetting("studioName", parsed.data.studioName);
    }
    if (parsed.data.allowPublicRegister !== undefined) {
      await this.upsertSetting(
        "allowPublicRegister",
        parsed.data.allowPublicRegister ? "true" : "false",
      );
    }
    await this.writeAudit(actor.id, "settings.update", "AppSetting", "studio");
    logInfo("admin_settings_update");
    return { ok: true, status: 200, body: await this.readSettings() };
  }

  private requireAdmin(actor: Actor): AuthResult<never> | null {
    if (actor.role !== "ADMIN") {
      return { ok: false, status: 403, error: "Bu işlem için yetkin yok." };
    }
    return null;
  }

  private async assertRoleChange(
    actor: Actor,
    user: UserListRow,
    nextRole: Role,
  ): Promise<AuthResult<never> | null> {
    if (user.id === actor.id && nextRole !== "ADMIN") {
      return {
        ok: false,
        status: 400,
        error: "Kendi yönetici rolünü kaldıramazsın.",
      };
    }
    if (
      user.role === "ADMIN" &&
      nextRole !== "ADMIN" &&
      (await this.adminCount()) <= 1
    ) {
      return {
        ok: false,
        status: 400,
        error: "Son yönetici rolü değiştirilemez.",
      };
    }
    const assignments = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "CoachAssignment"
       WHERE "coachId" = $1 OR "memberId" = $1
       LIMIT 1`,
      [user.id],
    );
    if (assignments[0]) {
      return {
        ok: false,
        status: 400,
        error: "Rol değiştirmeden önce atamaları kaldır.",
      };
    }
    return null;
  }

  private async adminCount(): Promise<number> {
    const rows = await this.db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM "User"
       WHERE "role" = 'ADMIN' AND "deletedAt" IS NULL`,
    );
    return Number(rows[0]?.count ?? "0");
  }

  private userCursorClause(
    sort: "createdAt" | "email" | "displayName",
    order: "asc" | "desc",
    cursor: string,
    params: Array<string | number>,
  ): string | null {
    const op = order === "asc" ? ">" : "<";
    if (sort === "createdAt") {
      const decoded = decodeTimeCursor(cursor);
      if (!decoded) {
        return null;
      }
      params.push(decoded.createdAt, decoded.id);
      return `("createdAt", "id") ${op} ($${params.length - 1}::timestamp, $${params.length})`;
    }
    const decoded = decodeTextCursor(cursor);
    if (!decoded) {
      return null;
    }
    params.push(decoded.value, decoded.id);
    const column = SORT_COLUMN[sort];
    return `(COALESCE(${column}, ''), "id") ${op} ($${params.length - 1}, $${params.length})`;
  }

  private userCursor(
    sort: "createdAt" | "email" | "displayName",
    row: UserListRow,
  ): string {
    if (sort === "createdAt") {
      return encodeCursor({ createdAt: toIso(row.createdAt), id: row.id });
    }
    const value = sort === "email" ? row.email : (row.displayName ?? "");
    return encodeCursor({ value, id: row.id });
  }

  private async findUser(id: string): Promise<UserListRow | null> {
    const rows = await this.db.query<UserListRow>(
      `SELECT "id", "email", "displayName", "role", "emailVerifiedAt", "deletedAt", "createdAt"
       FROM "User" WHERE "id" = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async listAssignmentsFor(userId: string): Promise<AssignmentView[]> {
    return this.db.query<AssignmentView>(
      `SELECT "id", "coachId", "memberId" FROM "CoachAssignment"
       WHERE "coachId" = $1 OR "memberId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 50`,
      [userId],
    );
  }

  private toPublicUser(row: UserListRow): AdminUser {
    return {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      role: row.role,
      status: row.deletedAt ? "closed" : "active",
      emailVerified: Boolean(row.emailVerifiedAt),
      createdAt: toIso(row.createdAt),
    };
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

  private async readSettings(): Promise<{
    studioName: string;
    allowPublicRegister: boolean;
  }> {
    const rows = await this.db.query<{ key: string; value: string }>(
      `SELECT "key", "value" FROM "AppSetting"
       WHERE "key" IN ('studioName', 'allowPublicRegister')`,
    );
    const map = new Map(rows.map((row) => [row.key, row.value]));
    return {
      studioName: map.get("studioName") ?? "Fitnes",
      allowPublicRegister: map.get("allowPublicRegister") !== "false",
    };
  }

  private async upsertSetting(key: string, value: string): Promise<void> {
    await this.db.query(
      `INSERT INTO "AppSetting" ("key", "value", "updatedAt")
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT ("key") DO UPDATE
       SET "value" = EXCLUDED."value", "updatedAt" = CURRENT_TIMESTAMP`,
      [key, value],
    );
  }
}

type AssignmentView = { id: string; coachId: string; memberId: string };

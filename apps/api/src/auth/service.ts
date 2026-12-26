import { randomUUID } from "node:crypto";
import {
  forgotPasswordSchema,
  GENERIC_LOGIN_ERROR,
  GENERIC_REGISTER_NOTICE,
  GENERIC_RESET_NOTICE,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type Role,
} from "../../../../packages/shared/src/auth.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import type { Mailer } from "./mailer.ts";
import { hashPassword, verifyPassword, type ArgonParams } from "./password.ts";
import type { RateLimiter } from "./rate-limit.ts";
import type { Actor } from "./rbac.ts";
import {
  createRawToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from "./tokens.ts";

const ACCESS_TTL_SEC = 15 * 60;
const REFRESH_TTL_SEC = 14 * 24 * 60 * 60;
const LOCK_AFTER = 5;
const CACHE_TTL_MS = 30_000;
const DUMMY_PASSWORD = "DummyPassword1";

type UserRow = {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string | null;
  role: Role;
  emailVerifiedAt: Date | string | null;
  failedLoginCount: number;
  lockedUntil: Date | string | null;
  deletedAt: Date | string | null;
  locked: boolean;
};

type SessionRow = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date | string;
  revokedAt: Date | string | null;
  deviceLabel: string | null;
  createdAt: Date | string;
  lastUsedAt: Date | string;
};

type CacheEntry = {
  actor: Actor | null;
  until: number;
};

export type AuthConfig = {
  accessSecret: string;
  appOrigin: string;
  argon: ArgonParams;
  secureCookies: boolean;
  exposeVerifyLinks: boolean;
  smtpEnabled: boolean;
  autoVerifyEmail: boolean;
  relaxedRateLimits: boolean;
};

const REGISTER_RATE_LIMIT_ERROR =
  "Çok fazla kayıt denemesi. Lütfen bir süre bekleyip tekrar dene.";
const LOGIN_RATE_LIMIT_ERROR =
  "Çok fazla giriş denemesi. Lütfen bir süre bekleyip tekrar dene.";

type RegisterResponse = {
  message: string;
  verifyUrl?: string;
  verified?: boolean;
};

export type AuthOk<T> = {
  ok: true;
  status: number;
  body: T;
  refreshToken?: string;
};
export type AuthErr = { ok: false; status: number; error: string };
export type AuthResult<T> = AuthOk<T> | AuthErr;

function asDate(value: Date | string | null): Date | null {
  if (value === null) {
    return null;
  }
  return value instanceof Date ? value : new Date(value);
}

function publicUser(user: UserRow): {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
} {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  };
}

export class AuthService {
  private dummyHash: string | null = null;
  private readonly cache = new Map<string, CacheEntry>();

  private readonly db: Db;
  private readonly mailer: Mailer;
  private readonly limiter: RateLimiter;
  private readonly config: AuthConfig;

  constructor(
    db: Db,
    mailer: Mailer,
    limiter: RateLimiter,
    config: AuthConfig,
  ) {
    this.db = db;
    this.mailer = mailer;
    this.limiter = limiter;
    this.config = config;
  }

  accessTtlSec(): number {
    return ACCESS_TTL_SEC;
  }

  refreshTtlSec(): number {
    return REFRESH_TTL_SEC;
  }

  async register(
    input: unknown,
    ip: string,
  ): Promise<AuthResult<RegisterResponse>> {
    if (!this.allowRate(`register:${ip}`, 5, 60 * 60 * 1000)) {
      return { ok: false, status: 429, error: REGISTER_RATE_LIMIT_ERROR };
    }
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error: parsed.error.issues[0]?.message ?? "Kayıt bilgileri geçersiz.",
      };
    }
    const registerOpen = await this.db.query<{ value: string }>(
      `SELECT "value" FROM "AppSetting" WHERE "key" = 'allowPublicRegister' LIMIT 1`,
    );
    if (registerOpen[0]?.value === "false") {
      return {
        ok: false,
        status: 403,
        error: "Yeni kayıt şu an kapalı. Stüdyo ile iletişime geç.",
      };
    }
    const passwordHash = await hashPassword(
      parsed.data.password,
      this.config.argon,
    );
    const existing = await this.findUserByEmail(parsed.data.email);
    if (existing && !existing.deletedAt) {
      if (!existing.emailVerifiedAt) {
        if (this.config.autoVerifyEmail) {
          await this.markEmailVerified(existing.id);
          logInfo("register_existing_auto_verified");
          return {
            ok: true,
            status: 200,
            body: this.verifiedRegisterBody(),
          };
        }
        const verifyUrl = await this.issueEmailToken(
          existing.id,
          existing.email,
          "EMAIL_VERIFY",
        );
        logInfo("register_existing");
        return {
          ok: true,
          status: 200,
          body: this.registerBody(verifyUrl),
        };
      }
      if (this.config.autoVerifyEmail) {
        await this.db.query(
          `UPDATE "User"
           SET "passwordHash" = $2,
               "failedLoginCount" = 0,
               "lockedUntil" = NULL,
               "updatedAt" = CURRENT_TIMESTAMP
           WHERE "id" = $1`,
          [existing.id, passwordHash],
        );
        logInfo("register_existing_password_reset_dev");
        return {
          ok: true,
          status: 200,
          body: this.verifiedRegisterBody(),
        };
      }
      logInfo("register_existing");
      return {
        ok: true,
        status: 200,
        body: { message: GENERIC_REGISTER_NOTICE },
      };
    }
    const id = randomUUID();
    try {
      await this.db.query(
        `INSERT INTO "User" ("id", "email", "passwordHash", "displayName", "role", "updatedAt")
         VALUES ($1, $2, $3, $4, 'MEMBER', CURRENT_TIMESTAMP)`,
        [id, parsed.data.email, passwordHash, parsed.data.displayName ?? null],
      );
    } catch {
      const raced = await this.findUserByEmail(parsed.data.email);
      if (raced && !raced.deletedAt) {
        logInfo("register_existing");
        return {
          ok: true,
          status: 200,
          body: { message: GENERIC_REGISTER_NOTICE },
        };
      }
      throw new Error("register_insert_failed");
    }
    if (this.config.autoVerifyEmail) {
      await this.markEmailVerified(id);
      logInfo("register_created_auto_verified");
      return {
        ok: true,
        status: 201,
        body: this.verifiedRegisterBody(),
      };
    }
    const verifyUrl = await this.issueEmailToken(
      id,
      parsed.data.email,
      "EMAIL_VERIFY",
    );
    logInfo("register_created");
    return {
      ok: true,
      status: 201,
      body: this.registerBody(verifyUrl),
    };
  }

  async resendVerification(
    input: unknown,
    ip: string,
  ): Promise<AuthResult<RegisterResponse>> {
    if (!this.allowRate(`resend-verify:${ip}`, 5, 60 * 60 * 1000)) {
      return { ok: false, status: 429, error: REGISTER_RATE_LIMIT_ERROR };
    }
    const parsed = registerSchema.pick({ email: true }).safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error: "Geçerli bir e-posta adresi gir.",
      };
    }
    const user = await this.findUserByEmail(parsed.data.email);
    if (!user || user.deletedAt) {
      return {
        ok: true,
        status: 200,
        body: { message: GENERIC_REGISTER_NOTICE },
      };
    }
    if (user.emailVerifiedAt) {
      return {
        ok: true,
        status: 200,
        body: {
          message: "E-posta zaten doğrulanmış. Giriş yapabilirsin.",
          verified: true,
        },
      };
    }
    if (this.config.autoVerifyEmail) {
      await this.markEmailVerified(user.id);
      return {
        ok: true,
        status: 200,
        body: this.verifiedRegisterBody(),
      };
    }
    const verifyUrl = await this.issueEmailToken(
      user.id,
      user.email,
      "EMAIL_VERIFY",
    );
    logInfo("verify_resent");
    return {
      ok: true,
      status: 200,
      body: this.registerBody(verifyUrl),
    };
  }

  async verifyEmail(input: unknown): Promise<AuthResult<{ message: string }>> {
    const parsed = verifyEmailSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error: "Doğrulama bağlantısı geçersiz.",
      };
    }
    const token = await this.consumeAuthToken(
      parsed.data.token,
      "EMAIL_VERIFY",
    );
    if (!token) {
      return {
        ok: false,
        status: 400,
        error: "Doğrulama bağlantısı geçersiz.",
      };
    }
    await this.db.query(
      `UPDATE "User"
       SET "emailVerifiedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [token.userId],
    );
    logInfo("email_verified");
    return {
      ok: true,
      status: 200,
      body: { message: "E-posta doğrulandı. Giriş yapabilirsin." },
    };
  }

  async login(
    input: unknown,
    ip: string,
  ): Promise<
    AuthResult<{
      accessToken: string;
      expiresIn: number;
      user: ReturnType<typeof publicUser>;
    }>
  > {
    const parsed = loginSchema.safeParse(input);
    const emailKey = parsed.success ? parsed.data.email : "invalid";
    if (!this.allowRate(`login:${ip}:${emailKey}`, 8, 15 * 60 * 1000)) {
      return { ok: false, status: 429, error: LOGIN_RATE_LIMIT_ERROR };
    }
    if (!parsed.success) {
      return { ok: false, status: 401, error: GENERIC_LOGIN_ERROR };
    }
    const user = await this.findUserByEmail(parsed.data.email);
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await verifyPassword(parsed.data.password, hash);
    const locked = Boolean(user?.locked);
    if (
      !user ||
      user.deletedAt ||
      locked ||
      !passwordOk ||
      !user.passwordHash.startsWith("$argon2id$")
    ) {
      if (user && !user.deletedAt && !locked) {
        await this.recordFailure(user);
      }
      logInfo("login_failed");
      return { ok: false, status: 401, error: GENERIC_LOGIN_ERROR };
    }
    if (!user.emailVerifiedAt) {
      return {
        ok: false,
        status: 403,
        error: "Giriş için önce e-posta adresini doğrula.",
      };
    }
    await this.db.query(
      `UPDATE "User"
       SET "failedLoginCount" = 0, "lockedUntil" = NULL, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [user.id],
    );
    const session = await this.createSession(
      user.id,
      parsed.data.deviceLabel ?? "Tarayıcı",
    );
    const accessToken = signAccessToken(
      { sub: user.id, role: user.role, sid: session.id },
      this.config.accessSecret,
      ACCESS_TTL_SEC,
    );
    this.cache.set(session.id, {
      actor: { id: user.id, role: user.role, sessionId: session.id },
      until: Date.now() + CACHE_TTL_MS,
    });
    logInfo("login_ok");
    return {
      ok: true,
      status: 200,
      body: {
        accessToken,
        expiresIn: ACCESS_TTL_SEC,
        user: publicUser(user),
      },
      refreshToken: session.raw,
    };
  }

  async refresh(rawRefresh: string | undefined): Promise<
    AuthResult<{
      accessToken: string;
      expiresIn: number;
      user: ReturnType<typeof publicUser>;
    }>
  > {
    if (!rawRefresh) {
      return {
        ok: false,
        status: 401,
        error: "Oturum bulunamadı. Tekrar giriş yap.",
      };
    }
    const current = await this.findSessionByHash(hashToken(rawRefresh));
    if (!current) {
      return {
        ok: false,
        status: 401,
        error: "Oturum bulunamadı. Tekrar giriş yap.",
      };
    }
    if (current.revokedAt) {
      await this.revokeAllSessions(current.userId);
      logInfo("refresh_reuse");
      return {
        ok: false,
        status: 401,
        error: "Oturum bulunamadı. Tekrar giriş yap.",
      };
    }
    const activeRows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "RefreshToken"
       WHERE "id" = $1 AND "expiresAt" > CURRENT_TIMESTAMP
       LIMIT 1`,
      [current.id],
    );
    if (activeRows.length === 0) {
      await this.revokeSession(current.id, current.userId);
      return {
        ok: false,
        status: 401,
        error: "Oturum süresi doldu. Tekrar giriş yap.",
      };
    }
    const user = await this.findUserById(current.userId);
    if (!user || user.deletedAt) {
      await this.revokeAllSessions(current.userId);
      return {
        ok: false,
        status: 401,
        error: "Oturum bulunamadı. Tekrar giriş yap.",
      };
    }
    const next = await this.createSession(
      user.id,
      current.deviceLabel ?? "Tarayıcı",
    );
    await this.db.query(
      `UPDATE "RefreshToken"
       SET "revokedAt" = CURRENT_TIMESTAMP, "replacedById" = $2, "lastUsedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [current.id, next.id],
    );
    this.cache.delete(current.id);
    const accessToken = signAccessToken(
      { sub: user.id, role: user.role, sid: next.id },
      this.config.accessSecret,
      ACCESS_TTL_SEC,
    );
    this.cache.set(next.id, {
      actor: { id: user.id, role: user.role, sessionId: next.id },
      until: Date.now() + CACHE_TTL_MS,
    });
    logInfo("refresh_ok");
    return {
      ok: true,
      status: 200,
      body: {
        accessToken,
        expiresIn: ACCESS_TTL_SEC,
        user: publicUser(user),
      },
      refreshToken: next.raw,
    };
  }

  async logout(
    rawRefresh: string | undefined,
  ): Promise<AuthResult<{ message: string }>> {
    if (rawRefresh) {
      const current = await this.findSessionByHash(hashToken(rawRefresh));
      if (current && !current.revokedAt) {
        await this.revokeSession(current.id, current.userId);
      }
    }
    logInfo("logout");
    return { ok: true, status: 200, body: { message: "Çıkış yapıldı." } };
  }

  async logoutAll(actor: Actor): Promise<AuthResult<{ message: string }>> {
    await this.revokeAllSessions(actor.id);
    logInfo("logout_all");
    return {
      ok: true,
      status: 200,
      body: { message: "Tüm cihazlardan çıkış yapıldı." },
    };
  }

  async listSessions(actor: Actor): Promise<
    AuthResult<{
      sessions: {
        id: string;
        deviceLabel: string | null;
        createdAt: string;
        lastUsedAt: string;
        current: boolean;
      }[];
    }>
  > {
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "deviceLabel", "createdAt", "lastUsedAt"
       FROM "RefreshToken"
       WHERE "userId" = $1 AND "revokedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP
       ORDER BY "lastUsedAt" DESC
       LIMIT 50`,
      [actor.id],
    );
    return {
      ok: true,
      status: 200,
      body: {
        sessions: rows.map((row) => ({
          id: row.id,
          deviceLabel: row.deviceLabel,
          createdAt: (asDate(row.createdAt) ?? new Date()).toISOString(),
          lastUsedAt: (asDate(row.lastUsedAt) ?? new Date()).toISOString(),
          current: row.id === actor.sessionId,
        })),
      },
    };
  }

  async revokeSessionForActor(
    actor: Actor,
    sessionId: string,
  ): Promise<AuthResult<{ message: string }>> {
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "deviceLabel", "createdAt", "lastUsedAt"
       FROM "RefreshToken" WHERE "id" = $1 LIMIT 1`,
      [sessionId],
    );
    const session = rows[0];
    if (!session || session.userId !== actor.id) {
      return { ok: false, status: 404, error: "Oturum bulunamadı." };
    }
    await this.revokeSession(session.id, actor.id);
    return { ok: true, status: 200, body: { message: "Oturum kapatıldı." } };
  }

  async forgotPassword(
    input: unknown,
    ip: string,
  ): Promise<AuthResult<{ message: string }>> {
    if (!this.allowRate(`forgot:${ip}`, 5, 60 * 60 * 1000)) {
      return { ok: false, status: 429, error: GENERIC_RESET_NOTICE };
    }
    const parsed = forgotPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: true, status: 200, body: { message: GENERIC_RESET_NOTICE } };
    }
    const user = await this.findUserByEmail(parsed.data.email);
    if (user && !user.deletedAt && user.emailVerifiedAt) {
      await this.issueEmailToken(user.id, user.email, "PASSWORD_RESET");
    }
    logInfo("forgot_password");
    return { ok: true, status: 200, body: { message: GENERIC_RESET_NOTICE } };
  }

  async resetPassword(
    input: unknown,
  ): Promise<AuthResult<{ message: string }>> {
    const parsed = resetPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error:
          parsed.error.issues[0]?.message ?? "Sıfırlama bilgileri geçersiz.",
      };
    }
    const token = await this.consumeAuthToken(
      parsed.data.token,
      "PASSWORD_RESET",
    );
    if (!token) {
      return {
        ok: false,
        status: 400,
        error: "Sıfırlama bağlantısı geçersiz.",
      };
    }
    const passwordHash = await hashPassword(
      parsed.data.password,
      this.config.argon,
    );
    await this.db.query(
      `UPDATE "User"
       SET "passwordHash" = $2, "failedLoginCount" = 0, "lockedUntil" = NULL, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [token.userId, passwordHash],
    );
    await this.revokeAllSessions(token.userId);
    logInfo("password_reset");
    return {
      ok: true,
      status: 200,
      body: { message: "Parola güncellendi. Yeni parolanla giriş yap." },
    };
  }

  async authenticate(authorization: string | undefined): Promise<Actor | null> {
    if (!authorization?.startsWith("Bearer ")) {
      return null;
    }
    const claims = verifyAccessToken(
      authorization.slice("Bearer ".length),
      this.config.accessSecret,
    );
    if (!claims) {
      return null;
    }
    const cached = this.cache.get(claims.sid);
    if (cached && cached.until > Date.now()) {
      return cached.actor;
    }
    const sessions = await this.db.query<SessionRow>(
      `SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "deviceLabel", "createdAt", "lastUsedAt"
       FROM "RefreshToken" WHERE "id" = $1 LIMIT 1`,
      [claims.sid],
    );
    const session = sessions[0];
    const user = session ? await this.findUserById(session.userId) : null;
    const sessionActive = session
      ? (
          await this.db.query<{ id: string }>(
            `SELECT "id" FROM "RefreshToken"
             WHERE "id" = $1 AND "revokedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP
             LIMIT 1`,
            [session.id],
          )
        ).length > 0
      : false;
    const active =
      !!session &&
      sessionActive &&
      !!user &&
      !user.deletedAt &&
      user.id === claims.sub;
    const actor = active
      ? { id: user.id, role: user.role, sessionId: session.id }
      : null;
    this.cache.set(claims.sid, {
      actor,
      until: Date.now() + CACHE_TTL_MS,
    });
    return actor;
  }

  async dropUserSessions(userId: string): Promise<void> {
    await this.revokeAllSessions(userId);
  }

  async dropUserCache(userId: string): Promise<void> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "RefreshToken" WHERE "userId" = $1`,
      [userId],
    );
    for (const row of rows) {
      this.cache.delete(row.id);
    }
  }

  async getMemberProfile(
    actor: Actor,
    memberId: string,
    allowed: boolean,
  ): Promise<
    AuthResult<{ id: string; displayName: string | null; role: Role }>
  > {
    if (!allowed) {
      return { ok: false, status: 403, error: "Bu kayda erişimin yok." };
    }
    const user = await this.findUserById(memberId);
    if (!user || user.deletedAt) {
      return { ok: false, status: 404, error: "Kayıt bulunamadı." };
    }
    return {
      ok: true,
      status: 200,
      body: {
        id: user.id,
        displayName: user.displayName,
        role: user.role,
      },
    };
  }

  private async getDummyHash(): Promise<string> {
    if (!this.dummyHash) {
      this.dummyHash = await hashPassword(DUMMY_PASSWORD, this.config.argon);
    }
    return this.dummyHash;
  }

  private async findUserByEmail(email: string): Promise<UserRow | null> {
    const rows = await this.db.query<UserRow>(
      `SELECT "id", "email", "passwordHash", "displayName", "role", "emailVerifiedAt",
              "failedLoginCount", "lockedUntil", "deletedAt",
              ("lockedUntil" IS NOT NULL AND "lockedUntil" > CURRENT_TIMESTAMP) AS "locked"
       FROM "User" WHERE "email" = $1 LIMIT 1`,
      [email],
    );
    return rows[0] ?? null;
  }

  private async findUserById(id: string): Promise<UserRow | null> {
    const rows = await this.db.query<UserRow>(
      `SELECT "id", "email", "passwordHash", "displayName", "role", "emailVerifiedAt",
              "failedLoginCount", "lockedUntil", "deletedAt",
              ("lockedUntil" IS NOT NULL AND "lockedUntil" > CURRENT_TIMESTAMP) AS "locked"
       FROM "User" WHERE "id" = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findSessionByHash(
    tokenHash: string,
  ): Promise<SessionRow | null> {
    const rows = await this.db.query<SessionRow>(
      `SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "deviceLabel", "createdAt", "lastUsedAt"
       FROM "RefreshToken" WHERE "tokenHash" = $1 LIMIT 1`,
      [tokenHash],
    );
    return rows[0] ?? null;
  }

  private async createSession(
    userId: string,
    deviceLabel: string,
  ): Promise<{ id: string; raw: string }> {
    const id = randomUUID();
    const raw = createRawToken();
    await this.db.query(
      `INSERT INTO "RefreshToken"
        ("id", "userId", "tokenHash", "expiresAt", "deviceLabel")
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP + INTERVAL '14 days', $4)`,
      [id, userId, hashToken(raw), deviceLabel.slice(0, 80)],
    );
    return { id, raw };
  }

  private async revokeSession(
    sessionId: string,
    userId: string,
  ): Promise<void> {
    await this.db.query(
      `UPDATE "RefreshToken"
       SET "revokedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "userId" = $2 AND "revokedAt" IS NULL`,
      [sessionId, userId],
    );
    this.cache.delete(sessionId);
  }

  private async revokeAllSessions(userId: string): Promise<void> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "RefreshToken" WHERE "userId" = $1 AND "revokedAt" IS NULL`,
      [userId],
    );
    await this.db.query(
      `UPDATE "RefreshToken"
       SET "revokedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1 AND "revokedAt" IS NULL`,
      [userId],
    );
    for (const row of rows) {
      this.cache.delete(row.id);
    }
  }

  private async recordFailure(user: UserRow): Promise<void> {
    const next = user.failedLoginCount + 1;
    if (this.config.relaxedRateLimits) {
      await this.db.query(
        `UPDATE "User"
         SET "failedLoginCount" = $2, "lockedUntil" = NULL, "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $1`,
        [user.id, next],
      );
      return;
    }
    if (next >= LOCK_AFTER) {
      await this.db.query(
        `UPDATE "User"
         SET "failedLoginCount" = $2,
             "lockedUntil" = CURRENT_TIMESTAMP + INTERVAL '15 minutes',
             "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $1`,
        [user.id, next],
      );
      return;
    }
    await this.db.query(
      `UPDATE "User"
       SET "failedLoginCount" = $2, "lockedUntil" = NULL, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [user.id, next],
    );
  }

  private allowRate(key: string, limit: number, windowMs: number): boolean {
    if (this.config.relaxedRateLimits) {
      return true;
    }
    return this.limiter.hit(key, limit, windowMs);
  }

  private async markEmailVerified(userId: string): Promise<void> {
    await this.db.query(
      `UPDATE "User"
       SET "emailVerifiedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [userId],
    );
  }

  private verifiedRegisterBody(): RegisterResponse {
    return {
      message: "Kayıt tamamlandı. Şimdi giriş yapabilirsin.",
      verified: true,
    };
  }

  private registerBody(verifyUrl: string): RegisterResponse {
    if (!this.config.exposeVerifyLinks) {
      return { message: GENERIC_REGISTER_NOTICE };
    }
    const smtpHint = this.config.smtpEnabled
      ? " Doğrulama e-postası gönderildi; gelen kutusu ve spam klasörünü kontrol et."
      : "";
    return {
      message: `Kayıt alındı.${smtpHint} Aşağıdaki bağlantıyla da doğrulayabilirsin.`,
      verifyUrl,
    };
  }

  private async issueEmailToken(
    userId: string,
    email: string,
    purpose: "EMAIL_VERIFY" | "PASSWORD_RESET",
  ): Promise<string> {
    await this.db.query(
      `UPDATE "AuthToken"
       SET "usedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1 AND "purpose" = $2 AND "usedAt" IS NULL`,
      [userId, purpose],
    );
    const raw = createRawToken();
    if (purpose === "EMAIL_VERIFY") {
      await this.db.query(
        `INSERT INTO "AuthToken" ("id", "userId", "purpose", "tokenHash", "expiresAt")
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP + INTERVAL '24 hours')`,
        [randomUUID(), userId, purpose, hashToken(raw)],
      );
    } else {
      await this.db.query(
        `INSERT INTO "AuthToken" ("id", "userId", "purpose", "tokenHash", "expiresAt")
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
        [randomUUID(), userId, purpose, hashToken(raw)],
      );
    }
    const path = purpose === "EMAIL_VERIFY" ? "/dogrula" : "/sifre-sifirla";
    const link = `${this.config.appOrigin}${path}?token=${encodeURIComponent(raw)}`;
    const subject =
      purpose === "EMAIL_VERIFY"
        ? "Fitnes e-posta doğrulama"
        : "Fitnes parola sıfırlama";
    await this.mailer.send({
      to: email,
      subject,
      text: `Bağlantı: ${link}\nBu bağlantı tek kullanımlıktır.`,
    });
    return link;
  }

  private async consumeAuthToken(
    raw: string,
    purpose: "EMAIL_VERIFY" | "PASSWORD_RESET",
  ): Promise<{ userId: string } | null> {
    const rows = await this.db.query<{
      id: string;
      userId: string;
      expiresAt: Date | string;
      usedAt: Date | string | null;
    }>(
      `SELECT "id", "userId", "expiresAt", "usedAt"
       FROM "AuthToken"
       WHERE "tokenHash" = $1 AND "purpose" = $2
         AND "usedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP
       LIMIT 1`,
      [hashToken(raw), purpose],
    );
    const token = rows[0];
    if (!token) {
      return null;
    }
    await this.db.query(
      `UPDATE "AuthToken" SET "usedAt" = CURRENT_TIMESTAMP WHERE "id" = $1`,
      [token.id],
    );
    return { userId: token.userId };
  }
}

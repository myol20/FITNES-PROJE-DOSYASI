import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  SOCIAL_AUTO_HIDE_REPORTS,
  SOCIAL_BADGE_LABEL,
  socialBadgeKeys,
  socialBlockSchema,
  socialCommentCreateSchema,
  socialCommentListQuerySchema,
  socialFeedQuerySchema,
  socialIdSchema,
  socialModerationActionSchema,
  socialModerationQuerySchema,
  socialNotificationQuerySchema,
  socialPostCreateSchema,
  socialPostUpdateSchema,
  socialPreferenceSchema,
  socialReportSchema,
  type SocialBadgeKey,
  type SocialMediaMime,
  type SocialNotificationType,
  type SocialPostKind,
  type SocialPostStatus,
  type SocialVisibility,
} from "../../../../packages/shared/src/social.ts";
import type { AuthResult } from "../auth/service.ts";
import { RateLimiter } from "../auth/rate-limit.ts";
import { canAccessMember, type Actor } from "../auth/rbac.ts";
import type { Db } from "../db.ts";
import { logInfo } from "../log.ts";
import { evaluateBadges } from "./badges.ts";
import {
  asBool,
  asNumber,
  decodeTimeCursor,
  encodeTimeCursor,
  toIso,
} from "./cursor.ts";
import { detectImageMime, looksLikeAbuse, mediaSizeOk } from "./media.ts";

const POST_LIMIT = 10;
const POST_WINDOW_MS = 10 * 60_000;
const COMMENT_LIMIT = 20;
const COMMENT_WINDOW_MS = 10 * 60_000;
const LIKE_LIMIT = 60;
const LIKE_WINDOW_MS = 60_000;
const REPORT_LIMIT = 5;
const REPORT_WINDOW_MS = 10 * 60_000;
const MEDIA_LIMIT = 10;
const MEDIA_WINDOW_MS = 10 * 60_000;

export type SocialPostRecord = {
  id: string;
  authorId: string;
  authorName: string;
  kind: SocialPostKind;
  body: string;
  visibility: SocialVisibility;
  status: SocialPostStatus;
  sessionId: string | null;
  badgeKey: SocialBadgeKey | null;
  mediaId: string | null;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  mine: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SocialCommentRecord = {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  mine: boolean;
  createdAt: string;
};

export type SocialNotificationRecord = {
  id: string;
  type: SocialNotificationType;
  actorId: string | null;
  entityType: string;
  entityId: string;
  readAt: string | null;
  createdAt: string;
};

export type SocialMediaFile = {
  mimeType: SocialMediaMime;
  bytes: Buffer;
};

type PostRow = {
  id: string;
  authorId: string;
  displayName: string | null;
  kind: string;
  body: string;
  visibility: string;
  status: string;
  sessionId: string | null;
  badgeKey: string | null;
  mediaId: string | null;
  likeCount: unknown;
  commentCount: unknown;
  likedByMe: unknown;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt: Date | string | null;
};

type CommentRow = {
  id: string;
  postId: string;
  authorId: string;
  displayName: string | null;
  body: string;
  status: string;
  createdAt: Date | string;
  deletedAt: Date | string | null;
};

type MediaRow = {
  id: string;
  ownerId: string;
  postId: string | null;
  storageKey: string;
  mimeType: string;
  byteSize: unknown;
};

function deny(status: number, error: string): AuthResult<never> {
  return { ok: false, status, error };
}

function isVisibility(value: string): value is SocialVisibility {
  return value === "private" || value === "coach" || value === "members";
}

function isKind(value: string): value is SocialPostKind {
  return value === "note" || value === "session" || value === "badge";
}

function isStatus(value: string): value is SocialPostStatus {
  return value === "visible" || value === "hidden" || value === "removed";
}

function isBadge(value: string): value is SocialBadgeKey {
  return (socialBadgeKeys as readonly string[]).includes(value);
}

function isMime(value: string): value is SocialMediaMime {
  return (
    value === "image/jpeg" || value === "image/png" || value === "image/webp"
  );
}

function isNotifyType(value: string): value is SocialNotificationType {
  return (
    value === "like" ||
    value === "comment" ||
    value === "badge" ||
    value === "moderation"
  );
}

function authorName(displayName: string | null): string {
  return displayName && displayName.trim().length > 0
    ? displayName
    : "Stüdyo üyesi";
}

export class SocialService {
  private readonly db: Db;
  private readonly mediaDir: string;
  private readonly limiter = new RateLimiter();

  constructor(db: Db, mediaDir: string) {
    this.db = db;
    this.mediaDir = mediaDir;
  }

  async onActivity(userId: string): Promise<void> {
    const awarded = await evaluateBadges(this.db, userId);
    for (const badgeKey of awarded) {
      await this.notify(userId, "badge", null, "badge", badgeKey);
    }
  }

  async purgeUser(userId: string): Promise<void> {
    const media = await this.db.query<{ storageKey: string }>(
      `SELECT "storageKey" FROM "PostMedia" WHERE "ownerId" = $1`,
      [userId],
    );
    for (const row of media) {
      await this.removeFile(row.storageKey);
    }
    await this.db.query(
      `DELETE FROM "Notification" WHERE "userId" = $1 OR "actorId" = $1`,
      [userId],
    );
    await this.db.query(`DELETE FROM "BadgeAward" WHERE "userId" = $1`, [
      userId,
    ]);
    await this.db.query(`DELETE FROM "ContentReport" WHERE "reporterId" = $1`, [
      userId,
    ]);
    await this.db.query(
      `DELETE FROM "UserBlock" WHERE "blockerId" = $1 OR "blockedId" = $1`,
      [userId],
    );
    await this.db.query(
      `DELETE FROM "PostLike" WHERE "userId" = $1 OR "postId" IN (SELECT "id" FROM "Post" WHERE "authorId" = $1)`,
      [userId],
    );
    await this.db.query(
      `DELETE FROM "PostComment" WHERE "authorId" = $1 OR "postId" IN (SELECT "id" FROM "Post" WHERE "authorId" = $1)`,
      [userId],
    );
    await this.db.query(`DELETE FROM "Post" WHERE "authorId" = $1`, [userId]);
    await this.db.query(`DELETE FROM "PostMedia" WHERE "ownerId" = $1`, [
      userId,
    ]);
    await this.db.query(`DELETE FROM "SocialPreference" WHERE "userId" = $1`, [
      userId,
    ]);
  }

  async getPreferences(
    actor: Actor,
  ): Promise<
    AuthResult<{ shareConsent: boolean; unreadCount: number; badges: string[] }>
  > {
    const prefs = await this.loadPreferences(actor.id);
    const badges = await this.db.query<{ badgeKey: string }>(
      `SELECT "badgeKey" FROM "BadgeAward" WHERE "userId" = $1 ORDER BY "awardedAt" ASC`,
      [actor.id],
    );
    return {
      ok: true,
      status: 200,
      body: {
        shareConsent: prefs.shareConsent,
        unreadCount: prefs.unreadCount,
        badges: badges
          .map((row) => row.badgeKey)
          .filter(isBadge)
          .map((key) => SOCIAL_BADGE_LABEL[key]),
      },
    };
  }

  async savePreferences(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<{ shareConsent: boolean }>> {
    const parsed = socialPreferenceSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Paylaşım tercihi geçersiz.");
    }
    await this.ensurePreferences(actor.id);
    await this.db.query(
      `UPDATE "SocialPreference"
       SET "shareConsent" = $2, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1`,
      [actor.id, parsed.data.shareConsent],
    );
    logInfo("social_preference_saved", { userId: actor.id });
    return {
      ok: true,
      status: 200,
      body: { shareConsent: parsed.data.shareConsent },
    };
  }

  async uploadMedia(
    actor: Actor,
    bytes: Buffer,
    declaredType: string | undefined,
  ): Promise<AuthResult<{ id: string; mimeType: SocialMediaMime }>> {
    if (!this.limiter.hit(`media:${actor.id}`, MEDIA_LIMIT, MEDIA_WINDOW_MS)) {
      return deny(429, "Çok fazla yükleme. Biraz bekle.");
    }
    if (!mediaSizeOk(bytes.length)) {
      return deny(400, "Görsel boyutu geçersiz.");
    }
    const mime = detectImageMime(bytes);
    if (!mime) {
      return deny(400, "Yalnızca JPEG, PNG veya WebP yüklenebilir.");
    }
    if (declaredType && declaredType !== mime) {
      return deny(400, "Dosya türü içerikle uyuşmuyor.");
    }
    await mkdir(this.mediaDir, { recursive: true });
    const id = randomUUID();
    const storageKey = randomUUID();
    await writeFile(join(this.mediaDir, storageKey), bytes);
    await this.db.query(
      `INSERT INTO "PostMedia" ("id", "ownerId", "storageKey", "mimeType", "byteSize")
       VALUES ($1, $2, $3, $4, $5)`,
      [id, actor.id, storageKey, mime, bytes.length],
    );
    logInfo("social_media_uploaded", { userId: actor.id, mediaId: id });
    return { ok: true, status: 201, body: { id, mimeType: mime } };
  }

  async readMedia(
    actor: Actor,
    mediaId: string,
  ): Promise<AuthResult<SocialMediaFile>> {
    const parsed = socialIdSchema.safeParse(mediaId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const media = await this.findMedia(parsed.data);
    if (!media) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (media.ownerId !== actor.id && actor.role !== "ADMIN") {
      if (!media.postId) {
        return deny(403, "Bu görsele erişemezsin.");
      }
      const post = await this.findPost(media.postId);
      if (!post || !(await this.canViewPost(actor, post))) {
        return deny(403, "Bu görsele erişemezsin.");
      }
    }
    if (!isMime(media.mimeType)) {
      return deny(404, "Kayıt bulunamadı.");
    }
    try {
      const bytes = await readFile(join(this.mediaDir, media.storageKey));
      return {
        ok: true,
        status: 200,
        body: { mimeType: media.mimeType, bytes },
      };
    } catch {
      return deny(404, "Kayıt bulunamadı.");
    }
  }

  async createPost(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<SocialPostRecord>> {
    if (!this.limiter.hit(`post:${actor.id}`, POST_LIMIT, POST_WINDOW_MS)) {
      return deny(429, "Çok fazla paylaşım. Biraz bekle.");
    }
    const parsed = socialPostCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Paylaşım bilgileri geçersiz.");
    }
    if (parsed.data.idempotencyKey) {
      const existing = await this.findPostByIdempotency(
        actor.id,
        parsed.data.idempotencyKey,
      );
      if (existing) {
        return { ok: true, status: 200, body: existing };
      }
    }
    const prefs = await this.loadPreferences(actor.id);
    if (parsed.data.visibility !== "private" && !prefs.shareConsent) {
      return deny(403, "Paylaşım için önce açık rıza ver.");
    }
    if (looksLikeAbuse(parsed.data.body)) {
      return deny(400, "Bu metin paylaşılamaz. İfadeyi sadeleştir.");
    }
    if (parsed.data.kind === "session") {
      const sessionOk = await this.ownsFinishedSession(
        actor.id,
        parsed.data.sessionId ?? "",
      );
      if (!sessionOk) {
        return deny(400, "Yalnızca kendi bitmiş seansını paylaşabilirsin.");
      }
    }
    if (parsed.data.kind === "badge") {
      const owned = await this.ownsBadge(
        actor.id,
        parsed.data.badgeKey ?? "first_session",
      );
      if (!owned) {
        return deny(400, "Bu rozet sende yok.");
      }
    }
    if (parsed.data.mediaId) {
      const media = await this.findMedia(parsed.data.mediaId);
      if (!media || media.ownerId !== actor.id || media.postId) {
        return deny(400, "Görsel kullanılamıyor.");
      }
    }
    const id = randomUUID();
    const status: SocialPostStatus = "visible";
    try {
      await this.db.query(
        `INSERT INTO "Post" (
           "id", "authorId", "kind", "body", "visibility", "status",
           "sessionId", "badgeKey", "mediaId", "idempotencyKey", "updatedAt"
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)`,
        [
          id,
          actor.id,
          parsed.data.kind,
          parsed.data.body,
          parsed.data.visibility,
          status,
          parsed.data.sessionId ?? null,
          parsed.data.badgeKey ?? null,
          parsed.data.mediaId ?? null,
          parsed.data.idempotencyKey ?? null,
        ],
      );
    } catch {
      if (parsed.data.idempotencyKey) {
        const existing = await this.findPostByIdempotency(
          actor.id,
          parsed.data.idempotencyKey,
        );
        if (existing) {
          return { ok: true, status: 200, body: existing };
        }
      }
      return deny(400, "Paylaşım kaydedilemedi.");
    }
    if (parsed.data.mediaId) {
      await this.db.query(
        `UPDATE "PostMedia" SET "postId" = $2 WHERE "id" = $1 AND "ownerId" = $3`,
        [parsed.data.mediaId, id, actor.id],
      );
    }
    await this.onActivity(actor.id);
    logInfo("social_post_created", { userId: actor.id, postId: id });
    const created = await this.loadPostRecord(actor, id);
    if (!created) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 201, body: created };
  }

  async listFeed(
    actor: Actor,
    query: unknown,
  ): Promise<
    AuthResult<{ items: SocialPostRecord[]; nextCursor: string | null }>
  > {
    const parsed = socialFeedQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Akış sorgusu geçersiz.");
    }
    const cursor = parsed.data.cursor
      ? decodeTimeCursor(parsed.data.cursor)
      : null;
    if (parsed.data.cursor && !cursor) {
      return deny(400, "Akış sorgusu geçersiz.");
    }
    const limit = parsed.data.limit;
    const rows = await this.db.query<PostRow>(
      `SELECT p."id", p."authorId", u."displayName", p."kind", p."body", p."visibility",
              p."status", p."sessionId", p."badgeKey", p."mediaId", p."likeCount",
              p."commentCount", p."createdAt", p."updatedAt", p."deletedAt",
              EXISTS(
                SELECT 1 FROM "PostLike" l
                WHERE l."postId" = p."id" AND l."userId" = $1
              ) AS "likedByMe"
       FROM "Post" p
       JOIN "User" u ON u."id" = p."authorId"
       WHERE p."deletedAt" IS NULL
         AND u."deletedAt" IS NULL
         AND (
           p."authorId" = $1
           OR (
             p."status" = 'visible'
             AND NOT EXISTS (
               SELECT 1 FROM "UserBlock" b
               WHERE (b."blockerId" = $1 AND b."blockedId" = p."authorId")
                  OR (b."blockerId" = p."authorId" AND b."blockedId" = $1)
             )
             AND (
               $2 = 'ADMIN'
               OR p."visibility" = 'members'
               OR (
                 p."visibility" = 'coach'
                 AND (
                   $2 = 'COACH' AND EXISTS (
                     SELECT 1 FROM "CoachAssignment" a
                     WHERE a."coachId" = $1 AND a."memberId" = p."authorId"
                   )
                 )
               )
             )
           )
         )
         AND (
           $3::timestamptz IS NULL
           OR (p."createdAt", p."id") < ($3::timestamptz, $4)
         )
       ORDER BY p."createdAt" DESC, p."id" DESC
       LIMIT $5`,
      [
        actor.id,
        actor.role,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit + 1,
      ],
    );
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => this.toPost(actor, row)),
        nextCursor:
          rows.length > limit && last
            ? encodeTimeCursor({
                createdAt: toIso(last.createdAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async getPost(
    actor: Actor,
    postId: string,
  ): Promise<AuthResult<SocialPostRecord>> {
    const parsed = socialIdSchema.safeParse(postId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const post = await this.findPost(parsed.data);
    if (!post || !(await this.canViewPost(actor, post))) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const record = await this.loadPostRecord(actor, post.id);
    if (!record) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: record };
  }

  async updatePost(
    actor: Actor,
    postId: string,
    input: unknown,
  ): Promise<AuthResult<SocialPostRecord>> {
    const parsedId = socialIdSchema.safeParse(postId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = socialPostUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Paylaşım bilgileri geçersiz.");
    }
    const post = await this.findPost(parsedId.data);
    if (!post || post.deletedAt) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (post.authorId !== actor.id && actor.role !== "ADMIN") {
      return deny(403, "Bu paylaşıma yazma yetkin yok.");
    }
    const nextVisibility = parsed.data.visibility ?? post.visibility;
    if (!isVisibility(nextVisibility)) {
      return deny(400, "Paylaşım bilgileri geçersiz.");
    }
    if (nextVisibility !== "private") {
      const prefs = await this.loadPreferences(post.authorId);
      if (!prefs.shareConsent) {
        return deny(403, "Paylaşım için önce açık rıza ver.");
      }
    }
    const nextBody = parsed.data.body ?? post.body;
    if (looksLikeAbuse(nextBody)) {
      return deny(400, "Bu metin paylaşılamaz. İfadeyi sadeleştir.");
    }
    await this.db.query(
      `UPDATE "Post"
       SET "body" = $2, "visibility" = $3, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [post.id, nextBody, nextVisibility],
    );
    if (nextVisibility !== "private") {
      await this.onActivity(post.authorId);
    }
    const updated = await this.loadPostRecord(actor, post.id);
    if (!updated) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: updated };
  }

  async deletePost(
    actor: Actor,
    postId: string,
  ): Promise<AuthResult<{ message: string }>> {
    const parsed = socialIdSchema.safeParse(postId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const post = await this.findPost(parsed.data);
    if (!post || post.deletedAt) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (post.authorId !== actor.id && actor.role !== "ADMIN") {
      return deny(403, "Bu paylaşıma yazma yetkin yok.");
    }
    await this.db.query(
      `UPDATE "Post"
       SET "deletedAt" = CURRENT_TIMESTAMP, "status" = 'removed', "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [post.id],
    );
    logInfo("social_post_deleted", { userId: actor.id, postId: post.id });
    return { ok: true, status: 200, body: { message: "Paylaşım silindi." } };
  }

  async likePost(
    actor: Actor,
    postId: string,
  ): Promise<AuthResult<{ liked: boolean; likeCount: number }>> {
    if (!this.limiter.hit(`like:${actor.id}`, LIKE_LIMIT, LIKE_WINDOW_MS)) {
      return deny(429, "Çok fazla beğeni. Biraz bekle.");
    }
    const post = await this.requireVisiblePost(actor, postId);
    if (!post.ok) {
      return post;
    }
    const inserted = await this.db.query<{ postId: string }>(
      `INSERT INTO "PostLike" ("postId", "userId")
       VALUES ($1, $2)
       ON CONFLICT ("postId", "userId") DO NOTHING
       RETURNING "postId"`,
      [post.body.id, actor.id],
    );
    if (inserted.length > 0) {
      await this.db.query(
        `UPDATE "Post" SET "likeCount" = "likeCount" + 1 WHERE "id" = $1`,
        [post.body.id],
      );
      if (post.body.authorId !== actor.id) {
        await this.notify(
          post.body.authorId,
          "like",
          actor.id,
          "post",
          post.body.id,
        );
      }
    }
    const count = await this.likeCount(post.body.id);
    return { ok: true, status: 200, body: { liked: true, likeCount: count } };
  }

  async unlikePost(
    actor: Actor,
    postId: string,
  ): Promise<AuthResult<{ liked: boolean; likeCount: number }>> {
    const post = await this.requireVisiblePost(actor, postId);
    if (!post.ok) {
      return post;
    }
    const deleted = await this.db.query<{ postId: string }>(
      `DELETE FROM "PostLike" WHERE "postId" = $1 AND "userId" = $2 RETURNING "postId"`,
      [post.body.id, actor.id],
    );
    if (deleted.length > 0) {
      await this.db.query(
        `UPDATE "Post" SET "likeCount" = GREATEST("likeCount" - 1, 0) WHERE "id" = $1`,
        [post.body.id],
      );
    }
    const count = await this.likeCount(post.body.id);
    return { ok: true, status: 200, body: { liked: false, likeCount: count } };
  }

  async createComment(
    actor: Actor,
    postId: string,
    input: unknown,
  ): Promise<AuthResult<SocialCommentRecord>> {
    if (
      !this.limiter.hit(`comment:${actor.id}`, COMMENT_LIMIT, COMMENT_WINDOW_MS)
    ) {
      return deny(429, "Çok fazla yorum. Biraz bekle.");
    }
    const parsed = socialCommentCreateSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Yorum geçersiz.");
    }
    const post = await this.requireVisiblePost(actor, postId);
    if (!post.ok) {
      return post;
    }
    if (parsed.data.idempotencyKey) {
      const existing = await this.findCommentByIdempotency(
        actor.id,
        parsed.data.idempotencyKey,
      );
      if (existing) {
        return { ok: true, status: 200, body: existing };
      }
    }
    if (looksLikeAbuse(parsed.data.body)) {
      return deny(400, "Bu yorum paylaşılamaz. İfadeyi sadeleştir.");
    }
    const id = randomUUID();
    try {
      await this.db.query(
        `INSERT INTO "PostComment" ("id", "postId", "authorId", "body", "idempotencyKey", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
        [
          id,
          post.body.id,
          actor.id,
          parsed.data.body,
          parsed.data.idempotencyKey ?? null,
        ],
      );
    } catch {
      if (parsed.data.idempotencyKey) {
        const existing = await this.findCommentByIdempotency(
          actor.id,
          parsed.data.idempotencyKey,
        );
        if (existing) {
          return { ok: true, status: 200, body: existing };
        }
      }
      return deny(400, "Yorum kaydedilemedi.");
    }
    await this.db.query(
      `UPDATE "Post" SET "commentCount" = "commentCount" + 1 WHERE "id" = $1`,
      [post.body.id],
    );
    if (post.body.authorId !== actor.id) {
      await this.notify(
        post.body.authorId,
        "comment",
        actor.id,
        "post",
        post.body.id,
      );
    }
    const created = await this.loadComment(actor, id);
    if (!created) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 201, body: created };
  }

  async listComments(
    actor: Actor,
    postId: string,
    query: unknown,
  ): Promise<
    AuthResult<{ items: SocialCommentRecord[]; nextCursor: string | null }>
  > {
    const post = await this.requireVisiblePost(actor, postId);
    if (!post.ok) {
      return post;
    }
    const parsed = socialCommentListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Yorum sorgusu geçersiz.");
    }
    const cursor = parsed.data.cursor
      ? decodeTimeCursor(parsed.data.cursor)
      : null;
    if (parsed.data.cursor && !cursor) {
      return deny(400, "Yorum sorgusu geçersiz.");
    }
    const rows = await this.db.query<CommentRow>(
      `SELECT c."id", c."postId", c."authorId", u."displayName", c."body", c."status",
              c."createdAt", c."deletedAt"
       FROM "PostComment" c
       JOIN "User" u ON u."id" = c."authorId"
       WHERE c."postId" = $1
         AND c."deletedAt" IS NULL
         AND c."status" = 'visible'
         AND u."deletedAt" IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM "UserBlock" b
           WHERE (b."blockerId" = $2 AND b."blockedId" = c."authorId")
              OR (b."blockerId" = c."authorId" AND b."blockedId" = $2)
         )
         AND (
           $3::timestamptz IS NULL
           OR (c."createdAt", c."id") > ($3::timestamptz, $4)
         )
       ORDER BY c."createdAt" ASC, c."id" ASC
       LIMIT $5`,
      [
        post.body.id,
        actor.id,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        parsed.data.limit + 1,
      ],
    );
    const page = rows.slice(0, parsed.data.limit);
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => this.toComment(actor, row)),
        nextCursor:
          rows.length > parsed.data.limit && last
            ? encodeTimeCursor({
                createdAt: toIso(last.createdAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async deleteComment(
    actor: Actor,
    commentId: string,
  ): Promise<AuthResult<{ message: string }>> {
    const parsed = socialIdSchema.safeParse(commentId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const rows = await this.db.query<CommentRow>(
      `SELECT c."id", c."postId", c."authorId", u."displayName", c."body", c."status",
              c."createdAt", c."deletedAt"
       FROM "PostComment" c
       JOIN "User" u ON u."id" = c."authorId"
       WHERE c."id" = $1
       LIMIT 1`,
      [parsed.data],
    );
    const comment = rows[0];
    if (!comment || comment.deletedAt) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const post = await this.findPost(comment.postId);
    if (
      comment.authorId !== actor.id &&
      actor.role !== "ADMIN" &&
      post?.authorId !== actor.id
    ) {
      return deny(403, "Bu yoruma yazma yetkin yok.");
    }
    await this.db.query(
      `UPDATE "PostComment"
       SET "deletedAt" = CURRENT_TIMESTAMP, "status" = 'removed', "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [comment.id],
    );
    await this.db.query(
      `UPDATE "Post" SET "commentCount" = GREATEST("commentCount" - 1, 0) WHERE "id" = $1`,
      [comment.postId],
    );
    return { ok: true, status: 200, body: { message: "Yorum silindi." } };
  }

  async report(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<{ id: string; status: string }>> {
    if (
      !this.limiter.hit(`report:${actor.id}`, REPORT_LIMIT, REPORT_WINDOW_MS)
    ) {
      return deny(429, "Çok fazla rapor. Biraz bekle.");
    }
    const parsed = socialReportSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Rapor bilgileri geçersiz.");
    }
    if (parsed.data.targetType === "post") {
      const post = await this.findPost(parsed.data.targetId);
      if (!post || !(await this.canViewPost(actor, post))) {
        return deny(404, "Kayıt bulunamadı.");
      }
      if (post.authorId === actor.id) {
        return deny(400, "Kendi paylaşımını raporlayamazsın.");
      }
    } else {
      const comments = await this.db.query<{
        id: string;
        authorId: string;
        postId: string;
      }>(
        `SELECT "id", "authorId", "postId" FROM "PostComment"
         WHERE "id" = $1 AND "deletedAt" IS NULL LIMIT 1`,
        [parsed.data.targetId],
      );
      const comment = comments[0];
      if (!comment) {
        return deny(404, "Kayıt bulunamadı.");
      }
      if (comment.authorId === actor.id) {
        return deny(400, "Kendi yorumunu raporlayamazsın.");
      }
      const post = await this.findPost(comment.postId);
      if (!post || !(await this.canViewPost(actor, post))) {
        return deny(404, "Kayıt bulunamadı.");
      }
    }
    const existing = await this.db.query<{ id: string; status: string }>(
      `SELECT "id", "status" FROM "ContentReport"
       WHERE "reporterId" = $1 AND "targetType" = $2 AND "targetId" = $3
       LIMIT 1`,
      [actor.id, parsed.data.targetType, parsed.data.targetId],
    );
    if (existing[0]) {
      return {
        ok: true,
        status: 200,
        body: { id: existing[0].id, status: existing[0].status },
      };
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO "ContentReport" (
         "id", "reporterId", "targetType", "targetId", "reason", "details", "status"
       ) VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
      [
        id,
        actor.id,
        parsed.data.targetType,
        parsed.data.targetId,
        parsed.data.reason,
        parsed.data.details ?? null,
      ],
    );
    const pending = await this.db.query<{ count: unknown }>(
      `SELECT COUNT(*)::int AS count FROM "ContentReport"
       WHERE "targetType" = $1 AND "targetId" = $2 AND "status" = 'pending'`,
      [parsed.data.targetType, parsed.data.targetId],
    );
    if (asNumber(pending[0]?.count ?? 0) >= SOCIAL_AUTO_HIDE_REPORTS) {
      await this.hideTarget(parsed.data.targetType, parsed.data.targetId);
    }
    logInfo("social_report_created", { userId: actor.id, reportId: id });
    return { ok: true, status: 201, body: { id, status: "pending" } };
  }

  async blockUser(
    actor: Actor,
    input: unknown,
  ): Promise<AuthResult<{ blocked: boolean }>> {
    const parsed = socialBlockSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Engel bilgisi geçersiz.");
    }
    if (parsed.data.userId === actor.id) {
      return deny(400, "Kendini engelleyemezsin.");
    }
    const users = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "User" WHERE "id" = $1 AND "deletedAt" IS NULL LIMIT 1`,
      [parsed.data.userId],
    );
    if (!users[0]) {
      return deny(404, "Kayıt bulunamadı.");
    }
    await this.db.query(
      `INSERT INTO "UserBlock" ("blockerId", "blockedId")
       VALUES ($1, $2)
       ON CONFLICT ("blockerId", "blockedId") DO NOTHING`,
      [actor.id, parsed.data.userId],
    );
    return { ok: true, status: 200, body: { blocked: true } };
  }

  async unblockUser(
    actor: Actor,
    userId: string,
  ): Promise<AuthResult<{ blocked: boolean }>> {
    const parsed = socialIdSchema.safeParse(userId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    await this.db.query(
      `DELETE FROM "UserBlock" WHERE "blockerId" = $1 AND "blockedId" = $2`,
      [actor.id, parsed.data],
    );
    return { ok: true, status: 200, body: { blocked: false } };
  }

  async listNotifications(
    actor: Actor,
    query: unknown,
  ): Promise<
    AuthResult<{
      items: SocialNotificationRecord[];
      nextCursor: string | null;
      unreadCount: number;
    }>
  > {
    const parsed = socialNotificationQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Bildirim sorgusu geçersiz.");
    }
    const cursor = parsed.data.cursor
      ? decodeTimeCursor(parsed.data.cursor)
      : null;
    if (parsed.data.cursor && !cursor) {
      return deny(400, "Bildirim sorgusu geçersiz.");
    }
    const prefs = await this.loadPreferences(actor.id);
    const rows = await this.db.query<{
      id: string;
      type: string;
      actorId: string | null;
      entityType: string;
      entityId: string;
      readAt: Date | string | null;
      createdAt: Date | string;
    }>(
      `SELECT "id", "type", "actorId", "entityType", "entityId", "readAt", "createdAt"
       FROM "Notification"
       WHERE "userId" = $1
         AND (
           $2::timestamptz IS NULL
           OR ("createdAt", "id") < ($2::timestamptz, $3)
         )
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT $4`,
      [
        actor.id,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        parsed.data.limit + 1,
      ],
    );
    const page = rows.slice(0, parsed.data.limit);
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        unreadCount: prefs.unreadCount,
        items: page
          .filter((row) => isNotifyType(row.type))
          .map((row) => ({
            id: row.id,
            type: row.type as SocialNotificationType,
            actorId: row.actorId,
            entityType: row.entityType,
            entityId: row.entityId,
            readAt: row.readAt ? toIso(row.readAt) : null,
            createdAt: toIso(row.createdAt),
          })),
        nextCursor:
          rows.length > parsed.data.limit && last
            ? encodeTimeCursor({
                createdAt: toIso(last.createdAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async markNotificationsRead(
    actor: Actor,
  ): Promise<AuthResult<{ unreadCount: number }>> {
    await this.ensurePreferences(actor.id);
    await this.db.query(
      `UPDATE "Notification" SET "readAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1 AND "readAt" IS NULL`,
      [actor.id],
    );
    await this.db.query(
      `UPDATE "SocialPreference"
       SET "unreadCount" = 0, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1`,
      [actor.id],
    );
    return { ok: true, status: 200, body: { unreadCount: 0 } };
  }

  async listModeration(
    actor: Actor,
    query: unknown,
  ): Promise<
    AuthResult<{
      items: Array<{
        id: string;
        targetType: string;
        targetId: string;
        reason: string;
        details: string | null;
        status: string;
        createdAt: string;
      }>;
      nextCursor: string | null;
    }>
  > {
    if (actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    const parsed = socialModerationQuerySchema.safeParse(query);
    if (!parsed.success) {
      return deny(400, "Moderasyon sorgusu geçersiz.");
    }
    const cursor = parsed.data.cursor
      ? decodeTimeCursor(parsed.data.cursor)
      : null;
    if (parsed.data.cursor && !cursor) {
      return deny(400, "Moderasyon sorgusu geçersiz.");
    }
    const rows = await this.db.query<{
      id: string;
      targetType: string;
      targetId: string;
      reason: string;
      details: string | null;
      status: string;
      createdAt: Date | string;
    }>(
      `SELECT "id", "targetType", "targetId", "reason", "details", "status", "createdAt"
       FROM "ContentReport"
       WHERE "status" = $1
         AND (
           $2::timestamptz IS NULL
           OR ("createdAt", "id") < ($2::timestamptz, $3)
         )
       ORDER BY "createdAt" DESC, "id" DESC
       LIMIT $4`,
      [
        parsed.data.status,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        parsed.data.limit + 1,
      ],
    );
    const page = rows.slice(0, parsed.data.limit);
    const last = page.at(-1);
    return {
      ok: true,
      status: 200,
      body: {
        items: page.map((row) => ({
          id: row.id,
          targetType: row.targetType,
          targetId: row.targetId,
          reason: row.reason,
          details: row.details,
          status: row.status,
          createdAt: toIso(row.createdAt),
        })),
        nextCursor:
          rows.length > parsed.data.limit && last
            ? encodeTimeCursor({
                createdAt: toIso(last.createdAt),
                id: last.id,
              })
            : null,
      },
    };
  }

  async resolveReport(
    actor: Actor,
    reportId: string,
    input: unknown,
  ): Promise<AuthResult<{ status: string }>> {
    if (actor.role !== "ADMIN") {
      return deny(403, "Bu işlem için yetkin yok.");
    }
    const parsedId = socialIdSchema.safeParse(reportId);
    if (!parsedId.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const parsed = socialModerationActionSchema.safeParse(input);
    if (!parsed.success) {
      return deny(400, "Moderasyon işlemi geçersiz.");
    }
    const reports = await this.db.query<{
      id: string;
      reporterId: string;
      targetType: string;
      targetId: string;
      status: string;
    }>(
      `SELECT "id", "reporterId", "targetType", "targetId", "status"
       FROM "ContentReport" WHERE "id" = $1 LIMIT 1`,
      [parsedId.data],
    );
    const report = reports[0];
    if (!report) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (report.status !== "pending") {
      return { ok: true, status: 200, body: { status: report.status } };
    }
    if (parsed.data.action === "hide") {
      await this.hideTarget(report.targetType, report.targetId);
    }
    if (parsed.data.action === "remove") {
      await this.removeTarget(report.targetType, report.targetId);
    }
    const nextStatus =
      parsed.data.action === "dismiss" ? "dismissed" : "actioned";
    await this.db.query(
      `UPDATE "ContentReport"
       SET "status" = $2, "resolvedAt" = CURRENT_TIMESTAMP, "resolverId" = $3
       WHERE "id" = $1`,
      [report.id, nextStatus, actor.id],
    );
    await this.notify(
      report.reporterId,
      "moderation",
      actor.id,
      report.targetType,
      report.targetId,
    );
    await this.writeAudit(
      actor.id,
      "social.moderate",
      "ContentReport",
      report.id,
    );
    logInfo("social_moderated", { reportId: report.id });
    return { ok: true, status: 200, body: { status: nextStatus } };
  }

  private async requireVisiblePost(
    actor: Actor,
    postId: string,
  ): Promise<AuthResult<PostRow>> {
    const parsed = socialIdSchema.safeParse(postId);
    if (!parsed.success) {
      return deny(404, "Kayıt bulunamadı.");
    }
    const post = await this.findPost(parsed.data);
    if (!post || !(await this.canViewPost(actor, post))) {
      return deny(404, "Kayıt bulunamadı.");
    }
    if (post.status !== "visible" && post.authorId !== actor.id) {
      return deny(404, "Kayıt bulunamadı.");
    }
    return { ok: true, status: 200, body: post };
  }

  private async canViewPost(actor: Actor, post: PostRow): Promise<boolean> {
    if (post.deletedAt || post.status === "removed") {
      return actor.role === "ADMIN" || post.authorId === actor.id;
    }
    if (actor.role === "ADMIN" || post.authorId === actor.id) {
      return true;
    }
    if (post.status !== "visible") {
      return false;
    }
    if (await this.isBlocked(actor.id, post.authorId)) {
      return false;
    }
    if (post.visibility === "private") {
      return false;
    }
    if (post.visibility === "members") {
      return true;
    }
    if (post.visibility === "coach") {
      return canAccessMember(this.db, actor, post.authorId);
    }
    return false;
  }

  private async isBlocked(a: string, b: string): Promise<boolean> {
    const rows = await this.db.query<{ blockerId: string }>(
      `SELECT "blockerId" FROM "UserBlock"
       WHERE ("blockerId" = $1 AND "blockedId" = $2)
          OR ("blockerId" = $2 AND "blockedId" = $1)
       LIMIT 1`,
      [a, b],
    );
    return rows.length > 0;
  }

  private async findPost(id: string): Promise<PostRow | null> {
    const rows = await this.db.query<PostRow>(
      `SELECT p."id", p."authorId", u."displayName", p."kind", p."body", p."visibility",
              p."status", p."sessionId", p."badgeKey", p."mediaId", p."likeCount",
              p."commentCount", p."createdAt", p."updatedAt", p."deletedAt",
              false AS "likedByMe"
       FROM "Post" p
       JOIN "User" u ON u."id" = p."authorId"
       WHERE p."id" = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async loadPostRecord(
    actor: Actor,
    id: string,
  ): Promise<SocialPostRecord | null> {
    const rows = await this.db.query<PostRow>(
      `SELECT p."id", p."authorId", u."displayName", p."kind", p."body", p."visibility",
              p."status", p."sessionId", p."badgeKey", p."mediaId", p."likeCount",
              p."commentCount", p."createdAt", p."updatedAt", p."deletedAt",
              EXISTS(
                SELECT 1 FROM "PostLike" l
                WHERE l."postId" = p."id" AND l."userId" = $2
              ) AS "likedByMe"
       FROM "Post" p
       JOIN "User" u ON u."id" = p."authorId"
       WHERE p."id" = $1
       LIMIT 1`,
      [id, actor.id],
    );
    const row = rows[0];
    return row ? this.toPost(actor, row) : null;
  }

  private toPost(actor: Actor, row: PostRow): SocialPostRecord {
    return {
      id: row.id,
      authorId: row.authorId,
      authorName: authorName(row.displayName),
      kind: isKind(row.kind) ? row.kind : "note",
      body: row.body,
      visibility: isVisibility(row.visibility) ? row.visibility : "private",
      status: isStatus(row.status) ? row.status : "visible",
      sessionId: row.sessionId,
      badgeKey: row.badgeKey && isBadge(row.badgeKey) ? row.badgeKey : null,
      mediaId: row.mediaId,
      likeCount: asNumber(row.likeCount),
      commentCount: asNumber(row.commentCount),
      likedByMe: asBool(row.likedByMe),
      mine: row.authorId === actor.id,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  private toComment(actor: Actor, row: CommentRow): SocialCommentRecord {
    return {
      id: row.id,
      postId: row.postId,
      authorId: row.authorId,
      authorName: authorName(row.displayName),
      body: row.body,
      mine: row.authorId === actor.id,
      createdAt: toIso(row.createdAt),
    };
  }

  private async findMedia(id: string): Promise<MediaRow | null> {
    const rows = await this.db.query<MediaRow>(
      `SELECT "id", "ownerId", "postId", "storageKey", "mimeType", "byteSize"
       FROM "PostMedia" WHERE "id" = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private async findPostByIdempotency(
    authorId: string,
    key: string,
  ): Promise<SocialPostRecord | null> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "Post"
       WHERE "authorId" = $1 AND "idempotencyKey" = $2 AND "deletedAt" IS NULL
       LIMIT 1`,
      [authorId, key],
    );
    if (!rows[0]) {
      return null;
    }
    return this.loadPostRecord(
      { id: authorId, role: "MEMBER", sessionId: "idem" },
      rows[0].id,
    );
  }

  private async findCommentByIdempotency(
    authorId: string,
    key: string,
  ): Promise<SocialCommentRecord | null> {
    const rows = await this.db.query<CommentRow>(
      `SELECT c."id", c."postId", c."authorId", u."displayName", c."body", c."status",
              c."createdAt", c."deletedAt"
       FROM "PostComment" c
       JOIN "User" u ON u."id" = c."authorId"
       WHERE c."authorId" = $1 AND c."idempotencyKey" = $2 AND c."deletedAt" IS NULL
       LIMIT 1`,
      [authorId, key],
    );
    const row = rows[0];
    return row
      ? this.toComment({ id: authorId, role: "MEMBER", sessionId: "idem" }, row)
      : null;
  }

  private async loadComment(
    actor: Actor,
    id: string,
  ): Promise<SocialCommentRecord | null> {
    const rows = await this.db.query<CommentRow>(
      `SELECT c."id", c."postId", c."authorId", u."displayName", c."body", c."status",
              c."createdAt", c."deletedAt"
       FROM "PostComment" c
       JOIN "User" u ON u."id" = c."authorId"
       WHERE c."id" = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ? this.toComment(actor, rows[0]) : null;
  }

  private async ownsFinishedSession(
    memberId: string,
    sessionId: string,
  ): Promise<boolean> {
    const parsed = socialIdSchema.safeParse(sessionId);
    if (!parsed.success) {
      return false;
    }
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "WorkoutSession"
       WHERE "id" = $1 AND "memberId" = $2 AND "finishedAt" IS NOT NULL
       LIMIT 1`,
      [parsed.data, memberId],
    );
    return rows.length > 0;
  }

  private async ownsBadge(
    userId: string,
    badgeKey: SocialBadgeKey,
  ): Promise<boolean> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "BadgeAward" WHERE "userId" = $1 AND "badgeKey" = $2 LIMIT 1`,
      [userId, badgeKey],
    );
    return rows.length > 0;
  }

  private async likeCount(postId: string): Promise<number> {
    const rows = await this.db.query<{ likeCount: unknown }>(
      `SELECT "likeCount" FROM "Post" WHERE "id" = $1 LIMIT 1`,
      [postId],
    );
    return asNumber(rows[0]?.likeCount ?? 0);
  }

  private async hideTarget(
    targetType: string,
    targetId: string,
  ): Promise<void> {
    if (targetType === "post") {
      await this.db.query(
        `UPDATE "Post" SET "status" = 'hidden', "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $1 AND "deletedAt" IS NULL`,
        [targetId],
      );
      return;
    }
    await this.db.query(
      `UPDATE "PostComment" SET "status" = 'hidden', "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [targetId],
    );
  }

  private async removeTarget(
    targetType: string,
    targetId: string,
  ): Promise<void> {
    if (targetType === "post") {
      await this.db.query(
        `UPDATE "Post"
         SET "status" = 'removed', "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $1`,
        [targetId],
      );
      return;
    }
    await this.db.query(
      `UPDATE "PostComment"
       SET "status" = 'removed', "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $1`,
      [targetId],
    );
  }

  private async notify(
    userId: string,
    type: SocialNotificationType,
    actorId: string | null,
    entityType: string,
    entityId: string,
  ): Promise<void> {
    await this.ensurePreferences(userId);
    await this.db.query(
      `INSERT INTO "Notification" ("id", "userId", "type", "actorId", "entityType", "entityId")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), userId, type, actorId, entityType, entityId],
    );
    await this.db.query(
      `UPDATE "SocialPreference"
       SET "unreadCount" = "unreadCount" + 1, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1`,
      [userId],
    );
  }

  private async ensurePreferences(userId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO "SocialPreference" ("userId", "shareConsent", "unreadCount", "updatedAt")
       VALUES ($1, false, 0, CURRENT_TIMESTAMP)
       ON CONFLICT ("userId") DO NOTHING`,
      [userId],
    );
  }

  private async loadPreferences(
    userId: string,
  ): Promise<{ shareConsent: boolean; unreadCount: number }> {
    await this.ensurePreferences(userId);
    const rows = await this.db.query<{
      shareConsent: unknown;
      unreadCount: unknown;
    }>(
      `SELECT "shareConsent", "unreadCount" FROM "SocialPreference" WHERE "userId" = $1 LIMIT 1`,
      [userId],
    );
    return {
      shareConsent: asBool(rows[0]?.shareConsent),
      unreadCount: asNumber(rows[0]?.unreadCount ?? 0),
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

  private async removeFile(storageKey: string): Promise<void> {
    try {
      await unlink(join(this.mediaDir, storageKey));
    } catch {
      // dosya yoksa hesap kapatma yine de sürer
    }
  }
}

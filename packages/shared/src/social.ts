import { z } from "zod";
import { idSchema } from "./id.ts";

export const socialIdSchema = idSchema;
export const socialUserIdSchema = idSchema;

export const socialVisibilities = ["private", "coach", "members"] as const;
export const socialPostKinds = ["note", "session", "badge"] as const;
export const socialPostStatuses = ["visible", "hidden", "removed"] as const;
export const socialReportReasons = [
  "spam",
  "abuse",
  "privacy",
  "other",
] as const;
export const socialReportTargets = ["post", "comment"] as const;
export const socialReportStatuses = [
  "pending",
  "dismissed",
  "actioned",
] as const;
export const socialBadgeKeys = [
  "first_session",
  "streak_3",
  "streak_7",
  "first_nutrition",
  "first_share",
] as const;
export const socialNotificationTypes = [
  "like",
  "comment",
  "badge",
  "moderation",
] as const;
export const socialModerationActions = ["dismiss", "hide", "remove"] as const;
export const socialMediaMimes = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type SocialVisibility = (typeof socialVisibilities)[number];
export type SocialPostKind = (typeof socialPostKinds)[number];
export type SocialPostStatus = (typeof socialPostStatuses)[number];
export type SocialReportReason = (typeof socialReportReasons)[number];
export type SocialReportTarget = (typeof socialReportTargets)[number];
export type SocialReportStatus = (typeof socialReportStatuses)[number];
export type SocialBadgeKey = (typeof socialBadgeKeys)[number];
export type SocialNotificationType = (typeof socialNotificationTypes)[number];
export type SocialModerationAction = (typeof socialModerationActions)[number];
export type SocialMediaMime = (typeof socialMediaMimes)[number];

export const SOCIAL_MEDIA_MAX_BYTES = 1_572_864;
export const SOCIAL_FEED_DEFAULT_LIMIT = 20;
export const SOCIAL_LIST_MAX_LIMIT = 50;
export const SOCIAL_AUTO_HIDE_REPORTS = 3;

export const SOCIAL_VISIBILITY_LABEL: Record<SocialVisibility, string> = {
  private: "Yalnızca ben",
  coach: "Antrenörüm",
  members: "Stüdyo üyeleri",
};

export const SOCIAL_BADGE_LABEL: Record<SocialBadgeKey, string> = {
  first_session: "İlk seans",
  streak_3: "3 gün seri",
  streak_7: "7 gün seri",
  first_nutrition: "İlk beslenme kaydı",
  first_share: "İlk paylaşım",
};

export const SOCIAL_KIND_LABEL: Record<SocialPostKind, string> = {
  note: "Not",
  session: "Seans özeti",
  badge: "Rozet",
};

const cursorSchema = z.string().trim().min(8).max(200);
const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(SOCIAL_LIST_MAX_LIMIT)
  .default(SOCIAL_FEED_DEFAULT_LIMIT);

const bodySchema = z.string().trim().min(1).max(500);
const commentBodySchema = z.string().trim().min(1).max(280);

export const socialPreferenceSchema = z.object({
  shareConsent: z.boolean(),
});

export const socialPostCreateSchema = z
  .object({
    kind: z.enum(socialPostKinds).default("note"),
    body: bodySchema,
    visibility: z.enum(socialVisibilities).default("private"),
    consent: z.boolean().optional(),
    sessionId: socialIdSchema.optional(),
    badgeKey: z.enum(socialBadgeKeys).optional(),
    mediaId: socialIdSchema.optional(),
    idempotencyKey: z.uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "session" && !value.sessionId) {
      ctx.addIssue({
        code: "custom",
        message: "Seans paylaşımı için seans gerekli.",
        path: ["sessionId"],
      });
    }
    if (value.kind === "badge" && !value.badgeKey) {
      ctx.addIssue({
        code: "custom",
        message: "Rozet paylaşımı için rozet gerekli.",
        path: ["badgeKey"],
      });
    }
    if (value.visibility !== "private" && value.consent !== true) {
      ctx.addIssue({
        code: "custom",
        message: "Paylaşım için açık rıza gerekli.",
        path: ["consent"],
      });
    }
  });

export const socialPostUpdateSchema = z
  .object({
    body: bodySchema.optional(),
    visibility: z.enum(socialVisibilities).optional(),
    consent: z.boolean().optional(),
  })
  .refine(
    (value) => value.body !== undefined || value.visibility !== undefined,
    {
      message: "Güncellenecek alan yok.",
    },
  )
  .superRefine((value, ctx) => {
    if (
      value.visibility !== undefined &&
      value.visibility !== "private" &&
      value.consent !== true
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Paylaşım için açık rıza gerekli.",
        path: ["consent"],
      });
    }
  });

export const socialFeedQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: limitSchema,
});

export const socialCommentCreateSchema = z.object({
  body: commentBodySchema,
  idempotencyKey: z.uuid().optional(),
});

export const socialCommentListQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: limitSchema,
});

export const socialReportSchema = z.object({
  targetType: z.enum(socialReportTargets),
  targetId: socialIdSchema,
  reason: z.enum(socialReportReasons),
  details: z.string().trim().max(200).optional(),
});

export const socialBlockSchema = z.object({
  userId: socialUserIdSchema,
});

export const socialNotificationQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: limitSchema,
});

export const socialModerationQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: limitSchema,
  status: z.enum(socialReportStatuses).default("pending"),
});

export const socialModerationActionSchema = z.object({
  action: z.enum(socialModerationActions),
});

export type SocialPreferenceInput = z.infer<typeof socialPreferenceSchema>;
export type SocialPostCreateInput = z.infer<typeof socialPostCreateSchema>;
export type SocialPostUpdateInput = z.infer<typeof socialPostUpdateSchema>;
export type SocialFeedQuery = z.infer<typeof socialFeedQuerySchema>;
export type SocialCommentCreateInput = z.infer<
  typeof socialCommentCreateSchema
>;
export type SocialCommentListQuery = z.infer<
  typeof socialCommentListQuerySchema
>;
export type SocialReportInput = z.infer<typeof socialReportSchema>;
export type SocialBlockInput = z.infer<typeof socialBlockSchema>;
export type SocialNotificationQuery = z.infer<
  typeof socialNotificationQuerySchema
>;
export type SocialModerationQuery = z.infer<typeof socialModerationQuerySchema>;
export type SocialModerationActionInput = z.infer<
  typeof socialModerationActionSchema
>;

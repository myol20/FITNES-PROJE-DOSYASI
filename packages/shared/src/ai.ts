import { z } from "zod";
import { idSchema } from "./id.ts";

export const aiMemberIdSchema = idSchema;

export const AI_DISCLAIMER =
  "Bu yanıt tıbbi, hukuki veya finansal tavsiye değildir. Sağlık kararları için bir uzmana danış.";

export const AI_FALLBACK_REPLY =
  "Koç şu an yanıt veremiyor. Planına Bugün sayfasından, önerilere Analiz sayfasından bakabilirsin.";

export const AI_RESTRICTED_REPLY =
  "Bu konuda yardımcı olamam. Sağlık, hukuk veya acil durumlar için bir uzmana başvur.";

export const AI_INJECTION_REPLY =
  "Bu isteği işleyemem. Antrenman, plan veya kayıtların hakkında soru sorabilirsin.";

export const AI_MESSAGE_MAX = 500;
export const AI_REPLY_MAX = 1200;
export const AI_HISTORY_DEFAULT_LIMIT = 20;
export const AI_HISTORY_MAX_LIMIT = 20;
export const AI_DAILY_QUOTA_DEFAULT = 20;
export const AI_RATE_LIMIT = 6;
export const AI_RATE_WINDOW_MS = 60_000;
export const AI_TIMEOUT_MS_DEFAULT = 8_000;
export const AI_MAX_OUTPUT_TOKENS_DEFAULT = 400;
export const AI_CACHE_TTL_MS = 60_000;

export const aiTopics = [
  "training",
  "nutrition",
  "recovery",
  "restricted",
  "other",
] as const;

export const aiActionHrefs = [
  "/bugun",
  "/plan",
  "/analiz",
  "/beslenme",
  "/olcumler",
] as const;

export const aiProviders = ["mock", "openai"] as const;

export const aiCoachRequestSchema = z.object({
  message: z.string().trim().min(1).max(AI_MESSAGE_MAX),
  memberId: aiMemberIdSchema.optional(),
  stream: z.boolean().optional(),
});

export const aiHistoryQuerySchema = z.object({
  memberId: aiMemberIdSchema.optional(),
  cursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(AI_HISTORY_MAX_LIMIT).optional(),
});

export const aiSuggestedActionSchema = z.object({
  label: z.string().trim().min(1).max(40),
  href: z.enum(aiActionHrefs),
});

export const aiModelOutputSchema = z.object({
  reply: z.string().trim().min(1).max(AI_REPLY_MAX),
  topic: z.enum(aiTopics),
  disclaimer: z.string().trim().min(1).max(240).optional(),
  suggestedActions: z.array(aiSuggestedActionSchema).max(3).optional(),
});

export type AiTopic = (typeof aiTopics)[number];
export type AiActionHref = (typeof aiActionHrefs)[number];
export type AiProviderName = (typeof aiProviders)[number];
export type AiCoachRequest = z.infer<typeof aiCoachRequestSchema>;
export type AiHistoryQuery = z.infer<typeof aiHistoryQuerySchema>;
export type AiSuggestedAction = z.infer<typeof aiSuggestedActionSchema>;
export type AiModelOutput = z.infer<typeof aiModelOutputSchema>;

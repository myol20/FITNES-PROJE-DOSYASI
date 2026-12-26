import { z } from "zod";
import { idSchema } from "./id.ts";
import { equipmentTypes } from "./workout.ts";

export const insightMemberIdSchema = idSchema;

export const insightKeys = [
  "weight-trend",
  "waist-trend",
  "session-frequency",
  "rec-continue-session",
  "rec-start-today",
  "rec-need-plan",
  "rec-add-measurement",
  "rec-complete-week",
  "rec-rest-cap",
  "rec-equipment-conflict",
  "rec-muscle-balance",
] as const;

export const insightFeedbackDecisions = ["accepted", "rejected"] as const;

export const insightQuerySchema = z.object({
  memberId: insightMemberIdSchema.optional(),
});

export const insightFeedbackSchema = z.object({
  memberId: insightMemberIdSchema.optional(),
  key: z.enum(insightKeys),
  decision: z.enum(insightFeedbackDecisions),
});

export const insightPreferenceSchema = z.object({
  hideBodyInsights: z.boolean(),
  maxSessionsPerWeek: z.number().int().min(1).max(7).nullable(),
  excludedEquipment: z.array(z.enum(equipmentTypes)).max(6),
});

export type InsightKey = (typeof insightKeys)[number];
export type InsightFeedbackDecision = (typeof insightFeedbackDecisions)[number];
export type InsightQuery = z.infer<typeof insightQuerySchema>;
export type InsightFeedbackInput = z.infer<typeof insightFeedbackSchema>;
export type InsightPreferenceInput = z.infer<typeof insightPreferenceSchema>;

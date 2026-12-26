import { z } from "zod";
import { idSchema } from "./id.ts";

export const feedbackCategories = [
  "bug",
  "ux",
  "performance",
  "other",
] as const;
export const feedbackPriorities = ["p0", "p1", "p2", "p3"] as const;
export const feedbackStatuses = ["new", "triaged", "done", "wontfix"] as const;
export const incidentSeverities = ["p0", "p1", "p2", "p3"] as const;
export const incidentStatuses = ["open", "investigating", "resolved"] as const;
export const incidentSources = [
  "health",
  "error",
  "backup",
  "perf",
  "cost",
  "retention",
  "manual",
] as const;

export const feedbackCreateSchema = z.object({
  category: z.enum(feedbackCategories),
  body: z.string().trim().min(8).max(500),
});

export const feedbackListQuerySchema = z.object({
  status: z.enum(feedbackStatuses).optional(),
  priority: z.enum(feedbackPriorities).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const feedbackUpdateSchema = z
  .object({
    status: z.enum(feedbackStatuses).optional(),
    priority: z.enum(feedbackPriorities).optional(),
  })
  .refine(
    (value) => value.status !== undefined || value.priority !== undefined,
    { message: "Güncellenecek alan yok." },
  );

export const incidentCreateSchema = z.object({
  severity: z.enum(incidentSeverities),
  title: z.string().trim().min(4).max(80),
  detail: z.string().trim().max(200).optional(),
});

export const incidentListQuerySchema = z.object({
  status: z.enum(incidentStatuses).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const incidentUpdateSchema = z.object({
  status: z.enum(incidentStatuses),
});

export const opsIdSchema = idSchema;

export type FeedbackCategory = (typeof feedbackCategories)[number];
export type FeedbackPriority = (typeof feedbackPriorities)[number];
export type FeedbackStatus = (typeof feedbackStatuses)[number];
export type IncidentSeverity = (typeof incidentSeverities)[number];
export type IncidentStatus = (typeof incidentStatuses)[number];
export type IncidentSource = (typeof incidentSources)[number];
export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;
export type FeedbackListQuery = z.infer<typeof feedbackListQuerySchema>;
export type FeedbackUpdateInput = z.infer<typeof feedbackUpdateSchema>;
export type IncidentCreateInput = z.infer<typeof incidentCreateSchema>;
export type IncidentListQuery = z.infer<typeof incidentListQuerySchema>;
export type IncidentUpdateInput = z.infer<typeof incidentUpdateSchema>;

export function defaultFeedbackPriority(
  category: FeedbackCategory,
): FeedbackPriority {
  if (category === "bug") {
    return "p1";
  }
  if (category === "ux" || category === "performance") {
    return "p2";
  }
  return "p3";
}

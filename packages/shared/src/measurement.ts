import { z } from "zod";
import { idSchema } from "./id.ts";

export const measurementIdSchema = idSchema;
export const measurementMemberIdSchema = idSchema;

export const measurementMetrics = ["weight", "waist"] as const;
export const measurementBuckets = ["day", "week"] as const;
export const measurementHasWaist = ["all", "yes", "no"] as const;

const isoDateTimeSchema = z
  .string()
  .trim()
  .min(10)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Tarih geçersiz.",
  });

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih YYYY-AA-GG olmalı.");

export const weightKgSchema = z.coerce
  .number()
  .finite()
  .min(20, "Kilo 20 kg altında olamaz.")
  .max(400, "Kilo 400 kg üstünde olamaz.")
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Kilo en fazla iki ondalık olabilir.",
  });

export const waistCmSchema = z.coerce
  .number()
  .finite()
  .min(30, "Bel çevresi 30 cm altında olamaz.")
  .max(250, "Bel çevresi 250 cm üstünde olamaz.")
  .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-6, {
    message: "Bel çevresi en fazla bir ondalık olabilir.",
  });

export const measurementCreateSchema = z.object({
  memberId: measurementMemberIdSchema.optional(),
  weightKg: weightKgSchema,
  waistCm: waistCmSchema.optional(),
  recordedAt: isoDateTimeSchema.optional(),
});

export const measurementUpdateSchema = z
  .object({
    weightKg: weightKgSchema.optional(),
    waistCm: waistCmSchema.nullable().optional(),
    recordedAt: isoDateTimeSchema.optional(),
  })
  .refine(
    (value) =>
      value.weightKg !== undefined ||
      value.waistCm !== undefined ||
      value.recordedAt !== undefined,
    { message: "Güncellenecek alan yok." },
  );

export const measurementListQuerySchema = z.object({
  memberId: measurementMemberIdSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  waist: z.enum(measurementHasWaist).default("all"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const measurementChartQuerySchema = z.object({
  memberId: measurementMemberIdSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  metric: z.enum(measurementMetrics).default("weight"),
  bucket: z.enum(measurementBuckets).default("day"),
});

export type MeasurementCreateInput = z.infer<typeof measurementCreateSchema>;
export type MeasurementUpdateInput = z.infer<typeof measurementUpdateSchema>;
export type MeasurementListQuery = z.infer<typeof measurementListQuerySchema>;
export type MeasurementChartQuery = z.infer<typeof measurementChartQuerySchema>;

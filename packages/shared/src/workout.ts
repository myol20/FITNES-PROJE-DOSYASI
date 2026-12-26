import { z } from "zod";
import { registerSchema } from "./auth.ts";
import { idSchema } from "./id.ts";

export const exerciseIdSchema = idSchema;
export const planIdSchema = idSchema;
export const sessionIdSchema = idSchema;
export const workoutMemberIdSchema = idSchema;

export const muscleGroups = [
  "chest",
  "back",
  "legs",
  "shoulders",
  "arms",
  "core",
  "full",
  "cardio",
] as const;

export const equipmentTypes = [
  "barbell",
  "dumbbell",
  "machine",
  "bodyweight",
  "cable",
  "other",
] as const;

const nameSchema = z.string().trim().min(2).max(80);

export const exerciseCreateSchema = z.object({
  name: nameSchema,
  muscleGroup: z.enum(muscleGroups),
  equipment: z.enum(equipmentTypes),
});

export const exerciseUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    muscleGroup: z.enum(muscleGroups).optional(),
    equipment: z.enum(equipmentTypes).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.muscleGroup !== undefined ||
      value.equipment !== undefined,
    { message: "Güncellenecek alan yok." },
  );

export const exerciseListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  muscleGroup: z.enum(muscleGroups).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const planItemSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  exerciseId: exerciseIdSchema,
  targetSets: z.coerce.number().int().min(1).max(20),
  targetReps: z.coerce.number().int().min(1).max(100),
  sortOrder: z.coerce.number().int().min(0).max(200),
});

export const planCreateSchema = z.object({
  memberId: workoutMemberIdSchema,
  title: z.string().trim().min(2).max(80),
  items: z.array(planItemSchema).min(1).max(70),
});

export const planUpdateSchema = z
  .object({
    title: z.string().trim().min(2).max(80).optional(),
    items: z.array(planItemSchema).min(1).max(70).optional(),
  })
  .refine((value) => value.title !== undefined || value.items !== undefined, {
    message: "Güncellenecek alan yok.",
  });

export const planListQuerySchema = z.object({
  memberId: workoutMemberIdSchema.optional(),
});

export const sessionStartSchema = z.object({
  memberId: workoutMemberIdSchema.optional(),
  planId: planIdSchema.optional(),
});

export const sessionSetSchema = z.object({
  exerciseId: exerciseIdSchema,
  setIndex: z.coerce.number().int().min(1).max(30),
  weightKg: z.coerce
    .number()
    .finite()
    .min(0)
    .max(500)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
      message: "Ağırlık en fazla iki ondalık olabilir.",
    }),
  reps: z.coerce.number().int().min(0).max(200),
});

export const sessionListQuerySchema = z.object({
  memberId: workoutMemberIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const coachCreateMemberSchema = registerSchema;

export type ExerciseCreateInput = z.infer<typeof exerciseCreateSchema>;
export type ExerciseUpdateInput = z.infer<typeof exerciseUpdateSchema>;
export type ExerciseListQuery = z.infer<typeof exerciseListQuerySchema>;
export type PlanCreateInput = z.infer<typeof planCreateSchema>;
export type PlanUpdateInput = z.infer<typeof planUpdateSchema>;
export type SessionStartInput = z.infer<typeof sessionStartSchema>;
export type SessionSetInput = z.infer<typeof sessionSetSchema>;
export type SessionListQuery = z.infer<typeof sessionListQuerySchema>;
export type CoachCreateMemberInput = z.infer<typeof coachCreateMemberSchema>;

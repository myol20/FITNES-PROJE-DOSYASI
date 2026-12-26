import { z } from "zod";
import { idSchema } from "./id.ts";

export const nutritionIdSchema = idSchema;
export const nutritionMemberIdSchema = idSchema;

export const nutritionEnergyUnits = ["kcal", "kj"] as const;
export const nutritionMassUnits = ["g", "oz"] as const;
export const nutritionAmountUnits = ["g", "ml", "serving", "oz"] as const;
export const nutritionSources = ["manual", "estimate"] as const;
export const nutritionTimeZones = [
  "Europe/Istanbul",
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
] as const;
export const nutritionQuickPresets = ["water", "snack", "meal"] as const;

export const KJ_PER_KCAL = 4.184;
export const G_PER_OZ = 28.349523125;
export const NUTRITION_ESTIMATE_WARNING =
  "Tahmini kayıtlar kesin ölçüm değildir. Toplamlar yaklaşık olabilir.";
export const NUTRITION_SOURCE_LABEL = {
  manual: "Elle girildi",
  estimate: "Tahmin",
} as const;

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

const nameSchema = z.string().trim().min(2).max(80);

function decimalPlaces(value: number, places: number): boolean {
  const factor = 10 ** places;
  return Math.abs(value * factor - Math.round(value * factor)) < 1e-6;
}

export const nutritionAmountSchema = z.coerce
  .number()
  .finite()
  .gt(0, "Miktar 0'dan büyük olmalı.")
  .max(5000, "Miktar 5000 üstünde olamaz.")
  .refine((value) => decimalPlaces(value, 2), {
    message: "Miktar en fazla iki ondalık olabilir.",
  });

export const nutritionEnergyKcalSchema = z.coerce
  .number()
  .finite()
  .min(0, "Enerji negatif olamaz.")
  .max(5000, "Enerji 5000 kcal üstünde olamaz.")
  .refine((value) => decimalPlaces(value, 2), {
    message: "Enerji en fazla iki ondalık olabilir.",
  });

export const nutritionMacroGSchema = z.coerce
  .number()
  .finite()
  .min(0, "Makro negatif olamaz.")
  .max(500, "Makro 500 g üstünde olamaz.")
  .refine((value) => decimalPlaces(value, 2), {
    message: "Makro en fazla iki ondalık olabilir.",
  });

const optionalGoal = (min: number, max: number, label: string) =>
  z
    .number()
    .int()
    .min(min, `${label} ${min} altında olamaz.`)
    .max(max, `${label} ${max} üstünde olamaz.`)
    .nullable();

export const nutritionCreateSchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
  name: nameSchema,
  amount: nutritionAmountSchema,
  amountUnit: z.enum(nutritionAmountUnits),
  energyKcal: nutritionEnergyKcalSchema,
  proteinG: nutritionMacroGSchema.optional(),
  carbG: nutritionMacroGSchema.optional(),
  fatG: nutritionMacroGSchema.optional(),
  source: z.enum(nutritionSources).default("manual"),
  loggedAt: isoDateTimeSchema.optional(),
});

export const nutritionUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    amount: nutritionAmountSchema.optional(),
    amountUnit: z.enum(nutritionAmountUnits).optional(),
    energyKcal: nutritionEnergyKcalSchema.optional(),
    proteinG: nutritionMacroGSchema.nullable().optional(),
    carbG: nutritionMacroGSchema.nullable().optional(),
    fatG: nutritionMacroGSchema.nullable().optional(),
    source: z.enum(nutritionSources).optional(),
    loggedAt: isoDateTimeSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.amount !== undefined ||
      value.amountUnit !== undefined ||
      value.energyKcal !== undefined ||
      value.proteinG !== undefined ||
      value.carbG !== undefined ||
      value.fatG !== undefined ||
      value.source !== undefined ||
      value.loggedAt !== undefined,
    { message: "Güncellenecek alan yok." },
  );

export const nutritionListQuerySchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
  date: isoDateSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const nutritionDayQuerySchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
  date: isoDateSchema.optional(),
});

export const nutritionPreferenceQuerySchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
});

export const nutritionQuickSchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
  preset: z.enum(nutritionQuickPresets),
  loggedAt: isoDateTimeSchema.optional(),
});

export const nutritionPreferenceSaveSchema = z.object({
  memberId: nutritionMemberIdSchema.optional(),
  calorieGoalKcal: optionalGoal(800, 6000, "Kalori hedefi"),
  proteinGoalG: optionalGoal(1, 400, "Protein hedefi"),
  carbGoalG: optionalGoal(1, 800, "Karbonhidrat hedefi"),
  fatGoalG: optionalGoal(1, 300, "Yağ hedefi"),
  energyUnit: z.enum(nutritionEnergyUnits),
  massUnit: z.enum(nutritionMassUnits),
  timeZone: z.enum(nutritionTimeZones),
  reminderEnabled: z.boolean(),
  reminderHour: z.number().int().min(0).max(23),
});

export const nutritionPreferenceSchema = z.object({
  calorieGoalKcal: optionalGoal(800, 6000, "Kalori hedefi"),
  proteinGoalG: optionalGoal(1, 400, "Protein hedefi"),
  carbGoalG: optionalGoal(1, 800, "Karbonhidrat hedefi"),
  fatGoalG: optionalGoal(1, 300, "Yağ hedefi"),
  energyUnit: z.enum(nutritionEnergyUnits),
  massUnit: z.enum(nutritionMassUnits),
  timeZone: z.enum(nutritionTimeZones),
  reminderEnabled: z.boolean(),
  reminderHour: z.number().int().min(0).max(23),
});

export type NutritionEnergyUnit = (typeof nutritionEnergyUnits)[number];
export type NutritionMassUnit = (typeof nutritionMassUnits)[number];
export type NutritionAmountUnit = (typeof nutritionAmountUnits)[number];
export type NutritionSource = (typeof nutritionSources)[number];
export type NutritionTimeZone = (typeof nutritionTimeZones)[number];
export type NutritionQuickPreset = (typeof nutritionQuickPresets)[number];
export type NutritionCreateInput = z.infer<typeof nutritionCreateSchema>;
export type NutritionUpdateInput = z.infer<typeof nutritionUpdateSchema>;
export type NutritionListQuery = z.infer<typeof nutritionListQuerySchema>;
export type NutritionDayQuery = z.infer<typeof nutritionDayQuerySchema>;
export type NutritionQuickInput = z.infer<typeof nutritionQuickSchema>;
export type NutritionPreferenceInput = z.infer<
  typeof nutritionPreferenceSchema
>;
export type NutritionPreferenceSaveInput = z.infer<
  typeof nutritionPreferenceSaveSchema
>;

export type NutritionQuickPresetValue = {
  name: string;
  amount: number;
  amountUnit: NutritionAmountUnit;
  energyKcal: number;
  proteinG?: number;
  carbG?: number;
  fatG?: number;
  source: NutritionSource;
};

export const NUTRITION_QUICK_PRESET_VALUES: Record<
  NutritionQuickPreset,
  NutritionQuickPresetValue
> = {
  water: {
    name: "Su",
    amount: 250,
    amountUnit: "ml",
    energyKcal: 0,
    source: "manual",
  },
  snack: {
    name: "Atıştırmalık",
    amount: 1,
    amountUnit: "serving",
    energyKcal: 150,
    source: "estimate",
  },
  meal: {
    name: "Öğün",
    amount: 1,
    amountUnit: "serving",
    energyKcal: 500,
    source: "estimate",
  },
};

export function localDateInZone(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

export function localHourInZone(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "0";
  return Number(hour);
}

export function kcalToDisplay(kcal: number, unit: NutritionEnergyUnit): number {
  if (unit === "kj") {
    return Math.round(kcal * KJ_PER_KCAL);
  }
  return Math.round(kcal * 10) / 10;
}

export function gramsToDisplay(grams: number, unit: NutritionMassUnit): number {
  if (unit === "oz") {
    return Math.round((grams / G_PER_OZ) * 100) / 100;
  }
  return Math.round(grams * 10) / 10;
}

export function defaultNutritionPreferences(): NutritionPreferenceInput {
  return {
    calorieGoalKcal: null,
    proteinGoalG: null,
    carbGoalG: null,
    fatGoalG: null,
    energyUnit: "kcal",
    massUnit: "g",
    timeZone: "Europe/Istanbul",
    reminderEnabled: true,
    reminderHour: 20,
  };
}

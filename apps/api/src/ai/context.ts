import { localDateInZone } from "../../../../packages/shared/src/nutrition.ts";
import { loadFieldCrypto, type FieldCrypto } from "../crypto/fields.ts";
import type { Db } from "../db.ts";
import { istanbulIsoWeekday } from "../workouts/cursor.ts";
import { asNumber } from "./cursor.ts";

export type AiSafeContext = {
  actorRole: string;
  todayPlan: Array<{ name: string; sets: number; reps: number }>;
  sessionsLast7Days: number;
  nutritionToday: { totalKcal: number; goalKcal: number | null } | null;
};

type PlanItemRow = {
  exerciseName: string;
  targetSets: number | string;
  targetReps: number | string;
};

type CountRow = { count: string | number };
type EnergyRow = { energyKcal: unknown };
type PrefRow = {
  hideBodyInsights: boolean | string | number | null;
  calorieGoalKcal: number | string | null;
  timeZone: string | null;
};

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

export async function buildSafeContext(
  db: Db,
  actorRole: string,
  memberId: string,
  crypto: FieldCrypto = loadFieldCrypto({
    nodeEnv: process.env.NODE_ENV ?? "development",
    secret: process.env.DATA_ENCRYPTION_KEY,
  }),
): Promise<AiSafeContext> {
  const day = istanbulIsoWeekday();
  const planItems = await db.query<PlanItemRow>(
    `SELECT i."exerciseName", i."targetSets", i."targetReps"
     FROM "WorkoutPlan" p
     JOIN "WorkoutPlanItem" i ON i."planId" = p."id"
     WHERE p."memberId" = $1 AND p."deletedAt" IS NULL AND i."dayOfWeek" = $2
     ORDER BY i."sortOrder" ASC, i."id" ASC
     LIMIT 12`,
    [memberId, day],
  );
  const sessions = await db.query<CountRow>(
    `SELECT COUNT(*)::text AS count
     FROM "WorkoutSession"
     WHERE "memberId" = $1
       AND "startedAt" >= CURRENT_TIMESTAMP - INTERVAL '7 days'`,
    [memberId],
  );
  const insightPref = await db.query<PrefRow>(
    `SELECT "hideBodyInsights", NULL AS "calorieGoalKcal", NULL AS "timeZone"
     FROM "InsightPreference"
     WHERE "memberId" = $1
     LIMIT 1`,
    [memberId],
  );
  const hideBody = asBool(insightPref[0]?.hideBodyInsights);
  let nutritionToday: AiSafeContext["nutritionToday"] = null;
  if (!hideBody) {
    const nutritionPref = await db.query<PrefRow>(
      `SELECT NULL AS "hideBodyInsights", "calorieGoalKcal", "timeZone"
       FROM "NutritionPreference"
       WHERE "memberId" = $1
       LIMIT 1`,
      [memberId],
    );
    const timeZone = nutritionPref[0]?.timeZone ?? "Europe/Istanbul";
    const localDate = localDateInZone(new Date(), timeZone);
    const entries = await db.query<EnergyRow>(
      `SELECT "energyKcal"
       FROM "NutritionEntry"
       WHERE "memberId" = $1 AND "localDate" = $2
       LIMIT 500`,
      [memberId, localDate],
    );
    let totalKcal = 0;
    for (const entry of entries) {
      totalKcal += crypto.decryptNumber(entry.energyKcal);
    }
    const goalRaw = nutritionPref[0]?.calorieGoalKcal;
    nutritionToday = {
      totalKcal,
      goalKcal:
        goalRaw === null || goalRaw === undefined ? null : asNumber(goalRaw),
    };
  }
  return {
    actorRole,
    todayPlan: planItems.map((item) => ({
      name: item.exerciseName,
      sets: asNumber(item.targetSets),
      reps: asNumber(item.targetReps),
    })),
    sessionsLast7Days: asNumber(sessions[0]?.count),
    nutritionToday,
  };
}

export function contextContainsForbidden(
  contextJson: string,
  forbidden: readonly string[],
): boolean {
  const lower = contextJson.toLowerCase();
  return forbidden.some((item) => lower.includes(item.toLowerCase()));
}

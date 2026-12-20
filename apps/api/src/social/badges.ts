import { randomUUID } from "node:crypto";
import type { SocialBadgeKey } from "../../../../packages/shared/src/social.ts";
import type { Db } from "../db.ts";

const STREAK_LOOKBACK = 40;

function istanbulDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function shiftDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days);
  return new Date(utc).toISOString().slice(0, 10);
}

export function currentStreak(datesDesc: string[], today: string): number {
  if (datesDesc.length === 0) {
    return 0;
  }
  const unique = [...new Set(datesDesc)];
  const start =
    unique[0] === today
      ? today
      : unique[0] === shiftDate(today, -1)
        ? unique[0]
        : null;
  if (!start) {
    return 0;
  }
  let streak = 0;
  let expected = start;
  for (const date of unique) {
    if (date !== expected) {
      break;
    }
    streak += 1;
    expected = shiftDate(expected, -1);
  }
  return streak;
}

export async function awardBadge(
  db: Db,
  userId: string,
  badgeKey: SocialBadgeKey,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO "BadgeAward" ("id", "userId", "badgeKey", "awardedAt")
     VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
     ON CONFLICT ("userId", "badgeKey") DO NOTHING
     RETURNING "id"`,
    [randomUUID(), userId, badgeKey],
  );
  return rows.length > 0;
}

export async function evaluateBadges(
  db: Db,
  userId: string,
): Promise<SocialBadgeKey[]> {
  const awarded: SocialBadgeKey[] = [];
  const sessions = await db.query<{ finishedAt: Date | string }>(
    `SELECT "finishedAt"
     FROM "WorkoutSession"
     WHERE "memberId" = $1 AND "finishedAt" IS NOT NULL
     ORDER BY "finishedAt" DESC
     LIMIT $2`,
    [userId, STREAK_LOOKBACK],
  );
  if (sessions.length > 0 && (await awardBadge(db, userId, "first_session"))) {
    awarded.push("first_session");
  }
  const today = istanbulDate(new Date());
  const dates = sessions
    .map((row) => istanbulDate(row.finishedAt))
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  const streak = currentStreak(dates, today);
  if (streak >= 3 && (await awardBadge(db, userId, "streak_3"))) {
    awarded.push("streak_3");
  }
  if (streak >= 7 && (await awardBadge(db, userId, "streak_7"))) {
    awarded.push("streak_7");
  }
  const nutrition = await db.query<{ id: string }>(
    `SELECT "id" FROM "NutritionEntry" WHERE "memberId" = $1 LIMIT 1`,
    [userId],
  );
  if (
    nutrition.length > 0 &&
    (await awardBadge(db, userId, "first_nutrition"))
  ) {
    awarded.push("first_nutrition");
  }
  const shared = await db.query<{ id: string }>(
    `SELECT "id" FROM "Post"
     WHERE "authorId" = $1
       AND "deletedAt" IS NULL
       AND "visibility" IN ('coach', 'members')
     LIMIT 1`,
    [userId],
  );
  if (shared.length > 0 && (await awardBadge(db, userId, "first_share"))) {
    awarded.push("first_share");
  }
  return awarded;
}

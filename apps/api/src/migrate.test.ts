import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const MEMBER_ID = "33333333-3333-3333-3333-333333333333";
const COACH_ID = "22222222-2222-2222-2222-222222222222";
const PLAN_ID = "55555555-5555-5555-5555-555555555555";

async function migratedDb(): Promise<PGlite> {
  const db = new PGlite();
  const init = readFileSync(
    "apps/api/prisma/migrations/0001_init/migration.sql",
    "utf8",
  );
  const auth = readFileSync(
    "apps/api/prisma/migrations/0002_auth/migration.sql",
    "utf8",
  );
  const admin = readFileSync(
    "apps/api/prisma/migrations/0003_admin/migration.sql",
    "utf8",
  );
  const measurements = readFileSync(
    "apps/api/prisma/migrations/0004_measurements/migration.sql",
    "utf8",
  );
  const workouts = readFileSync(
    "apps/api/prisma/migrations/0005_workouts/migration.sql",
    "utf8",
  );
  const insights = readFileSync(
    "apps/api/prisma/migrations/0006_insights/migration.sql",
    "utf8",
  );
  const nutrition = readFileSync(
    "apps/api/prisma/migrations/0007_nutrition/migration.sql",
    "utf8",
  );
  const social = readFileSync(
    "apps/api/prisma/migrations/0008_social/migration.sql",
    "utf8",
  );
  const ai = readFileSync(
    "apps/api/prisma/migrations/0009_ai/migration.sql",
    "utf8",
  );
  const hardening = readFileSync(
    "apps/api/prisma/migrations/0010_hardening/migration.sql",
    "utf8",
  );
  await db.exec(init);
  await db.exec(auth);
  await db.exec(admin);
  await db.exec(measurements);
  await db.exec(workouts);
  await db.exec(insights);
  await db.exec(nutrition);
  await db.exec(social);
  await db.exec(ai);
  await db.exec(hardening);
  return db;
}

async function seededDb(): Promise<PGlite> {
  const db = await migratedDb();
  const seed = readFileSync("apps/api/prisma/seed.sql", "utf8");
  await db.exec(seed);
  return db;
}

describe("0001_init migration", () => {
  it("temiz DB'de tabloları, indeksleri ve unique email kısıtını kurar", async () => {
    const db = await migratedDb();
    const tables = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    const names = tables.rows.map((row) => row.tablename);
    for (const table of [
      "AppSetting",
      "AuditLog",
      "AuthToken",
      "CoachAssignment",
      "Exercise",
      "InsightFeedback",
      "InsightPreference",
      "Measurement",
      "NutritionEntry",
      "NutritionPreference",
      "BadgeAward",
      "ContentReport",
      "Notification",
      "Post",
      "PostComment",
      "PostLike",
      "PostMedia",
      "SocialPreference",
      "UserBlock",
      "AiMessage",
      "AiUsage",
      "RefreshToken",
      "SessionSet",
      "User",
      "WorkoutPlan",
      "WorkoutPlanItem",
      "WorkoutSession",
    ]) {
      assert.equal(names.includes(table), true, table);
    }

    const indexes = await db.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'",
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    for (const indexName of [
      "User_email_key",
      "User_role_deletedAt_idx",
      "User_createdAt_id_idx",
      "User_displayName_idx",
      "CoachAssignment_memberId_idx",
      "WorkoutPlan_memberId_deletedAt_idx",
      "WorkoutSession_memberId_startedAt_idx",
      "WorkoutSession_memberId_startedAt_id_idx",
      "Exercise_deletedAt_name_idx",
      "Exercise_name_active_key",
      "Measurement_memberId_recordedAt_idx",
      "InsightFeedback_memberId_insightKey_key",
      "InsightFeedback_memberId_idx",
      "Measurement_memberId_recordedAt_id_idx",
      "NutritionEntry_memberId_localDate_idx",
      "NutritionEntry_memberId_loggedAt_id_idx",
      "Post_createdAt_id_idx",
      "BadgeAward_userId_badgeKey_key",
      "Notification_userId_createdAt_id_idx",
      "AiMessage_userId_memberId_createdAt_id_idx",
      "AiUsage_userId_createdAt_idx",
      "RefreshToken_userId_expiresAt_idx",
      "RefreshToken_userId_revokedAt_idx",
      "AuthToken_tokenHash_key",
      "AuthToken_userId_purpose_idx",
      "AuditLog_createdAt_idx",
      "AuditLog_entity_entityId_idx",
    ]) {
      assert.equal(indexNames.includes(indexName), true, indexName);
    }

    await db.query(
      `INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
       VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test', 'hash', CURRENT_TIMESTAMP)`,
    );
    await assert.rejects(() =>
      db.query(
        `INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt")
         VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'a@example.test', 'hash', CURRENT_TIMESTAMP)`,
      ),
    );
    await db.close();
  });

  it("geçersiz ölçüm kilosunu reddeder ve seed sahte veri yükler", async () => {
    const db = await seededDb();
    const users = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM "User"',
    );
    assert.equal(users.rows[0]?.count, "3");

    const seed = readFileSync("apps/api/prisma/seed.sql", "utf8");
    assert.equal(seed.includes("@example.test"), true);
    assert.equal(seed.includes("seed-hash-not-a-real-password"), true);

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "Measurement" ("id", "memberId", "weightKg")
         VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc', '${MEMBER_ID}', '')`,
      ),
    );
    await db.close();
  });

  it("yabancı anahtar, check ve unique kısıtlarını uygular", async () => {
    const db = await seededDb();

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "Measurement" ("id", "memberId", "weightKg")
         VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', '99999999-9999-9999-9999-999999999999', 70)`,
      ),
    );

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "CoachAssignment" ("id", "coachId", "memberId")
         VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '${COACH_ID}', '${MEMBER_ID}')`,
      ),
    );

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "WorkoutPlanItem" ("id", "planId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder")
         VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff', '${PLAN_ID}', 0, 'Squat', 3, 8, 2)`,
      ),
    );

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "WorkoutPlanItem" ("id", "planId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder")
         VALUES ('ffffffff-ffff-ffff-ffff-fffffffffffe', '${PLAN_ID}', 1, 'Squat', 0, 8, 2)`,
      ),
    );

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "Measurement" ("id", "memberId", "weightKg", "waistCm")
         VALUES ('abababab-abab-abab-abab-abababababab', '${MEMBER_ID}', '70', '')`,
      ),
    );

    await assert.rejects(() =>
      db.query(
        `INSERT INTO "NutritionEntry" ("id", "memberId", "localDate", "name", "amount", "amountUnit", "energyKcal", "source", "updatedAt")
         VALUES ('15151515-1515-1515-1515-151515151515', '${MEMBER_ID}', '2026-06-15', 'Su', 0, 'ml', 0, 'manual', CURRENT_TIMESTAMP)`,
      ),
    );

    await db.query(
      `INSERT INTO "WorkoutSession" ("id", "memberId", "planId")
       VALUES ('12121212-1212-1212-1212-121212121212', '${MEMBER_ID}', '${PLAN_ID}')`,
    );
    await assert.rejects(() =>
      db.query(
        `INSERT INTO "SessionSet" ("id", "sessionId", "exerciseName", "setIndex", "weightKg", "reps")
         VALUES ('13131313-1313-1313-1313-131313131313', '12121212-1212-1212-1212-121212121212', 'Bench press', 1, '', 8)`,
      ),
    );
    await assert.rejects(() =>
      db.query(
        `INSERT INTO "SessionSet" ("id", "sessionId", "exerciseName", "setIndex", "weightKg", "reps")
         VALUES ('14141414-1414-1414-1414-141414141414', '12121212-1212-1212-1212-121212121212', 'Bench press', 1, 40, -1)`,
      ),
    );

    await db.close();
  });
});

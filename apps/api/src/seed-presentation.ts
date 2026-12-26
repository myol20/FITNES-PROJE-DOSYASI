import { loadFieldCrypto } from "./crypto/fields.ts";
import type { Db } from "./db.ts";
import { evaluateBadges } from "./social/badges.ts";

const MEMBER_ID = "33333333-3333-3333-3333-333333333333";
const COACH_ID = "22222222-2222-2222-2222-222222222222";
const PLAN_ID = "55555555-5555-5555-5555-555555555555";
const MARKER_MEASUREMENT_ID = "a1000001-0001-4001-8001-000000000001";

const EXERCISES = [
  {
    id: "77777777-7777-4777-8777-777777777777",
    name: "Bench press",
    muscleGroup: "chest",
    equipment: "barbell",
  },
  {
    id: "88888888-8888-4888-8888-888888888888",
    name: "Back squat",
    muscleGroup: "legs",
    equipment: "barbell",
  },
  {
    id: "b1000001-0001-4001-8001-000000000001",
    name: "Barbell row",
    muscleGroup: "back",
    equipment: "barbell",
  },
  {
    id: "b1000001-0001-4001-8001-000000000002",
    name: "Overhead press",
    muscleGroup: "shoulders",
    equipment: "barbell",
  },
  {
    id: "b1000001-0001-4001-8001-000000000003",
    name: "Dumbbell curl",
    muscleGroup: "arms",
    equipment: "dumbbell",
  },
  {
    id: "b1000001-0001-4001-8001-000000000004",
    name: "Plank",
    muscleGroup: "core",
    equipment: "bodyweight",
  },
  {
    id: "b1000001-0001-4001-8001-000000000005",
    name: "Lat pulldown",
    muscleGroup: "back",
    equipment: "cable",
  },
  {
    id: "b1000001-0001-4001-8001-000000000006",
    name: "Walking lunge",
    muscleGroup: "legs",
    equipment: "dumbbell",
  },
] as const;

const PLAN_ITEMS = [
  {
    id: "66666666-6666-4666-8666-666666666666",
    exerciseId: "77777777-7777-4777-8777-777777777777",
    name: "Bench press",
    day: 1,
    sets: 3,
    reps: 8,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000001",
    exerciseId: "b1000001-0001-4001-8001-000000000003",
    name: "Dumbbell curl",
    day: 1,
    sets: 3,
    reps: 10,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000002",
    exerciseId: "b1000001-0001-4001-8001-000000000001",
    name: "Barbell row",
    day: 2,
    sets: 4,
    reps: 8,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000003",
    exerciseId: "b1000001-0001-4001-8001-000000000005",
    name: "Lat pulldown",
    day: 2,
    sets: 3,
    reps: 10,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000004",
    exerciseId: "88888888-8888-4888-8888-888888888888",
    name: "Back squat",
    day: 3,
    sets: 4,
    reps: 6,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000005",
    exerciseId: "b1000001-0001-4001-8001-000000000006",
    name: "Walking lunge",
    day: 3,
    sets: 3,
    reps: 10,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000006",
    exerciseId: "b1000001-0001-4001-8001-000000000002",
    name: "Overhead press",
    day: 4,
    sets: 3,
    reps: 8,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000007",
    exerciseId: "b1000001-0001-4001-8001-000000000004",
    name: "Plank",
    day: 4,
    sets: 3,
    reps: 40,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000008",
    exerciseId: "77777777-7777-4777-8777-777777777777",
    name: "Bench press",
    day: 5,
    sets: 4,
    reps: 6,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000009",
    exerciseId: "b1000001-0001-4001-8001-000000000001",
    name: "Barbell row",
    day: 5,
    sets: 3,
    reps: 8,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000010",
    exerciseId: "88888888-8888-4888-8888-888888888888",
    name: "Back squat",
    day: 6,
    sets: 3,
    reps: 8,
    order: 1,
  },
  {
    id: "c1000001-0001-4001-8001-000000000011",
    exerciseId: "b1000001-0001-4001-8001-000000000002",
    name: "Overhead press",
    day: 6,
    sets: 3,
    reps: 8,
    order: 2,
  },
  {
    id: "c1000001-0001-4001-8001-000000000012",
    exerciseId: "b1000001-0001-4001-8001-000000000004",
    name: "Plank",
    day: 6,
    sets: 3,
    reps: 40,
    order: 3,
  },
] as const;

function daysAgoIso(days: number, hour = 8): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

function istanbulDate(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function exists(
  db: Db,
  sql: string,
  params: Array<string | number>,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(sql, params);
  return rows.length > 0;
}

export async function applyDemoPresentationData(db: Db): Promise<void> {
  const member = await db.query<{ id: string }>(
    `SELECT "id" FROM "User" WHERE "id" = $1 AND "deletedAt" IS NULL`,
    [MEMBER_ID],
  );
  if (member.length === 0) {
    return;
  }

  const crypto = loadFieldCrypto({
    nodeEnv: process.env.NODE_ENV ?? "development",
    secret: process.env.DATA_ENCRYPTION_KEY,
  });

  await db.query(
    `UPDATE "User"
     SET "displayName" = COALESCE(NULLIF("displayName", ''), 'Üye'),
         "updatedAt" = CURRENT_TIMESTAMP
     WHERE "role" = 'MEMBER' AND "deletedAt" IS NULL
       AND ("displayName" IS NULL OR "displayName" = '')`,
  );
  await db.query(
    `UPDATE "WorkoutPlan"
     SET "title" = 'Üst ve alt vücut', "updatedAt" = CURRENT_TIMESTAMP
     WHERE "id" = $1`,
    [PLAN_ID],
  );

  for (const exercise of EXERCISES) {
    await db.query(
      `INSERT INTO "Exercise" ("id", "name", "muscleGroup", "equipment", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO UPDATE SET
         "name" = EXCLUDED."name",
         "muscleGroup" = EXCLUDED."muscleGroup",
         "equipment" = EXCLUDED."equipment",
         "deletedAt" = NULL,
         "updatedAt" = CURRENT_TIMESTAMP`,
      [exercise.id, exercise.name, exercise.muscleGroup, exercise.equipment],
    );
  }

  for (const item of PLAN_ITEMS) {
    await db.query(
      `INSERT INTO "WorkoutPlanItem"
         ("id", "planId", "exerciseId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT ("id") DO UPDATE SET
         "exerciseId" = EXCLUDED."exerciseId",
         "dayOfWeek" = EXCLUDED."dayOfWeek",
         "exerciseName" = EXCLUDED."exerciseName",
         "targetSets" = EXCLUDED."targetSets",
         "targetReps" = EXCLUDED."targetReps",
         "sortOrder" = EXCLUDED."sortOrder"`,
      [
        item.id,
        PLAN_ID,
        item.exerciseId,
        item.day,
        item.name,
        item.sets,
        item.reps,
        item.order,
      ],
    );
  }

  await db.query(
    `UPDATE "WorkoutSession"
     SET "finishedAt" = COALESCE("finishedAt", "startedAt" + INTERVAL '50 minutes')
     WHERE "memberId" = $1 AND "finishedAt" IS NULL`,
    [MEMBER_ID],
  );

  const existingMeasurements = await db.query<{
    id: string;
    weightKg: unknown;
    waistCm: unknown;
  }>(
    `SELECT "id", "weightKg", "waistCm" FROM "Measurement" WHERE "memberId" = $1`,
    [MEMBER_ID],
  );
  for (const row of existingMeasurements) {
    try {
      const weight = crypto.decryptNumber(row.weightKg);
      const waist = crypto.decryptOptionalNumber(row.waistCm);
      if (weight < 50 || weight > 150 || (waist !== null && waist < 50)) {
        await db.query(`DELETE FROM "Measurement" WHERE "id" = $1`, [row.id]);
      }
    } catch {
      await db.query(`DELETE FROM "Measurement" WHERE "id" = $1`, [row.id]);
    }
  }

  if (
    !(await exists(db, `SELECT "id" FROM "Measurement" WHERE "id" = $1`, [
      MARKER_MEASUREMENT_ID,
    ]))
  ) {
    const points = [
      { days: 56, weight: 83.4, waist: 88.0 },
      { days: 49, weight: 83.1, waist: 87.6 },
      { days: 42, weight: 82.6, waist: 87.1 },
      { days: 35, weight: 82.2, waist: 86.5 },
      { days: 28, weight: 81.7, waist: 86.0 },
      { days: 21, weight: 81.2, waist: 85.4 },
      { days: 14, weight: 80.8, waist: 84.9 },
      { days: 7, weight: 80.3, waist: 84.4 },
      { days: 1, weight: 80.0, waist: 84.0 },
    ];
    for (const [index, point] of points.entries()) {
      const id =
        index === 0
          ? MARKER_MEASUREMENT_ID
          : `a1000001-0001-4001-8001-00000000000${index + 1}`;
      await db.query(
        `INSERT INTO "Measurement" ("id", "memberId", "recordedAt", "weightKg", "waistCm")
         VALUES ($1, $2, $3::timestamptz, $4, $5)
         ON CONFLICT ("id") DO NOTHING`,
        [
          id,
          MEMBER_ID,
          daysAgoIso(point.days, 7),
          crypto.encryptNumber(point.weight),
          crypto.encryptNumber(point.waist),
        ],
      );
    }
  }

  const sessionMarker = "d1000001-0001-4001-8001-000000000001";
  if (
    !(await exists(db, `SELECT "id" FROM "WorkoutSession" WHERE "id" = $1`, [
      sessionMarker,
    ]))
  ) {
    const sessions = [
      {
        id: sessionMarker,
        days: 16,
        sets: [
          ["77777777-7777-4777-8777-777777777777", "Bench press", 55, 8],
          ["88888888-8888-4888-8888-888888888888", "Back squat", 75, 6],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000002",
        days: 14,
        sets: [
          ["b1000001-0001-4001-8001-000000000001", "Barbell row", 50, 8],
          ["b1000001-0001-4001-8001-000000000005", "Lat pulldown", 45, 10],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000003",
        days: 12,
        sets: [
          ["88888888-8888-4888-8888-888888888888", "Back squat", 80, 6],
          ["b1000001-0001-4001-8001-000000000006", "Walking lunge", 16, 10],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000004",
        days: 9,
        sets: [
          ["77777777-7777-4777-8777-777777777777", "Bench press", 57.5, 8],
          ["b1000001-0001-4001-8001-000000000001", "Barbell row", 50, 8],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000005",
        days: 7,
        sets: [
          ["b1000001-0001-4001-8001-000000000001", "Barbell row", 52.5, 8],
          ["b1000001-0001-4001-8001-000000000002", "Overhead press", 35, 8],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000006",
        days: 5,
        sets: [
          ["88888888-8888-4888-8888-888888888888", "Back squat", 85, 6],
          ["b1000001-0001-4001-8001-000000000002", "Overhead press", 37.5, 8],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000007",
        days: 3,
        sets: [
          ["77777777-7777-4777-8777-777777777777", "Bench press", 60, 6],
          ["b1000001-0001-4001-8001-000000000001", "Barbell row", 55, 8],
        ],
      },
      {
        id: "d1000001-0001-4001-8001-000000000008",
        days: 2,
        sets: [
          ["88888888-8888-4888-8888-888888888888", "Back squat", 87.5, 6],
          ["b1000001-0001-4001-8001-000000000006", "Walking lunge", 18, 10],
        ],
      },
    ] as const;

    for (const session of sessions) {
      const started = daysAgoIso(session.days, 16);
      const finished = daysAgoIso(session.days, 17);
      await db.query(
        `INSERT INTO "WorkoutSession" ("id", "memberId", "planId", "startedAt", "finishedAt")
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz)
         ON CONFLICT ("id") DO NOTHING`,
        [session.id, MEMBER_ID, PLAN_ID, started, finished],
      );
      let setIndex = 1;
      for (const [exerciseId, name, weight, reps] of session.sets) {
        const setId = `e1000001-0001-4001-8001-${session.id.slice(-4)}${String(setIndex).padStart(8, "0")}`;
        await db.query(
          `INSERT INTO "SessionSet"
             ("id", "sessionId", "exerciseId", "exerciseName", "setIndex", "weightKg", "reps")
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT ("id") DO NOTHING`,
          [
            setId,
            session.id,
            exerciseId,
            name,
            setIndex,
            crypto.encryptNumber(weight),
            reps,
          ],
        );
        setIndex += 1;
      }
    }
  }

  await db.query(
    `INSERT INTO "NutritionPreference"
       ("memberId", "calorieGoalKcal", "proteinGoalG", "carbGoalG", "fatGoalG",
        "energyUnit", "massUnit", "timeZone", "reminderEnabled", "reminderHour", "updatedAt")
     VALUES ($1, 2400, 160, 250, 70, 'kcal', 'g', 'Europe/Istanbul', true, 20, CURRENT_TIMESTAMP)
     ON CONFLICT ("memberId") DO UPDATE SET
       "calorieGoalKcal" = EXCLUDED."calorieGoalKcal",
       "proteinGoalG" = EXCLUDED."proteinGoalG",
       "carbGoalG" = EXCLUDED."carbGoalG",
       "fatGoalG" = EXCLUDED."fatGoalG",
       "updatedAt" = CURRENT_TIMESTAMP`,
    [MEMBER_ID],
  );

  const nutritionMarker = "f1000001-0001-4001-8001-000000000001";
  if (
    !(await exists(db, `SELECT "id" FROM "NutritionEntry" WHERE "id" = $1`, [
      nutritionMarker,
    ]))
  ) {
    const meals = [
      {
        name: "Yulaf ve yoğurt",
        amount: 1,
        unit: "serving",
        kcal: 420,
        p: 28,
        c: 52,
        f: 10,
      },
      {
        name: "Tavuklu pilav",
        amount: 1,
        unit: "serving",
        kcal: 610,
        p: 48,
        c: 62,
        f: 14,
      },
      { name: "Su", amount: 500, unit: "ml", kcal: 0, p: 0, c: 0, f: 0 },
      {
        name: "Somon ve salata",
        amount: 1,
        unit: "serving",
        kcal: 540,
        p: 42,
        c: 18,
        f: 28,
      },
    ];
    let mealIndex = 1;
    for (let day = 6; day >= 0; day -= 1) {
      for (const meal of meals) {
        const id = `f1000001-0001-4001-8001-${String(mealIndex).padStart(12, "0")}`;
        await db.query(
          `INSERT INTO "NutritionEntry"
             ("id", "memberId", "loggedAt", "localDate", "name", "amount", "amountUnit",
              "energyKcal", "proteinG", "carbG", "fatG", "source", "updatedAt")
           VALUES ($1, $2, $3::timestamptz, $4::date, $5, $6, $7, $8, $9, $10, $11, 'manual', CURRENT_TIMESTAMP)
           ON CONFLICT ("id") DO NOTHING`,
          [
            id,
            MEMBER_ID,
            daysAgoIso(day, 6 + (mealIndex % 10)),
            istanbulDate(day),
            meal.name,
            meal.amount,
            meal.unit,
            crypto.encryptNumber(meal.kcal),
            crypto.encryptNumber(meal.p),
            crypto.encryptNumber(meal.c),
            crypto.encryptNumber(meal.f),
          ],
        );
        mealIndex += 1;
      }
    }
  }

  for (const userId of [MEMBER_ID, COACH_ID]) {
    await db.query(
      `INSERT INTO "SocialPreference" ("userId", "shareConsent", "unreadCount", "updatedAt")
       VALUES ($1, true, 0, CURRENT_TIMESTAMP)
       ON CONFLICT ("userId") DO UPDATE SET
         "shareConsent" = true,
         "updatedAt" = CURRENT_TIMESTAMP`,
      [userId],
    );
  }

  const postId = "aa000001-0001-4001-8001-000000000001";
  if (
    !(await exists(db, `SELECT "id" FROM "Post" WHERE "id" = $1`, [postId]))
  ) {
    await db.query(
      `INSERT INTO "Post"
         ("id", "authorId", "kind", "body", "visibility", "status", "likeCount", "commentCount", "updatedAt")
       VALUES
         ($1, $2, 'note', 'Bu hafta squat formunu koruyarak 87,5 kg gördüm. Tempo kontrollüydü.', 'members', 'visible', 1, 1, CURRENT_TIMESTAMP),
         ($3, $4, 'note', 'Planı güncelledim: cumartesi squat, overhead press ve plank var.', 'members', 'visible', 0, 0, CURRENT_TIMESTAMP)`,
      [postId, MEMBER_ID, "aa000001-0001-4001-8001-000000000002", COACH_ID],
    );
    await db.query(
      `INSERT INTO "PostLike" ("postId", "userId") VALUES ($1, $2)
       ON CONFLICT ("postId", "userId") DO NOTHING`,
      [postId, COACH_ID],
    );
    await db.query(
      `INSERT INTO "PostComment" ("id", "postId", "authorId", "body", "status", "updatedAt")
       VALUES ($1, $2, $3, 'Güzel ilerleme. Bir sonraki seansta aynı tempoyu koru.', 'visible', CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO NOTHING`,
      ["aa000001-0001-4001-8001-000000000003", postId, COACH_ID],
    );
    await db.query(
      `INSERT INTO "Notification" ("id", "userId", "type", "actorId", "entityType", "entityId")
       VALUES
         ($1, $2, 'like', $3, 'post', $4),
         ($5, $2, 'comment', $3, 'post', $4)
       ON CONFLICT ("id") DO NOTHING`,
      [
        "aa000001-0001-4001-8001-000000000004",
        MEMBER_ID,
        COACH_ID,
        postId,
        "aa000001-0001-4001-8001-000000000005",
      ],
    );
    await db.query(
      `UPDATE "SocialPreference" SET "unreadCount" = 2, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "userId" = $1`,
      [MEMBER_ID],
    );
  }

  await evaluateBadges(db, MEMBER_ID);
}

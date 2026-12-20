-- Yalnızca sahte veri. Gerçek kişi yok.
INSERT INTO "User" ("id", "email", "passwordHash", "displayName", "role", "updatedAt") VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@example.test', 'seed-hash-not-a-real-password', 'Admin Demo', 'ADMIN', CURRENT_TIMESTAMP),
  ('22222222-2222-2222-2222-222222222222', 'coach@example.test', 'seed-hash-not-a-real-password', 'Coach Demo', 'COACH', CURRENT_TIMESTAMP),
  ('33333333-3333-3333-3333-333333333333', 'member@example.test', 'seed-hash-not-a-real-password', 'Member Demo', 'MEMBER', CURRENT_TIMESTAMP);

INSERT INTO "CoachAssignment" ("id", "coachId", "memberId") VALUES
  ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');

INSERT INTO "WorkoutPlan" ("id", "memberId", "coachId", "title", "updatedAt") VALUES
  ('55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Ust vucut A', CURRENT_TIMESTAMP);

INSERT INTO "WorkoutPlanItem" ("id", "planId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder") VALUES
  ('66666666-6666-6666-6666-666666666666', '55555555-5555-5555-5555-555555555555', 1, 'Bench press', 3, 8, 1);

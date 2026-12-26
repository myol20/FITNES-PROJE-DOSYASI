-- Yalnızca sahte veri. Gerçek kişi yok.
INSERT INTO "User" ("id", "email", "passwordHash", "displayName", "role", "emailVerifiedAt", "updatedAt") VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@example.test', 'seed-hash-not-a-real-password', 'Admin Demo', 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('22222222-2222-2222-2222-222222222222', 'coach@example.test', 'seed-hash-not-a-real-password', 'Coach Demo', 'COACH', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('33333333-3333-3333-3333-333333333333', 'member@example.test', 'seed-hash-not-a-real-password', 'Member Demo', 'MEMBER', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

INSERT INTO "CoachAssignment" ("id", "coachId", "memberId") VALUES
  ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');

INSERT INTO "Exercise" ("id", "name", "muscleGroup", "equipment", "updatedAt") VALUES
  ('77777777-7777-4777-8777-777777777777', 'Bench press', 'chest', 'barbell', CURRENT_TIMESTAMP),
  ('88888888-8888-4888-8888-888888888888', 'Back squat', 'legs', 'barbell', CURRENT_TIMESTAMP),
  ('b1000001-0001-4001-8001-000000000001', 'Barbell row', 'back', 'barbell', CURRENT_TIMESTAMP),
  ('b1000001-0001-4001-8001-000000000002', 'Overhead press', 'shoulders', 'barbell', CURRENT_TIMESTAMP),
  ('b1000001-0001-4001-8001-000000000003', 'Dumbbell curl', 'arms', 'dumbbell', CURRENT_TIMESTAMP),
  ('b1000001-0001-4001-8001-000000000004', 'Plank', 'core', 'bodyweight', CURRENT_TIMESTAMP);

INSERT INTO "WorkoutPlan" ("id", "memberId", "coachId", "title", "updatedAt") VALUES
  ('55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Üst ve alt vücut', CURRENT_TIMESTAMP);

INSERT INTO "WorkoutPlanItem" ("id", "planId", "exerciseId", "dayOfWeek", "exerciseName", "targetSets", "targetReps", "sortOrder") VALUES
  ('66666666-6666-4666-8666-666666666666', '55555555-5555-5555-5555-555555555555', '77777777-7777-4777-8777-777777777777', 1, 'Bench press', 3, 8, 1);

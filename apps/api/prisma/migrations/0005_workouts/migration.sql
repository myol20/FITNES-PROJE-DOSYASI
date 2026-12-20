CREATE TABLE "Exercise" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "muscleGroup" TEXT NOT NULL,
    "equipment" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Exercise_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Exercise_name_active_key" ON "Exercise" ("name") WHERE "deletedAt" IS NULL;
CREATE INDEX "Exercise_deletedAt_name_idx" ON "Exercise"("deletedAt", "name");

ALTER TABLE "WorkoutPlanItem" ADD COLUMN "exerciseId" TEXT;
ALTER TABLE "SessionSet" ADD COLUMN "exerciseId" TEXT;

CREATE INDEX "WorkoutPlanItem_exerciseId_idx" ON "WorkoutPlanItem"("exerciseId");
CREATE INDEX "SessionSet_exerciseId_idx" ON "SessionSet"("exerciseId");
CREATE INDEX "WorkoutSession_memberId_startedAt_id_idx" ON "WorkoutSession"("memberId", "startedAt", "id");
CREATE UNIQUE INDEX "WorkoutSession_member_active_key" ON "WorkoutSession"("memberId") WHERE "finishedAt" IS NULL;

ALTER TABLE "WorkoutPlanItem" ADD CONSTRAINT "WorkoutPlanItem_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SessionSet" ADD CONSTRAINT "SessionSet_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE SET NULL ON UPDATE CASCADE;

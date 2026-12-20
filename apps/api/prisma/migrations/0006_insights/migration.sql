CREATE TABLE "InsightPreference" (
    "memberId" TEXT NOT NULL,
    "hideBodyInsights" BOOLEAN NOT NULL DEFAULT false,
    "maxSessionsPerWeek" INTEGER,
    "excludedEquipment" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InsightPreference_pkey" PRIMARY KEY ("memberId")
);

CREATE TABLE "InsightFeedback" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "insightKey" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InsightFeedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InsightFeedback_memberId_insightKey_key" ON "InsightFeedback"("memberId", "insightKey");
CREATE INDEX "InsightFeedback_memberId_idx" ON "InsightFeedback"("memberId");

ALTER TABLE "InsightPreference" ADD CONSTRAINT "InsightPreference_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InsightFeedback" ADD CONSTRAINT "InsightFeedback_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InsightPreference" ADD CONSTRAINT "InsightPreference_maxSessionsPerWeek_check" CHECK ("maxSessionsPerWeek" IS NULL OR ("maxSessionsPerWeek" >= 1 AND "maxSessionsPerWeek" <= 7));
ALTER TABLE "InsightFeedback" ADD CONSTRAINT "InsightFeedback_decision_check" CHECK ("decision" IN ('accepted', 'rejected'));

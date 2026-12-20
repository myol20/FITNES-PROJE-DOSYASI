CREATE TABLE "AiMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "topic" TEXT,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiMessage_userId_memberId_createdAt_id_idx" ON "AiMessage"("userId", "memberId", "createdAt", "id");
CREATE INDEX "AiUsage_userId_createdAt_idx" ON "AiUsage"("userId", "createdAt");

ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_role_check" CHECK ("role" IN ('user', 'assistant'));
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_content_check" CHECK (char_length("content") >= 1 AND char_length("content") <= 1200);
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_promptTokens_check" CHECK ("promptTokens" >= 0);
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_completionTokens_check" CHECK ("completionTokens" >= 0);
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_latencyMs_check" CHECK ("latencyMs" >= 0);
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_status_check" CHECK ("status" IN ('ok', 'fallback', 'rejected', 'timeout', 'invalid', 'quota'));

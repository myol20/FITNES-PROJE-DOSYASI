CREATE TABLE "OpsIncident" (
    "id" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "source" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolverId" TEXT,
    CONSTRAINT "OpsIncident_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OpsIncident_severity_check" CHECK ("severity" IN ('p0', 'p1', 'p2', 'p3')),
    CONSTRAINT "OpsIncident_status_check" CHECK ("status" IN ('open', 'investigating', 'resolved')),
    CONSTRAINT "OpsIncident_source_check" CHECK ("source" IN ('health', 'error', 'backup', 'perf', 'cost', 'retention', 'manual')),
    CONSTRAINT "OpsIncident_title_check" CHECK (char_length("title") >= 4 AND char_length("title") <= 80)
);

CREATE INDEX "OpsIncident_status_createdAt_id_idx" ON "OpsIncident"("status", "createdAt", "id");

CREATE TABLE "UserFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserFeedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserFeedback_category_check" CHECK ("category" IN ('bug', 'ux', 'performance', 'other')),
    CONSTRAINT "UserFeedback_priority_check" CHECK ("priority" IN ('p0', 'p1', 'p2', 'p3')),
    CONSTRAINT "UserFeedback_status_check" CHECK ("status" IN ('new', 'triaged', 'done', 'wontfix')),
    CONSTRAINT "UserFeedback_body_check" CHECK (char_length("body") >= 8 AND char_length("body") <= 500)
);

CREATE INDEX "UserFeedback_status_priority_createdAt_idx" ON "UserFeedback"("status", "priority", "createdAt");
CREATE INDEX "UserFeedback_userId_createdAt_id_idx" ON "UserFeedback"("userId", "createdAt", "id");

ALTER TABLE "UserFeedback" ADD CONSTRAINT "UserFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BackupCheck" (
    "id" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BackupCheck_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BackupCheck_result_check" CHECK ("result" IN ('pass', 'fail')),
    CONSTRAINT "BackupCheck_durationMs_check" CHECK ("durationMs" >= 0)
);

CREATE INDEX "BackupCheck_createdAt_id_idx" ON "BackupCheck"("createdAt", "id");

CREATE TABLE "PerfSnapshot" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "p95Ms" INTEGER NOT NULL,
    "budgetMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PerfSnapshot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PerfSnapshot_p95Ms_check" CHECK ("p95Ms" >= 0),
    CONSTRAINT "PerfSnapshot_budgetMs_check" CHECK ("budgetMs" > 0)
);

CREATE INDEX "PerfSnapshot_version_metric_createdAt_idx" ON "PerfSnapshot"("version", "metric", "createdAt");

CREATE TABLE "RetentionRun" (
    "id" TEXT NOT NULL,
    "deletedRows" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RetentionRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RetentionRun_deletedRows_check" CHECK ("deletedRows" >= 0)
);

CREATE INDEX "RetentionRun_createdAt_idx" ON "RetentionRun"("createdAt");

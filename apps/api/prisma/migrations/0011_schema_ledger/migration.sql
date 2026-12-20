CREATE TABLE IF NOT EXISTS "SchemaMigration" (
    "id" TEXT NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SchemaMigration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
  ('studioName', 'Fitnes', CURRENT_TIMESTAMP),
  ('allowPublicRegister', 'true', CURRENT_TIMESTAMP);

CREATE INDEX "User_createdAt_id_idx" ON "User"("createdAt", "id");
CREATE INDEX "User_displayName_idx" ON "User"("displayName");

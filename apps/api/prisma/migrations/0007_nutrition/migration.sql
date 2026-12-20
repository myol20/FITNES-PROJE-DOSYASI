CREATE TABLE "NutritionPreference" (
    "memberId" TEXT NOT NULL,
    "calorieGoalKcal" INTEGER,
    "proteinGoalG" INTEGER,
    "carbGoalG" INTEGER,
    "fatGoalG" INTEGER,
    "energyUnit" TEXT NOT NULL DEFAULT 'kcal',
    "massUnit" TEXT NOT NULL DEFAULT 'g',
    "timeZone" TEXT NOT NULL DEFAULT 'Europe/Istanbul',
    "reminderEnabled" BOOLEAN NOT NULL DEFAULT true,
    "reminderHour" INTEGER NOT NULL DEFAULT 20,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NutritionPreference_pkey" PRIMARY KEY ("memberId")
);

CREATE TABLE "NutritionEntry" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "localDate" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(8,2) NOT NULL,
    "amountUnit" TEXT NOT NULL,
    "energyKcal" DECIMAL(8,2) NOT NULL,
    "proteinG" DECIMAL(7,2),
    "carbG" DECIMAL(7,2),
    "fatG" DECIMAL(7,2),
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NutritionEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NutritionEntry_memberId_localDate_idx" ON "NutritionEntry"("memberId", "localDate");
CREATE INDEX "NutritionEntry_memberId_loggedAt_id_idx" ON "NutritionEntry"("memberId", "loggedAt", "id");

ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_calorieGoalKcal_check" CHECK ("calorieGoalKcal" IS NULL OR ("calorieGoalKcal" >= 800 AND "calorieGoalKcal" <= 6000));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_proteinGoalG_check" CHECK ("proteinGoalG" IS NULL OR ("proteinGoalG" >= 1 AND "proteinGoalG" <= 400));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_carbGoalG_check" CHECK ("carbGoalG" IS NULL OR ("carbGoalG" >= 1 AND "carbGoalG" <= 800));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_fatGoalG_check" CHECK ("fatGoalG" IS NULL OR ("fatGoalG" >= 1 AND "fatGoalG" <= 300));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_energyUnit_check" CHECK ("energyUnit" IN ('kcal', 'kj'));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_massUnit_check" CHECK ("massUnit" IN ('g', 'oz'));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_timeZone_check" CHECK ("timeZone" IN ('Europe/Istanbul', 'UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York'));
ALTER TABLE "NutritionPreference" ADD CONSTRAINT "NutritionPreference_reminderHour_check" CHECK ("reminderHour" >= 0 AND "reminderHour" <= 23);

ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_amount_check" CHECK ("amount" > 0 AND "amount" <= 5000);
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_amountUnit_check" CHECK ("amountUnit" IN ('g', 'ml', 'serving', 'oz'));
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_energyKcal_check" CHECK ("energyKcal" >= 0 AND "energyKcal" <= 5000);
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_proteinG_check" CHECK ("proteinG" IS NULL OR ("proteinG" >= 0 AND "proteinG" <= 500));
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_carbG_check" CHECK ("carbG" IS NULL OR ("carbG" >= 0 AND "carbG" <= 500));
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_fatG_check" CHECK ("fatG" IS NULL OR ("fatG" >= 0 AND "fatG" <= 500));
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_source_check" CHECK ("source" IN ('manual', 'estimate'));
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_name_check" CHECK (char_length("name") >= 2 AND char_length("name") <= 80);

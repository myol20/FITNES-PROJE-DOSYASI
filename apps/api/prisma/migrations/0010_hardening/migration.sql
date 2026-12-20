ALTER TABLE "Measurement" DROP CONSTRAINT IF EXISTS "Measurement_weightKg_check";
ALTER TABLE "Measurement" DROP CONSTRAINT IF EXISTS "Measurement_waistCm_check";
ALTER TABLE "Measurement" ALTER COLUMN "weightKg" TYPE TEXT USING "weightKg"::text;
ALTER TABLE "Measurement" ALTER COLUMN "waistCm" TYPE TEXT USING "waistCm"::text;
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_weightKg_check" CHECK (char_length("weightKg") >= 1);
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_waistCm_check" CHECK ("waistCm" IS NULL OR char_length("waistCm") >= 1);

ALTER TABLE "SessionSet" DROP CONSTRAINT IF EXISTS "SessionSet_weightKg_check";
ALTER TABLE "SessionSet" ALTER COLUMN "weightKg" TYPE TEXT USING "weightKg"::text;
ALTER TABLE "SessionSet" ADD CONSTRAINT "SessionSet_weightKg_check" CHECK (char_length("weightKg") >= 1);

ALTER TABLE "NutritionEntry" DROP CONSTRAINT IF EXISTS "NutritionEntry_energyKcal_check";
ALTER TABLE "NutritionEntry" DROP CONSTRAINT IF EXISTS "NutritionEntry_proteinG_check";
ALTER TABLE "NutritionEntry" DROP CONSTRAINT IF EXISTS "NutritionEntry_carbG_check";
ALTER TABLE "NutritionEntry" DROP CONSTRAINT IF EXISTS "NutritionEntry_fatG_check";
ALTER TABLE "NutritionEntry" ALTER COLUMN "energyKcal" TYPE TEXT USING "energyKcal"::text;
ALTER TABLE "NutritionEntry" ALTER COLUMN "proteinG" TYPE TEXT USING "proteinG"::text;
ALTER TABLE "NutritionEntry" ALTER COLUMN "carbG" TYPE TEXT USING "carbG"::text;
ALTER TABLE "NutritionEntry" ALTER COLUMN "fatG" TYPE TEXT USING "fatG"::text;
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_energyKcal_check" CHECK (char_length("energyKcal") >= 1);
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_proteinG_check" CHECK ("proteinG" IS NULL OR char_length("proteinG") >= 1);
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_carbG_check" CHECK ("carbG" IS NULL OR char_length("carbG") >= 1);
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_fatG_check" CHECK ("fatG" IS NULL OR char_length("fatG") >= 1);

ALTER TABLE "AiMessage" DROP CONSTRAINT IF EXISTS "AiMessage_content_check";
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_content_check" CHECK (char_length("content") >= 1 AND char_length("content") <= 4000);

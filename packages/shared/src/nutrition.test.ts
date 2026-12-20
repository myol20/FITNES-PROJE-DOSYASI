import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  gramsToDisplay,
  kcalToDisplay,
  localDateInZone,
  nutritionCreateSchema,
  nutritionListQuerySchema,
  nutritionPreferenceSchema,
  nutritionUpdateSchema,
} from "./nutrition.ts";

describe("beslenme şemaları ve birimler", () => {
  it("geçerli kaydı kabul eder, uç değerleri reddeder", () => {
    const parsed = nutritionCreateSchema.parse({
      name: "Yoğurt",
      amount: 150,
      amountUnit: "g",
      energyKcal: 90,
      proteinG: 8,
    });
    assert.equal(parsed.source, "manual");
    assert.equal(
      nutritionCreateSchema.safeParse({
        name: "Y",
        amount: 1,
        amountUnit: "g",
        energyKcal: 10,
      }).success,
      false,
    );
    assert.equal(
      nutritionCreateSchema.safeParse({
        name: "Yoğurt",
        amount: 0,
        amountUnit: "g",
        energyKcal: 10,
      }).success,
      false,
    );
    assert.equal(nutritionUpdateSchema.safeParse({}).success, false);
    assert.equal(
      nutritionListQuerySchema.safeParse({ limit: "80" }).success,
      false,
    );
  });

  it("hedefleri kullanıcı tercihine bağlar", () => {
    const parsed = nutritionPreferenceSchema.parse({
      calorieGoalKcal: 2100,
      proteinGoalG: 140,
      carbGoalG: 220,
      fatGoalG: 70,
      energyUnit: "kj",
      massUnit: "oz",
      timeZone: "Europe/Istanbul",
      reminderEnabled: true,
      reminderHour: 20,
    });
    assert.equal(parsed.calorieGoalKcal, 2100);
    assert.equal(
      nutritionPreferenceSchema.safeParse({
        calorieGoalKcal: 200,
        proteinGoalG: null,
        carbGoalG: null,
        fatGoalG: null,
        energyUnit: "kcal",
        massUnit: "g",
        timeZone: "Europe/Istanbul",
        reminderEnabled: true,
        reminderHour: 20,
      }).success,
      false,
    );
  });

  it("kcal/kJ, g/oz ve gün değişimini çevirir", () => {
    assert.equal(kcalToDisplay(100, "kcal"), 100);
    assert.equal(kcalToDisplay(100, "kj"), 418);
    assert.equal(gramsToDisplay(28.349523125, "oz"), 1);
    const instant = new Date("2026-06-15T21:30:00.000Z");
    assert.equal(localDateInZone(instant, "UTC"), "2026-06-15");
    assert.equal(localDateInZone(instant, "Europe/Istanbul"), "2026-06-16");
  });
});

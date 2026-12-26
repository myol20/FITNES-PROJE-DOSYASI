import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  insightFeedbackSchema,
  insightPreferenceSchema,
  insightQuerySchema,
} from "./insight.ts";
import {
  buildInsightReport,
  INSIGHT_DISCLAIMER,
  type InsightEngineInput,
} from "./insight-engine.ts";

const NOW = new Date("2026-12-20T12:00:00.000Z");

function baseInput(
  override: Partial<InsightEngineInput> = {},
): InsightEngineInput {
  return {
    now: NOW,
    measurements: [],
    sessions: [],
    planItemCount: 0,
    todayItems: [],
    activeSessionId: null,
    preferences: {
      hideBodyInsights: false,
      maxSessionsPerWeek: null,
      excludedEquipment: [],
    },
    rejectedKeys: [],
    acceptedKeys: [],
    ...override,
  };
}

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

describe("içgörü şemaları", () => {
  it("geçerli geri bildirim ve kısıtı kabul eder", () => {
    assert.equal(insightQuerySchema.safeParse({}).success, true);
    assert.equal(
      insightFeedbackSchema.safeParse({
        key: "rec-start-today",
        decision: "accepted",
      }).success,
      true,
    );
    assert.equal(
      insightPreferenceSchema.safeParse({
        hideBodyInsights: true,
        maxSessionsPerWeek: 3,
        excludedEquipment: ["barbell"],
      }).success,
      true,
    );
  });

  it("bilinmeyen anahtar, sınır dışı seans ve geçersiz ekipmanı reddeder", () => {
    assert.equal(
      insightFeedbackSchema.safeParse({
        key: "drop-table",
        decision: "accepted",
      }).success,
      false,
    );
    assert.equal(
      insightPreferenceSchema.safeParse({
        hideBodyInsights: false,
        maxSessionsPerWeek: 9,
        excludedEquipment: [],
      }).success,
      false,
    );
    assert.equal(
      insightPreferenceSchema.safeParse({
        hideBodyInsights: false,
        maxSessionsPerWeek: 3,
        excludedEquipment: ["rocket"],
      }).success,
      false,
    );
  });
});

describe("içgörü kural motoru", () => {
  it("veri yokken yetersizliği açıkça söyler", () => {
    const report = buildInsightReport(baseInput());
    assert.equal(report.disclaimer, INSIGHT_DISCLAIMER);
    assert.equal(report.insufficient, true);
    const weight = report.cards.find((item) => item.key === "weight-trend");
    assert.equal(weight?.status, "insufficient");
    assert.equal(weight?.summary.includes("Henüz kayıt yok"), true);
    const sessions = report.cards.find(
      (item) => item.key === "session-frequency",
    );
    assert.equal(sessions?.status, "insufficient");
  });

  it("tek ölçümden kesin eğilim iddia etmez", () => {
    const report = buildInsightReport(
      baseInput({
        measurements: [{ recordedAt: daysAgo(1), weightKg: 72.4, waistCm: 80 }],
      }),
    );
    const weight = report.cards.find((item) => item.key === "weight-trend");
    assert.equal(weight?.status, "insufficient");
    assert.equal(weight?.summary.includes("Tek kayıt"), true);
    assert.equal(weight?.summary.includes("azaldı"), false);
    assert.equal(weight?.summary.includes("arttı"), false);
  });

  it("yeterli kayıtta gerekçeli eğilim ve belirsizlik gösterir", () => {
    const report = buildInsightReport(
      baseInput({
        measurements: [
          { recordedAt: daysAgo(14), weightKg: 74, waistCm: 84 },
          { recordedAt: daysAgo(7), weightKg: 73.2, waistCm: 83 },
          { recordedAt: daysAgo(0), weightKg: 72.4, waistCm: 82 },
        ],
        sessions: [
          { startedAt: daysAgo(10), finishedAt: daysAgo(10) },
          { startedAt: daysAgo(3), finishedAt: daysAgo(3) },
        ],
        planItemCount: 2,
        todayItems: [{ equipment: "barbell" }],
      }),
    );
    const weight = report.cards.find((item) => item.key === "weight-trend");
    assert.equal(weight?.status, "ready");
    assert.equal(weight?.kind, "trend");
    assert.equal(weight?.summary.includes("eğilimdir"), true);
    assert.equal(Boolean(weight?.rationale), true);
    assert.equal(weight?.uncertainty, "high");
    const start = report.cards.find((item) => item.key === "rec-start-today");
    assert.equal(start?.actionHref, "/bugun");
  });

  it("kısıt ve red ile önerileri süzer", () => {
    const hidden = buildInsightReport(
      baseInput({
        preferences: {
          hideBodyInsights: true,
          maxSessionsPerWeek: 2,
          excludedEquipment: ["barbell"],
        },
        measurements: [
          { recordedAt: daysAgo(14), weightKg: 74, waistCm: null },
          { recordedAt: daysAgo(7), weightKg: 73, waistCm: null },
          { recordedAt: daysAgo(1), weightKg: 72, waistCm: null },
        ],
        sessions: [
          { startedAt: daysAgo(2), finishedAt: daysAgo(2) },
          { startedAt: daysAgo(1), finishedAt: daysAgo(1) },
        ],
        planItemCount: 1,
        todayItems: [{ equipment: "barbell" }],
      }),
    );
    assert.equal(
      hidden.cards.some((item) => item.key === "weight-trend"),
      false,
    );
    assert.equal(
      hidden.cards.some((item) => item.key === "rec-start-today"),
      false,
    );
    assert.equal(
      hidden.cards.some((item) => item.key === "rec-equipment-conflict"),
      true,
    );
    assert.equal(
      hidden.cards.some((item) => item.key === "rec-rest-cap"),
      true,
    );

    const rejected = buildInsightReport(
      baseInput({
        planItemCount: 1,
        todayItems: [{ equipment: "dumbbell" }],
        rejectedKeys: ["rec-start-today"],
      }),
    );
    assert.equal(
      rejected.cards.some((item) => item.key === "rec-start-today"),
      false,
    );
  });

  it("eksik kas grupları için katalogdan öneri üretir", () => {
    const report = buildInsightReport(
      baseInput({
        sessions: [
          { startedAt: daysAgo(10), finishedAt: daysAgo(10) },
          { startedAt: daysAgo(3), finishedAt: daysAgo(3) },
        ],
        trainedMuscleGroups: ["chest", "legs"],
        catalog: [
          { name: "Barbell row", muscleGroup: "back", equipment: "barbell" },
          {
            name: "Overhead press",
            muscleGroup: "shoulders",
            equipment: "barbell",
          },
          { name: "Plank", muscleGroup: "core", equipment: "bodyweight" },
          { name: "Curl", muscleGroup: "arms", equipment: "dumbbell" },
        ],
      }),
    );
    const muscle = report.cards.find(
      (item) => item.key === "rec-muscle-balance",
    );
    assert.equal(muscle?.status, "ready");
    assert.equal(muscle?.summary.includes("sırt"), true);
    assert.equal(muscle?.summary.includes("Barbell row"), true);
    assert.equal(muscle?.summary.includes("teşhis"), false);
  });

  it("tıbbi kesin tavsiye üretmez", () => {
    const report = buildInsightReport(
      baseInput({
        measurements: [
          { recordedAt: daysAgo(21), weightKg: 90, waistCm: 100 },
          { recordedAt: daysAgo(10), weightKg: 88, waistCm: 98 },
          { recordedAt: daysAgo(1), weightKg: 86, waistCm: 96 },
        ],
      }),
    );
    const text = JSON.stringify(report).toLocaleLowerCase("tr-TR");
    for (const banned of [
      "teşhis",
      "obez",
      "kalori",
      "diyet yap",
      "hastasın",
      "kesin olarak kilo",
    ]) {
      assert.equal(text.includes(banned), false, banned);
    }
    assert.equal(report.disclaimer.includes("tıbbi"), true);
  });
});

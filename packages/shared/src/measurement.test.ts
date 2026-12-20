import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  measurementChartQuerySchema,
  measurementCreateSchema,
  measurementListQuerySchema,
  measurementUpdateSchema,
} from "./measurement.ts";

describe("ölçüm şemaları", () => {
  it("geçerli kilo ve isteğe bağlı beli kabul eder", () => {
    const parsed = measurementCreateSchema.parse({
      weightKg: 72.5,
      waistCm: 81.2,
    });
    assert.equal(parsed.weightKg, 72.5);
    assert.equal(parsed.waistCm, 81.2);
  });

  it("sıfır, negatif, aşırı ve gelecek dışı uçları reddeder", () => {
    assert.equal(
      measurementCreateSchema.safeParse({ weightKg: 0 }).success,
      false,
    );
    assert.equal(
      measurementCreateSchema.safeParse({ weightKg: -4 }).success,
      false,
    );
    assert.equal(
      measurementCreateSchema.safeParse({ weightKg: 19.9 }).success,
      false,
    );
    assert.equal(
      measurementCreateSchema.safeParse({ weightKg: 401 }).success,
      false,
    );
    assert.equal(
      measurementCreateSchema.safeParse({ weightKg: 70, waistCm: 0 }).success,
      false,
    );
    assert.equal(measurementUpdateSchema.safeParse({}).success, false);
  });

  it("liste üst limitini 50 ile keser ve grafik ölçütünü doğrular", () => {
    const list = measurementListQuerySchema.parse({ limit: "20" });
    assert.equal(list.limit, 20);
    assert.equal(
      measurementListQuerySchema.safeParse({ limit: "80" }).success,
      false,
    );
    assert.equal(
      measurementChartQuerySchema.safeParse({ metric: "height" }).success,
      false,
    );
    assert.equal(
      measurementListQuerySchema.safeParse({ from: "20-12-2026" }).success,
      false,
    );
  });
});

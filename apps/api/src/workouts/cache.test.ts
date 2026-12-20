import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ExerciseCatalogCache } from "./cache.ts";

describe("katalog önbelleği", () => {
  it("TTL dolunca ve yazınca düşer", () => {
    const cache = new ExerciseCatalogCache();
    cache.set(
      [
        {
          id: "77777777-7777-7777-7777-777777777777",
          name: "Bench press",
          muscleGroup: "chest",
          equipment: "barbell",
        },
      ],
      1_000,
    );
    assert.equal(cache.get(1_000)?.length, 1);
    assert.equal(cache.get(1_000 + cache.ttlMs() + 1), null);
    cache.set(
      [
        {
          id: "77777777-7777-7777-7777-777777777777",
          name: "Bench press",
          muscleGroup: "chest",
          equipment: "barbell",
        },
      ],
      5_000,
    );
    cache.invalidate();
    assert.equal(cache.get(5_000), null);
  });
});

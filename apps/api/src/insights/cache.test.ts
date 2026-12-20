import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InsightCache } from "./cache.ts";

const report = {
  disclaimer: "x",
  insufficient: true,
  cards: [],
};

describe("içgörü önbelleği", () => {
  it("parmak izi ve TTL ile sonucu tutar, yazınca düşer", () => {
    const cache = new InsightCache();
    cache.set("m1", "fp-a", report, 1_000);
    assert.equal(cache.get("m1", "fp-a", 1_000)?.insufficient, true);
    assert.equal(cache.get("m1", "fp-b", 1_000), null);
    cache.set("m1", "fp-a", report, 2_000);
    assert.equal(cache.get("m1", "fp-a", 2_000 + cache.ttlMs() + 1), null);
    cache.set("m1", "fp-a", report, 5_000);
    cache.invalidate("m1");
    assert.equal(cache.get("m1", "fp-a", 5_000), null);
  });
});

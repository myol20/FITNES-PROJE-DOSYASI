import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentStreak } from "./badges.ts";
import { detectImageMime, looksLikeAbuse } from "./media.ts";

describe("rozet serisi ve medya", () => {
  it("ardışık günleri sayar, kopuk seriyi sıfırlar", () => {
    assert.equal(
      currentStreak(["2026-12-20", "2026-12-19", "2026-12-18"], "2026-12-20"),
      3,
    );
    assert.equal(currentStreak(["2026-12-18"], "2026-12-20"), 0);
    assert.equal(currentStreak(["2026-12-19", "2026-12-18"], "2026-12-20"), 2);
  });

  it("magic-byte ile görseli tanır, sahte türü reddeder", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
    ]);
    assert.equal(detectImageMime(jpeg), "image/jpeg");
    assert.equal(detectImageMime(png), "image/png");
    assert.equal(detectImageMime(Buffer.from("not-an-image")), null);
    assert.equal(looksLikeAbuse("normal not"), false);
    assert.equal(
      looksLikeAbuse("http://a.test http://b.test http://c.test"),
      true,
    );
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, TEST_ARGON, verifyPassword } from "./password.ts";

describe("argon2id parola", () => {
  it("özeti doğrular ve düz metni saklamaz", async () => {
    const hash = await hashPassword("GucluParola1", TEST_ARGON);
    assert.equal(hash.startsWith("$argon2id$"), true);
    assert.equal(hash.includes("GucluParola1"), false);
    assert.equal(await verifyPassword("GucluParola1", hash), true);
    assert.equal(await verifyPassword("YanlisParola1", hash), false);
  });

  it("argon olmayan özeti reddeder", async () => {
    assert.equal(
      await verifyPassword("GucluParola1", "seed-hash-not-a-real-password"),
      false,
    );
  });
});

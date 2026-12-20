import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createRawToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from "./tokens.ts";

const SECRET = "test-access-secret-value-32b";

describe("token", () => {
  it("access token imzasını doğrular", () => {
    const token = signAccessToken(
      {
        sub: "11111111-1111-1111-1111-111111111111",
        role: "MEMBER",
        sid: "22222222-2222-2222-2222-222222222222",
      },
      SECRET,
      60,
    );
    const claims = verifyAccessToken(token, SECRET);
    assert.equal(claims?.role, "MEMBER");
    assert.equal(verifyAccessToken(token, "x".repeat(32)), null);
  });

  it("süresi dolmuş tokenı reddeder", () => {
    const token = signAccessToken(
      {
        sub: "11111111-1111-1111-1111-111111111111",
        role: "ADMIN",
        sid: "22222222-2222-2222-2222-222222222222",
      },
      SECRET,
      10,
      1_000,
    );
    assert.equal(verifyAccessToken(token, SECRET, 1_020), null);
  });

  it("ham refresh tokenı hashler", () => {
    const raw = createRawToken();
    const hashed = hashToken(raw);
    assert.equal(hashed.length, 64);
    assert.notEqual(hashed, raw);
    assert.equal(hashToken(raw), hashed);
  });
});

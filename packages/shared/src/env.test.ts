import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "./env.ts";

describe("parseEnv", () => {
  it("boş girdiye güvenli varsayılan verir", () => {
    const env = parseEnv({});
    assert.equal(env.NODE_ENV, "development");
    assert.equal(env.CORS_ALLOWED_ORIGINS, "http://localhost:3000");
    assert.equal(env.DATABASE_URL, undefined);
    assert.equal(env.TRUST_PROXY, false);
  });

  it("kısa jwt sırrını reddeder", () => {
    assert.throws(() =>
      parseEnv({ JWT_ACCESS_SECRET: "kisa-sirr-yeterli-degil" }),
    );
  });

  it("yeterli uzunluktaki sırrı kabul eder", () => {
    const secret = "x".repeat(32);
    const env = parseEnv({ JWT_ACCESS_SECRET: secret });
    assert.equal(env.JWT_ACCESS_SECRET, secret);
  });
});

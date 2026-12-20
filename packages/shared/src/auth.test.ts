import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loginSchema, passwordSchema, registerSchema } from "./auth.ts";

describe("auth şemaları", () => {
  it("geçerli kaydı kabul eder ve e-postayı küçültür", () => {
    const parsed = registerSchema.parse({
      email: " Uye@Example.TEST ",
      password: "GucluParola1",
      displayName: "Deneme",
    });
    assert.equal(parsed.email, "uye@example.test");
  });

  it("kısa veya rakamsız parolayı reddeder", () => {
    assert.equal(passwordSchema.safeParse("kisa1").success, false);
    assert.equal(passwordSchema.safeParse("yalnizharflerxx").success, false);
    assert.equal(passwordSchema.safeParse("GucluParola1").success, true);
  });

  it("girişte boş parolayı reddeder", () => {
    assert.equal(
      loginSchema.safeParse({ email: "a@example.test", password: "" }).success,
      false,
    );
  });
});

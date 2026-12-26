import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { idSchema } from "./id.ts";

describe("kimlik şeması", () => {
  it("demo tohum kimliğini ve RFC UUID değerini kabul eder", () => {
    assert.equal(
      idSchema.safeParse("33333333-3333-3333-3333-333333333333").success,
      true,
    );
    assert.equal(
      idSchema.safeParse("77777777-7777-4777-8777-777777777777").success,
      true,
    );
  });

  it("kısa veya bozuk kimliği reddeder", () => {
    assert.equal(idSchema.safeParse("not-an-id").success, false);
    assert.equal(idSchema.safeParse("3333").success, false);
  });
});

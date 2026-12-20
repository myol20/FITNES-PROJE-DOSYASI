import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findSecretPatterns } from "./secrets.ts";

describe("findSecretPatterns", () => {
  it("temiz metinde eşleşme yoktur", () => {
    assert.deepEqual(findSecretPatterns("DATABASE_URL="), []);
  });

  it("aws erişim anahtarı desenini bulur", () => {
    const sample = ["AKIA", "0123456789ABCDEF"].join("");
    assert.deepEqual(findSecretPatterns(sample), ["aws-access-key"]);
  });

  it("özel anahtar bloğunu bulur", () => {
    const sample = ["-----BEGIN ", "PRIVATE KEY-----"].join("");
    assert.deepEqual(findSecretPatterns(sample), ["private-key"]);
  });
});

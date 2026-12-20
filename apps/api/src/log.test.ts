import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { logInfo, redact } from "./log.ts";

describe("log redaksiyonu", () => {
  it("parola ve token alanlarını yazmaz", () => {
    assert.equal(redact("password=GucluParola1"), "[redacted]");
    assert.equal(redact("weightKg=72.4"), "[redacted]");
    assert.equal(redact("energyKcal=90"), "[redacted]");
    assert.equal(redact("prompt=gizli"), "[redacted]");
    const chunks: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    try {
      logInfo("login_failed", {
        password: "GucluParola1",
        token: "abc",
        reason: "mismatch",
      });
    } finally {
      process.stdout.write = original;
    }
    const line = chunks.join("");
    assert.equal(line.includes("GucluParola1"), false);
    assert.equal(line.includes("abc"), false);
    assert.equal(line.includes("mismatch"), true);
  });
});

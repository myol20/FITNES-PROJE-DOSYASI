import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const architecture = readFileSync("docs/ARCHITECTURE.md", "utf8");
const data = readFileSync("docs/DATA.md", "utf8");

describe("faz 02 mimari ve veri dokümanları", () => {
  it("modül sınırları ve silme politikasını içerir", () => {
    for (const heading of ["Modüller", "Silme ve saklama"]) {
      assert.equal(architecture.includes(heading), true, heading);
    }
    assert.equal(architecture.includes("Auth"), true);
    assert.equal(architecture.includes("Measurements"), true);
    assert.equal(architecture.includes("Plans"), true);
    assert.equal(architecture.includes("Nutrition"), true);
    assert.equal(architecture.includes("Social"), true);
    assert.equal(architecture.includes("AiCoach"), true);
  });

  it("ER, sözlük, indeks, check ve kişisel veri envanterini içerir", () => {
    for (const heading of [
      "Veri sözlüğü ve ER",
      "İndeksler",
      "Check kısıtları",
      "Kişisel veri envanteri",
    ]) {
      assert.equal(data.includes(heading), true, heading);
    }
    assert.equal(data.includes("passwordHash"), true);
    assert.equal(data.includes("weightKg"), true);
    assert.equal(data.includes("tokenHash"), true);
  });
});

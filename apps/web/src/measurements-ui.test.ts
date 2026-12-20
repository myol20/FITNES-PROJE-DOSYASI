import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("ölçüm arayüzü", () => {
  it("form, grafik, boş ve tek kayıt durumlarını içerir", () => {
    const page = readFileSync("apps/web/public/olcumler.html", "utf8");
    const js = readFileSync("apps/web/public/measurements.js", "utf8");
    assert.equal(page.includes('id="weightKg"'), true);
    assert.equal(page.includes('id="chart"'), true);
    assert.equal(page.includes("list-empty"), true);
    assert.equal(page.includes("single-note"), true);
    assert.equal(page.includes("from"), true);
    assert.equal(js.includes("/measurements"), true);
    assert.equal(js.includes("/measurements/chart"), true);
    assert.equal(
      js.includes("Tekrar dene") || page.includes("Tekrar dene"),
      true,
    );
  });
});

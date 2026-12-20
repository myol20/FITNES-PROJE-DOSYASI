import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("beslenme arayüzü", () => {
  it("hızlı ekleme, hedef, uyarı ve boş durumları içerir", () => {
    const page = readFileSync("apps/web/public/beslenme.html", "utf8");
    const js = readFileSync("apps/web/public/nutrition.js", "utf8");
    assert.equal(page.includes("Hızlı ekle"), true);
    assert.equal(page.includes("quick-water"), true);
    assert.equal(page.includes("reminder-banner"), true);
    assert.equal(page.includes("estimate-banner"), true);
    assert.equal(page.includes("list-empty"), true);
    assert.equal(page.includes("Hedefleri kaydet"), true);
    assert.equal(page.includes("Tekrar dene"), true);
    assert.equal(js.includes("/nutrition/day"), true);
    assert.equal(js.includes("/nutrition/quick"), true);
    assert.equal(js.includes("/nutrition/preferences"), true);
  });
});

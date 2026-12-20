import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("analiz arayüzü", () => {
  it("gerekçe, yetersiz veri, geri bildirim ve kısıtları içerir", () => {
    const page = readFileSync("apps/web/public/analiz.html", "utf8");
    const js = readFileSync("apps/web/public/insights.js", "utf8");
    assert.equal(page.includes("insight-disclaimer"), true);
    assert.equal(page.includes("insight-insufficient"), true);
    assert.equal(page.includes("Kısıtları kaydet"), true);
    assert.equal(page.includes("Tekrar dene"), true);
    assert.equal(js.includes("/insights"), true);
    assert.equal(js.includes("/insights/feedback"), true);
    assert.equal(js.includes("Gerekçe:"), true);
    assert.equal(js.includes("Kabul et"), true);
    assert.equal(js.includes("Reddet"), true);
  });
});

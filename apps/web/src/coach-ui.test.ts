import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("koç arayüzü", () => {
  it("akış, kota, yedek ve anahtar sızıntısı olmadan durur", () => {
    const page = readFileSync("apps/web/public/koc.html", "utf8");
    const js = readFileSync("apps/web/public/coach.js", "utf8");
    assert.equal(page.includes("coach-disclaimer"), true);
    assert.equal(page.includes("coach-quota"), true);
    assert.equal(page.includes("Tekrar dene"), true);
    assert.equal(page.includes("microphone"), false);
    assert.equal(js.includes("/ai/coach"), true);
    assert.equal(js.includes("text/event-stream"), true);
    assert.equal(js.includes("AI_API_KEY"), false);
    assert.equal(js.includes("Koç yazıyor"), true);
    assert.equal(page.includes("getUserMedia"), false);
  });
});

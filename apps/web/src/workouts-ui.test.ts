import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("antrenman arayüzü", () => {
  it("bugün, seans, ilerleme ve boş durumları içerir", () => {
    const today = readFileSync("apps/web/public/bugun.html", "utf8");
    const session = readFileSync("apps/web/public/seans.html", "utf8");
    const history = readFileSync("apps/web/public/gecmis.html", "utf8");
    const js = readFileSync("apps/web/public/workouts.js", "utf8");
    assert.equal(today.includes("Seansı başlat"), true);
    assert.equal(session.includes("progress-bar"), true);
    assert.equal(session.includes("Seansı bitir"), true);
    assert.equal(history.includes("record-list"), true);
    assert.equal(js.includes("/plans/today"), true);
    assert.equal(js.includes("/sessions"), true);
    assert.equal(today.includes("Tekrar dene"), true);
  });
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("antrenman arayüzü", () => {
  it("bugün, seans, ilerleme ve boş durumları içerir", () => {
    const today = readFileSync("apps/web/public/bugun.html", "utf8");
    const session = readFileSync("apps/web/public/seans.html", "utf8");
    const history = readFileSync("apps/web/public/gecmis.html", "utf8");
    const coach = readFileSync("apps/web/public/antrenor.html", "utf8");
    const js = readFileSync("apps/web/public/workouts.js", "utf8");
    const auth = readFileSync("apps/web/public/auth.js", "utf8");
    assert.equal(today.includes("Seansı başlat"), true);
    assert.equal(session.includes("progress-bar"), true);
    assert.equal(session.includes("Seansı bitir"), true);
    assert.equal(history.includes("record-list"), true);
    assert.equal(js.includes("/plans/today"), true);
    assert.equal(js.includes("/sessions"), true);
    assert.equal(today.includes("Tekrar dene"), true);
    assert.equal(coach.includes("Yeni üye ekle"), true);
    assert.equal(coach.includes("Mevcut üyelerim"), true);
    assert.equal(coach.includes("Antrenmanda olanlar"), true);
    assert.equal(js.includes('"/workouts/members"'), true);
    assert.equal(auth.includes('role === "COACH" ? "/antrenor"'), true);
  });
});

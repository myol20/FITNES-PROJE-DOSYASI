import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("bakım arayüzü", () => {
  it("sağlık, yedek, geri bildirim ve boş durumları içerir", () => {
    const page = readFileSync("apps/web/public/yonetim-bakim.html", "utf8");
    const form = readFileSync("apps/web/public/geri-bildirim.html", "utf8");
    const js = readFileSync("apps/web/public/ops.js", "utf8");
    const profile = readFileSync("apps/web/public/profil.html", "utf8");
    assert.equal(page.includes("Yedek doğrula"), true);
    assert.equal(page.includes("feedback-empty"), true);
    assert.equal(page.includes("Tekrar dene"), true);
    assert.equal(form.includes('id="feedback-form"'), true);
    assert.equal(js.includes("/admin/ops/backup-check"), true);
    assert.equal(js.includes("/feedback"), true);
    assert.equal(profile.includes("/geri-bildirim"), true);
  });
});

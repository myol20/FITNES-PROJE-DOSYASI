import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("sosyal arayüz", () => {
  it("gizlilik, rıza, iyimser beğeni ve boş durumları içerir", () => {
    const page = readFileSync("apps/web/public/akis.html", "utf8");
    const notes = readFileSync("apps/web/public/bildirimler.html", "utf8");
    const mod = readFileSync("apps/web/public/yonetim-moderasyon.html", "utf8");
    const js = readFileSync("apps/web/public/social.js", "utf8");
    assert.equal(page.includes("Paylaşıma açık rıza veriyorum"), true);
    assert.equal(page.includes("Yalnızca ben"), true);
    assert.equal(page.includes("feed-empty"), true);
    assert.equal(page.includes("Tekrar dene"), true);
    assert.equal(notes.includes("Tümünü okundu say"), true);
    assert.equal(mod.includes("Moderasyon"), true);
    assert.equal(js.includes("/social/feed"), true);
    assert.equal(js.includes("aria-pressed"), true);
    assert.equal(js.includes("/social/media/"), true);
    assert.equal(js.includes('img.loading = "lazy"'), true);
    assert.equal(js.includes('img.decoding = "async"'), true);
  });
});

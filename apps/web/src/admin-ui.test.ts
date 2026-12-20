import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("yönetim arayüzü", () => {
  it("arama, filtre, boş durum ve onay diyaloğunu içerir", () => {
    const page = readFileSync("apps/web/public/yonetim.html", "utf8");
    const js = readFileSync("apps/web/public/admin.js", "utf8");
    assert.equal(page.includes('id="q"'), true);
    assert.equal(page.includes('id="status"'), true);
    assert.equal(page.includes("list-empty"), true);
    assert.equal(page.includes("close-dialog"), true);
    assert.equal(js.includes("/admin/users"), true);
    assert.equal(
      js.includes("Tekrar dene") || page.includes("Tekrar dene"),
      true,
    );
  });
});

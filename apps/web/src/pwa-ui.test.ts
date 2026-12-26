import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("PWA kabuğu", () => {
  it("manifest, service worker ve API atlama kurallarını içerir", () => {
    const manifest = readFileSync(
      "apps/web/public/manifest.webmanifest",
      "utf8",
    );
    const sw = readFileSync("apps/web/public/sw.js", "utf8");
    const login = readFileSync("apps/web/public/giris.html", "utf8");
    assert.equal(manifest.includes('"start_url": "/giris"'), true);
    assert.equal(sw.includes('request.method !== "GET"'), true);
    assert.equal(sw.includes('"/auth"'), true);
    assert.equal(sw.includes("Authorization"), true);
    assert.equal(login.includes("/manifest.webmanifest"), true);
    assert.equal(login.includes("/pwa.js"), true);
  });
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("auth arayüzü", () => {
  it("parola göster/gizle ve oturum uyarısını içerir", () => {
    const login = readFileSync("apps/web/public/giris.html", "utf8");
    const register = readFileSync("apps/web/public/kayit.html", "utf8");
    const js = readFileSync("apps/web/public/auth.js", "utf8");
    const profile = readFileSync("apps/web/public/profil.html", "utf8");
    assert.equal(login.includes("verify-resend"), true);
    assert.equal(register.includes("verify-link"), true);
    assert.equal(login.includes("toggle-password"), true);
    assert.equal(login.includes("Göster"), true);
    assert.equal(js.includes("session-banner"), true);
    assert.equal(profile.includes("session-banner"), true);
    assert.equal(profile.includes("Oturumu yenile"), true);
  });

  it("auth.js API öneki ile çakışmaz", () => {
    const http = readFileSync("apps/api/src/auth/http.ts", "utf8");
    assert.equal(http.includes('url.pathname.startsWith("/auth/")'), true);
  });
});

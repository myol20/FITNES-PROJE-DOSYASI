import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ux = readFileSync("docs/UX.md", "utf8");
const proto = readFileSync("docs/ux/prototip.html", "utf8");

describe("faz 01 ux docs", () => {
  it("izin, akış, sitemap, token, 5 durum, a11y ve gizlilik başlıklarını içerir", () => {
    for (const heading of [
      "Rol ve izin matrisi",
      "Ana akışlar",
      "Sitemap",
      "Tasarım sistemi",
      "Beş durum",
      "WCAG 2.2 AA",
      "Veri minimizasyonu",
    ]) {
      assert.equal(ux.includes(heading), true, heading);
    }
  });

  it("prototip mobil kabuk ve 44px dokunma hedefini taşır", () => {
    assert.equal(proto.includes('lang="tr"'), true);
    assert.equal(proto.includes("--tap: 44px"), true);
    assert.equal(proto.includes("Seansı başlat"), true);
  });
});

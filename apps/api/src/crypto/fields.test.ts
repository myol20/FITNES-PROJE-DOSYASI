import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FieldCrypto, loadFieldCrypto } from "./fields.ts";

describe("FieldCrypto", () => {
  const crypto = new FieldCrypto("t".repeat(32));

  it("metni şifreler ve çözer; düz metin sızmaz", () => {
    const packed = crypto.encryptText("72.4");
    assert.equal(packed.startsWith("v1."), true);
    assert.equal(packed.includes("72.4"), false);
    assert.equal(crypto.decryptText(packed), "72.4");
    assert.equal(crypto.decryptNumber(packed), 72.4);
  });

  it("eski düz sayı satırını okur", () => {
    assert.equal(crypto.decryptNumber("80.5"), 80.5);
    assert.equal(crypto.decryptOptionalNumber(null), null);
  });

  it("üretimde kısa anahtarı reddeder", () => {
    assert.throws(() =>
      loadFieldCrypto({ nodeEnv: "production", secret: undefined }),
    );
  });
});

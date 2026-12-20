import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { encodeBody } from "./compress.ts";

describe("sıkıştırma", () => {
  it("küçük gövdeyi olduğu gibi bırakır", () => {
    const body = Buffer.from("ok");
    const encoded = encodeBody("gzip, br", body);
    assert.equal(encoded.encoding, undefined);
    assert.equal(encoded.body.equals(body), true);
  });

  it("brotli tercih eder ve gzip yedekler", () => {
    const body = Buffer.from("fitnes-".repeat(80));
    const br = encodeBody("gzip, deflate, br", body);
    assert.equal(br.encoding, "br");
    assert.equal(brotliDecompressSync(br.body).equals(body), true);

    const gzip = encodeBody("gzip", body);
    assert.equal(gzip.encoding, "gzip");
    assert.equal(gunzipSync(gzip.body).equals(body), true);
  });
});

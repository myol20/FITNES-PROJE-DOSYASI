import assert from "node:assert/strict";
import { request } from "node:http";
import { describe, it } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import { createTestApp } from "./app.ts";

function getBrotli(
  port: number,
  path: string,
): Promise<{
  status: number;
  encoding: string | undefined;
  cache: string | undefined;
  body: Buffer;
}> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: { "Accept-Encoding": "br" },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            encoding:
              typeof res.headers["content-encoding"] === "string"
                ? res.headers["content-encoding"]
                : undefined,
            cache:
              typeof res.headers["cache-control"] === "string"
                ? res.headers["cache-control"]
                : undefined,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("statik sıkıştırma", () => {
  it("giriş sayfasını brotli ile döner", async () => {
    const app = await createTestApp();
    await new Promise<void>((resolve) => {
      app.server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = app.server.address();
    if (!address || typeof address === "string") {
      throw new Error("port yok");
    }
    try {
      const response = await getBrotli(address.port, "/giris");
      assert.equal(response.status, 200);
      assert.equal(response.encoding, "br");
      const html = brotliDecompressSync(response.body).toString("utf8");
      assert.equal(html.includes("Giriş"), true);
      assert.equal(response.cache, "no-cache");
    } finally {
      await app.close();
    }
  });
});

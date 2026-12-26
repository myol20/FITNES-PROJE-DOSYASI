import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAllowedCorsOrigin } from "./cors-origin.ts";

const allow = ["http://localhost:3000"];

describe("CORS origin", () => {
  it("üretimde yalnızca allowlist kabul eder", () => {
    assert.equal(
      isAllowedCorsOrigin("http://localhost:3000", allow, {
        nodeEnv: "production",
        port: 3000,
      }),
      true,
    );
    assert.equal(
      isAllowedCorsOrigin("http://192.168.1.9:3000", allow, {
        nodeEnv: "production",
        port: 3000,
      }),
      false,
    );
  });

  it("geliştirmede aynı porttaki özel LAN kökenini kabul eder", () => {
    assert.equal(
      isAllowedCorsOrigin("http://192.168.1.9:3000", allow, {
        nodeEnv: "development",
        port: 3000,
      }),
      true,
    );
    assert.equal(
      isAllowedCorsOrigin("http://10.0.0.8:3000", allow, {
        nodeEnv: "development",
        port: 3000,
      }),
      true,
    );
    assert.equal(
      isAllowedCorsOrigin("https://evil.example", allow, {
        nodeEnv: "development",
        port: 3000,
      }),
      false,
    );
    assert.equal(
      isAllowedCorsOrigin("http://192.168.1.9:3001", allow, {
        nodeEnv: "development",
        port: 3000,
      }),
      false,
    );
    assert.equal(
      isAllowedCorsOrigin("http://8.8.8.8:3000", allow, {
        nodeEnv: "development",
        port: 3000,
      }),
      false,
    );
  });
});

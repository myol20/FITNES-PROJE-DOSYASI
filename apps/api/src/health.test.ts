import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getHealth } from "./health.ts";

describe("getHealth", () => {
  it("ok durumu döner", () => {
    assert.deepEqual(getHealth(), { status: "ok" });
  });
});

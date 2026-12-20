import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { webShell } from "./shell.ts";

describe("webShell", () => {
  it("mobil öncelikli ürün kabuğunu tanımlar", () => {
    assert.equal(webShell.product, "Fitnes");
    assert.equal(webShell.viewport, "mobile-first");
  });
});

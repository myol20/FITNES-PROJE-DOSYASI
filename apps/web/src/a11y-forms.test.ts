import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const PUBLIC_DIR = "apps/web/public";

function htmlFiles(): string[] {
  return readdirSync(PUBLIC_DIR)
    .filter((name) => name.endsWith(".html"))
    .map((name) => join(PUBLIC_DIR, name));
}

function controlIds(html: string): Array<{ id: string; hidden: boolean }> {
  const found: Array<{ id: string; hidden: boolean }> = [];
  const pattern = /<(input|select|textarea)\b([^>]*)>/gi;
  let match = pattern.exec(html);
  while (match) {
    const attrs = match[2] ?? "";
    const idMatch = attrs.match(/\bid="([^"]+)"/);
    const hidden = /\btype="hidden"/.test(attrs);
    if (idMatch?.[1]) {
      found.push({ id: idMatch[1], hidden });
    } else if (!hidden) {
      const wrapped = new RegExp(
        `<label\\b[^>]*>[\\s\\S]*?<${match[1]}\\b${attrs.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        "i",
      );
      assert.equal(
        wrapped.test(html) ||
          /<label\b[^>]*>[\s\S]*?<input\b[^>]*type="checkbox"/.test(html),
        true,
      );
    }
    match = pattern.exec(html);
  }
  return found;
}

function hasLabel(html: string, id: string): boolean {
  if (html.includes(`for="${id}"`)) {
    return true;
  }
  return new RegExp(
    `<label\\b[^>]*>[\\s\\S]*?\\bid="${id}"[\\s\\S]*?</label>`,
    "i",
  ).test(html);
}

describe("erişilebilirlik ve form", () => {
  it("tüm sayfalarda dil, viewport ve etiket vardır", () => {
    for (const file of htmlFiles()) {
      const html = readFileSync(file, "utf8");
      assert.equal(html.includes('lang="tr"'), true, file);
      assert.equal(
        html.includes(
          'name="viewport" content="width=device-width, initial-scale=1"',
        ),
        true,
        file,
      );
      assert.equal(html.includes("<h1>"), true, file);
      for (const control of controlIds(html)) {
        if (control.hidden) {
          continue;
        }
        assert.equal(
          hasLabel(html, control.id),
          true,
          `${file} #${control.id}`,
        );
      }
    }
  });

  it("kritik formlar zorunlu alan ve çift gönderim kilidi taşır", () => {
    const login = readFileSync("apps/web/public/giris.html", "utf8");
    const register = readFileSync("apps/web/public/kayit.html", "utf8");
    const measure = readFileSync("apps/web/public/olcumler.html", "utf8");
    const authJs = readFileSync("apps/web/public/auth.js", "utf8");
    const measureJs = readFileSync("apps/web/public/measurements.js", "utf8");
    const workoutJs = readFileSync("apps/web/public/workouts.js", "utf8");
    assert.equal(login.includes("required"), true);
    assert.equal(register.includes('minlength="12"'), true);
    assert.equal(measure.includes('min="20"'), true);
    assert.equal(measure.includes('max="400"'), true);
    assert.equal(authJs.includes("button.disabled = busy"), true);
    assert.equal(measureJs.includes("button.disabled = true"), true);
    assert.equal(workoutJs.includes("start.disabled = true"), true);
    assert.equal(workoutJs.includes("finish.disabled = true"), true);
  });

  it("odak, dokunma hedefi ve azaltılmış hareket tanımlıdır", () => {
    const css = readFileSync("apps/web/public/tokens.css", "utf8");
    assert.equal(css.includes(":focus-visible"), true);
    assert.equal(css.includes("--tap: 44px"), true);
    assert.equal(css.includes("prefers-reduced-motion"), true);
  });
});

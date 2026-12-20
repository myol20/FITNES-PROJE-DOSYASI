import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  socialPostCreateSchema,
  socialPostUpdateSchema,
  socialPreferenceSchema,
  socialReportSchema,
} from "./social.ts";

describe("sosyal şemalar", () => {
  it("varsayılan gizliliği özel tutar ve rızasız paylaşımı reddeder", () => {
    const parsed = socialPostCreateSchema.parse({
      body: "Bugün antrenman tamam.",
    });
    assert.equal(parsed.visibility, "private");
    assert.equal(parsed.kind, "note");
    assert.equal(
      socialPostCreateSchema.safeParse({
        body: "Herkese açık deneme",
        visibility: "members",
      }).success,
      false,
    );
    assert.equal(
      socialPostCreateSchema.safeParse({
        body: "Herkese açık deneme",
        visibility: "members",
        consent: true,
      }).success,
      true,
    );
  });

  it("kısa metin, geçersiz güncelleme ve rapor nedenini reddeder", () => {
    assert.equal(socialPostCreateSchema.safeParse({ body: "" }).success, false);
    assert.equal(socialPostUpdateSchema.safeParse({}).success, false);
    assert.equal(
      socialPostUpdateSchema.safeParse({ visibility: "coach" }).success,
      false,
    );
    assert.equal(
      socialPreferenceSchema.parse({ shareConsent: false }).shareConsent,
      false,
    );
    assert.equal(
      socialReportSchema.safeParse({
        targetType: "post",
        targetId: "11111111-1111-4111-8111-111111111111",
        reason: "spam",
      }).success,
      true,
    );
  });
});

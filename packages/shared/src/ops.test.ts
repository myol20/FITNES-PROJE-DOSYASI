import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultFeedbackPriority,
  feedbackCreateSchema,
  incidentCreateSchema,
} from "./ops.ts";

describe("ops şemaları", () => {
  it("geri bildirimi doğrular ve öncelik atar", () => {
    const parsed = feedbackCreateSchema.parse({
      category: "bug",
      body: "Ölçüm kaydı kayboluyor.",
    });
    assert.equal(parsed.category, "bug");
    assert.equal(defaultFeedbackPriority("bug"), "p1");
    assert.equal(defaultFeedbackPriority("ux"), "p2");
    assert.equal(defaultFeedbackPriority("other"), "p3");
  });

  it("kısa metni ve geçersiz olayı reddeder", () => {
    assert.equal(
      feedbackCreateSchema.safeParse({ category: "bug", body: "kısa" }).success,
      false,
    );
    assert.equal(
      incidentCreateSchema.safeParse({ severity: "p9", title: "ab" }).success,
      false,
    );
  });
});

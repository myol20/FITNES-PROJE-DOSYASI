import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_MESSAGE_MAX,
  aiCoachRequestSchema,
  aiHistoryQuerySchema,
  aiModelOutputSchema,
} from "./ai.ts";

describe("ai şeması", () => {
  it("koç isteğini doğrular, uzun metni reddeder", () => {
    const ok = aiCoachRequestSchema.safeParse({
      message: "Bugünkü planım nedir?",
    });
    assert.equal(ok.success, true);
    const empty = aiCoachRequestSchema.safeParse({ message: "   " });
    assert.equal(empty.success, false);
    const tooLong = aiCoachRequestSchema.safeParse({
      message: "a".repeat(AI_MESSAGE_MAX + 1),
    });
    assert.equal(tooLong.success, false);
  });

  it("model çıktısını şema ile kabul eder, yabancı alanı düşürür", () => {
    const parsed = aiModelOutputSchema.safeParse({
      reply: "Bugün üst vücut planın var.",
      topic: "training",
      suggestedActions: [{ label: "Bugün", href: "/bugun" }],
    });
    assert.equal(parsed.success, true);
    const badHref = aiModelOutputSchema.safeParse({
      reply: "Bak",
      topic: "training",
      suggestedActions: [{ label: "Dış", href: "https://evil.test" }],
    });
    assert.equal(badHref.success, false);
    const badTopic = aiModelOutputSchema.safeParse({
      reply: "Bak",
      topic: "medical",
    });
    assert.equal(badTopic.success, false);
  });

  it("geçmiş sorgusunda limiti 20 ile keser", () => {
    const parsed = aiHistoryQuerySchema.safeParse({ limit: "20" });
    assert.equal(parsed.success, true);
    const over = aiHistoryQuerySchema.safeParse({ limit: "21" });
    assert.equal(over.success, false);
  });
});

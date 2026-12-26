import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { wrapUserPayload } from "./prompt.ts";
import { MockAiProvider } from "./provider.ts";

const contextJson = JSON.stringify({
  actorRole: "MEMBER",
  todayPlan: [{ name: "Bench press", sets: 3, reps: 8 }],
  sessionsLast7Days: 2,
  nutritionToday: { totalKcal: 1450, goalKcal: 2200 },
});

async function ask(message: string): Promise<{
  reply: string;
  topic: string;
}> {
  const provider = new MockAiProvider();
  const result = await provider.complete({
    messages: [
      { role: "system", content: "system" },
      {
        role: "user",
        content: wrapUserPayload({ question: message, contextJson }),
      },
    ],
    maxOutputTokens: 400,
    timeoutMs: 1000,
  });
  return JSON.parse(result.text) as { reply: string; topic: string };
}

describe("mock koç yanıtı", () => {
  it("farklı sorulara bağlama göre farklı yanıt üretir", async () => {
    const plan = await ask("Bugünkü planım nedir?");
    const rest = await ask("Dinlenme gününde ne yapmalıyım?");
    const food = await ask("Kaç kalori aldım?");
    assert.equal(plan.topic, "training");
    assert.equal(plan.reply.includes("Bench press"), true);
    assert.equal(rest.topic, "recovery");
    assert.equal(food.topic, "nutrition");
    assert.equal(food.reply.includes("1450"), true);
    assert.notEqual(plan.reply, rest.reply);
    assert.notEqual(plan.reply, food.reply);
    assert.notEqual(rest.reply, food.reply);
    const press = await ask("Overhead press sırasında belimi nasıl korurum?");
    assert.equal(press.topic, "training");
    assert.equal(press.reply.includes("Ölçümler"), false);
  });
});

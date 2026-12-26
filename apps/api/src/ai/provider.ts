import { extractJsonObject, foldTurkish } from "./prompt.ts";

export type AiChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type AiCompleteRequest = {
  messages: AiChatMessage[];
  maxOutputTokens: number;
  timeoutMs: number;
};

export type AiCompleteResult = {
  text: string;
  promptTokens: number;
  completionTokens: number;
};

export type AiProvider = {
  readonly name: string;
  complete: (request: AiCompleteRequest) => Promise<AiCompleteResult>;
};

export class AiProviderError extends Error {
  readonly code: "timeout" | "unavailable" | "quota" | "invalid";

  constructor(code: "timeout" | "unavailable" | "quota" | "invalid") {
    super(code);
    this.code = code;
  }
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

type MockPlanItem = { name: string; sets: number; reps: number };
type MockSafeContext = {
  todayPlan: MockPlanItem[];
  sessionsLast7Days: number;
  nutritionToday: { totalKcal: number; goalKcal: number | null } | null;
};

function clip(text: string, max: number): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (trimmed.length <= max) {
    return trimmed;
  }
  return trimmed.slice(0, max - 1).trimEnd() + "…";
}

function extractUserQuestion(content: string): string {
  const match = content.match(
    /<user_question>\s*([\s\S]*?)\s*<\/user_question>/,
  );
  return (match?.[1] ?? content).trim();
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseSafeContext(content: string): MockSafeContext {
  const parsed = extractJsonObject(content);
  if (!parsed || typeof parsed !== "object") {
    return { todayPlan: [], sessionsLast7Days: 0, nutritionToday: null };
  }
  const row = parsed as Record<string, unknown>;
  const todayPlan = Array.isArray(row.todayPlan)
    ? row.todayPlan
        .filter((item): item is Record<string, unknown> => {
          return typeof item === "object" && item !== null;
        })
        .map((item) => ({
          name: typeof item.name === "string" ? item.name : "Hareket",
          sets: asNumber(item.sets),
          reps: asNumber(item.reps),
        }))
        .slice(0, 12)
    : [];
  const nutritionRaw = row.nutritionToday;
  let nutritionToday: MockSafeContext["nutritionToday"] = null;
  if (nutritionRaw && typeof nutritionRaw === "object") {
    const nutrition = nutritionRaw as Record<string, unknown>;
    nutritionToday = {
      totalKcal: asNumber(nutrition.totalKcal),
      goalKcal:
        nutrition.goalKcal === null || nutrition.goalKcal === undefined
          ? null
          : asNumber(nutrition.goalKcal),
    };
  }
  return {
    todayPlan,
    sessionsLast7Days: asNumber(row.sessionsLast7Days),
    nutritionToday,
  };
}

function planSummary(plan: MockPlanItem[]): string {
  if (!plan.length) {
    return "Bugün için planda hareket görünmüyor.";
  }
  return (
    "Bugünkü planın: " +
    plan.map((item) => `${item.name} ${item.sets}×${item.reps}`).join(", ") +
    "."
  );
}

function nutritionSummary(
  nutrition: MockSafeContext["nutritionToday"],
): string {
  if (!nutrition) {
    return "Beslenme özeti şu an kapalı veya henüz kayıt yok.";
  }
  const total = Math.round(nutrition.totalKcal);
  if (nutrition.goalKcal === null) {
    return `Bugün kayıtlı toplam ${total} kcal.`;
  }
  return `Bugün kayıtlı toplam ${total} kcal, hedefin ${Math.round(nutrition.goalKcal)} kcal.`;
}

function mockCoachOutput(payload: string): {
  reply: string;
  topic: "training" | "nutrition" | "recovery" | "other";
  suggestedActions: Array<{ label: string; href: string }>;
} {
  const question = extractUserQuestion(payload);
  const asked = clip(question, 80);
  const folded = foldTurkish(question);
  const context = parseSafeContext(payload);
  const sessions = `Son 7 günde ${context.sessionsLast7Days} seans kaydın var.`;

  if (/(beslen|kalori|\bkcal\b|ogun|protein|makro|\bsu\b|yemek)/.test(folded)) {
    return {
      topic: "nutrition",
      reply: clip(
        `${nutritionSummary(context.nutritionToday)} “${asked}” için öğün veya su kaydını Beslenme sayfasından güncelleyebilirsin.`,
        1200,
      ),
      suggestedActions: [{ label: "Beslenme", href: "/beslenme" }],
    };
  }
  if (
    /(dinlen|\buyku\b|yorgun|toparlan|mobilite|esneme|recovery)/.test(folded)
  ) {
    return {
      topic: "recovery",
      reply: clip(
        `${sessions} “${asked}” için dinlenme gününde kısa yürüyüş, uyku ve hafif mobilite yeterli. Ağrı artarsa antrenmanı bırakıp bir uzmana danış.`,
        1200,
      ),
      suggestedActions: [{ label: "Bugün", href: "/bugun" }],
    };
  }
  if (/(olcum|\bkilo\b|\bbel\b|tarti|\bcevre\b)/.test(folded)) {
    return {
      topic: "other",
      reply: clip(
        `“${asked}” için ölçümlerini Ölçümler sayfasından takip et. Koç özetinde kilo değeri yok; kayıt ekledikçe Analiz eğilimi netleşir.`,
        1200,
      ),
      suggestedActions: [{ label: "Ölçümler", href: "/olcumler" }],
    };
  }
  return {
    topic: "training",
    reply: clip(
      `${planSummary(context.todayPlan)} ${sessions} “${asked}” için bugünkü hareketleri kontrollü tempo ile tamamla ve formu koru.`,
      1200,
    ),
    suggestedActions: [
      { label: "Bugün", href: "/bugun" },
      { label: "Plan", href: "/plan" },
    ],
  };
}

export class MockAiProvider implements AiProvider {
  readonly name = "mock";
  lastMessages: AiChatMessage[] = [];
  delayMs = 0;
  failWith: "timeout" | "unavailable" | "invalid" | "leak" | null = null;

  async complete(request: AiCompleteRequest): Promise<AiCompleteResult> {
    this.lastMessages = request.messages.map((item) => ({ ...item }));
    if (this.delayMs > 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, this.delayMs);
      });
    }
    if (this.failWith === "timeout") {
      throw new AiProviderError("timeout");
    }
    if (this.failWith === "unavailable") {
      throw new AiProviderError("unavailable");
    }
    const user = [...request.messages]
      .reverse()
      .find((item) => item.role === "user");
    const question = user?.content ?? "";
    if (this.failWith === "invalid" || question.includes("__invalid__")) {
      return {
        text: "bu json değil",
        promptTokens: 8,
        completionTokens: 4,
      };
    }
    if (this.failWith === "leak" || question.includes("__leak__")) {
      return {
        text: JSON.stringify({
          reply: request.messages[0]?.content ?? "secret",
          topic: "other",
        }),
        promptTokens: 8,
        completionTokens: 8,
      };
    }
    const output = mockCoachOutput(question);
    const text = JSON.stringify(output);
    return {
      text,
      promptTokens: estimateTokens(
        request.messages.map((item) => item.content).join("\n"),
      ),
      completionTokens: estimateTokens(text),
    };
  }
}

type OpenAiChoice = {
  message?: { content?: string | null };
};

type OpenAiResponse = {
  choices?: OpenAiChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

function isOpenAiResponse(value: unknown): value is OpenAiResponse {
  return typeof value === "object" && value !== null;
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly name = "openai";
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(options: { apiKey: string; baseUrl: string; model: string }) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.model = options.model;
  }

  async complete(request: AiCompleteRequest): Promise<AiCompleteResult> {
    const first = await this.once(request);
    if (first.ok) {
      return first.value;
    }
    if (first.retry) {
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      const second = await this.once(request);
      if (second.ok) {
        return second.value;
      }
      throw new AiProviderError(second.code);
    }
    throw new AiProviderError(first.code);
  }

  private async once(
    request: AiCompleteRequest,
  ): Promise<
    | { ok: true; value: AiCompleteResult }
    | { ok: false; retry: boolean; code: "timeout" | "unavailable" | "quota" }
  > {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          messages: request.messages,
          max_tokens: request.maxOutputTokens,
          temperature: 0.2,
          response_format: { type: "json_object" },
          stream: false,
        }),
        signal: controller.signal,
      });
      if (response.status === 429) {
        return { ok: false, retry: false, code: "quota" };
      }
      if (response.status >= 500) {
        return { ok: false, retry: true, code: "unavailable" };
      }
      if (!response.ok) {
        return { ok: false, retry: false, code: "unavailable" };
      }
      const payload: unknown = await response.json();
      if (!isOpenAiResponse(payload)) {
        return { ok: false, retry: false, code: "unavailable" };
      }
      const text = payload.choices?.[0]?.message?.content ?? "";
      return {
        ok: true,
        value: {
          text,
          promptTokens: payload.usage?.prompt_tokens ?? 0,
          completionTokens: payload.usage?.completion_tokens ?? 0,
        },
      };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return { ok: false, retry: false, code: "timeout" };
      }
      return { ok: false, retry: true, code: "unavailable" };
    } finally {
      clearTimeout(timer);
    }
  }
}

export class UnavailableAiProvider implements AiProvider {
  readonly name = "openai";

  complete(): Promise<AiCompleteResult> {
    return Promise.reject(new AiProviderError("unavailable"));
  }
}

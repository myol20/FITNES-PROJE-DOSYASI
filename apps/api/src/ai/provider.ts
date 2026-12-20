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
    const reply = question.includes("beslenme")
      ? "Bugünkü beslenme kaydına bakıp hedefine göre öğün ekleyebilirsin."
      : "Bugünkü planına sadık kal; setleri kontrollü tamamla.";
    const text = JSON.stringify({
      reply,
      topic: question.includes("beslenme") ? "nutrition" : "training",
      suggestedActions: [{ label: "Bugün", href: "/bugun" }],
    });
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

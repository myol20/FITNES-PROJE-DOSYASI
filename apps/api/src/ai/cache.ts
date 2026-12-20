import {
  AI_CACHE_TTL_MS,
  type AiModelOutput,
} from "../../../../packages/shared/src/ai.ts";

type CacheEntry = {
  until: number;
  output: AiModelOutput;
};

export class AiCache {
  private readonly items = new Map<string, CacheEntry>();

  get(key: string, now = Date.now()): AiModelOutput | null {
    const current = this.items.get(key);
    if (!current || current.until <= now) {
      this.items.delete(key);
      return null;
    }
    return current.output;
  }

  set(key: string, output: AiModelOutput, now = Date.now()): void {
    this.items.set(key, { output, until: now + AI_CACHE_TTL_MS });
  }

  ttlMs(): number {
    return AI_CACHE_TTL_MS;
  }
}

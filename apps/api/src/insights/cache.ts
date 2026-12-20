import type { InsightReport } from "../../../../packages/shared/src/insight-engine.ts";

const TTL_MS = 60_000;

type CacheEntry = {
  fingerprint: string;
  until: number;
  report: InsightReport;
};

export class InsightCache {
  private readonly items = new Map<string, CacheEntry>();

  get(
    memberId: string,
    fingerprint: string,
    now = Date.now(),
  ): InsightReport | null {
    const current = this.items.get(memberId);
    if (
      !current ||
      current.until <= now ||
      current.fingerprint !== fingerprint
    ) {
      this.items.delete(memberId);
      return null;
    }
    return current.report;
  }

  set(
    memberId: string,
    fingerprint: string,
    report: InsightReport,
    now = Date.now(),
  ): void {
    this.items.set(memberId, {
      fingerprint,
      report,
      until: now + TTL_MS,
    });
  }

  invalidate(memberId: string): void {
    this.items.delete(memberId);
  }

  ttlMs(): number {
    return TTL_MS;
  }
}

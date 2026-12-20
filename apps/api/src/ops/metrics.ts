export type OpsMetricsSnapshot = {
  requests: number;
  clientErrors: number;
  serverErrors: number;
  lastErrorAt: string | null;
};

export class OpsMetrics {
  private requests = 0;
  private clientErrors = 0;
  private serverErrors = 0;
  private lastErrorAt: string | null = null;

  record(status: number): void {
    this.requests += 1;
    if (status >= 500) {
      this.serverErrors += 1;
      this.lastErrorAt = new Date().toISOString();
      return;
    }
    if (status >= 400) {
      this.clientErrors += 1;
    }
  }

  snapshot(): OpsMetricsSnapshot {
    return {
      requests: this.requests,
      clientErrors: this.clientErrors,
      serverErrors: this.serverErrors,
      lastErrorAt: this.lastErrorAt,
    };
  }
}

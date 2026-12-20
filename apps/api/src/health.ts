import {
  healthResponseSchema,
  readyResponseSchema,
  type HealthResponse,
  type ReadyResponse,
} from "../../../packages/shared/src/health.ts";
import type { Db } from "./db.ts";

export function getHealth(): HealthResponse {
  return healthResponseSchema.parse({ status: "ok" });
}

export async function getReady(db: Db): Promise<ReadyResponse> {
  try {
    await db.query("SELECT 1 AS ok");
    return readyResponseSchema.parse({ status: "ok", db: "ok" });
  } catch {
    return readyResponseSchema.parse({ status: "degraded", db: "down" });
  }
}

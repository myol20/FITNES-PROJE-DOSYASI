import {
  healthResponseSchema,
  type HealthResponse,
} from "../../../packages/shared/src/health.ts";

export function getHealth(): HealthResponse {
  return healthResponseSchema.parse({ status: "ok" });
}

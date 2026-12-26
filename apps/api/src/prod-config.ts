import type { AppEnv } from "../../../packages/shared/src/env.ts";
import { smtpConfigured } from "./auth/create-mailer.ts";

export function assertProductionConfig(env: AppEnv): void {
  if (env.NODE_ENV !== "production") {
    return;
  }
  if (!smtpConfigured(env)) {
    throw new Error("SMTP_HOST, SMTP_USER ve SMTP_PASS üretimde zorunlu");
  }
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL eksik");
  }
  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.length < 32) {
    throw new Error("JWT_ACCESS_SECRET eksik");
  }
  if (!env.DATA_ENCRYPTION_KEY || env.DATA_ENCRYPTION_KEY.length < 32) {
    throw new Error("DATA_ENCRYPTION_KEY eksik");
  }
  if (!env.APP_ORIGIN.startsWith("https://")) {
    throw new Error("APP_ORIGIN üretimde HTTPS olmalıdır");
  }
  const origins = env.CORS_ALLOWED_ORIGINS.split(",").map((item) =>
    item.trim(),
  );
  if (!origins.every((item) => item.startsWith("https://"))) {
    throw new Error("CORS_ALLOWED_ORIGINS üretimde HTTPS olmalıdır");
  }
}

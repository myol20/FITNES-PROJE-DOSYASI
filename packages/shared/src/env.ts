import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  DATA_ENCRYPTION_KEY: z.string().min(32).optional(),
  CORS_ALLOWED_ORIGINS: z.string().min(1).default("http://localhost:3000"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).optional(),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  APP_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  AI_API_KEY: z.string().optional(),
  AI_PROVIDER: z.enum(["mock", "openai"]).default("mock"),
  AI_BASE_URL: z.string().min(1).default("https://api.openai.com/v1"),
  AI_MODEL: z.string().min(1).max(80).default("gpt-4o-mini"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(20_000).default(8000),
  AI_DAILY_QUOTA: z.coerce.number().int().min(1).max(200).default(20),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(800).default(400),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  SMTP_FROM: z.string().min(1).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): AppEnv {
  const cleaned: Record<string, string | undefined> = { ...source };
  for (const key of [
    "DATA_ENCRYPTION_KEY",
    "DATABASE_URL",
    "HOST",
    "TRUST_PROXY",
    "AI_API_KEY",
    "AI_PROVIDER",
    "AI_BASE_URL",
    "AI_MODEL",
    "AI_TIMEOUT_MS",
    "AI_DAILY_QUOTA",
    "AI_MAX_OUTPUT_TOKENS",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
  ]) {
    if (cleaned[key] === "") {
      delete cleaned[key];
    }
  }
  return envSchema.parse(cleaned);
}

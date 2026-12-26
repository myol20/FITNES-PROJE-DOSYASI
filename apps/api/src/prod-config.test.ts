import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "../../../packages/shared/src/env.ts";
import { assertProductionConfig } from "./prod-config.ts";

const secrets = {
  JWT_ACCESS_SECRET: "a".repeat(32),
  DATA_ENCRYPTION_KEY: "b".repeat(32),
  DATABASE_URL: "postgresql://fitnes:x@db:5432/fitnes",
  APP_ORIGIN: "https://fitnes.example",
  CORS_ALLOWED_ORIGINS: "https://fitnes.example",
  SMTP_HOST: "smtp.example.test",
  SMTP_USER: "noreply@example.test",
  SMTP_PASS: "smtp-secret",
};

describe("üretim yapılandırması", () => {
  it("eksik veritabanını reddeder", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      ...secrets,
      DATABASE_URL: undefined,
    });
    assert.throws(() => assertProductionConfig(env), /DATABASE_URL/);
  });

  it("HTTP kökeni reddeder", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      ...secrets,
      APP_ORIGIN: "http://fitnes.example",
    });
    assert.throws(() => assertProductionConfig(env), /HTTPS/);
  });

  it("eksik SMTP’yi reddeder", () => {
    const env = parseEnv({ NODE_ENV: "production", ...secrets, SMTP_PASS: "" });
    assert.throws(() => assertProductionConfig(env), /SMTP/);
  });

  it("tam üretim sırrını kabul eder", () => {
    const env = parseEnv({ NODE_ENV: "production", ...secrets });
    assert.doesNotThrow(() => assertProductionConfig(env));
  });
});

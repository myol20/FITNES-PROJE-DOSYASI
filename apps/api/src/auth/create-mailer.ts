import type { AppEnv } from "../../../../packages/shared/src/env.ts";
import { logInfo } from "../log.ts";
import { MemoryMailer, OutboxMailer, type Mailer } from "./mailer.ts";
import { FanoutMailer, SmtpMailer } from "./smtp-mailer.ts";

export function smtpConfigured(env: AppEnv): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

export function createMailer(env: AppEnv, outboxDir = ".mail-outbox"): Mailer {
  if (env.NODE_ENV === "test") {
    return new MemoryMailer();
  }

  const outbox = new OutboxMailer(outboxDir);
  if (!smtpConfigured(env)) {
    return outbox;
  }

  const smtp = new SmtpMailer({
    host: env.SMTP_HOST!,
    port: env.SMTP_PORT,
    user: env.SMTP_USER!,
    pass: env.SMTP_PASS!,
    from: env.SMTP_FROM ?? `Fitnes <${env.SMTP_USER!}>`,
  });

  logInfo("smtp_enabled", {
    host: env.SMTP_HOST!,
    port: String(env.SMTP_PORT),
  });

  if (env.NODE_ENV === "development") {
    return new FanoutMailer([smtp, outbox]);
  }
  return smtp;
}

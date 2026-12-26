import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "../../../../packages/shared/src/env.ts";
import { createMailer, smtpConfigured } from "./create-mailer.ts";
import { MemoryMailer } from "./mailer.ts";

describe("createMailer", () => {
  it("test ortamında bellek postacısı kullanır", () => {
    const mailer = createMailer(parseEnv({ NODE_ENV: "test" }));
    assert.equal(mailer instanceof MemoryMailer, true);
  });

  it("SMTP tamamlanınca yapılandırılmış sayılır", () => {
    assert.equal(
      smtpConfigured(
        parseEnv({
          SMTP_HOST: "smtp.gmail.com",
          SMTP_USER: "a@example.test",
          SMTP_PASS: "secret",
        }),
      ),
      true,
    );
    assert.equal(
      smtpConfigured(parseEnv({ SMTP_HOST: "smtp.gmail.com" })),
      false,
    );
  });
});

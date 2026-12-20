import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { logInfo } from "../log.ts";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export type Mailer = {
  send(message: MailMessage): Promise<void>;
};

export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}

export class OutboxMailer implements Mailer {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  async send(message: MailMessage): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    const file = join(
      this.dir,
      `${Date.now()}-${Math.random().toString(16).slice(2)}.txt`,
    );
    writeFileSync(
      file,
      `to: ${message.to}\nsubject: ${message.subject}\n\n${message.text}\n`,
      "utf8",
    );
    logInfo("mail_queued", { channel: "outbox" });
  }
}

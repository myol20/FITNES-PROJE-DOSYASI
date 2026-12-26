import { connect } from "node:net";
import type { Readable } from "node:stream";
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import { logError, logInfo } from "../log.ts";
import type { MailMessage, Mailer } from "./mailer.ts";

export type SmtpMailerOptions = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
};

class SmtpLineReader {
  private buffer = "";
  private waiters: Array<{
    resolve: (line: string) => void;
    reject: (error: Error) => void;
  }> = [];

  constructor(socket: Readable) {
    socket.on("data", (chunk: Buffer | string) => {
      this.buffer += chunk.toString();
      this.flush();
    });
    socket.on("error", (error: Error) => {
      this.rejectAll(error instanceof Error ? error : new Error(String(error)));
    });
    socket.on("end", () => {
      this.rejectAll(new Error("SMTP bağlantısı kapandı"));
    });
  }

  private rejectAll(error: Error): void {
    const pending = this.waiters;
    this.waiters = [];
    for (const waiter of pending) {
      waiter.reject(error);
    }
  }

  private flush(): void {
    while (this.waiters.length > 0) {
      const newline = this.buffer.indexOf("\r\n");
      if (newline < 0) {
        return;
      }
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 2);
      const waiter = this.waiters.shift();
      waiter?.resolve(line);
    }
  }

  readLine(): Promise<string> {
    const newline = this.buffer.indexOf("\r\n");
    if (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 2);
      return Promise.resolve(line);
    }
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  async readReply(): Promise<{ code: number; text: string }> {
    let line = await this.readLine();
    let part = /^(\d{3})([ -])(.*)$/.exec(line);
    if (!part) {
      throw new Error(`SMTP yanıtı geçersiz: ${line}`);
    }
    const code = Number(part[1]);
    const lines = [part[3] ?? ""];
    while (part[2] === "-") {
      line = await this.readLine();
      part = /^(\d{3})([ -])(.*)$/.exec(line);
      if (!part || Number(part[1]) !== code) {
        throw new Error(`SMTP çok satırlı yanıt bozuk: ${line}`);
      }
      lines.push(part[3] ?? "");
    }
    return { code, text: lines.join(" ") };
  }
}

function writeLine(socket: NodeJS.WritableStream, line: string): void {
  socket.write(`${line}\r\n`);
}

async function expectCode(
  reader: SmtpLineReader,
  code: number,
  step: string,
): Promise<void> {
  const reply = await reader.readReply();
  if (reply.code !== code) {
    throw new Error(
      `${step} başarısız (${reply.code}): ${reply.text || "yanıt yok"}`,
    );
  }
}

function connectTls(
  socket: ReturnType<typeof connect>,
  host: string,
): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const secure = tlsConnect({ socket, servername: host }, () =>
      resolve(secure),
    );
    secure.once("error", reject);
  });
}

export class SmtpMailer implements Mailer {
  private readonly options: SmtpMailerOptions;

  constructor(options: SmtpMailerOptions) {
    this.options = options;
  }

  async send(message: MailMessage): Promise<void> {
    const { host, port, user, pass, from } = this.options;
    const plain = connect(port, host);
    await new Promise<void>((resolve, reject) => {
      plain.once("error", reject);
      void (async () => {
        try {
          const reader = new SmtpLineReader(plain);
          await expectCode(reader, 220, "Bağlantı");

          writeLine(plain, "EHLO fitnes.local");
          await expectCode(reader, 250, "EHLO");

          writeLine(plain, "STARTTLS");
          await expectCode(reader, 220, "STARTTLS");

          const secure = await connectTls(plain, host);
          const tlsReader = new SmtpLineReader(secure);

          writeLine(secure, "EHLO fitnes.local");
          await expectCode(tlsReader, 250, "EHLO (TLS)");

          const auth = (value: string) =>
            Buffer.from(value, "utf8").toString("base64");
          writeLine(secure, "AUTH LOGIN");
          await expectCode(tlsReader, 334, "AUTH");
          writeLine(secure, auth(user));
          await expectCode(tlsReader, 334, "AUTH kullanıcı");
          writeLine(secure, auth(pass));
          await expectCode(tlsReader, 235, "AUTH parola");

          writeLine(secure, `MAIL FROM:<${user}>`);
          await expectCode(tlsReader, 250, "MAIL FROM");
          writeLine(secure, `RCPT TO:<${message.to}>`);
          await expectCode(tlsReader, 250, "RCPT TO");

          const body = [
            `From: ${from}`,
            `To: ${message.to}`,
            `Subject: ${message.subject}`,
            "MIME-Version: 1.0",
            "Content-Type: text/plain; charset=UTF-8",
            "",
            message.text,
          ].join("\r\n");
          writeLine(secure, "DATA");
          await expectCode(tlsReader, 354, "DATA");
          secure.write(`${body}\r\n.\r\n`);
          await expectCode(tlsReader, 250, "DATA gövdesi");

          writeLine(secure, "QUIT");
          await expectCode(tlsReader, 221, "QUIT");
          secure.end();
          resolve();
        } catch (error) {
          plain.destroy();
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });
    const domain = message.to.split("@")[1];
    logInfo("mail_sent", {
      channel: "smtp",
      toDomain: domain ?? "unknown",
    });
  }
}

export class FanoutMailer implements Mailer {
  private readonly targets: Mailer[];

  constructor(targets: Mailer[]) {
    this.targets = targets;
  }

  async send(message: MailMessage): Promise<void> {
    const results = await Promise.allSettled(
      this.targets.map((target) => target.send(message)),
    );
    const rejected = results.filter((item) => item.status === "rejected");
    if (rejected.length === results.length) {
      const reason =
        rejected[0]?.status === "rejected" ? rejected[0].reason : "";
      logError("mail_failed", {
        channel: "fanout",
        detail: reason instanceof Error ? reason.message : String(reason),
      });
      throw reason instanceof Error ? reason : new Error(String(reason));
    }
    if (rejected.length > 0) {
      logError("mail_partial_failed", { failed: String(rejected.length) });
    }
  }
}

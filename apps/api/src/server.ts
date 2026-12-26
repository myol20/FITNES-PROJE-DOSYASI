import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { parseEnv } from "../../../packages/shared/src/env.ts";
import { createApp } from "./app.ts";
import { loadEnvFile } from "./load-env.ts";
import { logError, logInfo } from "./log.ts";
import { pendingMigrations } from "./migrate.ts";
import { assertProductionConfig } from "./prod-config.ts";

loadEnvFile();
const env = parseEnv(process.env);

function requireSecret(value: string | undefined, name: string): string {
  if (value && value.length >= 32) {
    return value;
  }
  if (env.NODE_ENV === "production") {
    throw new Error(`${name} eksik`);
  }
  logInfo("dev_secret_generated", { name });
  return randomBytes(32).toString("hex");
}

if (!env.JWT_ACCESS_SECRET) {
  process.env.JWT_ACCESS_SECRET = requireSecret(
    env.JWT_ACCESS_SECRET,
    "JWT_ACCESS_SECRET",
  );
}

assertProductionConfig(parseEnv(process.env));

process.on("uncaughtException", (error) => {
  logError("uncaught_exception", {
    name: error instanceof Error ? error.name : "unknown",
  });
});

process.on("unhandledRejection", (reason) => {
  logError("unhandled_rejection", {
    name: reason instanceof Error ? reason.name : "unknown",
  });
});

const app = await createApp({
  accessSecret: process.env.JWT_ACCESS_SECRET,
});

if (env.NODE_ENV === "production") {
  const pending = await pendingMigrations(app.db);
  if (pending.length > 0) {
    await app.close();
    throw new Error(
      "Bekleyen migration var; önce yedek alıp db:migrate çalıştır",
    );
  }
}

const host = env.HOST ?? "0.0.0.0";

function lanUrls(port: number): string[] {
  const urls: string[] = [];
  for (const addrs of Object.values(networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family !== "IPv4" || addr.internal) {
        continue;
      }
      urls.push(`http://${addr.address}:${port}/giris`);
    }
  }
  return urls;
}

app.server.listen(env.PORT, host, () => {
  logInfo("server_listen", {
    port: String(env.PORT),
    host,
    local: `http://127.0.0.1:${env.PORT}/giris`,
    lan: lanUrls(env.PORT).join(" "),
  });
});

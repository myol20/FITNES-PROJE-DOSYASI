import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findSecretPatterns } from "../packages/shared/src/secrets.ts";

const textExtensions = new Set([
  ".ts",
  ".mjs",
  ".json",
  ".yml",
  ".yaml",
  ".md",
  ".toml",
  ".example",
]);

function isEnoent(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

function isSecretEnvPath(filePath: string): boolean {
  const normalized = filePath.replaceAll("\\", "/");
  if (
    normalized.endsWith(".env.example") ||
    normalized.endsWith(".env.production.example")
  ) {
    return false;
  }
  return /(^|\/)\.env($|\.)/.test(normalized);
}

function walk(dir: string): string[] {
  const found: string[] = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walk(full));
      continue;
    }
    const dot = entry.name.lastIndexOf(".");
    const ext = dot >= 0 ? entry.name.slice(dot) : "";
    if (textExtensions.has(ext)) {
      found.push(full);
    }
  }
  return found;
}

function stagedFiles(): string[] {
  const output = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACM"],
    { encoding: "utf8" },
  );
  return output.split(/\r?\n/).filter((line) => line.length > 0);
}

function runGitleaks(scanAll: boolean): "missing" | "ok" {
  const args = scanAll
    ? ["detect", "--no-git", "--no-banner", "--redact", "--source", "."]
    : ["protect", "--staged", "--no-banner", "--redact"];
  const result = spawnSync("gitleaks", args, { stdio: "inherit" });
  if (isEnoent(result.error)) {
    return "missing";
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return "ok";
}

function assertEnvIgnored(): void {
  const result = spawnSync("git", ["check-ignore", "-q", ".env"]);
  if (result.status !== 0) {
    process.stderr.write(".env git dısına alınmamış\n");
    process.exit(1);
  }
}

const scanAll = process.argv.includes("--all");
assertEnvIgnored();

const gitleaks = runGitleaks(scanAll);
if (gitleaks === "missing") {
  process.stderr.write(
    "gitleaks yok; desen taraması kullanıldı. CI gitleaks çalıştırır.\n",
  );
}

const files = scanAll
  ? [
      ...walk("apps"),
      ...walk("packages"),
      ...walk("scripts"),
      "docker-compose.yml",
      "docker-compose.prod.yml",
      "Dockerfile",
      ".env.example",
      ".env.production.example",
      ".gitleaks.toml",
    ]
  : stagedFiles();

let failed = false;
for (const file of files) {
  if (isSecretEnvPath(file)) {
    process.stderr.write(`gizli dosya indekslenemez: ${file}\n`);
    failed = true;
    continue;
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const hits = findSecretPatterns(text);
  if (hits.length > 0) {
    process.stderr.write(`${file}: ${hits.join(",")}\n`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

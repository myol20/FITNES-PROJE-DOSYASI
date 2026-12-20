import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";

function stagedFiles(): string[] {
  const output = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACM"],
    { encoding: "utf8" },
  );
  return output.split(/\r?\n/).filter((line) => line.length > 0);
}

function runNode(script: string, args: string[]): void {
  const result = spawnSync(process.execPath, [script, ...args], {
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const lintFiles = stagedFiles().filter((file) => /\.(ts|mjs)$/.test(file));
if (lintFiles.length > 0) {
  runNode(join("node_modules", "eslint", "bin", "eslint.js"), [
    "--fix",
    ...lintFiles,
  ]);
  runNode(join("node_modules", "prettier", "bin", "prettier.cjs"), [
    "--write",
    ...lintFiles,
  ]);
  execFileSync("git", ["add", "--", ...lintFiles], { stdio: "inherit" });
}

const secrets = spawnSync(
  process.execPath,
  ["--experimental-strip-types", join("scripts", "scan-secrets.ts")],
  { stdio: "inherit" },
);
if (secrets.status !== 0) {
  process.exit(secrets.status ?? 1);
}

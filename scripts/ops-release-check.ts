import { spawnSync } from "node:child_process";

function run(script: string): void {
  const result = spawnSync("npm", ["run", script], {
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    throw new Error(`${script} başarısız`);
  }
}

run("check");
run("backup:roundtrip");
run("ops:backup-check");
run("ops:perf");
process.stdout.write(`${JSON.stringify({ releaseCheck: "ok" })}\n`);

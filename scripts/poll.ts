/**
 * Run the once-a-minute whale check by hand (the same code /api/cron/check runs).
 *   npm run poll            check and send pushes
 *   npm run poll -- --dry   only print what it would send (doesn't save progress)
 */
import { existsSync, readFileSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  const { runPoll } = await import("../lib/poller");
  const result = await runPoll({ dry: process.argv.includes("--dry") });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

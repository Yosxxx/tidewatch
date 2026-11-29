/**
 * Manage accounts. Uses the same storage as the app:
 * Postgres when DATABASE_URL is set in .env.local, otherwise data/users.json.
 * Owners can edit; members (who signed up on the site) are read-only.
 *
 *   npm run user -- add <username>       create an owner, or change anyone's password (asks for it, hidden)
 *   npm run user -- promote <username>   make a member an owner
 *   npm run user -- demote <username>    make an owner a member
 *   npm run user -- remove <username>    delete an account (signs them out everywhere)
 *   npm run user -- list
 *   npm run db:import                   copy data/*.json (wallets, settings, push) into the database
 *
 * `add` also writes a random JWT_SECRET to .env.local if there isn't one yet.
 * Pipe the password instead of typing it with --stdin.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const ENV_FILE = ".env.local";

// ---- env (.env.local, then .env) — before the store is imported ----
for (const file of [ENV_FILE, ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
const store = await import("../lib/store");
const { hashPassword, MIN_PASSWORD_LENGTH } = await import("../lib/password");

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

async function readFromStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.replace(/\r?\n$/, "");
}

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // show the prompt, hide what is typed
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

function ensureJwtSecret() {
  if ((process.env.JWT_SECRET ?? "").length >= 32) return;
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").split(/\r?\n/).filter((l, i, a) => l || i < a.length - 1) : [];
  const secret = randomBytes(48).toString("base64url");
  const i = lines.findIndex((l) => l.startsWith("JWT_SECRET="));
  if (i === -1) lines.push(`JWT_SECRET=${secret}`);
  else lines[i] = `JWT_SECRET=${secret}`;
  writeFileSync(ENV_FILE, lines.join("\n") + "\n");
  console.log(`Wrote a new JWT_SECRET to ${ENV_FILE}. Add the same value to your host's environment (e.g. Vercel).`);
}

const where = () => (store.storageKind() === "postgres" ? "the database (DATABASE_URL)" : "data/users.json");
  const [cmd, arg] = process.argv.slice(2);

if (cmd === "add") {
  if (!arg) fail("Usage: npm run user -- add <username>");
  const name = arg.trim().toLowerCase();
  if (!store.USERNAME_RE.test(name)) fail("Usernames are 3–32 characters: a–z, 0–9, dot, dash or underscore.");
  const existed = !!(await store.getUser(name));
  let password: string;
  if (process.argv.includes("--stdin")) password = await readFromStdin();
  else {
    password = await askHidden(`Password for ${name}: `);
    if ((await askHidden("Repeat it: ")) !== password) fail("Passwords don't match. Nothing changed.");
  }
  if (password.length < MIN_PASSWORD_LENGTH) fail(`Use at least ${MIN_PASSWORD_LENGTH} characters. Nothing changed.`);
  await store.saveUser(name, hashPassword(password));
  console.log(`${existed ? "Changed the password for" : "Created"} ${name} in ${where()}.${existed ? " Their other sessions are signed out." : ""}`);
  ensureJwtSecret();
} else if (cmd === "promote" || cmd === "demote") {
  if (!arg) fail(`Usage: npm run user -- ${cmd} <username>`);
  const user = await store.setRole(arg, cmd === "promote" ? "owner" : "member");
  console.log(`${user.username} is now ${user.role === "owner" ? "an owner (can edit)" : "a member (read-only)"}.`);
} else if (cmd === "remove") {
  if (!arg) fail("Usage: npm run user -- remove <username>");
  await store.removeUser(arg);
  console.log(`Removed ${arg.toLowerCase()} from ${where()}.`);
} else if (cmd === "list") {
  const users = await store.listUsers();
  console.log(users.length ? users.map((u) => `${u.username.padEnd(20)} ${u.role.padEnd(7)} since ${new Date(u.createdAt).toISOString().slice(0, 10)}`).join("\n") : "No users yet.");
  console.log(`Stored in ${where()}.`);
} else if (cmd === "import") {
  if (store.storageKind() !== "postgres") fail("Set DATABASE_URL in .env.local first — import copies data/*.json into that database.");
  const dir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
  for (const key of ["wallets", "settings", "subscriptions", "users"] as const) {
    const file = path.join(dir, `${key}.json`);
    if (!existsSync(file)) {
      console.log(`skip ${key} (no ${file})`);
      continue;
    }
    await store.writeDoc(key, JSON.parse(readFileSync(file, "utf8")));
    console.log(`imported ${key}`);
  }
} else {
  fail("Usage: npm run user -- add | promote | demote | remove <username>, or list    ·    npm run db:import");
}
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

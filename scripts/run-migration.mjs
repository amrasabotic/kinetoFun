// Usage: node scripts/run-migration.mjs <migration-file> [--confirm-host=<host>]
// A host other than localhost, 127.0.0.1 or ::1 needs --confirm-host with that exact host.
// Reads DATABASE_URL from .env.local and runs the SQL directly against Postgres (AWS RDS).

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { Client } from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

// Parse .env.local
const env = {};
try {
  const raw = readFileSync(resolve(root, ".env.local"), "utf8");
  // Windows line endings and an `export` prefix are both common in this file.
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([^#=\s]+)\s*=(.*)$/);
    if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
  }
} catch {
  console.error("Could not read .env.local");
  process.exit(1);
}

const connectionString = env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing DATABASE_URL in .env.local");
  process.exit(1);
}

const args = process.argv.slice(2);
const CONFIRM_PREFIX = "--confirm-host=";
const confirmArg = args.find((a) => a.startsWith(CONFIRM_PREFIX));
const confirmedHost = confirmArg ? confirmArg.slice(CONFIRM_PREFIX.length) : null;
const migrationFile = args.find((a) => !a.startsWith("--"));
if (!migrationFile) {
  console.error(
    "Usage: node scripts/run-migration.mjs <path-to-sql> [--confirm-host=<host>]",
  );
  process.exit(1);
}

// Name the target before connecting; never print the user or password.
let target;
try {
  const url = new URL(connectionString);
  // The driver lets a host= query parameter replace the host in the address.
  if (url.searchParams.has("host")) {
    console.error("Refusing a DATABASE_URL that sets host= in its query; put the host in the address.");
    process.exit(1);
  }
  target = {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
} catch {
  console.error("DATABASE_URL is not a valid connection URL.");
  process.exit(1);
}
console.log(`Target: host=${target.host} database=${target.database}`);

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];
if (!LOCAL_HOSTS.includes(target.host) && confirmedHost !== target.host) {
  console.error(
    `Refusing to run against a remote host. Repeat the command with --confirm-host=${target.host} to confirm.`,
  );
  process.exit(1);
}

const sql = readFileSync(resolve(root, migrationFile), "utf8");

const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(sql);
  console.log(`Migration applied successfully: ${migrationFile}`);
} catch (err) {
  console.error("Migration failed:", err.message);
  process.exit(1);
} finally {
  await client.end();
}

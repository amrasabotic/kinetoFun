// Server-only Postgres client for KinetoFun.
//
// Direct connection via DATABASE_URL (AWS RDS). Authentication is the custom
// JWT system in `@/lib/auth` — this module is database-only. Never import from
// a Client Component.

import { readFileSync } from "node:fs";
import path from "node:path";
import { rootCertificates } from "node:tls";
import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { chooseTls } from "./tls";

// Return timestamptz / timestamp as ISO strings (not Date objects).
types.setTypeParser(types.builtins.TIMESTAMPTZ, (v) => v);
types.setTypeParser(types.builtins.TIMESTAMP, (v) => v);

const DATABASE_URL = process.env.DATABASE_URL;

/** True when DATABASE_URL is set. */
export function isDbConfigured(): boolean {
  return Boolean(DATABASE_URL);
}

/** @deprecated Use isDbConfigured. Kept for transitional call sites. */
export const isSupabaseConfigured = isDbConfigured;

/**
 * Production must never fall back to the local file store. Called when a
 * repository is selected (request time), never at import time, because the
 * production build imports these modules without a database.
 */
export function assertDatabaseConfiguredForProduction(): void {
  if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
    throw new Error(
      "[db] DATABASE_URL must be set in production; refusing to use the local file store.",
    );
  }
}

let pool: Pool | null = null;

function sslOptions(databaseUrl: string) {
  const choice = chooseTls(databaseUrl);
  if (choice === "verify-rds") {
    const bundlePath = path.join(process.cwd(), "certs", "rds-global-bundle.pem");
    let bundle: string;
    try {
      bundle = readFileSync(bundlePath, "utf8");
    } catch (err) {
      // A deploy without the bundle keeps the site up on unverified TLS and
      // says so, rather than failing every query until the next deploy.
      console.error(`[db] TLS: certificate NOT verified, cannot read ${bundlePath}:`, err);
      return { rejectUnauthorized: false };
    }
    console.log("[db] TLS: verifying the server certificate (Amazon RDS CA)");
    // The public roots stay trusted too: RDS Proxy endpoints present
    // certificates from a public CA rather than the RDS CA.
    return { ca: [...rootCertificates, bundle], rejectUnauthorized: true };
  }
  console.log(
    choice === "from-url"
      ? "[db] TLS: as set by the connection string"
      : "[db] TLS: certificate not verified (host is not an RDS endpoint)",
  );
  return { rejectUnauthorized: false };
}

function getPool(): Pool {
  if (!DATABASE_URL) {
    throw new Error("[db] DATABASE_URL must be set.");
  }
  if (!pool) {
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: sslOptions(DATABASE_URL),
      max: 10,
    });
  }
  return pool;
}

/** Run a parameterized query and return all rows. */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result: QueryResult<T> = await getPool().query<T>(text, params);
  return result.rows;
}

/** Run a parameterized query and return the first row, or null. */
export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Run a parameterized query and return the Postgres result (for rowCount etc.). */
export async function execute(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult> {
  return getPool().query(text, params);
}

/**
 * Run `fn` inside a single transaction on one pooled connection. Commits when
 * `fn` resolves and rolls back when it throws.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Run COUNT(*) style query expecting a single numeric aggregate. */
export async function queryCount(
  text: string,
  params: unknown[] = [],
): Promise<number> {
  const row = await queryOne<{ count: string | number }>(text, params);
  return Number(row?.count ?? 0);
}

/** True when a Postgres error is undefined_column (42703). */
export function isUndefinedColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return (
    e.code === "42703" ||
    /column .* does not exist/i.test(e.message ?? "")
  );
}

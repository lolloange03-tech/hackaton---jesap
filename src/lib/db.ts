import { neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import { Pool as PgPool, PoolClient, QueryResult, QueryResultRow } from "pg";
import ws from "ws";

type AnyPool = PgPool | NeonPool;
type AnyClient = {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ) => Promise<QueryResult<T>>;
  release: () => void;
};

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: AnyPool | undefined;
}

function normalizeConnectionString(raw: string): string {
  // Strip channel_binding parameter for Neon WebSocket/pg compatibility
  try {
    const url = new URL(raw);
    url.searchParams.delete("channel_binding");
    return url.toString();
  } catch {
    return raw;
  }
}

function createPool(): AnyPool {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env.local or your hosting provider."
    );
  }

  const connectionString = normalizeConnectionString(raw);
  const isNeon = connectionString.includes("neon.tech");

  if (isNeon) {
    // Tunnel PostgreSQL wire protocol over HTTPS/WSS port 443 (works on Vercel & firewalled Wi-Fi)
    neonConfig.webSocketConstructor = ws;
    return new NeonPool({
      connectionString,
      max: 25,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }

  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");

  return new PgPool({
    connectionString,
    max: 25,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? false : { rejectUnauthorized: process.env.DATABASE_SSL_INSECURE !== "true" },
  });
}

export function getPool(): AnyPool {
  if (!global.__pgPool) {
    global.__pgPool = createPool();
  }
  return global.__pgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return (getPool() as PgPool).query<T>(text, params);
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = (await (getPool() as PgPool).connect()) as unknown as AnyClient;
  try {
    await client.query("BEGIN");
    const result = await fn(client as unknown as PoolClient);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Releases any expired HELD slots back to AVAILABLE so abandoned checkouts
 * never permanently block a slot.
 */
export async function releaseExpiredHolds(client?: PoolClient): Promise<number> {
  const runner = (client ?? getPool()) as PgPool;
  await runner.query(`
    UPDATE bookings
    SET status = 'EXPIRED', updated_at = NOW()
    WHERE status = 'PENDING_PAYMENT'
      AND slot_id IN (
        SELECT id FROM slots
        WHERE status = 'HELD' AND held_until IS NOT NULL AND held_until < NOW()
      )
  `);

  const res = await runner.query(`
    UPDATE slots
    SET status = 'AVAILABLE', held_until = NULL
    WHERE status = 'HELD' AND held_until IS NOT NULL AND held_until < NOW()
  `);
  return res.rowCount ?? 0;
}

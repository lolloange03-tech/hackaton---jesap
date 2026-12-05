import { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env.local or your hosting provider."
    );
  }

  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");

  return new Pool({
    connectionString,
    max: 25, // Supports 20+ concurrent requests for stress testing
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

export function getPool(): Pool {
  if (!global.__pgPool) {
    global.__pgPool = createPool();
  }
  return global.__pgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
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
  const runner = client ?? getPool();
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

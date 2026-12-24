import "server-only";

/**
 * PostgreSQL access for MailZeno.
 *
 * Two deployment modes share this module:
 *
 * - Managed backend: the platform injects AMPLIFY_BACKEND_BRANCH_ARN and
 *   AMPLIFY_DATABASE_* variables. Connection settings come from the
 *   platform database connector, which handles credential rotation.
 * - Self-hosted: DATABASE_URL points at the operator's PostgreSQL instance
 *   (see the Docker deployment guide).
 *
 * The direct connection is not row-level-security bound, so every query in
 * the application must carry its own ownership filter. Route handlers get
 * the authenticated user id from the auth layer and pass it explicitly.
 */

type PoolLike = {
  query: (
    text: string,
    params?: unknown[],
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};

let poolPromise: Promise<PoolLike> | null = null;

async function createPool(): Promise<PoolLike> {
  const { Pool } = await import("pg");

  if (process.env.AMPLIFY_BACKEND_BRANCH_ARN) {
    const { createDatabaseConnector } = await import(
      "@aws-amplifygen3/db-js"
    );
    const connector = createDatabaseConnector();
    return new Pool({ ...(await connector.pgConfig()), max: 5 });
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "Database is not configured: set DATABASE_URL for self-hosted deployments.",
    );
  }
  return new Pool({ connectionString, max: 5 });
}

export function getPool(): Promise<PoolLike> {
  poolPromise ??= createPool();
  return poolPromise;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const pool = await getPool();
  const result = await pool.query(text, params);
  return result.rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Create the profile row on first authenticated request when missing. */
export async function ensureProfile(
  userId: string,
  fullName: string | null,
): Promise<void> {
  await query(
    `insert into public.profiles (id, full_name)
     values ($1, $2)
     on conflict (id) do nothing`,
    [userId, fullName],
  );
}

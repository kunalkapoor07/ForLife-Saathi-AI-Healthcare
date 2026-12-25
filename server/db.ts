import { createHash } from 'node:crypto';
import pg from 'pg';
import { schemaSql } from './embedded.ts';
import { log } from './log.ts';

/** Dates come back as 'YYYY-MM-DD' strings, not as Date objects in some time zone. */
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Anything that can run a query: the pool, or a client inside a transaction. */
export type Db = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>;

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  // Without this handler, a dropped idle connection would crash the process.
  pool.on('error', (error) => log('db_pool_error', { code: errorCode(error) }));
  return pool;
}

export function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'unknown';
}

export async function withTx<T>(pool: pg.Pool, run: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await run(client);
    await client.query('commit');
    client.release();
    return result;
  } catch (error) {
    // If the rollback fails too, the connection is broken: do not reuse it.
    const broken = await client.query('rollback').then(() => false, () => true);
    client.release(broken);
    throw error;
  }
}

export async function one<T extends pg.QueryResultRow>(db: Db, sql: string, params: unknown[] = []): Promise<T | null> {
  const { rows } = await (db as pg.Pool).query<T>(sql, params);
  return rows[0] ?? null;
}

export async function many<T extends pg.QueryResultRow>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  const { rows } = await (db as pg.Pool).query<T>(sql, params);
  return rows;
}

const SCHEMA_VERSION = createHash('sha256').update(schemaSql).digest('hex').slice(0, 16);
const MIGRATION_LOCK = 760_612_024;

async function hasSchemaVersion(db: Db): Promise<boolean> {
  const known = await one<{ ready: boolean }>(db, `select to_regclass('schema_version') is not null as ready`);
  return Boolean(known?.ready && await one(db, 'select 1 from schema_version where version = $1', [SCHEMA_VERSION]));
}

/**
 * Creates the tables when this version of schema.sql has not run yet.
 * The lock lives in the transaction, so it also works behind a pooler.
 * With `upgrade` off, an empty database is still set up, but one that another
 * release already uses is left alone and the caller gets an error.
 */
export async function migrate(pool: pg.Pool, upgrade = true): Promise<void> {
  if (await hasSchemaVersion(pool)) return;
  if (!upgrade && (await one<{ used: boolean }>(pool, `select to_regclass('schema_version') is not null as used`))?.used) {
    throw new Error('This preview may share its database with production, so it did not upgrade it.');
  }

  await withTx(pool, async (tx) => {
    await tx.query('select pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    if (await hasSchemaVersion(tx)) return;
    await tx.query(schemaSql);
    await tx.query('insert into schema_version (version) values ($1) on conflict do nothing', [SCHEMA_VERSION]);
  });
}

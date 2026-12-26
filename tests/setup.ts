import { createPool, migrate } from '../server/db.ts';
import { TEST_DATABASE_URL } from './helpers.ts';
import { assertTestDatabaseUrl } from './testDatabase.ts';

/** Starts every run from an empty schema, on a real Postgres. */
export default async function setup(): Promise<void> {
  const expected = assertTestDatabaseUrl(TEST_DATABASE_URL);
  const pool = createPool(TEST_DATABASE_URL);
  try {
    const actual = (await pool.query<{ name: string }>('select current_database() as name')).rows[0]?.name;
    if (actual !== expected) throw new Error('Refusing to reset schema: connected to an unexpected database.');
    await pool.query('drop schema public cascade');
    await pool.query('create schema public');
    await Promise.all([migrate(pool), migrate(pool)]); // independent cold starts must agree on the active schema
    await migrate(pool); // running it again must be harmless
  } finally {
    await pool.end();
  }
}

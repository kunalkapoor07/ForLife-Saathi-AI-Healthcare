import { createPool, migrate } from '../server/db.ts';
import { TEST_DATABASE_URL } from './helpers.ts';

/** Starts every run from an empty schema, on a real Postgres. */
export default async function setup(): Promise<void> {
  const pool = createPool(TEST_DATABASE_URL);
  await pool.query('drop schema public cascade');
  await pool.query('create schema public');
  await Promise.all([migrate(pool), migrate(pool)]); // independent cold starts must agree on the active schema
  await migrate(pool); // running it again must be harmless
  await pool.end();
}

/** These tests reset the public schema. Refuse a non-test database before connecting. */
export function assertTestDatabaseUrl(connectionUrl: string): string {
  try {
    const parsed = new URL(connectionUrl);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error();
    const name = decodeURIComponent(parsed.pathname.slice(1));
    if (!/^[a-z0-9_]+_test$/i.test(name)) throw new Error();
    // PostgreSQL URL query parameters can override the path; reject that ambiguity.
    if (parsed.searchParams.has('database') || parsed.searchParams.has('dbname')) throw new Error();
    return name;
  } catch {
    throw new Error('Tests reset the public schema. TEST_DATABASE_URL must explicitly name a dedicated database ending in _test.');
  }
}

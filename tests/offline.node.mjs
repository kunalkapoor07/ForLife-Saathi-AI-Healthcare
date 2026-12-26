import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectJson, MAX_JSON_DEPTH } from '../server/jsonInput.ts';
import { assertTestDatabaseUrl } from './testDatabase.ts';

test('JSON inspection accepts ordinary multilingual and nested request content', () => {
  assert.equal(inspectJson({ clinic: { name: 'कन्नड़ ಕನ್ನಡ 👍', entries: [1, null, true] } }), null);
});
test('JSON inspection rejects invalid keys and values without interpreting content', () => {
  for (const bad of ['\0', '\ud800', '\udfff']) {
    assert.equal(inspectJson({ text: bad }), 'unstorable_text');
    assert.equal(inspectJson({ [bad]: 'value' }), 'unstorable_text');
  }
});
test('depth bound prevents stack exhaustion for a small, adversarial request', () => {
  const nested = (n) => JSON.parse('['.repeat(n) + 'null' + ']'.repeat(n));
  assert.equal(inspectJson(nested(MAX_JSON_DEPTH)), null);
  assert.equal(inspectJson(nested(MAX_JSON_DEPTH + 1)), 'too_deep');
  assert.equal(inspectJson(nested(10_000)), 'too_deep');
});
test('destructive test setup requires an explicit dedicated database name', () => {
  assert.equal(assertTestDatabaseUrl('postgresql://localhost/saathi_test'), 'saathi_test');
  assert.equal(assertTestDatabaseUrl('postgres://localhost/integration_test?sslmode=require'), 'integration_test');
  for (const url of ['postgres://localhost/saathi', 'postgres://localhost', 'sqlite://localhost/saathi_test',
    'postgres://localhost/saathi_test?dbname=saathi', 'postgres://localhost/saathi_test?database=saathi',
    'postgres://localhost/saathi_test%2Fdata', 'bad']) {
    assert.throws(() => assertTestDatabaseUrl(url), /dedicated database/);
  }
});

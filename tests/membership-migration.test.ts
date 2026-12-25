import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type pg from 'pg';
import { createApp } from '../server/app.ts';
import { hashToken } from '../server/auth.ts';
import { readConfig } from '../server/config.ts';
import { createPool, migrate } from '../server/db.ts';
import { TEST_DATABASE_URL } from './helpers.ts';

// Synthetic accounts as the release before clinic memberships stored them.
const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const oldSchema = file('./fixtures/schema-before-memberships.sql');
const rollback = file('../scripts/rollback-memberships.sql');
const schema = 'migration_' + randomUUID().slice(0, 8);
const password = 'SaathiDemo1!', phone = '+910000000003';
const id = { sandbox: randomUUID(), clinic: randomUUID(), second: randomUUID(), doctor: randomUUID(), secondDoctor: randomUUID(), active: randomUUID(), archived: randomUUID(), other: randomUUID() };
const names = { active: 'old_' + schema, archived: 'archived_' + schema };

let admin: pg.Pool, pool: pg.Pool, app: ReturnType<typeof createApp>;
async function call(token: string | null, method: string, path: string, body?: unknown) {
  const r = await app.fetch(new Request('http://test' + path, { method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': randomUUID(), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  return { status: r.status, body: await r.json() as any };
}
const signIn = (username: string) => call(null, 'POST', '/api/accounts/login', { username, password });
const records = async () => (await pool.query(`select
  (select jsonb_agg(to_jsonb(p) order by p.id) from (select id,clinic_id,name,age,phone,archived from patients) p) as patients,
  (select jsonb_agg(to_jsonb(m) order by m.id) from (select id,patient_id,body,intent from messages) m) as messages`)).rows[0];
const links = async () => (await pool.query('select patient_id,clinic_id,account_id,revoked_at is null as active from patient_clinic_links order by linked_at,patient_id')).rows;

beforeAll(async () => {
  admin = createPool(TEST_DATABASE_URL);
  await admin.query(`create schema ${schema}`);
  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  pool = createPool(url.toString());
  await pool.query(oldSchema);
  await pool.query(`insert into schema_version(version) values('before-memberships')`);
  await pool.query(`insert into sandboxes(id,ip_hash,expires_at,persistent) values($1,'synthetic',now()+interval '100 years',true)`, [id.sandbox]);
  for (const [clinic, doctor] of [[id.clinic, id.doctor], [id.second, id.secondDoctor]]) {
    await pool.query(`insert into clinics(id,sandbox_id,name,phone) values($1,$2,'Fictional clinic','+910000000001')`, [clinic, id.sandbox]);
    await pool.query(`insert into staff(id,clinic_id,name,role) values($1,$2,'Fictional doctor','doctor')`, [doctor, clinic]);
  }
  for (const [patient, clinic, archived] of [[id.active, id.clinic, false], [id.archived, id.clinic, true], [id.other, id.second, false]]) {
    await pool.query(`insert into patients(id,clinic_id,name,age,language,lives_with,about,phone,archived) values($1,$2,'Fictional patient',74,'en','family','Synthetic only',$3,$4)`, [patient, clinic, phone, archived]);
  }
  await pool.query(`insert into messages(clinic_id,patient_id,body,lang,via,intent,confidence,engine,handoff,urgent,at) values($1,$2,'Synthetic question','en','text','unknown',0,'rules',true,false,now())`, [id.clinic, id.active]);
  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  for (const [username, patient] of [[names.active, id.active], [names.archived, id.archived]]) {
    await pool.query(`insert into accounts(sandbox_id,clinic_id,patient_id,role,username,password_hash,recovery_hash,name,phone) values($1,$2,$3,'patient',$4,$5,$6,'Fictional patient',$7)`,
      [id.sandbox, id.clinic, patient, username, hash, hashToken(randomUUID()), phone]);
  }
  app = createApp({ pool, config: { databaseUrl: url.toString(), secret: 'test', llm: null } });
});
afterAll(async () => { await pool?.end(); await admin.query(`drop schema if exists ${schema} cascade`); await admin.end(); });

it('upgrades old patient logins, again without effect, and can go back and forward', async () => {
  const before = await records();

  // A preview leaves a database that another release uses exactly as it is.
  expect(readConfig({ DATABASE_URL: 'x', VERCEL_ENV: 'preview' }).upgradeDatabase).toBe(false);
  expect(readConfig({ DATABASE_URL: 'x', VERCEL_ENV: 'production' }).upgradeDatabase).toBe(true);
  await expect(migrate(pool, false)).rejects.toThrow('did not upgrade');
  expect((await pool.query('select 1 from accounts where patient_id is not null')).rowCount).toBe(2);

  await Promise.all([migrate(pool), migrate(pool)]);
  const upgraded = await links();
  expect(upgraded).toHaveLength(2);
  expect(upgraded.find((l) => l.patient_id === id.active)).toMatchObject({ clinic_id: id.clinic, active: true });
  expect(upgraded.find((l) => l.patient_id === id.archived)).toMatchObject({ active: false });
  expect(await records()).toEqual(before);

  // The schema really runs a second time, not only the version check.
  await pool.query('delete from schema_version');
  await migrate(pool);
  expect(await links()).toEqual(upgraded);
  expect(await records()).toEqual(before);

  // The old password still opens the old record, and an archived one stays shut.
  const login = await signIn(names.active);
  expect(login.status, JSON.stringify(login.body)).toBe(200);
  const opened = await call(login.body.token, 'POST', `/api/accounts/patient/clinics/${id.clinic}/open`, {});
  expect(opened.status, JSON.stringify(opened.body)).toBe(200);
  expect((await call(opened.body.token, 'GET', '/api/p/home')).status).toBe(200);
  const shut = await signIn(names.archived);
  expect((await call(shut.body.token, 'POST', `/api/accounts/patient/clinics/${id.clinic}/open`, {})).status).not.toBe(200);

  // What only the newer release can hold: a second clinic, a login without one, an ended membership.
  const account = upgraded.find((l) => l.patient_id === id.active)!.account_id;
  await pool.query('insert into patient_clinic_links(patient_id,clinic_id,account_id) values($1,$2,$3)', [id.other, id.second, account]);
  const extra = (username: string) => pool.query(`insert into accounts(role,username,password_hash,recovery_hash,name,phone) values('patient',$1,'x',$2,'','') returning id`, [username, hashToken(randomUUID())]);
  await extra('unlinked_' + schema);
  const ended = (await extra('ended_' + schema)).rows[0].id;
  const endedRecord = randomUUID();
  await pool.query(`insert into patients(id,clinic_id,name,phone,age,language,lives_with,about) values($1,$2,'Fictional ended','+910000000004',70,'en','family','Synthetic only')`, [endedRecord, id.second]);
  await pool.query('insert into patient_clinic_links(patient_id,clinic_id,account_id,revoked_at) values($1,$2,$3,now())', [endedRecord, id.second, ended]);
  const full = await links(), fullRecords = await records();

  await pool.query(rollback);
  const old = async (username: string) => (await pool.query('select sandbox_id,clinic_id,patient_id from accounts where username=$1', [username])).rows[0];
  expect(await old(names.active)).toEqual({ sandbox_id: id.sandbox, clinic_id: id.clinic, patient_id: id.active });
  expect(await old(names.archived)).toEqual({ sandbox_id: id.sandbox, clinic_id: id.clinic, patient_id: id.archived });
  const nothing = { sandbox_id: null, clinic_id: null, patient_id: null };
  expect(await old('unlinked_' + schema)).toEqual(nothing);
  expect(await old('ended_' + schema)).toEqual(nothing);
  expect((await pool.query('select 1 from sessions s join accounts a on a.id=s.account_id where s.revoked_at is null')).rowCount).toBe(0);
  expect(await records()).toEqual(fullRecords);

  await migrate(pool);
  expect(await links()).toEqual(full);
  expect((await signIn(names.active)).status).toBe(200);
  expect(await records()).toEqual(fullRecords);
});

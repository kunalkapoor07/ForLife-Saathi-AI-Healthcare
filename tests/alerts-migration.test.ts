import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type pg from 'pg';
import type { Services, StaffSession } from '../server/context.ts';
import { createPool, migrate, withTx } from '../server/db.ts';
import { acceptAlert, checkAlert, openAlerts } from '../server/services/alerts.ts';
import { TEST_DATABASE_URL } from './helpers.ts';

/** The schema as it was before "I'll handle this": everything except the lines that added it. */
const current = readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8');
const before = current.split('\n').filter((line) => !/^alter table urgent_alerts add column|urgent_alerts_clinic_idx/.test(line)).join('\n');
const schema = 'alerts_' + randomUUID().slice(0, 8);
const id = { sandbox: randomUUID(), clinic: randomUUID(), doctor: randomUUID(), patient: randomUUID() };
let admin: pg.Pool, pool: pg.Pool;

beforeAll(async () => {
  admin = createPool(TEST_DATABASE_URL);
  await admin.query(`create schema ${schema}`);
  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  pool = createPool(url.toString());
  await pool.query(before);
  await pool.query(`insert into sandboxes(id,ip_hash,expires_at) values($1,'synthetic',now()+interval '1 day')`, [id.sandbox]);
  await pool.query(`insert into clinics(id,sandbox_id,name,phone) values($1,$2,'Fictional clinic','+910000000001')`, [id.clinic, id.sandbox]);
  await pool.query(`insert into staff(id,clinic_id,name,role) values($1,$2,'Fictional doctor','doctor')`, [id.doctor, id.clinic]);
  await pool.query(`insert into patients(id,clinic_id,name,age,language,lives_with,about,phone) values($1,$2,'Fictional patient',74,'en','family','Synthetic only','+910000000002')`, [id.patient, id.clinic]);
});
afterAll(async () => { await pool?.end(); await admin.query(`drop schema if exists ${schema} cascade`); await admin.end(); });

/** What the release before this one writes. */
async function oldAlert(opened: boolean): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(`insert into messages(clinic_id,patient_id,body,lang,via,intent,confidence,engine,handoff,urgent,at)
    values($1,$2,'Synthetic urgent message','en','text','red_flag',1,'rules',true,true,now()) returning id`, [id.clinic, id.patient]);
  await pool.query(`insert into urgent_alerts(message_id,clinic_id,after_hours,raised_at,opened_at,opened_by) values($1,$2,false,now()-interval '1 hour',$3,$4)`,
    [rows[0]!.id, id.clinic, opened ? new Date() : null, opened ? id.doctor : null]);
  return rows[0]!.id;
}

it('keeps old alerts, does not read an old view as an acceptance, and lets the old release go on writing', async () => {
  const seen = await oldAlert(true);
  await oldAlert(false);
  const rows = async () => (await pool.query('select message_id,clinic_id,after_hours,raised_at,second_at,opened_at,opened_by from urgent_alerts order by message_id')).rows;
  const kept = await rows();

  await Promise.all([migrate(pool), migrate(pool)]);
  await pool.query('delete from schema_version');
  await migrate(pool);
  expect(await rows()).toEqual(kept);
  expect((await pool.query('select 1 from urgent_alerts where accepted_at is not null or accepted_by is not null or offered_to is not null')).rowCount).toBe(0);

  const services = { pool } as unknown as Services;
  const session = { clinicId: id.clinic, staffId: id.doctor, role: 'doctor', name: 'Fictional doctor', now: new Date(), today: '2027-01-04' } as unknown as StaffSession;
  expect((await openAlerts(services, session)).alerts).toHaveLength(2);
  await checkAlert(services, seen);
  expect((await pool.query('select second_at from urgent_alerts where message_id=$1', [seen])).rows[0].second_at).not.toBeNull();

  await withTx(pool, (tx) => acceptAlert(tx, session, seen));
  // After a rollback the old release adds alerts, and starts one again without knowing the new columns.
  await oldAlert(false);
  await pool.query(`insert into urgent_alerts(message_id,clinic_id,after_hours) values($1,$2,false)
    on conflict(message_id) do update set raised_at=now(),second_at=null,opened_at=null,opened_by=null`, [seen, id.clinic]);
  expect((await openAlerts(services, session)).alerts).toHaveLength(3);
});

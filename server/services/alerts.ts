import type { AlertSettings, IsoTime, OpenAlert } from '../../shared/types.ts';
import { hoursProblem, type ClinicSchedule } from '../../shared/appointments.ts';
import { audit } from '../audit.ts';
import type { HomeSession, Services, StaffSession } from '../context.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { toIsoDate } from '../domain/dates.ts';
import { AppError, notFound } from '../errors.ts';
import { log } from '../log.ts';
import { isPushEndpoint, pushKey } from '../push.ts';
import { takeToken } from '../rateLimit.ts';
import { staffNames, WORKING_STAFF } from './workSteps.ts';

/** Browsers one person can have alerts on. The oldest makes room for a new one. */
const DEVICES_PER_PERSON = 5;

export const clinicSchedule = (db: Db, clinicId: string, from: string) => one<ClinicSchedule>(db, `select
    case when open_days is null then null else jsonb_build_object('days',open_days,'opens',to_char(opens_at,'HH24:MI'),'closes',to_char(closes_at,'HH24:MI')) end as hours,
    coalesce((select jsonb_agg(day::text order by day) from clinic_closed_days where clinic_id=$1 and day>=$2),'[]') as "closedDays"
  from clinics where id=$1`, [clinicId, from]) as Promise<ClinicSchedule>;

/** Only a clinic that has set its hours or this closed day can be closed. */
export async function clinicIsClosed(db: Db, clinicId: string, now: Date): Promise<boolean> {
  const day = toIsoDate(now);
  const slot = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return hoursProblem(await clinicSchedule(db, clinicId, day), { day, slot, minutes: 1 }) !== null;
}

/** Puts an alert on record, in the same transaction as the urgent message. A new sign on an old message starts it again. */
export async function recordAlert(tx: Db, session: Pick<HomeSession, 'clinicId'>, messageId: string, closed: boolean): Promise<void> {
  await one(
    tx,
    `insert into urgent_alerts (message_id, clinic_id, after_hours) values ($1, $2, $3)
     on conflict (message_id) do update set after_hours = excluded.after_hours, raised_at = now(), second_at = null, opened_at = null, opened_by = null`,
    [messageId, session.clinicId, closed],
  );
}

interface ClinicAlerts { after_hours_id: string | null; second_id: string | null; wait_minutes: number }
const clinicAlerts = async (db: Db, clinicId: string): Promise<ClinicAlerts> => (await one<ClinicAlerts>(
  db, 'select alert_after_hours_id as after_hours_id, alert_second_id as second_id, alert_wait_minutes as wait_minutes from clinics where id = $1', [clinicId],
))!;

/** Each browser once, even if two people turned alerts on there. Nobody named, or no browser of theirs: everyone. */
async function endpointsFor(db: Db, clinicId: string, staffId: string | null): Promise<string[]> {
  const find = (person: string | null) => many<{ endpoint: string }>(
    db,
    `select distinct d.endpoint from alert_devices d join staff s on s.id = d.staff_id
     where d.clinic_id = $1 and ($2::uuid is null or d.staff_id = $2) and ${WORKING_STAFF}`,
    [clinicId, person],
  );
  const named = staffId ? await find(staffId) : [];
  return (named.length ? named : await find(null)).map((row) => row.endpoint);
}

async function ring({ pool, alerts }: Services, clinicId: string, staffId: string | null, step: 'first' | 'second'): Promise<void> {
  if (!alerts) return;
  const endpoints = await endpointsFor(pool, clinicId, staffId);
  const key = endpoints.length ? await pushKey(pool) : null;
  const results = await Promise.all(endpoints.map(async (endpoint) => {
    const result = await alerts.push(key!, endpoint);
    // The browser took the permission back, or was removed.
    if (result === 'gone') await one(pool, 'delete from alert_devices where endpoint = $1', [endpoint]);
    return result;
  }));
  log('alert', { step, devices: endpoints.length, sent: results.filter((r) => r === 'sent').length });
}

/** Rings the staff on duty, or the person for after hours, and plans the check for the second person. */
export function sendAlert(services: Services, session: Pick<HomeSession, 'clinicId' | 'patientId'>, messageId: string, closed: boolean): void {
  const { pool, alerts } = services;
  if (!alerts) return;
  alerts.background((async () => {
    // Every message is on the list. This only stops one phone from ringing the clinic without end.
    if (!(await takeToken(pool, `alert:${session.patientId}`, 6, 600))) return;
    const clinic = await clinicAlerts(pool, session.clinicId);
    const planned = alerts.checkLater(messageId, clinic.wait_minutes * 60).then(() => true, () => { log('alert_check_not_planned'); return false; });
    await ring(services, session.clinicId, closed ? clinic.after_hours_id : null, 'first');
    // Nobody would check later, so the second person hears now.
    if (!(await planned)) await alertSecond(services, messageId);
  })());
}

/** The second person hears once, and only if nobody has opened or closed the item. */
export async function alertSecond(services: Services, messageId: string): Promise<void> {
  const row = await one<{ clinic_id: string }>(
    services.pool,
    `update urgent_alerts a set second_at = now() from messages m join patients p on p.id = m.patient_id
     where a.message_id = $1 and m.id = a.message_id and a.opened_at is null and a.second_at is null
       and m.handoff and m.resolved_at is null and not p.archived returning a.clinic_id`,
    [messageId],
  );
  if (row) await ring(services, row.clinic_id, (await clinicAlerts(services.pool, row.clinic_id)).second_id, 'second');
}

/** The delayed check. If the sign was sent again meanwhile, the newer check does the work. */
export async function checkAlert(services: Services, messageId: string): Promise<void> {
  const due = await one(
    services.pool,
    `select 1 from urgent_alerts a join clinics c on c.id = a.clinic_id
     where a.message_id = $1 and a.raised_at <= now() - make_interval(mins => c.alert_wait_minutes) + interval '20 seconds'`,
    [messageId],
  );
  if (due) await alertSecond(services, messageId);
}

/** Urgent messages nobody has opened yet. Any open staff screen asks, so it also starts a check that was missed. */
export async function openAlerts(services: Services, session: StaffSession): Promise<OpenAlert[]> {
  const rows = await many<{ message_id: string; raised_at: Date; second_at: Date | null; late: boolean }>(
    services.pool,
    `select a.message_id, a.raised_at, a.second_at, a.raised_at < now() - make_interval(mins => c.alert_wait_minutes) as late
     from urgent_alerts a join messages m on m.id = a.message_id join patients p on p.id = m.patient_id join clinics c on c.id = a.clinic_id
     where a.clinic_id = $1 and a.opened_at is null and m.handoff and m.resolved_at is null and not p.archived order by a.raised_at`,
    [session.clinicId],
  );
  for (const row of rows) if (row.late && !row.second_at) services.alerts?.background(alertSecond(services, row.message_id));
  return rows.map((row) => ({ messageId: row.message_id, at: row.raised_at.toISOString() as IsoTime, late: row.late }));
}

export async function openAlert(tx: Db, session: StaffSession, messageId: string): Promise<void> {
  const row = await one<{ patient_id: string }>(
    tx,
    `update urgent_alerts a set opened_at = now(), opened_by = $3 from messages m
     where a.message_id = $1 and a.clinic_id = $2 and m.id = a.message_id and a.opened_at is null returning m.patient_id`,
    [messageId, session.clinicId, session.staffId],
  );
  if (row) await audit(tx, session, 'alert.opened', { patientId: row.patient_id });
}

export async function readAlertSettings(services: Services, session: StaffSession): Promise<AlertSettings> {
  const { pool } = services;
  const [clinic, staff, ready, key, schedule] = await Promise.all([
    clinicAlerts(pool, session.clinicId),
    staffNames(pool, session.clinicId),
    many<{ staff_id: string }>(pool, 'select distinct staff_id from alert_devices where clinic_id = $1', [session.clinicId]),
    pushKey(pool),
    clinicSchedule(pool, session.clinicId, session.today),
  ]);
  const working = (id: string | null) => staff.some((s) => s.id === id) ? id : null;
  return {
    publicKey: key.publicKey, afterHoursId: working(clinic.after_hours_id), secondId: working(clinic.second_id), waitMinutes: clinic.wait_minutes,
    staff: staff.map((s) => ({ ...s, ready: ready.some((r) => r.staff_id === s.id) })), hoursSet: schedule.hours !== null,
  };
}

export async function saveAlertSettings(tx: Db, session: StaffSession, input: Pick<AlertSettings, 'afterHoursId' | 'secondId' | 'waitMinutes'>): Promise<void> {
  const staff = await staffNames(tx, session.clinicId);
  for (const id of [input.afterHoursId, input.secondId]) if (id && !staff.some((s) => s.id === id)) throw notFound('This person');
  if (input.afterHoursId && input.afterHoursId === input.secondId) throw new AppError('bad_request', 'Choose two different people.');
  await one(tx, 'update clinics set alert_after_hours_id = $2, alert_second_id = $3, alert_wait_minutes = $4 where id = $1',
    [session.clinicId, input.afterHoursId, input.secondId, input.waitMinutes]);
  await audit(tx, session, 'clinic.alerts_changed', {}, { waitMinutes: input.waitMinutes });
}

export async function addDevice(tx: Db, session: StaffSession, endpoint: string): Promise<void> {
  if (!isPushEndpoint(endpoint)) throw new AppError('bad_request', 'This browser cannot receive alerts.');
  await one(tx, 'insert into alert_devices (staff_id, clinic_id, endpoint) values ($1, $2, $3) on conflict (staff_id, endpoint) do update set added_at = now()',
    [session.staffId, session.clinicId, endpoint]);
  await one(tx, `delete from alert_devices where staff_id = $1 and endpoint not in
    (select endpoint from alert_devices where staff_id = $1 order by added_at desc limit ${DEVICES_PER_PERSON})`, [session.staffId]);
}

export async function removeDevice(db: Db, session: StaffSession, endpoint: string): Promise<void> {
  await one(db, 'delete from alert_devices where staff_id = $1 and endpoint = $2', [session.staffId, endpoint]);
}

export const hasDevice = async (db: Db, session: StaffSession, endpoint: string): Promise<boolean> =>
  Boolean(await one(db, 'select 1 from alert_devices where staff_id = $1 and endpoint = $2', [session.staffId, endpoint]));

/** Rings one browser of the person who asks. It looks exactly like a real alert. */
export async function testDevice({ pool, alerts }: Services, session: StaffSession, endpoint: string): Promise<boolean> {
  if (!(await hasDevice(pool, session, endpoint))) throw notFound('This browser');
  return (await alerts?.push(await pushKey(pool), endpoint)) === 'sent';
}

/** For the caller that has no transaction of its own. */
export const markOpened = (services: Services, session: StaffSession, messageId: string) =>
  withTx(services.pool, (tx) => openAlert(tx, session, messageId));

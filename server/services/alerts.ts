import type { Acceptance, AlertSettings, IsoTime, OpenAlerts, StaffRole } from '../../shared/types.ts';
import { hoursProblem, type ClinicSchedule } from '../../shared/appointments.ts';
import { audit } from '../audit.ts';
import type { HomeSession, Services, StaffSession } from '../context.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { toIsoDate } from '../domain/dates.ts';
import { AppError, notFound } from '../errors.ts';
import { log } from '../log.ts';
import { isPushEndpoint, pushKey } from '../push.ts';
import { takeToken } from '../rateLimit.ts';
import { staffNames, WORKING_STAFF } from './staff.ts';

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

/**
 * Someone has said "I'll handle this" since the last sign, and still works here.
 * Opening the message, naming an owner or logging a call is not enough.
 */
const ACCEPTED = `exists (select 1 from staff s where s.id = a.accepted_by and a.accepted_at >= a.raised_at and ${WORKING_STAFF})`;

/** Puts an alert on record, in the same transaction as the urgent message. A new sign on an old message starts it again. */
export async function recordAlert(tx: Db, session: Pick<HomeSession, 'clinicId'>, messageId: string, closed: boolean): Promise<void> {
  await one(
    tx,
    `insert into urgent_alerts (message_id, clinic_id, after_hours) values ($1, $2, $3)
     on conflict (message_id) do update set after_hours = excluded.after_hours, raised_at = now(), second_at = null, opened_at = null, opened_by = null,
       accepted_at = null, accepted_by = null, offered_to = null`,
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

/** The second person hears once, and only if nobody has accepted or closed the item. */
export async function alertSecond(services: Services, messageId: string): Promise<void> {
  const row = await one<{ clinic_id: string }>(
    services.pool,
    `update urgent_alerts a set second_at = now() from messages m join patients p on p.id = m.patient_id
     where a.message_id = $1 and m.id = a.message_id and not ${ACCEPTED} and a.second_at is null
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

/** Urgent messages nobody has accepted yet. Any open staff screen asks, so it also starts a check that was missed. */
export async function openAlerts(services: Services, session: StaffSession): Promise<OpenAlerts> {
  const { pool } = services;
  const from = `from urgent_alerts a join messages m on m.id = a.message_id join patients p on p.id = m.patient_id join clinics c on c.id = a.clinic_id
     where a.clinic_id = $1 and m.handoff and m.resolved_at is null and not p.archived`;
  const [rows, offers, devices] = await Promise.all([
    many<{ message_id: string; raised_at: Date; second_at: Date | null; late: boolean; opened_by: string | null }>(
      pool,
      `select a.message_id, a.raised_at, a.second_at, a.raised_at < now() - make_interval(mins => c.alert_wait_minutes) as late,
              (select name from staff where id = a.opened_by) as opened_by
       ${from} and not ${ACCEPTED} order by a.raised_at`,
      [session.clinicId],
    ),
    many<{ messageId: string; from: string }>(
      pool,
      `select a.message_id as "messageId", (select name from staff where id = a.accepted_by) as "from"
       ${from} and ${ACCEPTED} and a.offered_to = $2 order by a.raised_at`,
      [session.clinicId, session.staffId],
    ),
    endpointsFor(pool, session.clinicId, null),
  ]);
  for (const row of rows) if (row.late && !row.second_at) services.alerts?.background(alertSecond(services, row.message_id));
  return {
    alerts: rows.map((row) => ({
      messageId: row.message_id, at: row.raised_at.toISOString() as IsoTime, late: row.late, ...(row.opened_by ? { openedBy: row.opened_by } : {}),
    })),
    offers,
    receivers: devices.length,
  };
}

/** Notes that someone looked, for the history. It does not stop the second alert. */
export async function openAlert(tx: Db, session: StaffSession, messageId: string): Promise<void> {
  const row = await one<{ patient_id: string }>(
    tx,
    `update urgent_alerts a set opened_at = now(), opened_by = $3 from messages m
     where a.message_id = $1 and a.clinic_id = $2 and m.id = a.message_id and a.opened_at is null returning m.patient_id`,
    [messageId, session.clinicId, session.staffId],
  );
  if (row) await audit(tx, session, 'alert.opened', { patientId: row.patient_id });
}

interface AcceptedRow { message_id: string; at: Date; id: string; name: string; role: StaffRole; to_id: string | null; to_name: string | null; to_role: StaffRole | null }
/** Who has accepted which open urgent message. */
export async function acceptances(db: Db, clinicId: string, messageId: string | null = null): Promise<Map<string, Acceptance>> {
  const rows = await many<AcceptedRow>(
    db,
    `select a.message_id, a.accepted_at as at, w.id, w.name, w.role, t.id as to_id, t.name as to_name, t.role as to_role
     from urgent_alerts a join messages m on m.id = a.message_id join staff w on w.id = a.accepted_by
     left join (select s.id, s.name, s.role from staff s where ${WORKING_STAFF}) t on t.id = a.offered_to
     where a.clinic_id = $1 and ($2::uuid is null or a.message_id = $2) and m.resolved_at is null and ${ACCEPTED}`,
    [clinicId, messageId],
  );
  return new Map(rows.map((r) => [r.message_id, {
    by: { id: r.id, name: r.name, role: r.role }, at: r.at.toISOString() as IsoTime,
    ...(r.to_id ? { offeredTo: { id: r.to_id, name: r.to_name!, role: r.to_role! } } : {}),
  }]));
}

/** Holds the message until the transaction ends, so two people cannot change who is responsible at the same moment. */
async function lockUrgent(tx: Db, session: StaffSession, messageId: string): Promise<{ patient_id: string }> {
  const message = await one<{ patient_id: string; resolved_at: Date | null; closed_by: string | null }>(
    tx,
    `select m.patient_id, m.resolved_at, (select name from staff where id = m.resolved_by) as closed_by
     from messages m join patients p on p.id = m.patient_id
     where m.id = $1 and m.clinic_id = $2 and m.handoff and m.urgent and not p.archived for update of m`,
    [messageId, session.clinicId],
  );
  if (!message) throw notFound('This urgent message');
  if (message.resolved_at) throw new AppError('conflict', `${message.closed_by ?? 'Someone'} has already closed this message.`);
  return message;
}

/** "I'll handle this". The first person gets it. Anyone later is told who that is, unless that person asked them to take over. */
export async function acceptAlert(tx: Db, session: StaffSession, messageId: string): Promise<Acceptance> {
  const message = await lockUrgent(tx, session, messageId);
  const now = (await acceptances(tx, session.clinicId, messageId)).get(messageId);
  if (now?.by.id === session.staffId) return now;
  if (now && now.offeredTo?.id !== session.staffId) throw new AppError('conflict', `${now.by.name} is already handling this.`);
  // Urgent messages from before alerts existed have no row yet.
  await one(
    tx,
    `insert into urgent_alerts as a (message_id, clinic_id, after_hours, accepted_at, accepted_by, opened_at, opened_by) values ($1, $2, false, now(), $3, now(), $3)
     on conflict (message_id) do update set accepted_at = greatest(now(), a.raised_at), accepted_by = $3, offered_to = null,
       opened_at = coalesce(a.opened_at, now()), opened_by = coalesce(a.opened_by, $3)`,
    [messageId, session.clinicId, session.staffId],
  );
  await one(
    tx,
    'insert into work_steps (clinic_id, patient_id, item_key, owner_id, next_on, set_by, at) values ($1, $2, $3, $4, $5, $4, $6)',
    [session.clinicId, message.patient_id, `message:${messageId}`, session.staffId, session.today, session.now],
  );
  await audit(tx, session, 'alert.accepted', { patientId: message.patient_id }, now ? { from: now.by.name } : {});
  return (await acceptances(tx, session.clinicId, messageId)).get(messageId)!;
}

/**
 * Asks a colleague to take over an accepted message. The person responsible stays the same until the colleague accepts.
 * Returns false when nothing has to be accepted: nobody is responsible yet, or it already is this person.
 * The caller holds the message's row.
 */
export async function offerUrgent(
  tx: Db, session: StaffSession, message: { messageId: string; patientId: string }, colleague: { id: string; name: string },
): Promise<boolean> {
  const now = (await acceptances(tx, session.clinicId, message.messageId)).get(message.messageId);
  if (!now) return false;
  const offer = colleague.id !== now.by.id;
  await one(tx, 'update urgent_alerts set offered_to = $2 where message_id = $1', [message.messageId, offer ? colleague.id : null]);
  if (offer) await audit(tx, session, 'alert.offered', { patientId: message.patientId }, { from: now.by.name, to: colleague.name });
  return offer;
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

/** For callers that have no transaction of their own. */
export const markOpened = (services: Services, session: StaffSession, messageId: string) =>
  withTx(services.pool, (tx) => openAlert(tx, session, messageId));
export const markAccepted = (services: Services, session: StaffSession, messageId: string) =>
  withTx(services.pool, (tx) => acceptAlert(tx, session, messageId));

import { createHash, randomBytes } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, HomeSession, Services, Session, StaffSession } from './context.ts';
import { isStaff } from './context.ts';
import { one, type Db } from './db.ts';
import { toIsoDate } from './domain/dates.ts';
import { AppError } from './errors.ts';
import type { Lang, Role, TextSize } from '../shared/types.ts';

/** 32 random bytes. The database only ever sees the hash. */
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

interface SessionInput {
  clinicId: string;
  role: Role;
  staffId?: string;
  patientId?: string;
  caregiverId?: string;
  accountId?: string;
  expiresAt?: Date;
  /** How long a link works in a real clinic. A demo link always ends with its demo. */
  linkDays?: number;
}

/** Creates a session and returns its token. This is the only time it can be read. */
export async function createSession(db: Db, input: SessionInput): Promise<string> {
  const token = newToken();
  await one(
    db,
    `insert into sessions (token_hash, clinic_id, role, staff_id, patient_id, caregiver_id, account_id, expires_at)
     select $1,$2,$3,$4,$5,$6,$7,case when $7::uuid is not null then least(now()+interval '12 hours',$8::timestamptz) when b.persistent then now()+make_interval(days=>$9) else null end from clinics cl join sandboxes b on b.id=cl.sandbox_id where cl.id=$2`,
    [hashToken(token), input.clinicId, input.role, input.staffId ?? null, input.patientId ?? null, input.caregiverId ?? null, input.accountId ?? null, input.expiresAt ?? null, input.linkDays ?? 1],
  );
  return token;
}

/** A new patient link replaces the old one, so a lost card stops working. */
export async function renewPatientLink(db: Db, clinicId: string, patientId: string) {
  await one(
    db,
    `update sessions set revoked_at = now()
     where clinic_id = $1 and patient_id = $2 and role = 'patient' and account_id is null and revoked_at is null`,
    [clinicId, patientId],
  );
  const token = await createSession(db, { clinicId, role: 'patient', patientId });
  // The token sits in the URL fragment: browsers do not send it to any server or log.
  return { patientLink: `/p#t=${token}`, printLink: `/p/print#t=${token}` };
}

interface SessionRow {
  id: string;
  role: Role;
  clinic_id: string;
  clinic_name: string;
  clinic_phone: string;
  feature_plan_drafter: boolean;
  feature_report_explainer: boolean;
  feature_patient_qa: boolean;
  clock_offset_days: number;
  expires_at: Date;
  staff_id: string | null;
  staff_name: string | null;
  patient_id: string | null;
  patient_name: string | null;
  patient_language: Lang | null;
  patient_text_size: TextSize | null;
  caregiver_id: string | null;
  caregiver_name: string | null;
  relation: string | null;
  can_act: boolean | null;
  schedule_access: boolean | null;
  caregiver_language: Lang | null;
  caregiver_text_size: TextSize | null;
}

const DAY_MS = 86_400_000;

/**
 * Finds the person behind a token. Checked on every request, so revoking a
 * caregiver or a link takes effect at once. A caregiver needs three things:
 * a live session, a live caregiver row and a live consent.
 */
export async function findSession(db: Db, token: string): Promise<Session | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const row = await one<SessionRow>(
    db,
    `select s.id, s.role, s.clinic_id, c.name as clinic_name, c.phone as clinic_phone,
            c.feature_plan_drafter, c.feature_report_explainer, c.feature_patient_qa,
            b.clock_offset_days, least(b.expires_at,coalesce(s.expires_at,b.expires_at)) as expires_at,
            st.id as staff_id, st.name as staff_name,
            p.id as patient_id, p.name as patient_name, p.language as patient_language, p.text_size as patient_text_size,
            g.id as caregiver_id, g.name as caregiver_name, g.relation, g.can_act, g.schedule_access,
            g.language as caregiver_language, g.text_size as caregiver_text_size
     from sessions s
     join clinics c on c.id = s.clinic_id
     join sandboxes b on b.id = c.sandbox_id
     left join accounts a on a.id=s.account_id
     left join staff st on st.id = s.staff_id
     left join patients p on p.id = s.patient_id
     left join caregivers g on g.id = s.caregiver_id and g.clinic_id = s.clinic_id and g.patient_id = s.patient_id
     where s.token_hash = $1
       and s.revoked_at is null
       and b.expires_at > now()
       and (s.expires_at is null or s.expires_at>now())
       and (s.account_id is null or (a.disabled_at is null and (
         (s.role<>'patient' and a.sandbox_id=b.id)
         or (s.role='patient' and a.role='patient' and exists (
           select 1 from patient_clinic_links l
           where l.account_id=a.id and l.patient_id=s.patient_id and l.clinic_id=s.clinic_id and l.revoked_at is null
         ))
       )))
       and (s.patient_id is null or not p.archived)
       and (s.role <> 'caregiver' or (g.revoked_at is null and exists (
             select 1 from consents k
             where k.caregiver_id = g.id and k.patient_id = p.id and k.clinic_id = c.id and k.purpose = 'caregiver_share' and k.revoked_at is null)))`,
    [hashToken(token)],
  );
  if (!row) return null;

  const now = new Date(Date.now() + row.clock_offset_days * DAY_MS);
  const base = {
    sessionId: row.id,
    clinicId: row.clinic_id,
    clinicName: row.clinic_name,
    clinicPhone: row.clinic_phone,
    features: {
      plan_drafter: row.feature_plan_drafter,
      report_explainer: row.feature_report_explainer,
      patient_qa: row.feature_patient_qa,
    },
    expiresAt: row.expires_at,
    now,
    today: toIsoDate(now),
  };
  if (isStaff(row.role)) return { ...base, role: row.role, staffId: row.staff_id!, name: row.staff_name! };
  const caregiver = row.role === 'caregiver';
  return {
    ...base,
    role: caregiver ? 'caregiver' : 'patient',
    patientId: row.patient_id!,
    patientName: row.patient_name!,
    name: caregiver ? row.caregiver_name! : row.patient_name!,
    language: caregiver ? row.caregiver_language! : row.patient_language!,
    textSize: caregiver ? row.caregiver_text_size! : row.patient_text_size!,
    caregiver: caregiver ? { id: row.caregiver_id!, relation: row.relation!, canAct: row.can_act!, scheduleAccess: row.schedule_access ?? false } : null,
  };
}

/** Reads the bearer token and puts the session on the request. */
export function requireSession(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = /^Bearer (\S+)$/.exec(c.req.header('authorization') ?? '')?.[1];
    const session = token ? await findSession(services.pool, token) : null;
    if (!session) throw new AppError('unauthorized', 'This link is not valid any more. Please ask the clinic for a new one.');
    c.set('session', session);
    await next();
  };
}

export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!roles.includes(c.get('session').role)) throw new AppError('forbidden', 'You do not have access to this.');
    await next();
  };
}

export function staffOf(session: Session): StaffSession {
  if (session.role === 'doctor' || session.role === 'coordinator') return session;
  throw new AppError('forbidden', 'Only clinic staff can do this.');
}

export function doctorOf(session: Session): StaffSession {
  if (session.role === 'doctor') return session;
  throw new AppError('forbidden', 'Only the doctor can do this.');
}

export function homeOf(session: Session): HomeSession {
  if (session.role === 'patient' || session.role === 'caregiver') return session;
  throw new AppError('forbidden', 'This page is for the patient and family.');
}

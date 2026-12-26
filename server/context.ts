import type pg from 'pg';
import type { Config } from './config.ts';
import type { SendPush } from './push.ts';
import type { Features, IsoDate, Lang, Role, StaffRole, TextSize } from '../shared/types.ts';

/** How alerts leave the server. Tests put their own here. */
export interface AlertHost {
  push: SendPush;
  /** Work that goes on after the reply is sent. */
  background(work: Promise<void>): void;
  checkLater(messageId: string, seconds: number): Promise<void>;
}

/** Things every request shares. */
export interface Services {
  pool: pg.Pool;
  config: Config;
  /** Without it, urgent messages are only on the list. */
  alerts?: AlertHost;
}

interface BaseSession {
  sessionId: string;
  clinicId: string;
  clinicName: string;
  clinicPhone: string;
  features: Features;
  expiresAt: Date;
  /** The demo clock: real time plus the days added with demo/advance. */
  now: Date;
  today: IsoDate;
}

export interface StaffSession extends BaseSession {
  role: StaffRole;
  staffId: string;
  name: string;
}

export interface HomeSession extends BaseSession {
  role: 'patient' | 'caregiver';
  patientId: string;
  patientName: string;
  /** The person holding the phone: the patient, or the caregiver. */
  name: string;
  language: Lang;
  textSize: TextSize;
  caregiver: { id: string; relation: string; canAct: boolean; scheduleAccess: boolean } | null;
}

export type Session = StaffSession | HomeSession;

export interface AppEnv {
  Variables: { requestId: string; session: Session };
}

export const isStaff = (role: Role): role is StaffRole => role === 'doctor' || role === 'coordinator';

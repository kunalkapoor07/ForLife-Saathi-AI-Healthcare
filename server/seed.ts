import type pg from 'pg';
import type { DemoStart, HelpReason, Lang, LivesWith, TaskState, TemplateKey } from '../shared/types.ts';
import { TEMPLATES } from '../shared/templates.ts';
import { extractPlan } from './ai/extract.ts';
import { explainReport, parseReport } from './ai/report.ts';
import { createSession } from './auth.ts';
import { many, one } from './db.ts';
import { addDays, toIsoDate } from './domain/dates.ts';

/**
 * Fills one sandbox with invented people. No name, number or note here
 * belongs to a real person. Phone numbers start with +91 00000, which cannot
 * be dialled. The eight patients are in different states so that the worklist
 * and the metrics have something to show.
 */
const SANDBOX_HOURS = 24;
const HOUR = 3_600_000;

interface Step {
  to: TaskState;
  /** Days before today. */
  ago: number;
  by: 'patient' | 'doctor' | 'coordinator';
  via?: 'phone';
  help?: { reason: HelpReason; note?: string };
}

interface SeedTask {
  key: TemplateKey;
  /** Days from today; negative is in the past. */
  due: number | null;
  quote: string;
  steps: Step[];
  note?: string;
  contacts?: Array<{ ago: number; channel: 'call' | 'whatsapp'; outcome: 'reached' | 'no_answer' | 'arranged' }>;
}

interface SeedPatient {
  name: string;
  age: number;
  language: Lang;
  livesWith: LivesWith;
  about: string;
  note: string;
  approvedAgo: number | null;
  tasks: SeedTask[];
  caregiver?: { name: string; relation: string; canAct: boolean };
  message?: { body: string; intent: 'red_flag' | 'medicine_question' | 'feel_fine_question'; ago: number; urgent?: true };
}

const understood = (ago: number, via?: 'phone'): Step => ({ to: 'understood', ago, by: via ? 'coordinator' : 'patient', ...(via ? { via } : {}) });
const step = (to: TaskState, ago: number, by: Step['by']): Step => ({ to, ago, by });

const PATIENTS: SeedPatient[] = [
  {
    name: 'Kamala Devi', age: 74, language: 'hi', livesWith: 'alone', about: 'Lives alone. Daughter is in another city.',
    note: '74 F. T2DM, HTN. HbA1c 8.1. Flu vaccine this week. Repeat HbA1c in 2 weeks. Eye check in 1 month. Continue Tab Metformin 500 BD.',
    approvedAgo: 12,
    tasks: [
      { key: 'flu_vaccine', due: -5, quote: 'Flu vaccine this week', steps: [understood(11), { to: 'needs_help', ago: 2, by: 'patient', help: { reason: 'transport', note: 'Nobody to take me' } }] },
      { key: 'hba1c_test', due: 2, quote: 'Repeat HbA1c in 2 weeks', steps: [understood(11)] },
      { key: 'eye_check', due: 18, quote: 'Eye check in 1 month', steps: [] },
    ],
    caregiver: { name: 'Meena', relation: 'Daughter', canAct: true },
  },
  {
    name: 'Venkatesh Rao', age: 69, language: 'kn', livesWith: 'spouse', about: 'Speaks Kannada. Wife reads the messages.',
    note: '69 M. Lipid profile and creatinine in 10 days. Pneumococcal vaccine in 1 week. Review 2/52 with reports.',
    approvedAgo: 15,
    tasks: [
      { key: 'lipid_test', due: -5, quote: 'Lipid profile and creatinine in 10 days', steps: [understood(14), step('done_reported', 4, 'patient'), step('report_received', 1, 'coordinator')] },
      { key: 'kidney_test', due: -5, quote: 'creatinine in 10 days', steps: [understood(14), step('done_reported', 4, 'patient')] },
      { key: 'pneumococcal_vaccine', due: -8, quote: 'Pneumococcal vaccine in 1 week', steps: [understood(14), step('arranged', 11, 'coordinator'), step('done_reported', 9, 'patient'), step('confirmed', 8, 'coordinator')] },
      { key: 'follow_up_visit', due: 1, quote: 'Review 2/52 with reports', steps: [] },
    ],
  },
  {
    name: 'Farida Khan', age: 66, language: 'en', livesWith: 'family', about: 'Lives with her son. Uses a smartphone.',
    note: '66 F. TSH in 6 weeks. Shingles vaccine within 2 weeks. BP check after 1 week.',
    approvedAgo: 20,
    tasks: [
      { key: 'bp_check', due: -13, quote: 'BP check after 1 week', steps: [understood(19), step('done_reported', 14, 'patient'), step('confirmed', 13, 'coordinator')] },
      { key: 'shingles_vaccine', due: -6, quote: 'Shingles vaccine within 2 weeks', steps: [understood(19), step('done_elsewhere', 7, 'patient')] },
      { key: 'thyroid_test', due: 22, quote: 'TSH in 6 weeks', steps: [understood(19)] },
    ],
  },
  {
    name: 'Harbhajan Singh', age: 82, language: 'hi', livesWith: 'alone', about: 'Keypad phone only. Hard of hearing. Call after 11 am.',
    note: '82 M. Foot check in 1 week. CBC and KFT in 10 days. Physio visit.',
    approvedAgo: 19,
    tasks: [
      { key: 'foot_check', due: -12, quote: 'Foot check in 1 week', steps: [understood(17, 'phone')], contacts: [{ ago: 9, channel: 'call', outcome: 'no_answer' }, { ago: 5, channel: 'call', outcome: 'no_answer' }] },
      { key: 'cbc_test', due: -9, quote: 'CBC and KFT in 10 days', steps: [understood(17, 'phone')] },
      { key: 'physio_visit', due: null, quote: 'Physio visit', steps: [] },
    ],
  },
  {
    name: 'Lakshmi Hegde', age: 71, language: 'kn', livesWith: 'family', about: 'Son manages her phone.',
    note: '71 F. Bone density scan in 3 weeks. Flu vaccine in 1 week. Dietician visit next week.',
    approvedAgo: 16,
    tasks: [
      { key: 'flu_vaccine', due: -9, quote: 'Flu vaccine in 1 week', steps: [{ to: 'needs_help', ago: 14, by: 'patient', help: { reason: 'fear' } }, step('arranged', 13, 'coordinator'), step('done_reported', 10, 'patient'), step('confirmed', 10, 'coordinator')] },
      { key: 'dietician_visit', due: -9, quote: 'Dietician visit next week', steps: [understood(15), step('declined', 11, 'patient')] },
      { key: 'bone_density_test', due: 5, quote: 'Bone density scan in 3 weeks', steps: [understood(15), step('arranged', 3, 'coordinator')] },
    ],
    message: { body: 'ನನ್ನ ಮಾತ್ರೆ ಬೆಳಿಗ್ಗೆ ತಗೋಬೇಕಾ ರಾತ್ರಿ ತಗೋಬೇಕಾ?', intent: 'medicine_question', ago: 1 },
  },
  {
    name: 'Joseph Mathew', age: 63, language: 'en', livesWith: 'spouse', about: 'Works part time. Prefers messages.',
    note: '63 M. ECG tomorrow. Lipid profile in 1 week. Review in 2 weeks.',
    approvedAgo: 14,
    tasks: [
      { key: 'ecg_test', due: -13, quote: 'ECG tomorrow', steps: [understood(14), step('done_reported', 13, 'patient'), step('report_received', 12, 'coordinator'), step('reviewed', 12, 'doctor'), step('confirmed', 11, 'coordinator')] },
      { key: 'lipid_test', due: -7, quote: 'Lipid profile in 1 week', steps: [understood(13), step('done_reported', 8, 'patient'), step('report_received', 7, 'coordinator'), step('reviewed', 6, 'doctor')] },
      { key: 'follow_up_visit', due: 0, quote: 'Review in 2 weeks', steps: [understood(13), step('arranged', 2, 'coordinator')] },
    ],
  },
  {
    name: 'Shanta Kulkarni', age: 77, language: 'en', livesWith: 'spouse', about: 'Large text. Husband also a patient.',
    note: '77 F. Pneumococcal vaccine in 10 days. Urine ACR in 2 weeks. Eye check in 1 month.',
    approvedAgo: 13,
    tasks: [
      { key: 'pneumococcal_vaccine', due: -3, quote: 'Pneumococcal vaccine in 10 days', steps: [understood(12), { to: 'needs_help', ago: 1, by: 'patient', help: { reason: 'feel_fine' } }], note: 'Please take this even if you feel well.' },
      { key: 'urine_acr_test', due: 1, quote: 'Urine ACR in 2 weeks', steps: [understood(12)], contacts: [{ ago: 0, channel: 'call', outcome: 'reached' }] },
      { key: 'eye_check', due: 17, quote: 'Eye check in 1 month', steps: [] },
    ],
  },
  {
    // The next patient for the doctor: a draft plan that nobody has approved yet.
    name: 'Ramesh Gowda', age: 61, language: 'kn', livesWith: 'family', about: 'First visit was today.',
    note: '61 M. T2DM, new. HbA1c 7.9, BP 146/90. Start Tab Metformin 500 mg BD after food. Lipid profile and urine ACR in 1 week. Eye and foot check in 1 month. Flu vaccine. No need for ECG now. Walk 30 min daily. Review 2/52 with reports.',
    approvedAgo: null,
    tasks: [],
  },
];

const LIPID_REPORT = `Total Cholesterol 214 mg/dL (up to 200)
Triglycerides 148 mg/dL (up to 150)
HDL Cholesterol 44 mg/dL (above 40)
LDL Cholesterol 140 mg/dL (up to 100)`;

export async function createSandbox(tx: pg.PoolClient, ipHash: string, showcase=false): Promise<DemoStart> {
  const now = new Date();
  const today = toIsoDate(now);
  const at = (daysAgo: number, order = 0) => new Date(now.getTime() - daysAgo * 24 * HOUR - 2 * HOUR + order * 60_000);

  const sandbox = await one<{ id: string; expires_at: Date }>(
    tx, `insert into sandboxes (ip_hash, expires_at) values ($1, now() + make_interval(hours => $2)) returning id, expires_at`, [ipHash, SANDBOX_HOURS],
  );
  const clinic = await one<{ id: string }>(
    tx, `insert into clinics (sandbox_id, name, phone, feature_patient_qa, hours, address, open_days, opens_at, closes_at) values ($1, 'Saathi Demo Clinic', '+91 00000 00000', true, 'Monday to Saturday, 9:00 am to 6:00 pm', '1 Example Road, Bengaluru (made-up address)', '{1,2,3,4,5,6}', '09:00', '18:00') returning id`, [sandbox!.id],
  );
  const clinicId = clinic!.id;
  const staff = await many<{ id: string; role: 'doctor' | 'coordinator'; name: string }>(
    tx, `insert into staff (clinic_id, name, role) values ($1, 'Dr. Asha Menon', 'doctor'), ($1, 'Ravi Kumar', 'coordinator') returning id, role, name`, [clinicId],
  );
  const doctor = staff.find((s) => s.role === 'doctor')!;
  const coordinator = staff.find((s) => s.role === 'coordinator')!;

  const demoPatients: DemoStart['demoPatients'] = [];
  for (const [index, seed] of PATIENTS.entries()) {
    const patient = await one<{ id: string }>(
      tx,
      `insert into patients (clinic_id, name, phone, age, language, text_size, lives_with, about) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [clinicId, seed.name, `+91 00000 000${String(index + 1).padStart(2, '0')}`, seed.age, seed.language, seed.age >= 75 ? 'xlarge' : 'large', seed.livesWith, seed.about],
    );
    const patientId = patient!.id;
    const audit = (when: Date, role: string, name: string, action: string, taskId: string | null, detail: object) =>
      tx.query(
        'insert into audit_log (clinic_id, patient_id, task_id, actor_role, actor_name, action, detail, at) values ($1, $2, $3, $4, $5, $6, $7, $8)',
        [clinicId, patientId, taskId, role, name, action, JSON.stringify(detail), when],
      );

    if (seed.approvedAgo === null) await seedDraft(tx, { clinicId, patientId, note: seed.note, today, now, doctorId: doctor.id });
    else {
      const approvedAt = at(seed.approvedAgo);
      const plan = await one<{ id: string }>(
        tx,
        `insert into plans (clinic_id, patient_id, status, engine, note_text, created_by, created_at, approved_by, approved_at)
         values ($1, $2, 'approved', 'rules', $3, $4, $5, $4, $5) returning id`,
        [clinicId, patientId, seed.note, doctor.id, approvedAt],
      );
      await audit(approvedAt, 'doctor', doctor.name, 'plan.approve', null, { approved: seed.tasks.length, removed: 0 });

      for (const task of seed.tasks) {
        const reached = (state: TaskState) => task.steps.find((s) => s.to === state);
        const last = task.steps.at(-1);
        const state = last?.to ?? 'approved';
        const start = seed.note.indexOf(task.quote);
        const helping = state === 'needs_help' ? last! : null;
        const before = task.steps.at(-2)?.to ?? 'approved';
        const row = await one<{ id: string }>(
          tx,
          `insert into tasks (clinic_id, patient_id, plan_id, template_key, kind, state, previous_state, due_on, doctor_note, source_quote, source_start,
                              source_end, confidence, flags, help_reason, help_note, help_since, approved_at, understood_at, confirmed_at, done_elsewhere, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0.95, $13, $14, $15, $16, $17, $18, $19, $20, $17, $21) returning id`,
          [
            clinicId, patientId, plan!.id, task.key, TEMPLATES[task.key].kind, state, helping ? before : null,
            task.due === null ? null : addDays(today, task.due), task.note ?? null, task.quote, start, start + task.quote.length,
            JSON.stringify(task.due === null ? ['due_not_stated'] : []), helping?.help?.reason ?? null, helping?.help?.note ?? null, helping ? at(helping.ago) : null,
            approvedAt, reached('understood') ? at(reached('understood')!.ago) : null, reached('confirmed') ? at(reached('confirmed')!.ago, 9) : null,
            reached('done_elsewhere') !== undefined, last ? at(last.ago) : approvedAt,
          ],
        );
        const taskId = row!.id;
        let from: TaskState = 'suggested';
        const steps: Step[] = [{ to: 'approved', ago: seed.approvedAgo, by: 'doctor' }, ...task.steps];
        for (const [i, s] of steps.entries()) {
          const actor = s.by === 'patient' ? { id: patientId, name: seed.name } : s.by === 'doctor' ? doctor : coordinator;
          await tx.query(
            'insert into task_events (clinic_id, task_id, from_state, to_state, actor_role, actor_id, via, reason, at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
            [clinicId, taskId, from, s.to, s.by, actor.id, s.via ?? 'self', s.help?.reason ?? null, at(s.ago, i)],
          );
          if (i > 0) {
            await audit(at(s.ago, i), s.by, actor.name, s.via ? 'task.phone_answer' : 'task.transition', taskId, {
              from, to: s.to, ...(s.via ? { via: 'reported_by_phone' } : {}), ...(s.help ? { reason: s.help.reason } : {}),
            });
          }
          from = s.to;
        }
        for (const c of task.contacts ?? []) {
          const when = c.ago === 0 ? new Date(now.getTime() - 60_000) : at(c.ago);
          await tx.query('insert into contacts (clinic_id, task_id, staff_id, channel, outcome, at) values ($1, $2, $3, $4, $5, $6)', [clinicId, taskId, coordinator.id, c.channel, c.outcome, when]);
          await audit(when, 'coordinator', coordinator.name, 'task.contact', taskId, { channel: c.channel, outcome: c.outcome });
        }
        // One report is waiting for the doctor, so the review step can be tried.
        if (state === 'report_received') {
          const { values, warnings } = parseReport(LIPID_REPORT);
          await tx.query(
            `insert into reports (clinic_id, patient_id, task_id, kind, raw_text, parsed, warnings, draft_explanation, created_at) values ($1, $2, $3, 'lipid', $4, $5, $6, $7, $8)`,
            [clinicId, patientId, taskId, LIPID_REPORT, JSON.stringify(values), JSON.stringify(warnings), JSON.stringify(explainReport(values)), at(last!.ago)],
          );
        }
      }
    }

    if (seed.caregiver) {
      const g = await one<{ id: string }>(
        tx, 'insert into caregivers (clinic_id, patient_id, name, relation, can_act, language, created_at, phone, phone_agreed_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $7) returning id',
        [clinicId, patientId, seed.caregiver.name, seed.caregiver.relation, seed.caregiver.canAct, seed.language, at(10), '+91 00000 00000'],
      );
      await tx.query(`insert into consents (clinic_id, patient_id, purpose, caregiver_id, granted_at) values ($1, $2, 'caregiver_share', $3, $4)`, [clinicId, patientId, g!.id, at(10)]);
      await audit(at(10), 'patient', seed.name, 'consent.grant', null, { purpose: 'caregiver_share', canAct: seed.caregiver.canAct });
    }
    if (seed.message) {
      await tx.query(
        `insert into messages (clinic_id, patient_id, body, lang, via, intent, confidence, engine, handoff, urgent, at) values ($1, $2, $3, $4, 'text', $5, 0.95, 'rules', true, $6, $7)`,
        [clinicId, patientId, seed.message.body, seed.language, seed.message.intent, seed.message.urgent ?? false, at(seed.message.ago)],
      );
    }
    demoPatients.push({ id: patientId, name: seed.name, language: seed.language, patientToken: await createSession(tx, { clinicId, role: 'patient', patientId }) });
  }

  if(showcase){
    // Only the explicitly selected fictional showcase has preloaded consent and bookings.
    const sample=demoPatients.filter(p=>p.language==='en'||p.language==='hi').slice(0,3);
    for(const [i,p] of sample.entries()){
      await tx.query("update patients set reminder_consent=true where id=$1 and clinic_id=$2",[p.id,clinicId]);
      await tx.query("insert into appointments(clinic_id,patient_id,day,slot,purpose) values($1,$2,$3,$4,'follow_up')",[clinicId,p.id,addDays(today,i),`10:${i}0`]);
    }
  }
  return {
    sandboxId: sandbox!.id,
    expiresAt: sandbox!.expires_at.toISOString(),
    sessions: {
      doctor: await createSession(tx, { clinicId, role: 'doctor', staffId: doctor.id }),
      coordinator: await createSession(tx, { clinicId, role: 'coordinator', staffId: coordinator.id }),
    },
    demoPatients,
  };
}

/** The real drafter reads the note, so the demo shows what the engine does. */
async function seedDraft(
  tx: pg.PoolClient, input: { clinicId: string; patientId: string; note: string; today: string; now: Date; doctorId: string },
): Promise<void> {
  const { clinicId, patientId, note, today, now } = input;
  const plan = await one<{ id: string }>(
    tx, `insert into plans (clinic_id, patient_id, engine, note_text, created_by, created_at) values ($1, $2, 'rules', $3, $4, $5) returning id`,
    [clinicId, patientId, note, input.doctorId, now],
  );
  for (const t of extractPlan(note, today).tasks) {
    await tx.query(
      `insert into tasks (clinic_id, patient_id, plan_id, template_key, kind, custom_title, due_on, source_quote, source_start, source_end, confidence, flags, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)`,
      [clinicId, patientId, plan!.id, t.templateKey, t.kind, t.customTitle ?? null, t.dueOn, t.quote, t.start, t.end, t.confidence, JSON.stringify(t.flags), now],
    );
  }
}

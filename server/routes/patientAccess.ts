import { Hono } from 'hono';
import * as z from 'zod';
import { audit } from '../audit.ts';
import { doctorOf, hashToken, staffOf } from '../auth.ts';
import type { AppEnv, Services } from '../context.ts';
import { many, one, withTx } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { takeToken } from '../rateLimit.ts';
import { idParam, readBody, zUuid } from '../validate.ts';
import { identityAudit, newResetCode, ONLY_THIS_CLINIC } from './accounts.ts';

export function patientAccessRoutes({ pool }: Services) {
  const app = new Hono<AppEnv>();

  app.post('/invite-code', async c => {
    const staff = staffOf(c.get('session'));
    await readBody(c,z.strictObject({}));
    return c.json(await withTx(pool, async tx => {
      if (!await one(tx, `select c.id from clinics c join sandboxes b on b.id=c.sandbox_id
        where c.id=$1 and b.persistent`, [staff.clinicId])) throw notFound('Clinic invitation code');
      await tx.query('insert into clinic_patient_invite_codes(clinic_id) values($1) on conflict(clinic_id) do nothing', [staff.clinicId]);
      return one<{code:string}>(tx, 'select code from clinic_patient_invite_codes where clinic_id=$1', [staff.clinicId]);
    }));
  });

  /** For the Overview and Notifications. Every staff member may see that someone is waiting; only a doctor sees who. */
  app.get('/requests/count', async c => {
    const staff = staffOf(c.get('session'));
    const row = await one<{pending:number}>(pool, `select count(*)::int as pending
      from patient_clinic_requests r join accounts a on a.id=r.account_id
      where r.clinic_id=$1 and r.status='pending' and a.role='patient' and a.disabled_at is null`, [staff.clinicId]);
    return c.json({ pending: row!.pending });
  });

  app.get('/requests', async c => {
    const doctor = doctorOf(c.get('session'));
    const requests = await many(pool, `select r.id,a.username,a.name,r.phone,r.phone_verified as "phoneVerified",r.created_at as "createdAt",
        r.patient_id as "invitedRecordId"
      from patient_clinic_requests r join accounts a on a.id=r.account_id
      where r.clinic_id=$1 and r.status='pending' and a.role='patient' and a.disabled_at is null
      order by r.created_at,r.id limit 100`, [doctor.clinicId]);
    // Every record that can still be connected. The doctor chooses: nothing is matched by name or phone.
    const records = requests.length ? await many(pool, `select p.id,p.name,p.phone,p.birth_date::text as "birthDate" from patients p
      where p.clinic_id=$1 and not p.archived and not exists (select 1 from patient_clinic_links l where l.patient_id=p.id)
      order by p.name,p.id`, [doctor.clinicId]) : [];
    return c.json({ requests, records });
  });

  app.post('/requests/:id/review', async c => {
    const doctor = doctorOf(c.get('session'));
    const requestId = idParam(c);
    const decision = await readBody(c, z.discriminatedUnion('decision', [
      z.strictObject({ decision:z.literal('approve'), patientId:zUuid }),
      z.strictObject({ decision:z.literal('decline') }),
    ]));
    return c.json(await withTx(pool, async tx => {
      const target = await one<{account_id:string}>(tx,
        'select account_id from patient_clinic_requests where id=$1 and clinic_id=$2', [requestId,doctor.clinicId]);
      if (!target) throw notFound('Access request');
      const account = await one(tx, "select id from accounts where id=$1 and role='patient' and disabled_at is null for update", [target.account_id]);
      if (!account) throw notFound('Patient account');
      const patient = decision.decision==='approve'
        ? await one<{id:string;phone:string}>(tx,'select id,phone from patients where id=$1 and clinic_id=$2 and not archived for update',[decision.patientId,doctor.clinicId])
        : null;
      if (decision.decision==='approve'&&!patient) throw notFound('Patient record');
      const request = await one<{patient_id:string|null;phone:string;phone_verified:boolean;status:string}>(tx,
        'select patient_id,phone,phone_verified,status from patient_clinic_requests where id=$1 and clinic_id=$2 for update',[requestId,doctor.clinicId]);
      if (!request || request.status!=='pending') throw new AppError('conflict','This request has already been reviewed.');
      if (patient) {
        if (request.patient_id&&request.patient_id!==patient.id) {
          throw new AppError('bad_request','This request came from a private invitation for another record. Choose the invited record.');
        }
        if (request.phone!==patient.phone) {
          throw new AppError('bad_request','The mobile number on this record does not match the request. Confirm the number with the patient, then correct the record or decline.');
        }
        const link=await one(tx,`insert into patient_clinic_links(patient_id,clinic_id,account_id)
          values($1,$2,$3) on conflict do nothing returning patient_id`,[patient.id,doctor.clinicId,target.account_id]);
        if (!link) throw new AppError('conflict','This patient record or account is already connected.');
        if (request.phone_verified) await tx.query('update patients set phone_verified_at=now() where id=$1',[patient.id]);
      }
      const status=patient?'approved':'declined';
      await tx.query('update patient_clinic_requests set status=$2,patient_id=coalesce($3,patient_id),reviewed_at=now(),reviewed_by=$4 where id=$1',
        [requestId,status,patient?.id??null,doctor.staffId]);
      const clinic=await one<{sandbox_id:string}>(tx,'select sandbox_id from clinics where id=$1',[doctor.clinicId]);
      await identityAudit(tx,clinic!.sandbox_id,target.account_id,patient?'patient.clinic_approved':'patient.clinic_declined');
      return {status};
    }));
  });

  /** A one-time code for a patient who lost their password and their saved recovery code. The clinic never sees the password. */
  app.post('/patients/:id/reset-code', async c => {
    const doctor = doctorOf(c.get('session'));
    const patientId = idParam(c);
    await readBody(c,z.strictObject({}));
    return c.json(await withTx(pool, async tx => {
      const target=await one<{account_id:string}>(tx,
        'select account_id from patient_clinic_links where patient_id=$1 and clinic_id=$2 and revoked_at is null',[patientId,doctor.clinicId]);
      if (!target) throw notFound('Connected patient account');
      if (!await takeToken(tx,'reset-code:'+patientId,5,3600)) throw new AppError('rate_limited','Too many codes for this patient. Try again later.');
      const account=await one<{username:string}>(tx,"select username from accounts where id=$1 and role='patient' and disabled_at is null for update",[target.account_id]);
      if (!account) throw notFound('Connected patient account');
      if (!await one(tx,`select a.id from accounts a where a.id=$1 and ${ONLY_THIS_CLINIC}`,[target.account_id,doctor.clinicId])) {
        throw new AppError('conflict','This account is also used at another clinic, so one clinic cannot reset it. The patient needs their saved recovery code.');
      }
      const code=newResetCode();
      await tx.query(`insert into account_reset_codes(account_id,clinic_id,code_hash,issued_by,expires_at) values($1,$2,$3,$4,now()+interval '1 hour')
        on conflict(account_id) do update set clinic_id=excluded.clinic_id,code_hash=excluded.code_hash,issued_by=excluded.issued_by,expires_at=excluded.expires_at`,
        [target.account_id,doctor.clinicId,hashToken(code),doctor.staffId]);
      await audit(tx,doctor,'patient.reset_code_issued',{patientId});
      const clinic=await one<{sandbox_id:string}>(tx,'select sandbox_id from clinics where id=$1',[doctor.clinicId]);
      await identityAudit(tx,clinic!.sandbox_id,target.account_id,'patient.reset_code_issued');
      return {username:account.username,code:code.slice(0,5)+'-'+code.slice(5)};
    }));
  });

  /** Undoes an approval. The record stays, and can be connected to another account. */
  app.post('/patients/:id/disconnect', async c => {
    const doctor = doctorOf(c.get('session'));
    const patientId = idParam(c);
    await readBody(c,z.strictObject({}));
    return c.json(await withTx(pool, async tx => {
      const active='select account_id from patient_clinic_links where patient_id=$1 and clinic_id=$2 and revoked_at is null';
      const target=await one<{account_id:string}>(tx,active,[patientId,doctor.clinicId]);
      if (!target) throw notFound('Connected patient account');
      // The same order as a review: account, then record. Opening a clinic also holds the account.
      await one(tx,'select id from accounts where id=$1 for update',[target.account_id]);
      const patient=await one(tx,'select id from patients where id=$1 and clinic_id=$2 and not archived for update',[patientId,doctor.clinicId]);
      // Deleted, not marked as ended: a record can hold one link, and it must be free for the right account.
      const link=patient&&await one<{linked_at:Date}>(tx,`delete from patient_clinic_links
        where patient_id=$1 and clinic_id=$2 and account_id=$3 and revoked_at is null returning linked_at`,[patientId,doctor.clinicId,target.account_id]);
      if (!link) throw notFound('Connected patient account');
      await tx.query('update sessions set revoked_at=now() where account_id=$1 and patient_id=$2 and clinic_id=$3 and revoked_at is null',
        [target.account_id,patientId,doctor.clinicId]);
      // The account could have shared the record with family. Those links end with it; older ones stay.
      const family=(await many<{id:string}>(tx,`update caregivers set revoked_at=now()
        where patient_id=$1 and clinic_id=$2 and revoked_at is null and created_at>=$3 returning id`,[patientId,doctor.clinicId,link.linked_at])).map(g=>g.id);
      await tx.query('update sessions set revoked_at=now() where caregiver_id=any($1) and revoked_at is null',[family]);
      await tx.query('update consents set revoked_at=now() where caregiver_id=any($1) and revoked_at is null',[family]);
      await audit(tx,doctor,'patient.access_ended',{patientId},{people:family.length});
      const clinic=await one<{sandbox_id:string}>(tx,'select sandbox_id from clinics where id=$1',[doctor.clinicId]);
      await identityAudit(tx,clinic!.sandbox_id,target.account_id,'patient.clinic_disconnected');
      return {ok:true};
    }));
  });
  return app;
}

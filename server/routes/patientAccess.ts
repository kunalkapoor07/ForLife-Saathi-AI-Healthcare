import { Hono } from 'hono';
import * as z from 'zod';
import { doctorOf, staffOf } from '../auth.ts';
import type { AppEnv, Services } from '../context.ts';
import { many, one, withTx } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { idParam, readBody, zUuid } from '../validate.ts';
import { identityAudit } from './accounts.ts';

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

  app.get('/requests', async c => {
    const doctor = doctorOf(c.get('session'));
    const requests = await many(pool, `select r.id,a.username,r.phone,r.phone_verified as "phoneVerified",r.created_at as "createdAt",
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
  return app;
}

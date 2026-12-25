-- Lets the release before clinic memberships (b45202c) sign patients in again.
-- First put that older release back in front of users, then delete every newer
-- production deployment: one request to its old URL would upgrade the data again.
-- docs/DATABASE.md has the full steps. Then run:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollback-memberships.sql
--
-- It deletes no record. Memberships and requests stay in their tables, unused.
-- The older release knows one clinic per login, so a patient with several
-- clinics opens the one linked first. A login without an approved clinic cannot
-- open a record. Deploying the newer release again upgrades the data again.
begin;
select pg_advisory_xact_lock(760612024);

alter table accounts drop constraint if exists accounts_role_scope;

-- An active membership comes first. An ended one counts only when its record is
-- archived: the older release refuses archived records by itself. A membership
-- ended for another reason must not give access back.
update accounts a
set patient_id = l.patient_id, clinic_id = l.clinic_id, sandbox_id = l.sandbox_id
from (
  select distinct on (l.account_id) l.account_id, l.patient_id, l.clinic_id, c.sandbox_id
  from patient_clinic_links l
  join patients p on p.id = l.patient_id and p.clinic_id = l.clinic_id
  join clinics c on c.id = l.clinic_id
  where l.revoked_at is null or p.archived
  order by l.account_id, (l.revoked_at is null) desc, l.linked_at, l.patient_id
) l
where a.id = l.account_id and a.role = 'patient' and a.patient_id is null;

-- Clinic sessions of the newer release end; everyone signs in once more.
update sessions s set revoked_at = now()
from accounts a
where a.id = s.account_id and a.role = 'patient' and s.revoked_at is null;
update account_sessions s set revoked_at = now()
from accounts a
where a.id = s.account_id and a.role = 'patient' and s.revoked_at is null;

-- The next start of the newer release must run its schema again.
delete from schema_version;
commit;

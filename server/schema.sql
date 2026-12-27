-- ForLife Saathi schema.
--
-- Safe to run many times: every statement is "if not exists". The app runs this
-- file once per schema version, inside a transaction with an advisory lock
-- (see server/db.ts).
--
-- Tenancy: each demo sandbox owns one clinic. Every other table carries
-- clinic_id, and the foreign keys are composite (id, clinic_id), so a row can
-- never point at a patient or task of another clinic, even if app code is wrong.

create table if not exists schema_version (
  version    text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists sandboxes (
  id                uuid primary key default gen_random_uuid(),
  ip_hash           text not null,             -- keyed hash, never the raw IP
  clock_offset_days integer not null default 0 check (clock_offset_days between 0 and 365),
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null
);
create index if not exists sandboxes_expires_idx on sandboxes (expires_at);
create index if not exists sandboxes_ip_idx on sandboxes (ip_hash, created_at);

create table if not exists clinics (
  id                       uuid primary key default gen_random_uuid(),
  sandbox_id               uuid not null unique references sandboxes (id) on delete cascade,
  name                     text not null,
  phone                    text not null,
  feature_plan_drafter     boolean not null default true,
  feature_report_explainer boolean not null default false,
  -- Off until a clinician has tested it. The demo switches it on (server/seed.ts).
  feature_patient_qa       boolean not null default false
);

create table if not exists staff (
  id        uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics (id) on delete cascade,
  name      text not null,
  role      text not null check (role in ('doctor', 'coordinator')),
  unique (id, clinic_id)
);
create index if not exists staff_clinic_idx on staff (clinic_id);

create table if not exists patients (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references clinics (id) on delete cascade,
  name       text not null,
  phone      text not null,
  age        integer not null check (age between 18 and 120),
  language   text not null check (language in ('en', 'hi', 'kn')),
  text_size  text not null default 'large' check (text_size in ('normal', 'large', 'xlarge')),
  lives_with text not null check (lives_with in ('alone', 'spouse', 'family')),
  about      text not null default '',
  -- This demo must never hold a real person. The check makes that explicit.
  synthetic  boolean not null default true check (synthetic),
  unique (id, clinic_id)
);
create index if not exists patients_clinic_idx on patients (clinic_id);

create table if not exists caregivers (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null,
  patient_id uuid not null,
  name       text not null,
  relation   text not null,
  can_act    boolean not null default false,
  language   text not null check (language in ('en', 'hi', 'kn')),
  text_size  text not null default 'normal' check (text_size in ('normal', 'large', 'xlarge')),
  created_at timestamptz not null,
  revoked_at timestamptz,
  unique (id, clinic_id),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade
);
create index if not exists caregivers_patient_idx on caregivers (patient_id);

create table if not exists sessions (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique check (length(token_hash) = 64),
  clinic_id    uuid not null references clinics (id) on delete cascade,
  role         text not null check (role in ('doctor', 'coordinator', 'patient', 'caregiver')),
  staff_id     uuid,
  patient_id   uuid,
  caregiver_id uuid,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  foreign key (staff_id, clinic_id) references staff (id, clinic_id) on delete cascade,
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (caregiver_id, clinic_id) references caregivers (id, clinic_id) on delete cascade,
  -- A session is exactly one kind of person.
  check (
    (role in ('doctor', 'coordinator') and staff_id is not null and patient_id is null and caregiver_id is null)
    or (role = 'patient' and staff_id is null and patient_id is not null and caregiver_id is null)
    or (role = 'caregiver' and staff_id is null and patient_id is not null and caregiver_id is not null)
  )
);
create index if not exists sessions_clinic_idx on sessions (clinic_id);
create index if not exists sessions_caregiver_idx on sessions (caregiver_id) where caregiver_id is not null;

create table if not exists consents (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null,
  patient_id   uuid not null,
  purpose      text not null check (purpose in ('caregiver_share', 'voice')),
  -- For caregiver_share: who may see the plan. For voice: set when the
  -- caregiver (not the patient) gave the consent for their own voice.
  caregiver_id uuid,
  granted_at   timestamptz not null,
  revoked_at   timestamptz,
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (caregiver_id, clinic_id) references caregivers (id, clinic_id) on delete cascade
);
create index if not exists consents_patient_idx on consents (patient_id, purpose);

create table if not exists plans (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null,
  patient_id  uuid not null,
  status      text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  engine      text not null,
  note_text   text not null default '' check (length(note_text) <= 8000),
  created_by  uuid not null,
  created_at  timestamptz not null,
  approved_by uuid,
  approved_at timestamptz,
  unique (id, clinic_id),
  check ((status = 'approved') = (approved_at is not null)),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (created_by, clinic_id) references staff (id, clinic_id) on delete cascade,
  foreign key (approved_by, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists plans_patient_idx on plans (patient_id, created_at desc);
create index if not exists plans_day_idx on plans (clinic_id, created_at);

create table if not exists tasks (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null,
  patient_id     uuid not null,
  plan_id        uuid not null,
  template_key   text not null,
  kind           text not null check (kind in ('vaccine', 'test', 'visit')),
  custom_title   text check (length(custom_title) between 1 and 120),
  state          text not null default 'suggested' check (state in (
                   'suggested', 'approved', 'understood', 'arranged', 'needs_help', 'done_reported',
                   'done_elsewhere', 'report_received', 'reviewed', 'confirmed', 'declined', 'cancelled')),
  previous_state text,                         -- where needs_help returns to
  due_on         date,
  assignee       text not null default 'coordinator' check (assignee in ('doctor', 'coordinator')),
  doctor_note    text check (length(doctor_note) <= 500),
  source_quote   text,
  source_start   integer,
  source_end     integer,
  confidence     real check (confidence between 0 and 1),
  flags          jsonb not null default '[]',
  edited         boolean not null default false,
  help_reason    text check (help_reason in ('feel_fine', 'transport', 'cost', 'fear', 'not_clear', 'alone', 'other')),
  help_note      text check (length(help_note) <= 500),
  help_since     timestamptz,
  approved_at    timestamptz,
  understood_at  timestamptz,
  confirmed_at   timestamptz,
  removed_at     timestamptz,                  -- the doctor removed the suggestion
  done_elsewhere boolean not null default false,
  created_at     timestamptz not null,
  updated_at     timestamptz not null,
  unique (id, clinic_id),
  check (template_key <> 'custom' or custom_title is not null),
  check ((state = 'needs_help') = (help_since is not null)),
  check ((state = 'confirmed') = (confirmed_at is not null)),
  check (state not in ('report_received', 'reviewed') or kind = 'test'),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (plan_id, clinic_id) references plans (id, clinic_id) on delete cascade
);
create index if not exists tasks_patient_idx on tasks (patient_id);
create index if not exists tasks_plan_idx on tasks (plan_id);
create index if not exists tasks_open_idx on tasks (clinic_id, due_on) where state not in ('confirmed', 'cancelled');

-- One row per state change. The metrics are computed from this table.
create table if not exists task_events (
  id         bigint generated always as identity primary key,
  clinic_id  uuid not null,
  task_id    uuid not null,
  from_state text not null,
  to_state   text not null,
  actor_role text not null check (actor_role in ('doctor', 'coordinator', 'patient', 'caregiver', 'system')),
  actor_id   uuid,                             -- staff, patient or caregiver id
  -- 'phone' or 'in_person': staff recorded what the patient told them.
  via        text not null default 'self' check (via in ('self', 'phone', 'in_person')),
  reason     text,                             -- help reason code, if any
  at         timestamptz not null,
  foreign key (task_id, clinic_id) references tasks (id, clinic_id) on delete cascade
);
create index if not exists task_events_task_idx on task_events (task_id, id);
create index if not exists task_events_clinic_idx on task_events (clinic_id, at);

create table if not exists contacts (
  id        uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  task_id   uuid not null,
  staff_id  uuid not null,
  channel   text not null check (channel in ('call', 'whatsapp', 'visit')),
  outcome   text not null check (outcome in ('reached', 'no_answer', 'unreachable', 'arranged', 'done')),
  note      text check (length(note) <= 500),
  at        timestamptz not null,
  foreign key (task_id, clinic_id) references tasks (id, clinic_id) on delete cascade,
  foreign key (staff_id, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists contacts_task_idx on contacts (task_id, at desc);

create table if not exists reports (
  id                uuid primary key default gen_random_uuid(),
  clinic_id         uuid not null,
  patient_id        uuid not null,
  task_id           uuid,
  kind              text not null,
  raw_text          text not null check (length(raw_text) <= 20000),
  parsed            jsonb not null default '[]',
  warnings          jsonb not null default '[]',
  draft_explanation jsonb not null,
  status            text not null default 'draft' check (status in ('draft', 'released')),
  explanation       jsonb,
  note              text check (length(note) <= 500),
  created_at        timestamptz not null,
  released_at       timestamptz,
  released_by       uuid,
  -- Nothing is "released" without a text and a doctor.
  check ((status = 'released') = (explanation is not null and released_at is not null and released_by is not null)),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (task_id, clinic_id) references tasks (id, clinic_id) on delete cascade,
  foreign key (released_by, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists reports_patient_idx on reports (patient_id, created_at desc);
create index if not exists reports_day_idx on reports (clinic_id, created_at);

create table if not exists messages (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null,
  patient_id   uuid not null,
  caregiver_id uuid,
  task_id      uuid,
  -- Kept only when the clinic has to answer. Otherwise null.
  body         text check (length(body) <= 1000),
  lang         text not null check (lang in ('en', 'hi', 'kn')),
  via          text not null check (via in ('voice', 'text')),
  intent       text not null,
  confidence   real not null,
  engine       text not null,
  handoff      boolean not null,
  urgent       boolean not null,
  at           timestamptz not null,
  resolved_at  timestamptz,
  resolved_by  uuid,
  check (body is null or handoff or urgent),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (caregiver_id, clinic_id) references caregivers (id, clinic_id) on delete cascade,
  foreign key (task_id, clinic_id) references tasks (id, clinic_id) on delete cascade,
  foreign key (resolved_by, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists messages_patient_idx on messages (patient_id, at desc);
create index if not exists messages_open_idx on messages (clinic_id) where handoff and resolved_at is null;

create table if not exists audit_log (
  id         bigint generated always as identity primary key,
  clinic_id  uuid not null references clinics (id) on delete cascade,
  patient_id uuid,
  task_id    uuid,
  actor_role text not null check (actor_role in ('doctor', 'coordinator', 'patient', 'caregiver', 'system')),
  actor_name text not null,
  action     text not null,
  detail     jsonb not null default '{}',      -- codes and counts, never free text
  at         timestamptz not null
);
create index if not exists audit_patient_idx on audit_log (patient_id, id desc);
create index if not exists audit_clinic_idx on audit_log (clinic_id, at);

-- Fixed-window counters. In Postgres because function instances share no memory.
create table if not exists rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        integer not null
);
create index if not exists rate_limits_window_idx on rate_limits (window_start);

-- One row per model call: size and cost only, no prompt and no answer.
create table if not exists llm_calls (
  id            bigint generated always as identity primary key,
  provider      text not null,
  model         text not null,
  purpose       text not null check (purpose in ('plan', 'intent')),
  ok            boolean not null,
  error_code    text,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd      numeric(10, 6),
  ms            integer not null default 0,
  at            timestamptz not null default now()
);
create index if not exists llm_calls_at_idx on llm_calls (at);

-- A workspace may own multiple isolated clinics. All data remains synthetic and expires.
alter table clinics drop constraint if exists clinics_sandbox_id_key;
create index if not exists clinics_sandbox_idx on clinics(sandbox_id);
create table if not exists workspace_admins (
  sandbox_id uuid primary key references sandboxes(id) on delete cascade,
  key_hash text not null unique
);
create table if not exists staff_access (
  staff_id uuid primary key,
  clinic_id uuid not null,
  key_hash text not null unique,
  foreign key (staff_id, clinic_id) references staff(id, clinic_id) on delete cascade
);
alter table patients add column if not exists reminder_consent boolean not null default false;
alter table patients add column if not exists archived boolean not null default false;
alter table patients add column if not exists reminder_window text not null default 'morning' check (reminder_window in ('morning','afternoon','evening'));
create table if not exists reminder_jobs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  patient_id uuid not null,
  task_id uuid not null,
  scheduled_on date not null,
  status text not null default 'queued' check (status in ('queued','ready','answered','cancelled','handoff')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  outcome text,
  updated_at timestamptz not null default now(),
  unique(task_id, scheduled_on),
  foreign key (patient_id, clinic_id) references patients(id, clinic_id) on delete cascade,
  foreign key (task_id, clinic_id) references tasks(id, clinic_id) on delete cascade
);
create index if not exists reminder_clinic_idx on reminder_jobs(clinic_id, status, scheduled_on);
create table if not exists callback_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  patient_id uuid not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (patient_id, clinic_id) references patients(id, clinic_id) on delete cascade
);
create unique index if not exists callback_open_idx on callback_requests(patient_id) where resolved_at is null;

alter table reminder_jobs add column if not exists next_attempt_on date;

-- Persistent identity layer, independent of the expiring synthetic demo.
alter table sandboxes add column if not exists persistent boolean not null default false;
alter table clinics add column if not exists email text not null default '';
alter table clinics add column if not exists address text not null default '';
alter table clinics add column if not exists hours text not null default '';
alter table clinics add column if not exists registration_number text not null default '';
alter table clinics add column if not exists phone_verified_at timestamptz;
alter table patients add column if not exists phone_verified_at timestamptz;
alter table patients add column if not exists contact_permission boolean not null default false;
alter table patients add column if not exists contact_permission_at timestamptz;
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  sandbox_id uuid not null references sandboxes(id) on delete cascade,
  clinic_id uuid references clinics(id) on delete cascade,
  staff_id uuid unique,
  patient_id uuid unique,
  role text not null check (role in ('admin','doctor','coordinator','patient')),
  username text not null unique check (username = lower(username)),
  password_hash text not null,
  recovery_hash text not null unique,
  name text not null,
  email text not null default '',
  phone text not null,
  phone_verified_at timestamptz,
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  foreign key (staff_id,clinic_id) references staff(id,clinic_id) on delete cascade,
  foreign key (patient_id,clinic_id) references patients(id,clinic_id) on delete cascade,
  check ((role='admin' and staff_id is null and patient_id is null and clinic_id is null)
    or (role in ('doctor','coordinator') and staff_id is not null and patient_id is null and clinic_id is not null)
    or (role='patient' and patient_id is not null and staff_id is null and clinic_id is not null))
);
create index if not exists accounts_sandbox_idx on accounts(sandbox_id);
create table if not exists account_sessions (
  token_hash text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table sessions add column if not exists account_id uuid references accounts(id) on delete cascade;
alter table sessions add column if not exists expires_at timestamptz;
create index if not exists sessions_account_idx on sessions(account_id);
create table if not exists account_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique not null,
  clinic_id uuid not null references clinics(id) on delete cascade,
  staff_id uuid,
  patient_id uuid,
  expires_at timestamptz not null,
  used_at timestamptz,
  foreign key (staff_id,clinic_id) references staff(id,clinic_id) on delete cascade,
  foreign key (patient_id,clinic_id) references patients(id,clinic_id) on delete cascade,
  check ((staff_id is null) <> (patient_id is null))
);
create index if not exists invites_patient_idx on account_invites(patient_id);
create table if not exists admin_clinic_staff (
  account_id uuid not null references accounts(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  staff_id uuid not null unique,
  primary key(account_id,clinic_id),
  foreign key(staff_id,clinic_id) references staff(id,clinic_id) on delete cascade
);
create table if not exists identity_audit (
  id bigint generated always as identity primary key,
  sandbox_id uuid not null references sandboxes(id) on delete cascade,
  account_id uuid references accounts(id) on delete set null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists identity_audit_sandbox_idx on identity_audit(sandbox_id,at desc);

-- A patient login survives changes to any individual clinic record.
create table if not exists patient_clinic_links (
  patient_id uuid primary key,
  clinic_id uuid not null,
  account_id uuid not null references accounts(id) on delete cascade,
  linked_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (patient_id,clinic_id) references patients(id,clinic_id) on delete cascade
);
create unique index if not exists patient_clinic_links_active_idx
  on patient_clinic_links(account_id,clinic_id) where revoked_at is null;

insert into patient_clinic_links(patient_id,clinic_id,account_id,linked_at,revoked_at)
select a.patient_id,a.clinic_id,a.id,a.created_at,case when p.archived then coalesce(a.disabled_at,now()) end
from accounts a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
where a.role='patient'
on conflict (patient_id) do nothing;

alter table accounts alter column sandbox_id drop not null;
alter table identity_audit alter column sandbox_id drop not null;
alter table accounts drop constraint if exists accounts_check;
update accounts set sandbox_id=null,clinic_id=null,patient_id=null
where role='patient' and sandbox_id is not null;
do $$ begin
 if not exists (select 1 from pg_constraint where conname='accounts_role_scope' and conrelid='accounts'::regclass) then
  alter table accounts add constraint accounts_role_scope check (
    (role='admin' and sandbox_id is not null and staff_id is null and patient_id is null and clinic_id is null)
    or (role in ('doctor','coordinator') and sandbox_id is not null and staff_id is not null and patient_id is null and clinic_id is not null)
    or (role='patient' and sandbox_id is null and staff_id is null and patient_id is null and clinic_id is null)
  );
 end if;
end $$;

create table if not exists phone_challenges (
  account_id uuid primary key references accounts(id) on delete cascade,
  phone text not null,
  provider_id text not null,
  clinic_id uuid references clinics(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists patient_invite_challenges (
  account_id uuid not null references accounts(id) on delete cascade,
  invite_id uuid not null references account_invites(id) on delete cascade,
  phone text not null,
  provider_id text not null,
  expires_at timestamptz not null,
  primary key(account_id,invite_id)
);
-- A clinic doctor can give a patient a one-time code to set a new password. The saved recovery code keeps working.
create table if not exists account_reset_codes (
  account_id uuid primary key references accounts(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  code_hash text not null unique,
  issued_by uuid references staff(id) on delete set null,
  expires_at timestamptz not null
);
-- The clinic code routes a request. It never grants portal access.
create table if not exists clinic_patient_invite_codes (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))
);
create table if not exists patient_clinic_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid,
  phone text not null,
  phone_verified boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references staff(id) on delete set null,
  foreign key (patient_id,clinic_id) references patients(id,clinic_id) on delete cascade
);
create unique index if not exists patient_clinic_requests_pending_idx
  on patient_clinic_requests(account_id,clinic_id) where status='pending';
create index if not exists patient_clinic_requests_clinic_idx on patient_clinic_requests(clinic_id,status,created_at);
alter table patients add column if not exists birth_date date;
alter table patients add column if not exists gender text not null default '' check (gender in ('','female','male','other','prefer_not_to_say'));
alter table patients add column if not exists address text not null default '';
alter table patients add column if not exists emergency_name text not null default '';
alter table patients add column if not exists emergency_phone text not null default '';
alter table patients add column if not exists assigned_doctor_id uuid;
do $$ begin
 if not exists (select 1 from pg_constraint where conname='patient_assigned_doctor_clinic' and conrelid='patients'::regclass) then
  alter table patients add constraint patient_assigned_doctor_clinic foreign key(assigned_doctor_id,clinic_id) references staff(id,clinic_id);
 end if;
end $$;

-- Clinic-scheduled appointments are separate from doctor-approved care tasks.
create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null,
  day date not null,
  slot time(0) not null,
  purpose text not null check (purpose in ('follow_up','consultation','report_review','other')),
  status text not null default 'booked' check (status in ('booked','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(patient_id,clinic_id) references patients(id,clinic_id) on delete cascade
);
create index if not exists appointment_clinic_day_idx on appointments(clinic_id,day,slot);
create unique index if not exists appointment_patient_slot_unique on appointments(patient_id,day,slot) where status='booked';

-- Outcome history for simulated reminder attempts (no recordings or patient utterances).
create table if not exists reminder_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references reminder_jobs(id) on delete cascade,
  attempt integer not null check (attempt between 1 and 3),
  at timestamptz not null default now(),
  outcome text not null,
  classification text not null,
  status text not null,
  unique(job_id,attempt)
);

-- Scheduling information is an independent patient-controlled sharing permission.
alter table caregivers add column if not exists schedule_access boolean not null default false;

create index if not exists tasks_clinic_due_approved_idx on tasks (clinic_id, due_on) where approved_at is not null;
create index if not exists audit_clinic_at_idx on audit_log (clinic_id, at);

-- Bookable slots and reminder jobs for clinic visits.
alter table appointments add column if not exists doctor_id uuid;
alter table appointments add column if not exists reminder_revision integer not null default 1;
alter table appointments drop constraint if exists appointments_status_check;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='appointments'::regclass and conname='appointment_allowed_status') then
    alter table appointments add constraint appointment_allowed_status check (status in ('booked','completed','cancelled','no_show'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='appointments'::regclass and conname='appointment_doctor_clinic_fk') then
    alter table appointments add constraint appointment_doctor_clinic_fk foreign key (doctor_id,clinic_id) references staff(id,clinic_id);
  end if;
end $$;
create unique index if not exists appointment_clinic_patient_key on appointments(id,clinic_id,patient_id);
create unique index if not exists appointment_doctor_slot_unique on appointments(doctor_id,day,slot)
  where doctor_id is not null and status='booked';

create table if not exists clinic_appointment_blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  day date not null,
  slot time(0) not null,
  unique(clinic_id,day,slot)
);

alter table reminder_jobs alter column task_id drop not null;
alter table reminder_jobs add column if not exists appointment_id uuid;
alter table reminder_jobs add column if not exists appointment_revision integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='reminder_jobs'::regclass and conname='reminder_appointment_patient_fk') then
    alter table reminder_jobs add constraint reminder_appointment_patient_fk foreign key (appointment_id,clinic_id,patient_id)
      references appointments(id,clinic_id,patient_id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='reminder_jobs'::regclass and conname='reminder_single_source') then
    alter table reminder_jobs add constraint reminder_single_source check (
      (task_id is not null and appointment_id is null and appointment_revision is null)
      or (task_id is null and appointment_id is not null and appointment_revision is not null)
    );
  end if;
end $$;
create unique index if not exists reminder_appointment_revision on reminder_jobs(appointment_id,appointment_revision);
alter table callback_requests add column if not exists reason text not null default 'requested';

-- Visit length, the clinic's opening hours, and what the patient said about a booked visit.
-- Visits booked before this column existed count as 30 minutes.
alter table appointments add column if not exists minutes smallint not null default 30;
alter table appointments add column if not exists patient_reply text;
alter table appointments add column if not exists patient_reply_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='appointments'::regclass and conname='appointment_minutes_range') then
    alter table appointments add constraint appointment_minutes_range check (minutes between 5 and 240);
  end if;
  if not exists (select 1 from pg_constraint where conrelid='appointments'::regclass and conname='appointment_patient_reply') then
    alter table appointments add constraint appointment_patient_reply check (patient_reply in ('coming','change'));
  end if;
end $$;
alter table clinics add column if not exists open_days smallint[];
alter table clinics add column if not exists opens_at time(0);
alter table clinics add column if not exists closes_at time(0);
create table if not exists clinic_closed_days (
  clinic_id uuid not null references clinics(id) on delete cascade,
  day date not null,
  primary key(clinic_id,day)
);

-- What the patient tapped when asked "Is any of this happening right now?". Null: not asked, or not answered.
alter table messages add column if not exists safety_sign text;
do $$ begin
  -- The first version of this list had no wrong dose and no reading. The new list only allows more.
  if exists (select 1 from pg_constraint where conrelid='messages'::regclass and conname='message_safety_sign') then
    alter table messages drop constraint message_safety_sign;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='messages'::regclass and conname='message_safety_sign_2') then
    alter table messages add constraint message_safety_sign_2
      check (safety_sign in ('chest_pain','breathing','stroke','bleeding','fainted','wrong_dose','reading','self_harm','none'));
  end if;
end $$;

-- What the doctor decided about a vaccine on the "Vaccines to discuss" list. Nothing here is shown to the patient.
create table if not exists vaccine_decisions (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null,
  patient_id uuid not null,
  vaccine    text not null check (vaccine in ('flu_vaccine','pneumococcal_vaccine','shingles_vaccine')),
  reason     text not null check (reason in ('already_given','complete','not_suitable','patient_declined','later')),
  given_on   date,
  until_on   date,
  note       text check (length(note) <= 500),
  staff_id   uuid not null,
  created_at timestamptz not null,
  undone_at  timestamptz,
  check ((reason = 'already_given') = (given_on is not null)),
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (staff_id, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists vaccine_decisions_patient_idx on vaccine_decisions (clinic_id, patient_id) where undone_at is null;

-- Who takes the next step on one worklist item, and by when. A new choice adds a row, so the weekly review can see when it was made.
create table if not exists work_steps (
  id         bigint generated always as identity primary key,
  clinic_id  uuid not null,
  patient_id uuid not null,
  item_key   text not null check (item_key ~ '^(task|message|plan|callback|visit):[0-9a-f-]{36}$'),
  owner_id   uuid not null,
  next_on    date not null,
  set_by     uuid not null,
  at         timestamptz not null,
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade,
  foreign key (owner_id, clinic_id) references staff (id, clinic_id) on delete cascade,
  foreign key (set_by, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists work_steps_item_idx on work_steps (clinic_id, item_key, id desc);

-- A missed visit stays on the worklist until it is booked again or closed. Visits missed before these columns existed do not come back.
alter table appointments add column if not exists missed_at timestamptz;
alter table appointments add column if not exists missed_reason text;
alter table appointments add column if not exists missed_closed_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='appointments'::regclass and conname='appointment_missed_reason') then
    alter table appointments add constraint appointment_missed_reason
      check (missed_reason in ('forgot','transport','unwell','cost','not_wanted','not_reached','other'));
  end if;
end $$;

-- When a clinic started. Unknown for clinics made before this column existed.
alter table clinics add column if not exists created_at timestamptz;
alter table clinics alter column created_at set default now();

-- Alerts for urgent messages. The push service only learns that something happened.
create table if not exists push_keys (
  only_one    boolean primary key default true check (only_one),
  public_key  text not null,
  private_jwk jsonb not null
);
create table if not exists alert_devices (
  staff_id  uuid not null,
  clinic_id uuid not null,
  endpoint  text not null check (length(endpoint) <= 1000),
  added_at  timestamptz not null default clock_timestamp(),
  primary key (staff_id, endpoint),
  foreign key (staff_id, clinic_id) references staff (id, clinic_id) on delete cascade
);
create index if not exists alert_devices_clinic_idx on alert_devices (clinic_id);
create table if not exists urgent_alerts (
  message_id  uuid primary key references messages (id) on delete cascade,
  clinic_id   uuid not null references clinics (id) on delete cascade,
  after_hours boolean not null,
  -- Real time, not the demo clock: a phone rings in real time.
  raised_at   timestamptz not null default now(),
  second_at   timestamptz,
  opened_at   timestamptz,
  opened_by   uuid references staff (id) on delete set null
);
create index if not exists urgent_alerts_open_idx on urgent_alerts (clinic_id) where opened_at is null;
-- Who said "I'll handle this". opened_at only says that someone looked, so an old view never counts as acceptance.
-- offered_to: the person asked to take over. accepted_by stays responsible until that person accepts.
alter table urgent_alerts add column if not exists accepted_at timestamptz;
alter table urgent_alerts add column if not exists accepted_by uuid references staff (id) on delete set null;
alter table urgent_alerts add column if not exists offered_to uuid references staff (id) on delete set null;
create index if not exists urgent_alerts_clinic_idx on urgent_alerts (clinic_id);
alter table clinics add column if not exists alert_after_hours_id uuid references staff (id) on delete set null;
alter table clinics add column if not exists alert_second_id uuid references staff (id) on delete set null;
alter table clinics add column if not exists alert_wait_minutes integer not null default 10 check (alert_wait_minutes between 5 and 60);

-- Follow-up extras -----------------------------------------------------------------

-- A family member's number, given by the patient with their agreement. It is erased when sharing ends.
alter table caregivers add column if not exists phone text check (length(phone) <= 16);
alter table caregivers add column if not exists phone_agreed_at timestamptz;

-- Teach-back: the patient said the task back in their own words, and staff judged whether it was clear.
alter table tasks add column if not exists teach_back text check (teach_back in ('clear', 'not_clear'));
alter table tasks add column if not exists teach_back_at timestamptz;
alter table tasks add column if not exists teach_back_by uuid references staff (id) on delete set null;

-- Why a coordinator cancelled an approved task, and when the doctor saw it.
alter table task_events add column if not exists note text check (length(note) <= 500);
alter table task_events add column if not exists seen_at timestamptz;

-- Travel help. No row: the patient asked and nobody has taken it up yet.
create table if not exists travel_help (
  task_id     uuid primary key,
  clinic_id   uuid not null,
  patient_id  uuid not null,
  status      text not null check (status in ('arranging', 'arranged')),
  how         text check (how in ('family', 'clinic', 'taxi', 'home_visit', 'other')),
  travel_on   date,
  updated_at  timestamptz not null,
  check (status = 'arranging' or (how is not null and travel_on is not null)),
  foreign key (task_id, clinic_id) references tasks (id, clinic_id) on delete cascade,
  foreign key (patient_id, clinic_id) references patients (id, clinic_id) on delete cascade
);
create index if not exists travel_help_clinic_idx on travel_help (clinic_id);

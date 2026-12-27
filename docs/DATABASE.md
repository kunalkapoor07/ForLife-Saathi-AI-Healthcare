# Database

PostgreSQL. The schema is one file, [`server/schema.sql`](../server/schema.sql). It is safe to run many times. The app runs it by itself when a new version starts, inside a transaction and behind a lock.

```mermaid
erDiagram
  sandboxes ||--|| clinics : has
  clinics ||--o{ staff : employs
  clinics ||--o{ patients : cares_for
  clinics ||--o{ sessions : opens
  patients ||--o{ caregivers : shares_with
  patients ||--o{ consents : gives
  caregivers ||--o{ consents : named_in
  patients ||--o{ plans : has
  plans ||--o{ tasks : contains
  tasks ||--o{ task_events : records
  tasks ||--o{ contacts : followed_by
  tasks ||--o| travel_help : gets
  patients ||--o{ reports : has
  tasks |o--o{ reports : answered_by
  patients ||--o{ messages : asks
  patients ||--o{ vaccine_decisions : has
  staff ||--o{ work_steps : owns
  messages ||--o| urgent_alerts : rings
  staff ||--o{ alert_devices : is_rung_on
  clinics ||--o{ audit_log : keeps

  sandboxes { uuid id PK  text ip_hash  int clock_offset_days  timestamptz expires_at }
  clinics { uuid id PK  uuid sandbox_id FK  bool feature_plan_drafter  bool feature_report_explainer  bool feature_patient_qa }
  staff { uuid id PK  uuid clinic_id FK  text role }
  patients { uuid id PK  uuid clinic_id FK  int age  text language  text lives_with  bool synthetic }
  caregivers { uuid id PK  uuid patient_id FK  bool can_act  timestamptz revoked_at }
  consents { uuid id PK  uuid patient_id FK  text purpose  uuid caregiver_id FK  timestamptz revoked_at }
  sessions { uuid id PK  text token_hash UK  text role  timestamptz revoked_at }
  plans { uuid id PK  uuid patient_id FK  text status  text engine  text note_text  uuid approved_by FK }
  tasks { uuid id PK  uuid plan_id FK  text template_key  text state  date due_on  text source_quote  bool done_elsewhere }
  task_events { bigint id PK  uuid task_id FK  text from_state  text to_state  text actor_role  text via }
  contacts { uuid id PK  uuid task_id FK  text channel  text outcome }
  travel_help { uuid task_id PK  text status  text how  date travel_on }
  reports { uuid id PK  uuid patient_id FK  uuid task_id FK  jsonb parsed  text status  jsonb explanation }
  messages { uuid id PK  uuid patient_id FK  text body  text intent  bool handoff  bool urgent  text safety_sign }
  work_steps { bigint id PK  text item_key  uuid owner_id FK  date next_on  timestamptz at }
  vaccine_decisions { uuid id PK  uuid patient_id FK  text vaccine  text reason  date given_on  date until_on  timestamptz undone_at }
  audit_log { bigint id PK  uuid clinic_id FK  text action  jsonb detail }
```

`urgent_alerts` records when an urgent message arrived, who looked at it first (`opened_by`), who said "I'll handle this" (`accepted_by`), who is asked to take over (`offered_to`) and when the second person was rung. Looking is never counted as accepting. An acceptance counts from the latest `raised_at`, and only while that person still works at the clinic. `alert_devices` holds the browser addresses staff turned on. `push_keys` holds the one key pair that proves an alert comes from this site; it is made on first use.

Two tables stand alone: `rate_limits` (counters) and `llm_calls` (size and cost of model calls).

## Rules the database keeps by itself

- **No row can point across clinics.** Foreign keys use the pair `(id, clinic_id)`. If the code had a bug, Postgres would refuse the write.
- **Only invented patients.** `patients.synthetic` must be true.
- **States make sense.** A task is `confirmed` exactly when it has a confirmation time. Only tests can be `report_received` or `reviewed`.
- **Nothing is released by accident.** A released report must have a text, a time and a person.
- **Few words kept.** `messages.body` may be filled only when the clinic has to answer. When the plan answered the question, only its type is stored.

## Clinic memberships

A patient login (`accounts`), a clinic's record (`patients`) and the link between them are separate.

- `account_invites` holds record invitations. Each is bound to one record, works once and ends after seven days.
- `clinic_patient_invite_codes` holds one reusable code per clinic. It only starts a request.
- `patient_clinic_requests` holds each request: `pending`, `approved` or `declined`. It gives no access.
- `patient_clinic_links` gives access. A doctor's approval creates the row, for a record the server checks again. A doctor can end that access: the row is deleted, the account's sessions and the family links made since the approval end, and the record can be connected again.

### Upgrading from the release before memberships

`server/schema.sql` runs by itself on the first request of a new release. It copies each patient login's record into `patient_clinic_links`, then empties `clinic_id`, `patient_id` and `sandbox_id` on that login. Clinic records do not change, and running it again changes nothing.

**The older release cannot sign patients in once this has run.** So:

1. Take a database backup.
2. Give preview deployments their own database. A preview refuses to upgrade a database that another release already uses. Set `PREVIEW_DATABASE_IS_SEPARATE=true` for previews only when their database is separate. Without it, a preview of a newer schema answers `/healthz` with 503 and logs `db_not_ready` with the code `preview_upgrade_off`.
3. Prefer to fix forward. To go back, follow these steps in order:
   1. Take another backup.
   2. Put the older release in front of users.
   3. Delete every newer production deployment in Vercel. Their old URLs keep working, and one request to any of them after step 4 would upgrade the database again and shut patients out.
   4. Run `scripts/rollback-memberships.sql`. Patients sign in once more.
   5. Do not deploy the newer release again until you want the upgrade.

The rollback deletes no records. The older release knows one clinic per login: a patient with several clinics gets the one linked first, and a login without an approved clinic cannot open a record. `tests/membership-migration.test.ts` checks the upgrade, a second run, the rollback and a new upgrade.

## Good to know

- `task_events` has one row per change. All metrics come from it.
- `task_events.note` holds why a coordinator cancelled an approved task, for the doctor. `seen_at` is when the doctor saw it.
- `caregivers.phone` is there only with the patient's agreement (`phone_agreed_at`). It is erased when sharing ends.
- `audit_log.detail` holds codes and counts, never free text.
- `sandboxes.clock_offset_days` moves the demo clock. Limits and expiry always use the real clock.
- Deleting a sandbox deletes everything in it. This happens when the next visitor starts a demo.
- `create table if not exists` does not change a table that is there. After release, a new column needs its own `alter table ... add column if not exists` line.

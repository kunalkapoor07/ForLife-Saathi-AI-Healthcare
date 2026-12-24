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
  patients ||--o{ reports : has
  tasks |o--o{ reports : answered_by
  patients ||--o{ messages : asks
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
  reports { uuid id PK  uuid patient_id FK  uuid task_id FK  jsonb parsed  text status  jsonb explanation }
  messages { uuid id PK  uuid patient_id FK  text body  text intent  bool handoff  bool urgent }
  audit_log { bigint id PK  uuid clinic_id FK  text action  jsonb detail }
```

Two tables stand alone: `rate_limits` (counters) and `llm_calls` (size and cost of model calls).

## Rules the database keeps by itself

- **No row can point across clinics.** Foreign keys use the pair `(id, clinic_id)`. If the code had a bug, Postgres would refuse the write.
- **Only invented patients.** `patients.synthetic` must be true.
- **States make sense.** A task is `confirmed` exactly when it has a confirmation time. Only tests can be `report_received` or `reviewed`.
- **Nothing is released by accident.** A released report must have a text, a time and a person.
- **Few words kept.** `messages.body` may be filled only when the clinic has to answer. When the plan answered the question, only its type is stored.

## Good to know

- `task_events` has one row per change. All metrics come from it.
- `audit_log.detail` holds codes and counts, never free text.
- `sandboxes.clock_offset_days` moves the demo clock. Limits and expiry always use the real clock.
- Deleting a sandbox deletes everything in it. This happens when the next visitor starts a demo.
- `create table if not exists` does not change a table that is there. After release, a new column needs its own `alter table ... add column if not exists` line.

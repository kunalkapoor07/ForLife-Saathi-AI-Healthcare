# ForLife Saathi

A care plan that does not stop at the clinic door. The doctor's advice becomes a short list of tasks. The patient gets it in plain English, Hindi or Kannada, on a link or a printed card. The clinic follows each task until it can confirm it.

**Independent assignment prototype by Kunal Kapoor. Not a ForLife product or service. All people and data are invented. Not for medical use.**

Live demo: https://for-life-saathi-ai-healthcare.vercel.app/

| Clinic: who needs a call today | Doctor: check the draft against the note | Patient: one thing at a time |
|---|---|---|
| ![Worklist with an urgent item first](docs/img/worklist.png) | ![Draft plan beside the doctor's note](docs/img/draft.png) | ![Patient screen in Hindi](docs/img/patient-hi.png) |

## The idea

After a visit, advice can stay unfinished because the patient feels fine, needs help or goes somewhere else. The clinic often cannot tell which. The studies behind this are mostly from public hospitals, so for private clinics it is still a hypothesis. Saathi adds three things:

1. **A plan the patient can follow.** No app. Large text, read aloud, printable. Family can help if the patient agrees.
2. **"Done" is not the end.** A task counts only when the clinic confirms it. A test counts only after the doctor has seen the result.
3. **One list for the clinic.** Late, stuck and urgent items in a fixed order, each with a reason and one next step. Staff can also phone a patient who has no smartphone and record the answers.

One rule for AI: the model may choose, only approved words speak. A doctor approves every plan and every report text, and can switch each AI feature off.

## What is real here

| Works in the demo | Simulated | Proposed only |
|---|---|---|
| Drafting tasks from a note, with the source words | Patients, clinic, phone numbers | Sending WhatsApp messages. Staff copy a drafted text today |
| Doctor approval, patient link, printed card | The clock, which you can move forward | Any link with ClinicOS. We have not seen inside it |
| Tracking, phone answers, worklist, numbers | Staff sign-in: a visitor gets both roles | A clinically validated AI assistant |
| Family access that the patient can end at once | | A pilot. See [docs/pilot_and_metrics.md](docs/pilot_and_metrics.md) |
| Report reading, off until a doctor switches it on | | |
| Patient questions, as a marked trial with optional live Claude intent classification | | |

## Run it

You need Node 22 or newer and PostgreSQL 16.

```sh
npm ci
createdb saathi
export DATABASE_URL=postgres://localhost/saathi
npm run dev          # web app on the address Vite prints, API on 8787
```

One process, as in production:

```sh
npm run build && npm start      # http://localhost:8787
```

With Docker: `docker build -t saathi . && docker run -p 8787:8787 -e DATABASE_URL=... saathi`

Tables are created on first use. All settings are in [.env.example](.env.example).

`release/index.mjs` is the built app in one file, with its checksum beside it. It exports `{ fetch }` for serverless hosts and needs only `DATABASE_URL` and `APP_SECRET`. `npm run release` rebuilds it.

## Vercel deployment

The public synthetic-data demo runs on Vercel in Singapore with Prisma Postgres. The server prefers `SAATHI_DB_DATABASE_URL_POOLED`, then `SAATHI_DB_DATABASE_URL`, then `DATABASE_URL`. Keep database credentials, `APP_SECRET` and `ANTHROPIC_API_KEY` in server-side environment variables, never in the repository or browser. Set `LLM_PROVIDER=anthropic`, `LLM_MODEL=claude-haiku-5-5`, `LLM_QA_SECOND_PASS=true` and a suitable `LLM_DAILY_CAP` to enable the optional live Ask Saathi classifier. Approved text and deterministic emergency handling remain in control.

## Tests

```sh
createdb saathi_test
export TEST_DATABASE_URL=postgres://localhost/saathi_test
npm test             # tests on real Postgres; resets the dedicated _test database
npm run test:offline # input-boundary and test-database checks; no dependencies or database
python3 eval/validate.py # checks frozen evaluation data (not model performance)
npm run eval         # scores the engine
npm start &          # the browser tests need a running app
E2E_URL=http://localhost:8787 npm run e2e    # all browser tests; CI runs a short set
```

The tests cover the task rules, roles, separation of clinics on every route with an id, consent and its withdrawal, limits, expiry, and a language model that fails or misbehaves.

## How good is the AI?

Test sets are synthetic, written and labelled by an AI model, and not checked by a clinician.

| Emergency signs caught | |
|---|---|
| v1, first run, held-out | **56 of 68** |
| v2, after fixing what v1 missed. Not held-out | 68 of 68 |
| v3, a fresh set, scored once | **63 of 80** |

The perfect v2 score did not hold on new sentences. So patient questions are off by default for a clinic. They are on in this demo only, marked as a trial. Every patient screen has an emergency button that uses no AI. All numbers and failures: [eval/RESULTS.md](eval/RESULTS.md), [eval/BLIND2.md](eval/BLIND2.md).

## Limits

- No patients, families or clinic staff have been interviewed or have tried it.
- Hindi and Kannada texts have not been checked by native speakers.
- Not ready for real data. [docs/SECURITY_PRIVACY.md](docs/SECURITY_PRIVACY.md) lists what is missing, such as real sign-in.
- Whether it gets more care finished is unknown. That needs a pilot.

## Find your way

| Folder | What is in it |
|---|---|
| `shared/` | Types and the fixed task texts in three languages |
| `server/` | API, task rules, worklist, AI. Start with `app.ts` |
| `web/` | Web app |
| `eval/` | Test sets, scoring and results |
| `docs/` | [PRD](docs/PRD.md), [prioritisation](docs/prioritisation.md), [research](docs/research_synthesis.md), [pilot](docs/pilot_and_metrics.md), [API](docs/API.md), [database](docs/DATABASE.md), [AI](docs/AI.md), [security](docs/SECURITY_PRIVACY.md) |

Built with AI coding agents. MIT licence.

## Multi-clinic operations prototype

- Open `/admin` to create a private 24-hour workspace, add clinics, and issue staff access codes. Each code is restricted to one clinic and one role; revocation invalidates existing staff sessions.
- Open `/login` with a staff code. Register or manage fictional patients from Patients. The patient link is created at registration; existing link rotation and caregiver features remain available. Archiving revokes patient links and pending reminders.
- In the patient portal, select English, Hindi or Kannada, choose large text, opt in to reminder calls and select a preferred time, or request a clinic callback.
- Approved tasks with a due date and opted-in patients are queued one day before the task is due (or today when overdue). The Reminders centre refreshes the queue, presents a localized greeting, and supports simulated responses or text intent classification. Attempts are capped at three; unanswered calls retry the next day, and unresolved responses become staff callback requests. No AI outcome confirms a clinical task.
- The optional **simulator-only** worker endpoint is `GET /api/workspace/reminder-worker`. Configure `CRON_SECRET` and invoke it from a trusted scheduler using `Authorization: Bearer <CRON_SECRET>`. The queue also refreshes when clinic staff view it. No scheduler is provisioned by default.
- This is **not a production healthcare deployment**. Credentials are random, hashed access codes rather than a managed identity provider; demo records expire. There is no real telephone integration, outbound dialling, call recording or real patient information. A live deployment requires a separately authorized telephony account and verified number, consent, provider webhooks, secure long-lived identities, clinical safety review and appropriate privacy/compliance review.

The operations API integration test covers multi-clinic isolation, registration, portal authorization, approved-task scheduling, idempotence, retries, callbacks, archiving and staff revocation.

## Alerts for urgent messages

Staff turn alerts on in **Settings**, once for each browser that should ring. During clinic hours everyone with alerts on is rung. After hours it is the person named there, and a second person if nobody opens the message in time. Nothing needs to be configured: the key pair is made on first use. On Vercel the later check runs through Vercel Queues (`api/alert-check.mjs`, `vercel.json`); on a plain Node server it is a timer, and any open staff screen also starts a check that was missed. An iPhone needs Saathi on its Home Screen first.

## Phase 1: persistent accounts and clinic directory

Use **/signup** to create a clinic administrator account with a username and password. A private workspace and initial clinic are created. Sign in at **/login**; the admin can open the clinic as a coordinator, create other clinics, invite doctors/coordinators, manage fictional patient records and create single-use patient invitations. Patient and staff invitations are bound to the clinic and valid for seven days. Patients open an invitation link, or enter the clinic code, and then create an account or sign in; see [clinic memberships](docs/DATABASE.md#clinic-memberships). **/recover** consumes the single-use recovery code displayed at enrollment and rotates it; all prior login sessions are revoked, and the person is signed in with the new password. Signed-in people can change their password or replace a lost recovery code under **Settings**; both ask for the current password, and a password change signs out every other device. Every new password follows the same rules (`shared/signup.ts`). Account sessions are twelve hours, tokens are hashed in the database and passwords use salted scrypt. Persistent workspaces are excluded from demo cleanup. Existing expiring demos remain separate and use **/demo-login** for legacy staff codes.

Phone numbers are normalized to international format, stored with authorization, displayed as unverified until confirmed. Optional SMS verification uses Twilio Verify: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` in the server deployment; never put credentials in the repository. The app only sends an SMS when the signed-in account explicitly requests one, and enforces per-account/number and global caps. No live verification will occur without provider configuration; provider checks are tested using a mock. Telephone verification is separate from reminder consent. Real care records and live calls remain out of scope for this prototype. PostgreSQL connection security, provider configuration, backups, privacy review and managed MFA/identity controls should be reviewed before any real clinical rollout. Persistent patient plan links expire after 24 hours, and normal account sign-in is preferred.

The identity audit records account enrollment, sign-ins, recoveries, clinic changes, staff invitation/revocation and verified phone events; the existing clinic audit records patient and reminder-consent changes. Passwords, recovery codes and raw bearer tokens are not stored in the database.

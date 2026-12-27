# Hosting, accounts and alerts

How to run Saathi beyond a local copy, and how sign-in, reminders and alerts work.

## Vercel deployment

The public synthetic-data demo runs on Vercel in Singapore with Prisma Postgres. The server prefers `SAATHI_DB_DATABASE_URL_POOLED`, then `SAATHI_DB_DATABASE_URL`, then `DATABASE_URL`. Keep database credentials, `APP_SECRET` and `ANTHROPIC_API_KEY` in server-side environment variables, never in the repository or browser. Set `LLM_PROVIDER=anthropic`, `LLM_MODEL=claude-haiku-5-5`, `LLM_QA_SECOND_PASS=true` and a suitable `LLM_DAILY_CAP` to enable the optional live Ask Saathi classifier. Approved text and deterministic emergency handling remain in control.

## The single-file release

`release/index.mjs` is the built app in one file, with its checksum beside it. It exports `{ fetch }` for serverless hosts and needs only `DATABASE_URL` and `APP_SECRET`. `npm run release` rebuilds it. It is not rebuilt with every change, so it can be older than the source. `npm run build` always makes a current one in `dist/`.

## Accounts and the clinic directory

Use **/signup** to create a clinic administrator account with their name, mobile number, clinic name, username and password; the clinic phone and email are optional. Patients give a name and mobile number too, except from a private invitation, where the clinic already holds both. The page opens in English. A private workspace and initial clinic are created. Sign in at **/login**; the admin can open the clinic as a coordinator, create other clinics, invite doctors/coordinators, manage fictional patient records and create single-use patient invitations. Patient and staff invitations are bound to the clinic and valid for seven days. Patients open an invitation link, or enter the clinic code, and then create an account or sign in; see [clinic memberships](DATABASE.md#clinic-memberships). **/recover** consumes the single-use recovery code displayed at enrollment and rotates it; all prior login sessions are revoked, and the person is signed in with the new password. Signed-in people can change their password or replace a lost recovery code under **Settings**; both ask for the current password, and a password change signs out every other device. Every new password follows the same rules (`shared/signup.ts`). Account sessions are twelve hours, tokens are hashed in the database and passwords use salted scrypt. Persistent workspaces are excluded from demo cleanup. Existing expiring demos remain separate and use **/demo-login** for legacy staff codes.

Phone numbers are normalized to international format, stored with authorization, displayed as unverified until confirmed. Optional SMS verification uses Twilio Verify: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` in the server deployment; never put credentials in the repository. The app only sends an SMS when the signed-in account explicitly requests one, and enforces per-account/number and global caps. No live verification will occur without provider configuration; provider checks are tested using a mock. Telephone verification is separate from reminder consent. Real care records and live calls remain out of scope for this prototype. PostgreSQL connection security, provider configuration, backups, privacy review and managed MFA/identity controls should be reviewed before any real clinical rollout. Persistent patient plan links expire after 24 hours, and normal account sign-in is preferred.

The identity audit records account enrollment, sign-ins, recoveries, clinic changes, staff invitation/revocation and verified phone events; the existing clinic audit records patient and reminder-consent changes. Passwords, recovery codes and raw bearer tokens are not stored in the database.

## Alerts for urgent messages

Staff turn alerts on in **Settings**, once for each browser that should ring. During clinic hours everyone with alerts on is rung. After hours it is the person named there, and a second person if nobody opens the message in time. Nothing needs to be configured: the key pair is made on first use. On Vercel the later check runs through Vercel Queues (`api/alert-check.mjs`, `vercel.json`); on a plain Node server it is a timer, and any open staff screen also starts a check that was missed. An iPhone needs Saathi on its Home Screen first.

## Demo workspaces, reminders and staff codes

- Open `/admin` to create a private 24-hour workspace, add clinics, and issue staff access codes. Each code is restricted to one clinic and one role; revocation invalidates existing staff sessions.
- Open `/login` with a staff code. Register or manage fictional patients from Patients. The patient link is created at registration; existing link rotation and caregiver features remain available. Archiving revokes patient links and pending reminders.
- In the patient portal, select English, Hindi or Kannada, choose large text, opt in to reminder calls and select a preferred time, or request a clinic callback.
- Approved tasks with a due date and opted-in patients are queued one day before the task is due (or today when overdue). The Reminders centre refreshes the queue, presents a localized greeting, and supports simulated responses or text intent classification. Attempts are capped at three; unanswered calls retry the next day, and unresolved responses become staff callback requests. No AI outcome confirms a clinical task.
- The optional **simulator-only** worker endpoint is `GET /api/workspace/reminder-worker`. Configure `CRON_SECRET` and invoke it from a trusted scheduler using `Authorization: Bearer <CRON_SECRET>`. The queue also refreshes when clinic staff view it. No scheduler is provisioned by default.
- This is **not a production healthcare deployment**. Credentials are random, hashed access codes rather than a managed identity provider; demo records expire. There is no real telephone integration, outbound dialling, call recording or real patient information. A live deployment requires a separately authorized telephony account and verified number, consent, provider webhooks, secure long-lived identities, clinical safety review and appropriate privacy/compliance review.

The operations API integration test covers multi-clinic isolation, registration, portal authorization, approved-task scheduling, idempotence, retries, callbacks, archiving and staff revocation.

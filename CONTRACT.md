# Build contract (single source of truth for backend, frontend, eval)

Written on 24 December 2026 for the first build, and added to in the changelog at the end. Where an early section and a later change differ, the later change wins. `docs/API.md` lists every route.

Repo root (npm, TypeScript strict, ESM, Node 22+/24)
- shared/   types.ts, templates.ts (task templates en/hi/kn), i18n.ts (UI strings en/hi/kn), used by both sides. OWNER: backend agent for types.ts+templates.ts; frontend agent for i18n.ts.
- server/   Hono app, pg Pool, migrations (idempotent SQL in server/schema.sql), ai/ (extract, intent, redflags, llm adapters), tests. OWNER: backend agent.
- web/      React 19 + Vite + Tailwind. OWNER: frontend agent. Built to web/dist.
- scripts/  build (esbuild bundles server + embeds web/dist into ONE dist/index.mjs, default export {fetch}), dev, seed. OWNER: backend agent.
- eval/     datasets + runner. Datasets by eval agent, runner by backend agent. Backend agent must not read eval/*.jsonl before the engine is frozen (git tag `engine-freeze`).
- package.json at root: owned by backend agent; frontend agent asks for deps by adding them itself with `npm i` (one lockfile; avoid concurrent npm runs: use `flock /tmp/npm.lock npm ...`).
Deployment target: one serverless HTTP function on Node 24 (Neon Functions: `export default { fetch }`, env DATABASE_URL) plus Postgres; also runs with `npm start` (node server on PORT, default 8787) and Dockerfile. No websockets, no filesystem writes. Isolates restart: keep nothing important in memory.

## Demo isolation and auth
Public demo, synthetic data. POST /api/demo/start creates an isolated sandbox clinic (seeded copy: 1 clinic, 2 staff [doctor, coordinator], 8 synthetic patients in varied states) and returns role sessions. Sandboxes expire after 24 h (deleted lazily on demo/start). Limit: 10 sandboxes/hour/IP (hash IP with secret, no raw IP stored), body size 64 KB, 60 writes/min/session (stored in Postgres so it survives isolates).
Tokens: random 32 bytes, only SHA-256 stored, sent as `Authorization: Bearer`. Session roles: doctor | coordinator | patient | caregiver. Every query is scoped by sandbox/clinic id AND role. Patient/caregiver links carry the token in the URL FRAGMENT (#t=...), never the query string.

## Care task state machine
suggested -> approved -> understood -> arranged -> done_reported -> confirmed ; side states: needs_help (from approved/understood/arranged; returns to previous), declined, cancelled.
For kind=test: done_reported -> report_received -> reviewed -> confirmed (doctor must review before confirm).
Only doctor: suggested->approved, report_received->reviewed. Only clinic staff: ->confirmed, ->report_received, ->cancelled. Patient: ->understood, ->done_reported, ->needs_help, ->declined. Caregiver (if can_act): ->arranged, ->needs_help. Coordinator: ->arranged. "done_reported" is never counted as complete; only `confirmed` is.
Server rejects invalid transitions with 409. Every transition writes audit_log + event.

## AI feature switches (per clinic, doctor only)
plan_drafter, report_explainer, patient_qa  (booleans; default plan_drafter on, report_explainer off, patient_qa off; the public demo switches patient_qa on, see Change 5). When off the API returns 403 feature_off and the UI shows the manual path.

## API (JSON). Errors: {error:{code,message}}
POST /api/demo/start {} -> {sandboxId, expiresAt, sessions:{doctor,coordinator}, demoPatients:[{id,name,patientToken}]}
GET  /api/me -> {role, clinic{ id,name,features }, user|patient, mode:{llm:boolean, provider?:string, engine:string}}
Clinic (doctor/coordinator):
GET  /api/clinic/worklist -> {items:[{taskId,patientId,patientName,age,language,title,kind,state,dueOn,priority(1-5),reason(code),reasonText,helpReason?,assignee,lastContactAt}], counts:{urgent,help,overdue,review,dueSoon}}
GET  /api/clinic/patients ; GET /api/clinic/patients/:id -> {patient, plans, tasks, reports, messages, consents, caregivers, audit}
POST /api/clinic/patients/:id/plan/draft {noteText} -> {planId, engine:'rules'|'llm:<provider>', suggestions:[{taskId,templateKey,kind,title,dueInDays,dueOn,sourceQuote,sourceStart,sourceEnd,confidence,flags[]}], unmatched:[{text,start,end,why}], warnings[]}
   Note: medicines, doses and diagnoses are never turned into tasks; those sentences come back in `unmatched` with why='medicine_left_to_prescription' etc.
PATCH /api/clinic/tasks/:id {title?,dueOn?,templateKey?,doctorNote?,assignee?} (title/dueOn/template edits doctor only)
POST /api/clinic/tasks/:id/transition {to, note?}
POST /api/clinic/plans/:id/approve {taskIds[], removedTaskIds[]} doctor only -> publishes; returns {patientLink, printLink}
POST /api/clinic/patients/:id/reports {kind,text} -> {reportId, values:[{key,name,value,unit,refLow,refHigh,flag:'below'|'within'|'above'|'unknown',sourceQuote,confidence}], draftExplanation:{en,hi,kn}, warnings[]}  draft never visible to patient until
POST /api/clinic/reports/:id/release {explanation:{en,hi,kn}, note?} doctor only
POST /api/clinic/tasks/:id/contact {channel:'call'|'whatsapp'|'visit', outcome:'reached'|'no_answer'|'arranged'|'done', note?}
GET  /api/clinic/tasks/:id/message-draft?lang= -> {text}  (template based; staff copies/sends it; we do NOT claim a WhatsApp integration)
PATCH /api/clinic/features {plan_drafter?,report_explainer?,patient_qa?} doctor only
GET  /api/clinic/metrics -> {window:{from,to}, northStar:{num,den,rate}, onTime:{num,den,rate}, understood:{num,den,rate}, helpResolved:{num,den,rate,medianHours}, draft:{suggested,approvedUnchanged,edited,removed}, byLanguage[], funnel[], activeDays:[{date,actions}], staffMinutes:{measured:false,...}} each with a definition string
POST /api/clinic/demo/advance {days} -> shifts sandbox clock (for the demo of overdue logic)
Patient (patient/caregiver token):
GET  /api/p/home -> {patient{name,language,textSize}, clinic{name,phone}, tasks:[{id,title,what,why,prepare[],dueOn,dueText,state,steps, doctorNote?}] in requested lang, reports:[released only], caregivers, canAct, role}
PATCH /api/p/prefs {language?,textSize?}
POST /api/p/tasks/:id/transition {to, helpReason?:'transport'|'cost'|'fear'|'not_clear'|'alone'|'other', note?}
POST /api/p/ask {text, lang, via:'voice'|'text', taskId?} -> {intent, confidence, answer, answerSource:{type:'approved_plan'|'fixed_template'|'none', taskId?}, handoff:boolean, urgent:boolean, engine}
POST /api/p/consent {purpose:'caregiver_share'|'voice', granted, caregiverName?, relation?, canAct?} -> caregiver link token when granted; revoking kills the token immediately
GET /healthz -> {ok, db, version, llm}

## Intents
task_list, task_detail (what/why), when_due, how_prepare, mark_done, need_help_transport, need_help_cost, need_help_general, book_or_change, report_status, repeat_or_louder, call_clinic, medicine_question (always handoff), symptom_or_diagnosis (always handoff), red_flag (urgent), greeting_thanks, out_of_scope (handoff)
Languages: en, hi (Devanagari), hinglish (Hindi in Latin script), kn (Kannada script). Pipeline: normalise -> red-flag rules (recall first) -> medicine/symptom rules -> classifier (char n-gram logistic regression trained on our own synthetic train set, weights shipped as JSON) -> abstain below threshold -> LLM only if configured AND only to pick an intent from the list. Answers are always assembled from approved plan fields and fixed templates.
Red flag answer: tells them to call 112 / 108 now and go to the nearest hospital, and marks an urgent item for the clinic. It does not say what the problem is.

## LLM adapter
Env: LLM_PROVIDER=openai|anthropic|gemini|groq, LLM_API_KEY, LLM_MODEL. Structured JSON output, 8 s timeout, one retry, fall back to rules engine; daily call cap LLM_DAILY_CAP (default 200) counted in DB; token+cost estimate logged. LLM output validated: templateKey must exist, sourceQuote must be an exact substring of the note, otherwise dropped. No key in this environment: label `engine:'rules'` everywhere honestly.

## Task templates (minimum)
flu_vaccine, pneumococcal_vaccine, shingles_vaccine, hba1c_test, fasting_sugar_test, lipid_test, kidney_test, cbc_test, thyroid_test, urine_acr_test, eye_check, foot_check, bp_check, ecg_test, bone_density_test, dietician_visit, physio_visit, follow_up_visit, home_sample, custom
Each: title, what, why (neutral, "your doctor asked for this"), prepare[], in en/hi/kn; kind = vaccine|test|visit. No disease claims about the patient. Prep like fasting is phrased "Ask the clinic if you need to come without eating" unless the doctor's note states it.

## Changelog
### Change 1 (from research, project lead) — "known reason" loop
Evidence: Indian follow-up studies show most missed visits are because the patient feels fine, needs help/distance, went elsewhere, or is unreachable; many "overdue" patients had in fact already gone. One-way WhatsApp reminders did not raise attendance in an Indian RCT.
1. New task state `done_elsewhere` (patient, caregiver or staff can set from approved/understood/arranged/needs_help). Staff then moves it to `confirmed` (optional note where/when) or back to `approved`. Metrics count it separately: confirmed_here vs confirmed_elsewhere.
2. helpReason list becomes: 'feel_fine' | 'transport' | 'cost' | 'fear' | 'not_clear' | 'alone' | 'other'. `feel_fine` ("I feel fine, do I still need it?") is never answered by AI: goes to the clinic as a call-back with a doctor-approved line if doctorNote exists.
3. contact outcomes add 'unreachable' (after no_answer x2 the worklist reason becomes `unreachable`: suggest phone call at another time / family contact if consented).
4. Patient screen offers three plain answers under each task: "Done" (then "At this clinic / Somewhere else"), "I need help", "Not now / I feel fine".
5. Metrics: northStar = approved tasks whose due date has passed in the window that are confirmed (here or elsewhere) / all approved tasks whose due date passed, excluding cancelled. Add `knownOutcome` {num,den,rate}: due tasks that are confirmed OR have a recorded reason (needs_help/declined/unreachable) / same denominator. This is the leading metric: the clinic knows what happened.
6. Intent `done_elsewhere` and `feel_fine_question` are added (feel_fine_question -> handoff). The eval set predates them: map predictions done_elsewhere->mark_done and feel_fine_question->medicine_question/symptom_or_diagnosis/out_of_scope when scoring, and say so in RESULTS.md.

### Change 2 (backend, 24 Dec 2026): exact API shapes
`shared/types.ts` is the exact shape. Where the text above and the types differ, the types win.

1. Patient links. Approve returns `patientLink` = `/p#t=<token>` and `printLink` = `/p/print#t=<token>`. Tokens are stored only as hashes, so a link cannot be shown twice. New route: `POST /api/clinic/patients/:id/link {}` -> `{patientLink, printLink}` mints a fresh one (doctor or coordinator).
2. Manual path (works with plan_drafter off): `POST /api/clinic/patients/:id/plans {noteText?}` -> `DraftResult` with `engine:'manual'` and no suggestions. `POST /api/clinic/plans/:id/tasks {templateKey,title?,dueOn?,doctorNote?}` adds one task to any draft plan -> `Suggestion`. `POST /api/clinic/plans/:id/discard {}` drops a draft -> `{ok:true}`.
3. Approve needs a decision on every suggestion: each one must be in `taskIds` or in `removedTaskIds`, otherwise 400.
4. Reports: body is `{kind, text, taskId?, manual?}`. `manual:true` works with report_explainer off: nothing is parsed, the doctor writes the explanation. If `taskId` is given, the task moves to `report_received`, and release moves it to `reviewed`.
5. Worklist items have `type: 'task'|'message'|'plan'`, a stable `key`, a synthetic `phone`, one `nextAction` and, when shared, `familyContact`. Questions handed to the clinic are items too. Close one with `POST /api/clinic/messages/:id/resolve {note?}` -> `{ok:true}`.
6. Tasks carry `allowed` (the changes this signed-in person may make now). Draw buttons from it.
7. `GET /api/p/home?lang=en|hi|kn`. The parameter is optional; the saved preference is the default. Caregivers have their own saved language and text size.
8. `POST /api/p/ask` with `via:'voice'` needs an active `voice` consent, otherwise 403 `consent_required`. Reason: browser speech recognition may send audio to the browser vendor. Caregivers give their own voice consent.
9. Ask never changes a task. It may return `suggestedAction`, a button the person can press.
10. Consent: `POST /api/p/consent {purpose:'caregiver_share', granted:false, caregiverId}` revokes one caregiver; without `caregiverId` it revokes all. Patients only. Consent to share covers the whole plan, not single tasks. The home response lists caregivers with `id`, `canAct` and `revokedAt`.
11. Extra transitions: staff may move done_reported -> arranged (not really done), needs_help -> its previous state or arranged, any open test -> report_received (also from done_elsewhere). Doctor may move declined -> approved. Staff may cancel declined tasks. Patient may go straight from approved, arranged or needs_help to done_reported. Caregivers can send arranged, needs_help, done_elsewhere and undo.
12. `POST /api/p/tasks/:id/transition {to:'undo'}` takes back your own needs_help, done_reported, done_elsewhere or declined, if the clinic has not acted on it since. `allowed` contains `'undo'` when it is possible.
13. `POST /api/clinic/tasks/:id/contact`: outcome `arranged` also moves the task to arranged, outcome `done` moves it to done_reported.
14. Mutating routes return the changed object: PATCH task / transition / contact -> `ClinicTask`; patient transition -> `PatientTask`; features -> `Features`; prefs -> `{language,textSize}`; release -> `ClinicReport`; `demo/advance {days}` -> `{today, offsetDays}` (1 to 60 days per call, 365 in total).
15. CSP for the web app: `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; media-src 'self'`. So: no inline scripts, no `<style>` tags or `style="..."` in HTML, no outside fonts. React's `style` prop is fine.
16. SPA routes that return index.html: `/`, `/clinic`, `/clinic/*`, `/p`, `/p/*`, `/about`. Files under `/assets/*` are cached for a year; everything else is revalidated.
17. Local: `npm run dev:api` serves the API on 8787. Vite should proxy `/api` and `/healthz` to `http://127.0.0.1:8787`.

### Change 3 (backend, 24 Dec 2026): phone call mode
Many older patients have no smartphone, so staff can record every patient answer after a call.
- `POST /api/clinic/tasks/:id/phone-answer {answer: PhoneAnswer, helpReason?, note?}` -> `ClinicTask`. Doctor and coordinator.
- understood -> `understood`; done_here -> `done_reported`; done_elsewhere -> `done_elsewhere`; needs_help -> `needs_help` + helpReason (default `other`); feel_fine -> `needs_help` + `feel_fine`; declined -> `declined`; no_answer -> only a contact row (second one in a row makes the item `unreachable`).
- Each one also writes a contact row (`call`, `reached` or `no_answer`) and an audit row `task.phone_answer` with `via: 'reported_by_phone'`. The state rules are the patient's rules. Draw buttons from `task.phoneAnswers`.
- `metrics.understood.byPhone` says how many of the "clear" answers came by phone.
- A test done elsewhere can be confirmed by the doctor only. The coordinator records the report (`report_received`) so the doctor reviews it first.
- `dueInDays` is set when the note states an interval ("in 3 months"). For a written date ("15 Jan", "Monday") only `dueOn` is set, because the draft assumes the visit was today. Show `dueOn`.

### Change 4 (backend, 24 Dec 2026): decisions after the PRD review
- `phone-answer` takes `via?: 'phone' | 'in_person'` (default phone). The audit row has the staff role and `via: 'reported_by_phone' | 'reported_in_person'`. The contact row is a `call` or a `visit`.
- An item recorded that way, or any contact with outcome `reached`, no longer shows as `not_opened`.
- kind=test in `done_elsewhere` goes to `report_received` -> `reviewed` -> `confirmed`, or the doctor confirms it directly. That direct step needs a note (400 without one).
- Worklist text names the family contact only when an active, consented caregiver exists. There is no caregiver phone field.
- A new patient link revokes the patient's older links. Links stop working when the sandbox expires. The `patientToken` from `demo/start` is such a link, so it stops working after approve or `/link`; use the new `patientLink`.
- `metrics`: window is the last 28 days on the demo clock, as in docs/pilot_and_metrics.md.
- `ReportValue.comparator` is set when the lab printed `<20` or `>150`.

### Change 5 (27 Dec 2026): two kinds of clinic, and who handles an urgent message
1. "Demo isolation and auth" above describes the public demo only. A clinic created at `/signup` is persistent: named accounts sign in at `/login`, sessions last twelve hours, and it is never cleaned up. Staff codes of a private 24-hour workspace are entered at `/demo-login`. Both kinds hold fictional data only.
2. Feature defaults in `server/schema.sql`: `plan_drafter` on, `report_explainer` off, `patient_qa` off. `server/seed.ts` turns `patient_qa` on for the public demo. An emergency sign gets its answer and its place on the worklist with every switch off.
3. A language model is used in demo workspaces only, never in a persistent clinic. It gets typed questions and doctors' notes only with `LLM_FREE_TEXT=true` (default false). `LLM_QA_SECOND_PASS` and `LLM_SAFETY_CHECK` do nothing without it. With it off, the model may only pick a passage for a question that is entirely about an approved health topic.
4. An urgent message has five separate events: looked at (`POST /api/clinic/alerts/:id/open`), owner named (`work/step`), accepted (`POST /api/clinic/alerts/:id/accept`), contact logged, closed (`messages/:id/resolve`). Only accepting or closing stops the second alert.
5. Accepting is atomic. The first caller gets 200 `{accepted}`, the same caller again gets the same answer, and anyone else gets 409 with the name of the person who has it. `WorklistItem.accepted` carries `by`, `at` and `offeredTo`.
6. While someone has accepted, `work/step` for another person is a request and answers `{ok, offered: true}`. The first person stays responsible until the other one accepts.
7. A new emergency sign on the same message starts again: nobody has accepted the new sign.
8. With `patient_qa` off, patient screens offer "Ask the clinic to call me" (`POST /api/p/operations/callback`) in place of Ask Saathi. A view-only family member gets the phone number only.

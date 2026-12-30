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

One rule for AI: about your care, the model may choose and only approved words speak. A general question, such as "what is a cell?", may get an answer written by AI if the host switches that on, and the screen says so. A doctor approves every plan and every report text, and can switch each AI feature off.

## What is real here

| Works in the demo | Simulated | Proposed only |
|---|---|---|
| Drafting tasks from a note, with the source words | Patients, clinic, phone numbers | Sending WhatsApp messages. Staff copy a drafted text today |
| Doctor approval, patient link, printed card | The clock, which you can move forward | Any link with ClinicOS. We have not seen inside it |
| Tracking, phone answers, worklist, numbers | Staff sign-in in the public demo: a visitor gets both roles | A clinically validated AI assistant |
| Family access that the patient can end at once | | A pilot. See [docs/pilot_and_metrics.md](docs/pilot_and_metrics.md) |
| Report reading, off until a doctor switches it on | | |
| Patient questions, as a marked trial. A language model is optional | | |
| Accounts: clinics, staff and patients can sign up and sign in | | |

## Two ways in

| | Public demo | A clinic created at `/signup` |
|---|---|---|
| Start | `/demo` or `/clinic`, no account | An administrator account, then invitations for staff and patients |
| Data | Eight invented patients, deleted after 24 hours | Kept. Fictional records only |
| Roles | One visitor switches between doctor and coordinator | One named person per account |
| Clock | Can be moved forward | Real time |
| Plan drafter | On | On |
| Report explainer | Off | Off |
| Patient questions | On, marked as a trial | **Off** until a doctor turns them on |
| Language model, if the host sets one up | May pick an approved health passage. With `LLM_GENERAL_ANSWERS=true` it answers general questions that name no person, and the screen says so. It gets other questions and notes only with `LLM_FREE_TEXT=true` | Never used |

A doctor can change each AI switch in both. Staff codes for a private demo workspace are entered at `/demo-login`; everyone with an account uses `/login`.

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

Hosting, accounts, alerts and reminders are explained in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Tests

```sh
createdb saathi_test
export TEST_DATABASE_URL=postgres://localhost/saathi_test
npm test             # tests on real Postgres; resets the dedicated _test database
npm run test:offline # input-boundary and test-database checks; no dependencies or database
python3 eval/validate.py # checks frozen evaluation data (not model performance)
npm run eval         # scores the engine
npm run eval:safety -- <file.jsonl>   # rules, model and both; needs a model key and costs money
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

The perfect v2 score did not hold on new sentences. So patient questions are off by default for a clinic. They are on in this demo only, marked as a trial. Every patient screen has an emergency button that uses no AI.

Because rules miss new wording, a language model can now read each question as well (`LLM_SAFETY_CHECK`, off by default). It can raise the alarm and never cancel one. It has been tested only against a stand-in, so how many more emergencies it catches is not known.

All numbers and failures: [eval/RESULTS.md](eval/RESULTS.md), [eval/BLIND2.md](eval/BLIND2.md).

## Limits

- No patients, families or clinic staff have been interviewed or have tried it.
- Hindi and Kannada texts have not been checked by native speakers.
- Not ready for real data. [docs/SECURITY_PRIVACY.md](docs/SECURITY_PRIVACY.md) lists what is missing, such as a second factor at sign-in.
- Whether it gets more care finished is unknown. That needs a pilot.

## Find your way

| Folder | What is in it |
|---|---|
| `shared/` | Types and the fixed task texts in three languages |
| `server/` | API, task rules, worklist, AI. Start with `app.ts` |
| `web/` | Web app |
| `eval/` | Test sets, scoring and results |
| `docs/` | [PRD](docs/PRD.md), [design system](docs/design-system.md), [UI audit and test report](docs/ui-transformation.md), [prioritisation](docs/prioritisation.md), [research](docs/research_synthesis.md), [pilot](docs/pilot_and_metrics.md), [API](docs/API.md), [database](docs/DATABASE.md), [AI](docs/AI.md), [security](docs/SECURITY_PRIVACY.md), [hosting and accounts](docs/OPERATIONS.md) |

Built with AI coding agents. MIT licence.

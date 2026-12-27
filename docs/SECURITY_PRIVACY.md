# Security and privacy

24 December 2026. This describes a **demo with synthetic data**. It is not ready for real patients. Nothing here is legal advice, and no security audit or penetration test has been done.

## How to read the status

| Mark | Meaning |
|---|---|
| **BUILT** | Seen in the code in `server/` or `web/` when this file was written |
| **PLANNED** | Written in the build contract or proposed here. Not seen in code |

**Snapshot:** 24 December 2026, after the server was finished. "Tested" means an automated test in `tests/` covers it. Do not treat PLANNED as done.

## 1. What data there is

| Class | Examples | Sensitivity | Where |
|---|---|---|---|
| Identity | Name, age, phone, language, living situation | High | `patients` |
| Clinical text | Doctor's note, report text, doctor's comments | Very high | `plans`, `tasks`, `reports` |
| Care status | Which test is due, done or declined, and why | High. A task name can hint at an illness | `tasks`, `task_events` |
| Patient's words | Questions sent to the clinic, reasons for help | Very high | `messages`, `tasks` |
| Family | Name, relation, whether they may act | High | `caregivers`, `consents` |
| Access tokens | Links and staff sessions | Secret | Only a hash belongs in `sessions` |
| Operations | Audit log, contact log, counts, model call sizes | Medium | `audit_log`, `contacts`, `llm_calls` |

**In the demo all people are invented.** The database refuses any patient row that is not marked synthetic (BUILT, `schema.sql`). That is a reminder and not a filter. A visitor can still type real details into a note, so the screens must ask them not to.

## 2. Threat model

| # | Threat | Defence | Status |
|---|---|---|---|
| 1 | One clinic or sandbox reads another's data | Every table carries the clinic ID. Linked keys stop a row pointing at another clinic's patient | BUILT in the schema |
| | | Every query limited by clinic and role | BUILT, tested on every route with an id |
| 2 | A patient link is forwarded, photographed or found on a lost card | Token sits after `#` in the link, so the browser does not send it in the page request | BUILT, web app |
| | | Server stores only a hash of the token | BUILT, tested |
| | | A new link stops the older one. All links stop when the sandbox expires | BUILT, tested |
| | | Card warns that anyone who scans it can see the tasks | BUILT |
| | | An expiry date per link, a "stop this link" button, a check such as year of birth | PLANNED. **Needed before a pilot** |
| 3 | Someone guesses a link | 32 random bytes per token | BUILT |
| 4 | Staff do more than their role allows | One table of allowed moves by role | BUILT, `stateMachine.ts` |
| | | Checked by the server on every request | BUILT, tested |
| 5 | Family access continues after the patient withdraws it | Withdrawal dates on the caregiver, consent and session, all checked on every request | BUILT |
| | | Link stops at once. A page they already have open closes at its next request, or within 30 seconds | BUILT, tested |
| | | View only by default. The patient can take back acting or schedule rights without ending access, and can replace a link | BUILT, tested |
| 6 | AI output reaches a patient unchecked | Drafts start as `suggested`. Only a doctor can approve | BUILT, rules |
| | | A report cannot be marked released without a text, a time and a named releaser | BUILT, `schema.sql`. The server also checks that the person is a doctor (tested) |
| 7 | Text in a note or question tries to instruct the model | Model may only choose from a list. Quotes must match the note exactly. Bad output is dropped | BUILT, tested with a stand-in provider. Not tried with a real one |
| 8 | Patient text leaks through logs | Logs take only codes, IDs, counts and times | BUILT as a coding rule in `log.ts`. Nothing enforces it automatically |
| 9 | A model provider keeps patient text | No model is called unless a provider, key and model name are all set | BUILT, `config.ts` |
| | | We record size and cost of calls, not the text | BUILT, tested |
| | | The patient's name and phone-like numbers in a note are masked before it is sent | BUILT, tested. Other names in the note are not masked |
| 10 | Browser speech service receives the patient's voice | Notice before first use. Typing always works | BUILT, web app |
| | | Server refuses voice questions without consent, except an emergency | BUILT, tested |
| 11 | Harmful script runs in the page | Strict content security policy. No outside scripts, fonts or trackers | BUILT |
| 12 | Bots flood the public demo | Limits per IP address and per session, body size limit. IP stored only as a keyed hash | BUILT, tested. The address is the last entry of `x-forwarded-for`, which the host's proxy adds. This is right only behind one trusted proxy. There is also a total limit of 1,000 sandboxes an hour, and a cap on plans, reports and questions per sandbox |
| 13 | Shared clinic computer left open | Nothing in the demo. The browser keeps the demo tokens until the demo ends or expires | **Gap** for the demo. Clinic accounts sign out after twelve hours; there is no shorter limit for an idle screen |
| 14 | An insider reads or changes data | Changes go to an audit log | BUILT. Reading is not logged. Someone with database access can edit the log |
| 15 | Emergency message is missed | Fixed 112 or 108 message does not wait for staff | BUILT. It is not reliable: on fresh test sentences the software caught 63 of 80 emergency signs. A rule also catches wrong doses and dangerous sugar, oxygen and pressure readings, with limits no clinician has approved yet. So questions are off by default for a clinic, and on in this demo only, marked as a trial. Every patient screen has a 112 button that uses no AI |
| | | Staff browsers ring for an urgent message. A second person is rung if nobody presses "I'll handle this" in time. Looking at the message does not stop that | BUILT, tested. It depends on the browser, the phone's settings and the push service of Google, Mozilla, Microsoft or Apple, so it can fail. It never replaces 112 |
| | | The alert is an empty push. Its words are fixed on the device: "Urgent item in Saathi" | BUILT. The push service learns the time and the browser's address, not who or what it is about. The delayed check on Vercel's queue carries only a message id |
| 16 | A supplier package is compromised | Lock file fixes versions | BUILT. No automatic scan |

Note on `config.ts`: if `APP_SECRET` is not set, the key for IP hashes is derived from the database address. Set a separate secret in any real deployment.

### Input boundaries and test database safety

The JSON body size is limited to 64 KiB. The parser rejects input deeper than 32 levels before schema validation and rejects unpaired Unicode surrogates and NULs in property names and values. Strict-object validation does not reflect the caller's unknown property names. These are defensive limits, not a substitute for an independent security review.

Integration tests reset the public schema; they require an explicit database name ending in `_test` and verify the connected database name before destructive setup. Use a dedicated disposable test database, never a database with useful data. Offline regression checks are run before dependency installation in CI. The original held-out fixture hashes are also verified in CI; dataset integrity is not clinical validation.

## 3. Roles

| Action | Doctor | Coordinator | Patient | Family |
|---|---|---|---|---|
| See patients in own clinic | Yes | Yes | No | No |
| See one care plan | Yes | Yes | Own | One patient's, with consent |
| See the original note | Yes | Yes | No | No |
| Draft a plan | Yes | Yes | No | No |
| **Approve a plan** | **Yes** | No | No | No |
| Change title, date or template | Yes | No | No | No |
| Record a contact | Yes | Yes | No | No |
| Say "done", "clear" or "no" | For the patient (see note) | For the patient (see note) | Yes | No |
| Say "need help" | For the patient (see note) | For the patient (see note) | Yes | If allowed to act |
| Say "done elsewhere" | Yes | Yes | Yes | If allowed to act |
| **Confirm a task** | Yes | Yes, but not a test done elsewhere | No | No |
| Cancel a task | Yes | Yes | No | No |
| **Mark a report as read, release an explanation** | **Yes** | No | No | No |
| Switch AI features | Yes | No | No | No |
| Add or remove a family member | No | No | Yes | No |
| Ask a question | No | No | Yes | Yes |

All rows are BUILT. The server checks them; the screens only hide what is not allowed.

**Note.** After a call or a visit, staff can record what the patient said. The audit log shows the staff member and "reported by phone" or "reported in person".

**Decision to revisit:** a coordinator sees the full note today. In a real clinic, consider showing only the plan.

## 4. Consent

| Purpose | Who gives it | How it ends | Status |
|---|---|---|---|
| Share the plan with a named family member | Patient | Patient removes that person. Their link stops at once | BUILT, tested |
| Use voice | Each person, for their own voice | Withdraw permission in Ask Saathi; local recording stops immediately, even before a network acknowledgement | BUILT, regression checks |
| Use Saathi at all, with a notice listing data and purpose | Patient, through the clinic | Needs a clear way to stop | **Not built** |
| Use of an outside AI model on the note or report | To be decided with counsel | To be decided | **Not built** |

- Ask Saathi stops the microphone when the viewer leaves or the tab is hidden. A delayed permission response cannot start it after leaving the page. Withdrawal stops the local microphone immediately; a failed server update is explicitly marked and can be retried. Voice consent changes are serialized per patient. Browser-level permission is managed through browser settings.
- Consent to share covers the whole plan. It cannot hide one task yet. An older person may want to keep one thing private, so staff should explain this.
- We store that consent was given and when. We do not store the exact wording or language shown. That is a gap.
- A person who helps with the phone can tap "yes" for the patient. The clinic should ask the patient directly.
- For a patient who cannot decide for themselves, there is no flow. Do not enrol them.
- The telemedicine guidelines require authorisation when a caregiver acts for an absent adult who has capacity (A25).

## 5. Retention

| Data | Demo | Real use (PROPOSED) |
|---|---|---|
| Sandbox and everything in it | Expires after 24 hours. Deleted when a later visitor starts a demo, so it can remain longer on a quiet day (BUILT, tested) | Not applicable |
| Questions answered from the plan | Text is not kept, only the type of question (BUILT, `schema.sql`) | Same |
| Questions sent to the clinic | Kept with the sandbox | Until resolved, then as the clinic's record rules require |
| Voice audio | We do not receive or store it. The browser's maker may | Needs a chosen provider and contract |
| Care plan and links | With the sandbox | Link ends with the programme. The record stays with the clinic for the period the law requires |
| Audit log | Deleted with the sandbox | Must outlive the data it describes. The present design deletes both together |
| Backups | The host may keep copies for a time. Not checked | Written schedule |

ForLife's public policy says patient data is kept for the programme's duration and then as the law requires (C10).

## 6. DPDP readiness

The Digital Personal Data Protection Act 2023 and Rules 2025. Dates and duties come from law firm and other summaries, not from the Gazette (A17 to A23). Most duties are scheduled to start on 13 May 2027 (A18). Confirm the date with counsel. We have not checked which older rules apply until then.

| Duty | Today | Gap to close |
|---|---|---|
| Who is responsible | Not decided | Written answer: is the clinic the data fiduciary, ForLife, or both? |
| Notice in plain language, listing data and purpose | None | Write it. Offer it in the patient's language. Have counsel check it |
| Withdraw as easily as consent | Screens for family sharing only | Cover the whole service |
| Contracts with processors (A20) | None | Hosting, database, model, speech and messaging providers |
| Security safeguards | Partial, see section 2 | Access logs, encryption review, independent test |
| Breach notice: tell the Board without delay, details within 72 hours, and tell affected people (A19) | None | Named owner, contact list, rehearsal |
| Minimum one-year retention of certain data and logs (A21) | Demo deletes everything | Decide how this fits with deletion requests |
| Access, correction and erasure within 90 days (A22) | None | Request form, export and delete tools |
| Data leaving India | Hosting region not assessed | Record the region of every provider |

**Do not describe Saathi as DPDP compliant.**

**A question about purpose.** The ForLife policy we read limits patient data to running the prescribed programme and keeping the patient informed (C07). It does not mention AI (C09), and the text we read did not describe sharing with a family member. A plan with tasks outside a ForLife programme may need new wording.

**Medical device rules.** Task lists and records look outside the device definition. The part of the guidance we read does not address the report explainer or a fixed red-flag message, so treat both as grey areas (A27, A28). Counsel should confirm before a pilot.

## 7. What has not been done

1. No penetration test, code audit or privacy impact assessment.
2. No second factor and no managed identity provider. Clinics created at `/signup` have named staff accounts with passwords. The public demo still gives each visitor a doctor and a coordinator session.
3. No expiry date per patient link, and no one-tap way to stop a lost link. Making a new link stops the old one.
4. No notice or consent for the service as a whole.
5. No log of who viewed a record.
6. No protection against a database administrator changing the audit log.
7. No data processing contracts.
8. No review of Hindi and Kannada consent wording by native speakers.
9. No breach plan and no backup restore test.
10. No check of what the hosting provider logs.

## 8. Order of work before real patients

| Order | Work | Why first |
|---|---|---|
| 1 | Decide data roles, purpose and notice with counsel | Everything else depends on it |
| 2 | Staff accounts, session time limits, link expiry and "stop this link" | Largest practical risk |
| 3 | Log of views. Audit log kept apart from patient data | Needed to investigate anything |
| 4 | Provider contracts, regions and data terms | Before any note goes to a model |
| 5 | Breach plan, deletion and export tools | Legal duties |
| 6 | Independent security test and clinical safety review | Last check before Gate 0 ends |

To report a security problem in the demo, open an issue in the repository. Do not include personal data.

# API

JSON over HTTPS. The exact shapes are in [`shared/types.ts`](../shared/types.ts), which the web app also uses. The routes are in `server/app.ts` and `server/routes/`.

## Basics

- Send the token as `Authorization: Bearer <token>`. Only its SHA-256 is stored.
- Patient and family links carry the token after `#` (`/p#t=...`), so it does not reach any server or log with the page request.
- Errors look like `{"error":{"code":"forbidden","message":"..."}}`. The message is a plain sentence for the user.
- Something that belongs to another clinic gives the same 404 as something that does not exist.
- Limits: body 64 KB, 60 changes and 300 reads a minute per session, 10 new sandboxes an hour per address and 1,000 in total. A demo holds at most 100 plans, 100 reports and 300 questions. A permanent clinic keeps everything: it can add 500 plans and 500 reports a day, and each patient can send 100 questions a day (India time). An emergency question is always taken, and in a permanent clinic no message is ever deleted for it.
- A note can have 4,000 characters, a report 10,000, a question 1,000.
- Dates are `YYYY-MM-DD` in India time. Times are ISO 8601.

| Status | Codes |
|---|---|
| 400 | `bad_request` |
| 401 | `unauthorized` |
| 403 | `forbidden`, `feature_off`, `consent_required` |
| 404 | `not_found` |
| 409 | `invalid_transition`, `conflict` |
| 413 | `too_large` |
| 429 | `rate_limited` |
| 500 | `internal` |

## Open to all

| Route | What it does |
|---|---|
| `POST /api/demo/start` `{}` | Makes a sandbox clinic with 8 invented patients. Returns tokens for the doctor, the coordinator and each patient. Lasts 24 hours |
| `GET /healthz` | `{ok, db, version, llm}` |

## Any signed-in person

| Route | What it does |
|---|---|
| `GET /api/me` | Role, clinic, feature switches, whether a language model is in use, today's date on the demo clock |

## Clinic staff

D = doctor only. Everything else is for the doctor and the coordinator.

| Route | What it does |
|---|---|
| `GET /api/clinic/worklist` | Items in order, each with a reason, a sentence and one next action. An open callback sits on the call staff already have to make for that patient (`callback`), or is an item of type `callback` |
| `GET /api/clinic/review` | The weekly review: stuck items, items without an owner, who has what, and up to eight weeks against the target in `pilot_and_metrics.md` |
| `GET /api/clinic/staff` | Staff who can be named as an owner |
| `GET /api/clinic/alerts` | `alerts`: urgent messages nobody has accepted, oldest first, with ids, times and who looked. `offers`: messages a colleague asks you to take over. `receivers`: how many browsers can be rung |
| `POST /api/clinic/alerts/:id/open` | Notes in the history that someone looked. The second person is still rung |
| `POST /api/clinic/alerts/:id/accept` `{}` | "I'll handle this". The first person gets it, and the second person is not rung. Pressing again changes nothing. Anyone else gets 409 with the name of the person who has it, unless that person asked them to take over |
| `GET` and `PUT /api/clinic/alert-settings` `{afterHoursId, secondId, waitMinutes}` | Who is rung after clinic hours, who is rung if nobody accepts the message, and after how many minutes (5 to 60) |
| `POST /api/clinic/alert-devices` `{endpoint}`, also `/remove`, `/check` and `/test` | Turns alerts on or off for this person in this browser. Only the push services of Chrome, Edge, Firefox and Safari are accepted |
| `POST /api/clinic/work/step` `{key, ownerId, nextOn}` | Names who takes the next step on a worklist item, and when. Closed items give 404. For an urgent message that someone has accepted, it only asks the person named to take over (`offered: true`); they have to accept |
| `POST /api/clinic/operations/appointments/:id/missed` `{reason, close?}` | Records why a visit was missed. The item leaves the worklist when a new visit is booked, or with `close` |
| `POST /api/clinic/operations/callbacks/:id/resolve` | Marks a callback handled. Logging a call or visit that reached the patient, or closing their question, does it too |
| `PATCH /api/clinic/operations/appointments/:id` | Moves a visit, or records `completed`, `cancelled` or `no_show`. With `revision`, a visit that someone else moved gives 409. `no_show` needs the visit time to have passed, `completed` needs its day to have come A visit has a length in `minutes` (10 to 90, 30 if left out), and visits that overlap for the same doctor or patient give 409 |
| `GET`, `PUT /api/clinic/operations/schedule` `{hours, closedDays}` | Opening hours and closed days. Booking warns outside them and never refuses |
| `GET /api/clinic/patients` | All patients with task counts |
| `GET /api/clinic/patients/:id` | One patient: plans, tasks, reports, questions, consents, family, history |
| `GET /api/clinic/vaccines` | Patients with a vaccine to discuss. Started courses first, then the next booked visit |
| `GET /api/clinic/patients/:id/vaccines` | One patient's vaccines to discuss (reason, source, last dose), those already on a plan, and past decisions |
| `POST /api/clinic/patients/:id/vaccines/plan` `{vaccine}` D | Puts it on the open draft, or a new one. The patient sees it only after approval. 409 when it is already on a plan |
| `POST /api/clinic/patients/:id/vaccines/decide` `{vaccine, reason, givenOn?, note?}` D | Records an earlier dose (`already_given`, with its date) or takes the vaccine off the list: `complete` and `not_suitable` for good, `patient_declined` for a year, `later` for 3 months |
| `POST /api/clinic/vaccine-decisions/:id/undo` D | Takes a decision back |
| `POST /api/clinic/patients/:id/plan/draft` `{noteText}` | Drafts tasks from a note. 403 `feature_off` when `plan_drafter` is off |
| `POST /api/clinic/patients/:id/plans` `{noteText?}` | An empty draft, filled by hand. Works with every AI switch off |
| `POST /api/clinic/plans/:id/tasks` `{templateKey, title?, dueOn?, doctorNote?}` | Adds one task to a draft |
| `POST /api/clinic/plans/:id/approve` `{taskIds, removedTaskIds}` D | Every suggestion needs a yes or a no. Publishes the plan and returns a new patient link and print link |
| `POST /api/clinic/plans/:id/discard` | Drops a draft |
| `POST /api/clinic/patients/:id/link` | New patient link. The old one stops working |
| `PATCH /api/clinic/tasks/:id` | `title`, `dueOn`, `templateKey`, `doctorNote` are D. `assignee` is for both |
| `POST /api/clinic/tasks/:id/transition` `{to, note?}` | Moves a task. See the table of moves below |
| `POST /api/clinic/tasks/:id/travel` `{status:'arranging', ownerId, nextOn}` or `{status:'arranged', ownerId, how, on}` | Who arranges the patient's travel, then how and when they go. `how` is `family`, `clinic`, `taxi`, `home_visit` or `other`. "Arranged" also moves the task. The patient sees the result |
| `POST /api/clinic/tasks/:id/teach-back` `{result}` | `clear` or `not_clear`: whether the patient could say the task back on a call. The last answer is kept |
| `POST /api/clinic/cancellations/:id/seen` | Doctor only: takes a cancelled task off the doctor's notices. The worklist's `cancelled` holds the open ones |
| `POST /api/clinic/tasks/:id/contact` `{channel, outcome, note?}` | Logs a call, message or visit |
| `POST /api/clinic/tasks/:id/phone-answer` `{answer, via?, helpReason?, note?}` | Records what the patient said on a call or in person |
| `GET /api/clinic/tasks/:id/message-draft?lang=` | Text to copy into WhatsApp. Nothing is sent |
| `POST /api/clinic/patients/:id/reports` `{kind, text, taskId?, manual?, importWarnings?}` | Reads a report and drafts an explanation, or stores it with `manual: true`. `importWarnings` (`read_from_scan`, `scan_unclear`, `text_cut_off`) stay on the draft for the doctor |
| `PUT /api/clinic/reports/:id` `{kind, text, manual?, importWarnings?}` | Reads corrected text into the same draft. Replaces its values and explanation. A released report gives 409 |
| `DELETE /api/clinic/reports/:id` | Deletes a draft. Its test stays `report_received`. A released report gives 409 |
| `POST /api/clinic/reports/:id/release` `{explanation, checked: true, reviewedText, note?}` D | Shows the explanation to the patient. The doctor must confirm the check. Gives 409 if `reviewedText` is not the saved text, for example because the text was corrected after the doctor opened it |
| `POST /api/clinic/messages/:id/resolve` | Closes a question |
| `PATCH /api/clinic/features` D | Turns `plan_drafter`, `report_explainer` and `patient_qa` on or off |
| `GET /api/clinic/metrics?from=&to=` | Numbers, each with its definition. Both dates are included, in India time, up to 90 days. Without dates: today and the 28 days before it |
| `POST /api/clinic/demo/advance` `{days}` | Moves the demo clock forward |

The browser reads an imported PDF, JPEG or PNG on the device (`web/src/clinic/report-document.ts`). The file is never uploaded. Only the text staff submit is saved.

## Patient and family

| Route | What it does |
|---|---|
| `GET /api/p/home?lang=` | Approved tasks, released reports, family members, what this person may do |
| `PATCH /api/p/prefs` `{language?, textSize?}` | Saves the reader's own settings |
| `POST /api/p/tasks/:id/transition` `{to, helpReason?, note?}` | "Clear", "done", "done elsewhere", "need help", "no" or `undo` |
| `POST /api/p/ask` `{text, lang, via, taskId?, previousTopic?, previousMessageId?, previousQuestion?}` | Answers from the approved plan, a released report, a booked appointment or a reviewed health topic, answers a general question with a language model if the host allows it (`answerSource.type` is `ai_general`), or passes the question to the clinic. Never changes a task |
| | While the clinic is closed, a reply that the clinic has to read carries `clinicClosed`, and the screen tells the patient not to wait and to call 112 |
| `POST /api/p/ask/:id/check` `{sign, lang}` | The answer to "Is any of this happening right now?", asked when `/ask` returned `safetyCheck`. A sign (`chest_pain`, `breathing`, `stroke`, `bleeding`, `fainted`, `self_harm`, `wrong_dose`, `reading`) makes the message urgent and returns the emergency reply. `none` is noted for staff. Works with questions switched off |
| `POST /api/p/consent` | Patient adds or removes a family member, or anyone gives or withdraws voice consent. Family access is view only unless `canAct` is sent |
| `PATCH /api/p/caregivers/:id` `{canAct?, scheduleAccess?, phone?}` | Patient only: gives or takes back one right, or the phone number the clinic may call (`null` erases it). Applies to a link that is already open |
| `POST /api/p/caregivers/:id/link` `{linkDays?}` | Patient only: a new link for the same person. Their earlier links stop at once. `linkDays` is 7 or 30; without it the link lasts 24 hours. A demo link ends with its demo |
| `POST /api/p/operations/appointments/:id/reply` `{reply}` | `coming` or `change`, before the visit starts. `change` asks staff to call and keeps the visit booked. A caregiver needs both rights |

Each sourced answer to a question carries `evidence`: health pages with a name and address, or the care task, report or appointment it came from, with its date. "What is …" questions with no reviewed source and no matching task go to the clinic.

An emergency question is answered even when questions are switched off or voice consent is missing.

## Patient accounts and clinics

The login token opens these. Only `open` returns a token for clinic data.

| Method and path | What it does |
|---|---|
| `POST /api/accounts/patient/invite/details` | Clinic name and status of an invitation, and whether a phone number is needed |
| `POST /api/accounts/patient/clinics/connect` | Asks to join with an invitation or clinic code. Answers `202`: a doctor decides |
| `GET /api/accounts/patient/clinics` | Approved clinics and open requests |
| `POST /api/accounts/patient/clinics/:id/open` | A session for one approved clinic |
| `GET /api/clinic/access/requests` | Doctor only: waiting requests and the clinic's open records |
| `POST /api/clinic/access/requests/:id/review` | Doctor only: approve for a chosen record, or decline |
| `POST /api/clinic/access/patients/:id/disconnect` | Doctor only: end the connected account's access. The record stays and can be connected again |

## Who may move a task

The rules are one table in `server/domain/stateMachine.ts`. "Open" means approved, understood, arranged or needs_help.

| From | To | Who |
|---|---|---|
| suggested | approved | Doctor, through plan approval |
| approved | understood | Patient |
| open | done_reported, declined | Patient |
| open | done_elsewhere | Patient, family who may act, staff |
| approved, understood, arranged | needs_help | Patient, family who may act |
| approved, understood, needs_help | arranged | Family who may act, staff |
| needs_help | the state before it | Staff |
| done_reported | confirmed (not for tests) or arranged | Staff |
| open, done_reported, done_elsewhere | report_received (tests only) | Staff |
| report_received | reviewed | Doctor |
| reviewed | confirmed | Staff |
| done_elsewhere | confirmed | Staff. For a test: doctor only, with a note |
| done_elsewhere | approved | Staff |
| declined | approved | Doctor |
| any but confirmed | cancelled | Staff |

Only `confirmed` counts as complete.

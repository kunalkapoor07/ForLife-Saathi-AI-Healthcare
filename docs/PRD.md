# ForLife Saathi: product requirements

24 December 2026. Version 1. Independent assignment prototype. Not an official ForLife product. All data in the demo is synthetic.

**Labels.** VERIFIED: read on a page, with an evidence ID from `research/` (C, E, M or A plus a number). ANALYSIS: our reasoning. ASSUMPTION: not tested. PROPOSED: not built and not agreed with ForLife.

**Read with:** [prioritisation.md](prioritisation.md) for why this problem was chosen, [pilot_and_metrics.md](pilot_and_metrics.md) for metrics, pilot and stop rules, [research_synthesis.md](research_synthesis.md) for users and journey, [SECURITY_PRIVACY.md](SECURITY_PRIVACY.md) for data handling. This file sets out what the product should do. The README says what works in the current build.

## 1. Problem

**A doctor recommends a test, vaccine or visit. It often goes unfinished because the patient feels fine, needs help or goes elsewhere, and the clinic cannot tell which.**

What supports this:

- In one group of patients who missed visits, the most common reason was not feeling sick, at 24.8%. Distance followed at about 22% (C25).
- 55.4% of the same group said they had continued treatment somewhere else (C26).
- In that study, 49 of the 206 "overdue" patients reached by phone had in fact visited (C27).
- Among older adults who did not complete an eye referral, 15.4% named lack of family support and 22.8% could not be reached by phone (C29, C31).

What does not support it, or is missing:

- **Poor understanding is weakly supported as the main cause.** Only 2.9% in the eye referral group said they did not know treatment was important (C30). People do forget instructions (E39), so clear wording still matters. It is not our main claim.
- Most of these studies are from public facilities. We found no figure for private clinics (E54).
- Nothing we read shows that a plain-language explanation raises completion.

So the problem is a hypothesis for ForLife's clinics. Gate 0 in the pilot plan tests it before any rollout.

## 2. Users and their jobs

No interviews have been done. These jobs come from desk research.

| User | Job to be done | Today they probably use |
|---|---|---|
| Patient 60+, independent | After I leave the clinic, help me know the next thing to do, so that I can finish it myself | Prescription, memory, a call to the clinic |
| Patient 60+, needs help | When I cannot do it alone, let me say so once, so that someone arranges it | Waiting for a family member |
| Family caregiver | When my parent agrees, show me what is pending, so that I can help without calling everyone | Phone calls, forwarded photos |
| Clinic coordinator | At the start of the day, show me who needs a call and why, so that I do not chase people who have already gone | Register, memory, WhatsApp |
| Doctor | In the consultation, turn my note into a clear plan quickly, and later tell me what got done | Prescription, asking at the next visit |
| ForLife operations | Show me which tasks I can deliver and which are stuck | ClinicOS. We have not seen inside it |

## 3. Goals and non-goals

**Goals**

1. The clinic knows the outcome of every approved task that has come due. This is the leading metric, `knownOutcome`.
2. More approved tasks are finished, and the clinic has confirmed them. This is the north star, `northStar`.
3. Staff spend no more minutes per known outcome than with a printed card and one phone call.
4. A patient without a smartphone gets the same follow-through.
5. A doctor can review and approve a plan in 60 seconds or less (target to test, ASSUMPTION).

**Non-goals**

- Diagnosis, triage scores, treatment advice, dose or medicine reminders.
- Replacing the clinic's record system or prescription.
- An ambient scribe. Others already offer that (M11).
- A general health chatbot.
- Clinic logins, or daily use, as a success measure. The base case gives about 4 exceptions a week at 20 plans a month. Expect a clinic to look a couple of times a week, plus urgent alerts.

## 4. Principles

1. **The model may choose, only approved words speak.** Software may pick a task template or an answer. About their care, the patient sees only doctor-approved text or fixed templates. Since 28 December 2026 a host may let a language model answer general questions that name no person, marked as written by AI ([AI.md](AI.md)).
2. **Done is not confirmed.** A patient's "Done" is a report. Only clinic staff can confirm.
3. **A link is optional, the loop is not.** The plan must work by link, by phone call or by printed card. In HelpAge India's 2025 survey in 10 cities, 41% of elders had a smartphone (E19).
4. **Say why.** Every worklist item carries one plain sentence on why it is there and one next step.
5. **A person can always take over.** Every AI feature has a manual path. Every patient screen has the clinic's phone number.
6. **The patient decides who sees the plan,** and may say no to a task.
7. **Do not guess.** No date in the note means no date in the draft. An unclear question goes to the clinic.

## 5. Scope

| Area | MVP | Later | Not planned |
|---|---|---|---|
| Plan | Draft tasks from a typed note, manual entry, doctor edits and approval | Photo of a prescription, voice note | Medicine schedules |
| Patient page | English, Hindi, Kannada. Large text, read aloud, three plain answers per task | More languages after review by native speakers. Recorded human audio | An app to install |
| Printed card | Large-type card with clinic phone and QR code | Picture-based card | |
| Phone path | Staff log calls and outcomes. Staff record the patient's answer after a call (section 11) | Automated calls, only if tested | |
| Clinic worklist | One list, sorted by fixed rules | Weekly one-page summary for the doctor | Predictive risk scores |
| Family | Consent-based link, view or act, ends when withdrawn | Consent per task | Access without the patient's yes |
| Questions | Typed or spoken question, answered from the approved plan or sent to the clinic | Better speech recognition service | Open-ended health answers |
| Lab reports | Included, **off by default**, doctor must release | Use in a pilot after legal and clinical review | Automatic release to patients |
| Messages | Draft text that staff copy and send | WhatsApp Business integration | |
| ClinicOS | None | Levels in section 12 | |

The report explainer stays out of the first pilot. Evidence for AI text on lab results is thinner than for discharge notes, and the public privacy policy we read does not mention AI (C09).

## 6. User stories and acceptance criteria

**S1. Draft a plan.** As a doctor, I paste my note and get suggested tasks.
- Each suggestion shows the exact words in the note that led to it.
- Sentences that did not become tasks are listed with a reason, so I can spot omissions.
- Medicines, doses and diagnoses never become tasks.
- If the note gives no date, the date is empty and flagged.
- The screen says which engine made the draft: rules, a named model, or manual.

**S2. Approve a plan.** As a doctor, I decide on every suggestion.
- The patient sees nothing before approval.
- Each suggestion must be kept or removed. Approval fails if one is left undecided.
- A coordinator cannot approve.
- After approval I get a patient link and a printable card.

**S3. See what I must do.** As a patient, I open the link and understand the next step.
- No app, account or password.
- Text size and language can be changed on the page.
- Each task shows what, why, how to prepare and by when.
- The page can be read aloud where the phone has a voice for that language. If not, it says so.

**S4. Answer in one tap.** As a patient, I can say "Done", "I need help" or "Not now / I feel fine".
- "Done" asks whether it was at this clinic or somewhere else.
- "I need help" asks for a reason: transport, cost, fear, not clear, nobody to go with, or other.
- "I feel fine" goes to the clinic for a call back. Software does not answer it.
- I can undo my answer until the clinic has acted on it.

**S5. Ask a question.** As a patient, I ask in my own words.
- Answers come only from the approved plan or fixed text, and say which.
- Questions about medicines, symptoms or results go to the clinic. The patient is told so.
- An emergency sign gets a fixed message at once: call 112 or 108, or go to the nearest hospital. It does not name a condition.
- A question never changes a task by itself. It may offer a button.
- Voice needs a separate yes, because the browser may send audio to its maker.

**S6. Share with family.** As a patient, I choose who can see my plan and whether they can act.
- Nothing is shared without my consent.
- When I withdraw it, that person's link stops working at once.
- A view-only person sees no action buttons.

**S7. Work the list.** As a coordinator, I see who needs attention first.
- One list for tasks, questions and draft plans.
- Order follows fixed, readable rules. No model takes part.
- Each item shows the reason, the next step, the phone number and the last contact.
- After two calls with no answer, the item suggests another time of day, or the family contact if the patient agreed to one.

**S8. Record contact.** As a coordinator, I log a call, message or visit and its outcome.
- "Arranged" and "done" also move the task.
- The message draft is text I copy and send. The product does not claim to have sent it.

**S9. Close the loop.** As clinic staff, I confirm what happened.
- "Done elsewhere" can be confirmed with a note on where and when.
- Metrics show done here and done elsewhere separately.
- A test cannot be confirmed from "done" until the report has arrived and a doctor has read it. A test done elsewhere needs the same review, or a doctor's own confirmation with a note (section 11).

**S10. Switch AI on or off.** As a doctor, I control each AI feature for my clinic. See section 8.

**S11. No smartphone.** As a patient with a basic phone or only a card, I get the same follow-through.
- The card carries the tasks, dates, clinic phone and emergency numbers in large type.
- Staff can record my answer from a phone call: clear, need help and why, not now, done.
- My tasks do not stay on the list only because I never opened a link.
- **Status:** fix agreed, see section 11.

## 7. Task states

```mermaid
stateDiagram-v2
  [*] --> suggested
  suggested --> approved: doctor
  approved --> understood: patient
  understood --> arranged: family or staff
  arranged --> done_reported: patient
  done_reported --> confirmed: staff, not tests
  done_reported --> report_received: staff, tests
  report_received --> reviewed: doctor
  reviewed --> confirmed: staff
  approved --> needs_help
  understood --> needs_help
  arranged --> needs_help
  needs_help --> arranged: staff or family
  arranged --> done_elsewhere
  done_elsewhere --> confirmed: staff
  done_elsewhere --> approved: staff, if it was not done
  confirmed --> [*]
```

The diagram shows the main path. The table below was checked against `server/domain/stateMachine.ts`, which is the source of truth.

"Open" means approved, understood, arranged or needs_help.

| Move | Who |
|---|---|
| suggested to approved | Doctor |
| approved to understood | Patient |
| approved, understood or needs_help to arranged | Family member who may act, coordinator, doctor |
| approved, understood or arranged to needs_help | Patient, family member who may act |
| needs_help back to its earlier state | Coordinator, doctor |
| open to done_reported | Patient. Staff do this by logging a contact with outcome "done" |
| open to done_elsewhere | Patient, family member who may act, coordinator, doctor |
| open to declined | Patient |
| declined to approved | Doctor |
| done_reported to arranged (it had not happened) | Coordinator, doctor |
| done_reported to confirmed | Coordinator, doctor. Not for tests |
| open, done_reported or done_elsewhere to report_received | Coordinator, doctor. Tests only |
| report_received to reviewed | Doctor. Tests only |
| reviewed to confirmed | Coordinator, doctor. Tests only |
| done_elsewhere to confirmed, or back to approved | Coordinator, doctor |
| open, done_reported, done_elsewhere or declined to cancelled | Coordinator, doctor |

The server must refuse any other move with a 409 error. Every change must be written to the task history and the audit log.

## 8. AI switches

The hiring post describes AI features a doctor can turn on when they want. Each switch is per clinic, and only a doctor can change it.

| Switch | Default | When on | When off |
|---|---|---|---|
| `plan_drafter` | On | Suggests tasks from the note | Doctor picks tasks from a list. Approval, link, card and worklist work as before |
| `patient_qa` | **Off** (on in the demo, marked as a trial) | Matches a question to an approved answer | The question box is hidden. The three answers and the phone number remain |
| `report_explainer` | **Off** | Reads values from pasted report text and drafts an explanation for the doctor | Doctor writes the explanation by hand |

Rules for all three:

- Switching off takes effect on the next request. The server enforces it, not only the screen.
- Switching off does not remove plans or reports that a doctor already approved.
- If a language model is configured and fails, the rules engine takes over and the screen says so.
- `patient_qa` stays off in a pilot until a clinician has tested it. On fresh test sentences it caught 63 of 80 emergency signs.
- The public demo is planned without a model key. It then runs on rules and a small classifier, and the screen must say so.
- The worklist order uses no AI, so it does not change with these switches.

## 9. Edge cases

| Case | Expected behaviour |
|---|---|
| Note contains no task | Say so. Offer manual entry |
| "If sugar is high, repeat test" | Flag as conditional, or list as not used. Never a firm task |
| "After Diwali" | Leave the date empty and ask the doctor |
| Note contains text that looks like an instruction to the software | Ignore it and warn the doctor |
| Same task is already open | Warn about a duplicate |
| Doctor writes their own words in English for a Kannada reader | Show them as written, marked as the doctor's words. Do not translate |
| Patient taps "Done" by mistake | Undo, until the clinic acts |
| Patient says done, clinic finds it was not | Staff move it back to arranged, with a note |
| Patient went to another lab | "Done elsewhere". Staff ask where and when, then confirm |
| Patient says no | Show it once to the coordinator and tell the doctor. Do not send repeated messages |
| Patient lives alone and is late | Move up the list on the first late day |
| Nobody answers the phone | Suggest another time. Name the family contact only if the patient consented |
| Family member and patient disagree | The patient's choice stands. Family access can be withdrawn |
| Family phone is shared | The link opens one patient's plan only. Staff should ask whose phone it is before sending |
| Card is lost | Staff create a new link. That stops the old one |
| Report has no reference range | Mark the value unknown. Do not supply a "usual" range |
| Lab value looks impossible | Warn the doctor. Do not correct it |
| Red flag typed at 2 am | The fixed 112 or 108 message appears at once. The clinic item waits for staff. The patient must not depend on the clinic seeing it |
| Phone has no Kannada voice | Say so, show large text and the clinic phone number |
| Patient changes doctor, or dies | Staff cancel open tasks so that no more calls go out. A kinder dedicated flow is needed before real use |

## 10. Safety rules

1. Never diagnose, prescribe, give a dose, or advise starting or stopping treatment.
2. Never reassure a patient about a symptom or a result.
3. No clinical text reaches a patient without a doctor's approval or a reviewed template.
4. Templates say the doctor asked for the task. They never say or imply what illness the patient has.
5. Fasting is never assumed. The template tells the patient to ask the clinic.
6. Red-flag rules run first and favour false alarms over misses. They use a fixed message, with no severity score. Show 112 first, then 108. The Supreme Court ordered states to merge 108 into 112 in May 2026, and we could not confirm that it is complete.
7. "I feel fine, do I still need it?" always goes to a person.
8. Hindi and Kannada text needs review by native speakers, including a clinician, before real use. That has **not** been done.
9. No real patient data in the demo.
10. Stop conditions for a pilot are in section 6 of [pilot_and_metrics.md](pilot_and_metrics.md).

## 11. Known gaps in the current rules

Found by reading the code on 24 December 2026. The first four were fixed the same day and have tests.

| # | Gap | Status |
|---|---|---|
| 1 | Staff could not record "clear", "needs help" or "no" for a patient on the phone. This broke principle 3 and undercounted known outcomes for people without a smartphone | Fixed. Staff record the answer after a call. The audit log marks it as reported by phone |
| 2 | "Not opened" did not clear after a successful call, so a card-only patient could stay on the list | Fixed. Any call that reached the patient clears it |
| 3 | A test done elsewhere could be confirmed without a report or a doctor's review | Fixed. The coordinator records the report and the doctor reviews it, or the doctor confirms with a note |
| 4 | The list can say "call the family contact", but no family phone number is stored | Fixed by rewording. The list names the person only when consent is active. There is still no field for a family phone number |
| 5 | A coordinator can cancel a task the doctor approved. The audit log records it | Open. Decide whether the doctor should be told |
| 6 | Nobody watches the list after hours. The red-flag message does not depend on it, but other requests wait | Open. Print the clinic's hours on the card |

## 12. ClinicOS integration (PROPOSED only)

We have not seen inside ClinicOS, and no integration exists. The public site describes it as the layer that runs every program, with visibility per patient (C06). It may already do part of what follows.

| Level | What it means | Needs from ForLife | Do this when |
|---|---|---|---|
| **1. Standalone link** | Staff open Saathi separately. No data flows between the two | Nothing technical. Written agreement on data | Gate 0 and the first pilot |
| **2. Read programs, write completions** | Saathi reads the patient list and recommended programs. It writes back confirmed tasks and recorded reasons | An API or a scheduled export, shared patient IDs, a rule for which system wins a conflict | Staff type the same thing twice, and the pilot shows value |
| **3. Embedded worklist** | The exceptions list appears inside ClinicOS, with single sign-on | Shared login and roles, design time, support ownership | Level 2 is stable and clinics ask for one screen |

Risk at level 1: a second list beside the register may make tracking worse if neither is complete. US practices that mixed paper and electronic records had the highest failure rates (C35). Name one owner for the list, and stop the old list for pilot patients.

If ClinicOS already has a task list, the right answer may be to add reasons and "done elsewhere" to it and not to launch Saathi as a separate tool.

## 13. Open questions for ForLife

1. **Who pays?** Patient, clinic, or a margin on the service? What is left per completed task?
2. **What is an active clinic?** Logs in, recommends patients, or completes care?
3. **Who opens ClinicOS** today: doctor, receptionist or ForLife's team? How often?
4. How does a recommendation enter the system now, and how long does it take?
5. How is a completion confirmed, and how often is it late or wrong?
6. How many patients aged 60+ does a clinic recommend in a normal month? If it is very few, a paper list is enough.
7. Who would make follow-up calls: the clinic or ForLife?
8. Does ForLife's purpose for patient data cover tasks outside its own programs? The policy we read limits use to the prescribed programme (C07).
9. Which languages do patients ask for?
10. Which AI features, if any, are already live?

## 14. Release checks

| Before | Must be true |
|---|---|
| Public demo | Synthetic data only. Prototype label on every page. Evaluation results published with failures |
| Pilot with real patients | Gate 0 passed. Section 11 gaps 1 to 4 closed. Template text reviewed by a clinician and native speakers. Consent wording and data roles agreed with counsel. Gaps in SECURITY_PRIVACY.md marked "before pilot" closed |
| Report explainer in any clinic | Separate legal reading of the device rules, clinical review, and a policy that covers AI |
| Wider rollout | Rules for the larger test met (pilot_and_metrics.md, section 5). If the printed card plus a call does as well, ship that |

# Pilot and metrics

24 December 2026. Proposal for discussion. No clinic has agreed to it and no interviews have been done.

**Labels.** VERIFIED: read on a page, with an evidence ID from `research/`. ANALYSIS: our arithmetic or reasoning. ASSUMPTION: a guess to replace. Every threshold below is a proposal, not a benchmark. Numbers come from `deliverables/Saathi_Business_Model.xlsx`, base case.

## 1. In short

- **Question:** for patients 60+, does Saathi let the clinic know what happened to each advised task, with less staff time than a printed card and one phone call?
- **Three arms:** A usual care, B printed card plus one call, C Saathi.
- **A 4-week, 5-clinic pilot gives about 18 known outcomes per arm.** It can test whether the service works and is safe. It cannot prove that more care gets finished.
- To find a 15-point rise we would need 173 known outcomes per arm, or **612 patients enrolled across three arms**.
- The pilot decides whether a larger test is worth running. If B does as well as C in that larger test, ship B.

## 2. Metrics

### Rules for every metric

- **Unit:** one approved task, unless the row says otherwise.
- **Window:** a task belongs to the window in which its due date falls. Weekly for the team, 28 days for decisions.
- **Always excluded:** cancelled tasks, tasks not yet due, demo and test patients.
- **Never hidden:** declined and unreachable tasks stay in the denominator.
- A patient tap on "Done" is `done_reported`. It is not completion. Only `confirmed` is.
- Show numerator and denominator with every rate. Under 20 in the denominator, show counts only.

### North star and leading metric

| | North star: `northStar` | Leading metric: `knownOutcome` |
|---|---|---|
| Plain meaning | The advised care was finished and the clinic confirmed it | The clinic knows what happened |
| Numerator | Due tasks in state `confirmed`, done here or elsewhere | Due tasks that are confirmed, or have a recorded reason: help asked, declined or unreachable |
| Denominator | Approved tasks whose due date passed in the window, less cancelled | Same |
| Also show | `confirmedHere` and `confirmedElsewhere` apart | Split by reason |
| Trap | Counts tasks that would have been done anyway. Only a comparison arm shows impact | Can rise with no extra care. Read it next to the north star |

### Supporting metrics

"API" means `GET /api/clinic/metrics`. "Pilot sheet" means a manual record, because the app does not produce the number.

| Metric | Numerator | Denominator | Window | Exclusions | Source |
|---|---|---|---|---|---|
| On time, `onTime` | Tasks done on or before the due date, later confirmed | Same as north star | 28 days | Cancelled | API. Pilot uses the date care happened, not the date staff tapped confirm |
| Patient says it is clear, `understood` | Tasks marked understood by the patient | Tasks approved and link or card given | 7 days from approval | Cancelled | API. This is a tap, not proof |
| Real understanding | Patients who can say what to do and by when, unprompted | Patients asked | At the clinic exit and at day 7 | Those who decline | Pilot sheet, all arms |
| Help resolved, `helpResolved` | Help requests that reached arranged, confirmed or a recorded decision | Help requests raised | 28 days, plus median hours | Undone by the patient | API |
| Draft quality, `draft` | Suggestions approved unchanged, edited, removed, each shown apart | All suggestions made | 28 days | Pending plans | API |
| Missed by the draft | Tasks the doctor added by hand | All approved tasks | 28 days | Plans made with drafting off | Pilot sheet. Research found omissions more often than inventions. In one study, 24 against 4 among the 46 reviews that found a fault (A05, A08) |
| Doctor review time | Median and 90th percentile, seconds | Plans approved | Pilot | Interrupted reviews, listed apart | Stopwatch |
| Staff minutes per known outcome | All staff minutes, clinic and ForLife shown apart | Tasks with a known outcome | Pilot | Research-only work | Pilot sheet. The API correctly returns `measured: false` |
| Handoffs, `questions` | Questions sent to a person | All questions asked | 28 days | None | API |
| Red-flag handling | Red flags where a person tried to reach the patient within 30 minutes, clinic hours | All red flags raised | Pilot | None | Pilot sheet and audit log |
| False overdue | Overdue tasks that had in fact been done | Overdue tasks checked | Monthly sample of 20 per clinic | None | Pilot sheet. One study found 49 of 206 among those reached by phone (C27) |
| Cost per extra confirmed task | ForLife cost | Confirmed tasks above the comparison arm | Pilot | Engineering cost | Workbook |

### Clinic activity and the CSV

Days run from midnight to midnight in India, and both chosen dates are included. Outcomes are counted as they stand when the page is opened.

| Metric, `operations` | Numerator | Denominator | Left out |
|---|---|---|---|
| Care completion, `completion` | Tasks confirmed since | Approved tasks by due date, from the day after it | Cancelled |
| Attendance, `appointments.attendance` | Visits marked completed | Visits marked completed or missed, by visit day | Cancelled visits, and past visits nobody marked (shown apart as `unrecorded`) |
| Reminder responses, `reminders.response` | Attempts answered: understood, needs help or stop | All attempts made. Simulated only | None |
| Engagement, `engagement.engaged` | Patients with a task update or question, by them or family | Patients on the clinic's list today | Archived patients. Opening a page is not counted |

The CSV (`shared/metricsCsv.ts`) has totals and definitions only. Days with fewer than five tasks due are added together, so one day cannot point at one patient.

### Clinic retention: do not use logins

ForLife runs the service, so a clinic can be healthy and rarely log in (hypothesis E1 in file 01).

**Retained clinic-week** = the clinic recommended at least one patient that week, **and** at least 80% of exceptions due for action that week were cleared within two working days.

- **Numerator:** clinic-weeks that meet both tests. A week with no exceptions passes the second test.
- **Denominator:** all weeks since onboarding for every clinic that was onboarded, including clinics that stopped. Exclude weeks the clinic was closed.
- **Cleared** means a known outcome, or a next step with a name and a date. It counts whether ForLife or the clinic did it.
- **Drifting clinic:** fails for 3 weeks in a row. Someone visits. Nobody sends a "we miss you" message.
- **Source:** `GET /api/clinic/review` for one clinic and `GET /api/workspace/review` for all clinics of a workspace. Working days come from the clinic's hours, or Monday to Saturday. A task the patient declined is an outcome, so it does not count as an exception. If staff move a due date, the task counts from the new date. `activeDays` is supporting information only.

**Why not daily use:** our base case gives about 4.2 exceptions a week per clinic. A new one appears on only half of working days. If ForLife handles 70% of them, the clinic sees about 1.2 a week. A daily habit (something new on 80% of days) would need about 46 plans a month. Plan for a twice-weekly review plus urgent alerts. (ANALYSIS on assumed inputs)

## 3. Gate 0: before any pilot

**Purpose:** find out if there is a problem worth solving. Two weeks, 2 to 3 clinics, no software.

| Step | How | Output |
|---|---|---|
| Permission and privacy | Clinic agrees in writing. Clinic staff, not the intern, contact patients. Counsel checks consent wording. File 01 notes the public policy does not mention AI or caregiver sharing (C09) | Signed scope |
| True outcomes | List about 100 past tasks for patients 60+, one per patient, due 4 to 12 weeks ago. Check register, lab or vaccine record, then one call by clinic staff | Done here, done elsewhere, not done and why, unreachable |
| Check the checking | A second person repeats 20 | Agreement of at least 18 of 20 |
| Time and motion | Two sessions per clinic. Stopwatch each step from advice to follow-up call | Median minutes per step |
| Volume | Count patients 60+ and tasks advised for two weeks | Plans a month, tasks per plan |
| ForLife's data | Ask for recommendations per clinic per month and logins | First look at whether drift is real |

100 patients gives a completion rate within about 10 points either way. Clinics differ, so the true uncertainty is wider.

**Go on to the pilot only if all three hold:**
1. At least 25% of past tasks were not done, or nobody could say.
2. There are at least 10 suitable plans per clinic per month.
3. A record or a call settles the outcome for at least 80% of tasks.

If test 1 fails, there is no problem to solve here. If test 2 fails, use a paper list and a phone. If test 3 fails, no arm can be measured.

## 4. The pilot

### Arms

| | A. Usual care | B. Card plus one call | C. Saathi |
|---|---|---|---|
| Plan | Whatever the clinic does now | Large-type card in the patient's language, written by hand from the doctor's advice | Doctor-approved plan by link, voice and the same card |
| Contact | As now | One call by a person, 2 days before the due date | Worklist decides who gets a call |
| Tracking | As now | Tick sheet | Worklist |

B and C use the same card design, the same callers and the same caller training. Otherwise we would be testing the caller.

### Who and how

- **Clinics:** 4 to 6, mixed. Include at least two that drifted.
- **Patients:** 60+, at least one doctor-advised vaccine, test or visit due within 21 days, able to consent. Patients without a smartphone are included. In HelpAge India's 2025 survey in 10 cities, 41% of elders had a smartphone (E19).
- **Main outcome:** the earliest due task per patient is known to be done, here or elsewhere, by day 28.
- **Same check in every arm.** A person who does not know the arm checks records, then calls. If only C uses the app to confirm, C will look better just because it records more.
- **Random order inside each clinic.** Numbered sealed envelopes, in blocks. Randomising whole clinics would need about 24 clinics per arm at a design effect of 1.50 (ICC 0.05, ASSUMPTION).
- **Known weakness:** the same staff serve all arms, so good habits may leak into A and B. This makes C look weaker than it is. Log every case where it happens.
- **Timing:** enrol for 4 weeks, then follow each patient to day 28. About 8 weeks in all.
- **If fewer than 60 patients are likely, drop arm A** and compare B with C. Use Gate 0 as a rough picture of usual care.

### What the numbers allow (ANALYSIS)

Base inputs: 5 clinics, 20 plans a month, 70% eligible and willing, 15% with no known outcome, completion 45% in the comparison arm.

| | Three arms | Two arms (B, C) |
|---|---|---|
| Patients enrolled | about 64 | about 64 |
| Known outcomes per arm | 18 | 27 |
| Smallest gain it could reliably find | about 46 points | about 38 points |

| Gain to find | Known outcomes per arm | Patients enrolled, three arms |
|---|---|---|
| 5 points | 1,565 | 5,526 |
| 10 points | 392 | 1,386 |
| **15 points** | **173** | **612** |
| 20 points | 96 | 339 |

| The pilot can show | The pilot cannot show |
|---|---|
| Whether doctors review within a minute | That Saathi raises completion |
| How many staff minutes each arm takes | That Saathi equals or beats B, if results are close |
| Whether outcomes can be known and how often "overdue" is wrong | Differences by language or age group |
| How many exceptions a clinic really gets | That it is safe at scale. No harm in 20 patients still fits a true rate of up to 14% |
| Common failures and wording problems | Long-term retention. 8 weeks is too short |

Report the difference with its interval. Do not report "significant" or "not significant".

**A proper test later:** B against C needs 408 patients to find 15 points. At 14 suitable patients per clinic per month, that is about 29 clinic-months, for example 10 clinics for 3 months.

## 5. Decision rules

Agree these with ForLife before the first patient. There are two sets, because the small pilot cannot answer the bigger question. With about 18 known outcomes per arm, the 95% margin on a difference between two arms is about 32 points either way. A gap of 5 or 15 points in the pilot means nothing by itself.

### After the pilot (about 64 patients)

It judges four things: safety, staff minutes, review time, and whether outcomes can be known. "Go on" means fund the larger test, not a national launch.

| Measure | Go on: all must hold | Revise: any one | Stop: any one |
|---|---|---|---|
| Safety | No serious event linked to Saathi. Every red flag acted on in 30 minutes, in clinic hours | One near miss, cause found and fixed | Any stop condition in section 6 not fixed in 5 working days |
| Can outcomes be known? All arms together | The check settles at least 80% | 60% to 79% | Under 60% |
| Staff minutes per known outcome | C no higher than B | Up to 25% higher | More than 25% higher after one fix |
| Doctor review | Median 60 seconds or less | 61 to 120 seconds | Over 120 seconds after one fix, or doctors switch it off in half the clinics |

Two more checks decide whether the larger test is worth paying for. They do not come from comparing arms.

| Check | Go on | Revise | Stop |
|---|---|---|---|
| Clinic retention | At least 75% of clinic-weeks retained | 50% to 74% | Under 50% |
| Money, on ForLife's real margin | Break-even uplift over B of 10 points or less | 11 to 20 points | Over 20 points, or unknown at day 90 |

- If rows disagree, the worst row decides.
- One or two people can move a row. Read the cases as well as the rates.
- Report completion and known outcomes by arm as counts, with the interval. Do not decide on them.

### After the larger test (408 patients, B against C)

This has about 173 known outcomes per arm. The margin on a difference is then about 10 points either way, so read each gap with its interval.

| Measure | Expand: all must hold | Revise: any one | Stop: any one |
|---|---|---|---|
| Known outcome, C against B | At least 80%, and at least 15 points above B | 60% to 79%, or 5 to 14 points above B | Under 60%, or less than 5 points above B |
| Completion, C less B | Point estimate +5 or more | 0 to +4 | Below 0, with no clear reason that can be fixed |

- **If B does as well as C here, ship B.** That is a good result.
- A gain of 5 points would still be inside the margin. Call it promising, not proven.

## 6. Safety

**Guardrails, always on**
- The doctor approves every plan before the patient sees it. The report explainer stays off.
- Medicine and symptom questions go to a person.
- Red flags show a fixed message to call 112 or 108, and an urgent item for the clinic. They must not depend on the clinic seeing the item.
- Caregiver access needs the patient's own yes and ends at once when withdrawn.
- A person can always be reached by phone. Hours are printed on the card.

**Stop enrolling the same day if**
1. A patient sees text the doctor did not approve.
2. A plan reaches the wrong person, or a revoked caregiver can still open it.
3. A red-flag phrase gets no urgent message.
4. A patient delays or changes treatment because of something Saathi said or left out.
5. A completed task was marked confirmed when it was not, for a result that needed action.

Resume only after a doctor and the product lead sign off the cause and the fix. Review incidents weekly with one named doctor.

## 7. Measuring staff minutes

1. Define six actions: enter note, review and approve, explain and hand over, call, arrange, record the outcome.
2. Shadow two half-day sessions per clinic, one early and one late. Stopwatch each action. Aim for 30 timings per action across the pilot.
3. Between visits, staff keep a tally sheet: one mark per action. No timing by staff.
4. Minutes per arm = tally count x median timed minutes. Check the calls against the phone log.
5. Count minutes **saved** only if an old step truly stopped. Watch for the paper register still being filled in.
6. Report clinic staff, doctor and ForLife minutes apart. Moving work from the clinic to ForLife is not a saving for ForLife.

Our base case assumes Saathi **adds** about 70 clinic staff minutes per clinic per month. If the pilot confirms that, say so.

## 8. Fairness checks

Look at known outcome, completion, understanding and time to resolve help for:
- **Language:** English, Hindi, Kannada. Kannada speech recognition makes about three times the errors of Hindi on the best system tested, in everyday phone speech (A12).
- **Assistance:** does it alone, needs a helper, lives alone.
- **Phone:** own smartphone, basic phone, family phone.
- **Senses:** says they have trouble seeing or hearing.

Groups will be tiny. List each unfinished case and read it. Do not publish percentages. Fix before expanding if any group has two or more failures with the same cause, or if people who need a helper wait over twice as long as others.

## 9. First 90 days for an intern starting January 2027

| Days | Do | Finish with |
|---|---|---|
| 1 to 10 | Read ForLife's own data on recommendations, completions and logins. Get real price, margin and payer. Sit in clinics | Corrected workbook. A one-page note on whether drift is low use or just low logins |
| 11 to 30 | Gate 0 in 2 to 3 clinics. Test the card with 5 to 8 older adults. Agree consent wording with counsel | Baseline, reasons, timings. **Decision 1: go, or use the paper list** |
| 31 to 37 | Set up arms, train callers, agree section 5, run a safety drill | Signed protocol |
| 38 to 65 | Enrol for 4 weeks. Weekly safety and fairness review. Fix wording, freeze the main flow | Weekly one-page note |
| 66 to 90 | Finish follow-up for most patients, collect outcomes, read cases, rerun the workbook | Draft findings at day 90. **Decision 2: go on to the larger test, revise, or stop and use the card and call** |

The last patients reach day 28 at about day 93. Day 90 findings are therefore a draft, and the final note follows a week later.

**Not in the first 90 days:** live voice calls, the report explainer in clinics, new languages, links to other clinic software.

**Dates to watch:** most DPDP duties are scheduled to start on 13 May 2027 (A18, law firm summary; confirm with counsel). A larger test would run into that date, so build consent, retention and breach steps now.

## 10. Open questions for ForLife

1. Who pays, how much, and what margin is left per delivered task?
2. What does ForLife call an active clinic?
3. How many patients 60+ does a clinic recommend in a normal month?
4. Who would make the calls in arm B and arm C?
5. Is there a doctor who can own safety review?

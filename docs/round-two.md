# Second round: cleaner and more useful

Baseline: `e8e26d5` (main on 31 December 2026). Branch: `round-two-improvements`. Asked by Kunal: "more improvement and clean ui and more functional".

No server, database, permission, clinical wording, emergency rule, task-state or priority-order change. Every new function uses endpoints that existed.

## Cleaner

| Where | Before | Now |
|---|---|---|
| Overview | Every follow-up in full, 4,882 px long on a phone in the demo | One per patient in full, the others named in one line: 3,207 px. Urgent, help and doctor items always stand open |
| Overview on a phone | Two filter lists always open | Behind "Filters" |
| Patient page | Four controls for each task | One main button, the rest under "More" |
| Patient page | All vaccines, finished tasks and reports in full | Three, then "Show all" |
| Notifications, Patients | Repeated full buttons and short IDs | Quieter links |
| Patient care plan | Steps of finished tasks in full | Folded |

## New functions

| Function | How it works | Limits |
|---|---|---|
| Find a patient | From any clinic page: the button in the top bar, or Ctrl K. Name, phone or ID | |
| Bottom bar on phones | Overview, Patients, Appointments, Menu | Not on pages where people write |
| Instant pages | The last list shows at once while the new one loads. Back from a patient, the Overview keeps its search and filters | In memory only, five minutes, one role and one clinic |
| Plan the next one | On a finished check: 3, 6 or 12 months or any date. Makes a draft | Nothing is preselected. Only the doctor can approve. Vaccines keep their own panel |
| Import a list | A CSV file, read in the browser. Every row is checked and shown before anyone is added | 100 patients per clinic. CSV only, not .xlsx. The same name and age counts as already here |
| Results over time | Tests that were measured more than once, side by side | Only reports the doctor released. Dates are the day the report was added. Numbers only, no advice |
| Add to my calendar | A patient saves a visit in their phone's calendar, with an alarm a day and two hours before | The entry says "Clinic visit" and nothing about health. It does not follow later changes |

## Checks on 31 December 2026

| Check | Result |
|---|---|
| Type checks and build | Pass |
| Server and unit tests | 460 of 460, 9 of them new |
| Offline tests | 4 of 4 |
| Browser tests | 123 of 123, 7 of them new. Three older tests were adjusted to the new layout: "Filters" is opened first, finished steps are unfolded first, and the Overview is recognised by "Follow-ups" |
| Picture tests | 11 of 11. Five pictures were approved again after the change |
| Width and accessibility sweep | 19 pages at 7 widths and 38 axe runs, no problems. Chromium only |

## Not checked

- A real phone, Safari and Firefox. Opening the calendar file on an iPhone needs a try.
- A screen reader.
- Native speakers for the new words: मेरे कैलेंडर में जोड़ें, ನನ್ನ ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ, and the two sentences beside them in `web/src/patient/PatientApp.tsx`.

## Going back

Redeploy the previous version in Vercel. There is no database change to undo.

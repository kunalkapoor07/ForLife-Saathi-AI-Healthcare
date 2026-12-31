# UI and UX transformation

Baseline: `a17c225` (main on 28 December 2026). Branch: `ui-ux-transformation`. The rules for new screens are in [design-system.md](design-system.md).

No database, permission, clinical wording, emergency rule, task-state or priority-order change. One server change: the progress list says "Doctor saw the report" only when a review was recorded. Before, a test confirmed without a report showed that step as done.

## Audit and what was fixed

| Priority | Finding | Fix |
|---|---|---|
| High | A patient could be told that the doctor saw a report that nobody had opened | Said only when it happened. Server test added |
| High | The patient home had two answers. "Not now" was hidden in the details | A third answer on the home card, only where the clinic can take it |
| High | A patient could not see what happens after "I have done this" | Progress steps, with who acts next |
| High | A doctor's include or remove choices were lost on leaving the page | Kept in memory until approval, sign-out or a change of clinic. Kept apart for each role, and dropped for a task that changed |
| High | Family sharing did not say what each choice allows before it was made | Two choices, each with a list of what the person can and cannot do |
| Medium | "Overdue" counted some tasks and the "Overdue" group held others | The number opens exactly the tasks it counts. The group is now "Late" |
| Medium | Clinic pages opened with two bars and a demo strip before the work | One 60 px bar. The demo controls are in the sidebar |
| Medium | Numbers on the overview were not links | Each number shows its items |
| Medium | A long plan did not say how far the review was | "x of y decided", "Next undecided", and a count of tasks that are already open |
| Medium | Analytics was a wall of cards | Six questions in order, counts beside every percentage, and a chart by week |
| Medium | The homepage described features and not the problem | It follows one line of a note until the clinic confirms it |
| Medium | The guided demo was slides to read | Five steps to play, with the product's own words |
| Medium | Times in Hindi and Kannada ended in "am" and "pm" | The part of the day, as people say it |
| Medium | Without a connection, a patient page did not say so | A line that says it is offline |
| Low | Several corner sizes, shadows and colours outside the tokens | One scale |
| Low | Loading was a line of text, and empty lists had no next step | Shared loading and empty parts |
| Low | The homepage photo waited for Hindi and Kannada fonts on a phone | The photo loads first, in a size that fits |

## Page by page

- **Homepage, About, sign-up**: problem first, one task followed to the end, real screens, limits stated. Sign-up is in three groups.
- **Guided demo**: doctor, patient, coordinator, confirm, result. About 90 seconds.
- **Patient home**: calendar leaf, one task, three answers, Listen, then four places and one quiet list.
- **Care plan, appointments, reminders, timeline, reports, Ask Saathi, settings**: one header, one kind of list, the same loading, empty and error states.
- **Family**: what the person can do, what stays private, until when the link works, and how to stop it.
- **Overview**: clickable numbers, one toolbar, one main button per patient, "No owner yet" where nobody has the task.
- **Plan review**: the note stays beside the tasks.
- **Patient page**: tasks, reports and sharing in rows. The history is in sentences.
- **Analytics and weekly review**: see above. The metric definitions did not change.
- **Appointments, patients, reminders, notifications, vaccines, settings**: the same headings, rows and states.

## Checks on 30 December 2026

| Check | Result |
|---|---|
| Type checks and build | Pass |
| Server tests, on a separate test database | 451 of 451 pass |
| Offline tests | 4 of 4 pass |
| Browser tests | All 116 pass, in two runs. The first run had 3 failures in one reminder test. The visit status is back in its place, and the test now looks for the new Hindi and Kannada times |
| Picture tests (new) | 11 of 11 pass. All 11 fail on the old design, as they should |
| Nothing sticks out sideways | 26 pages at 320, 375, 390, 430, 768, 1024 and 1440 px: no problem |
| axe, WCAG 2.2 A and AA rules | The same 26 pages at 390 and 1440 px: no problem. Sticky bars are laid flat while axe measures |

Lighthouse on a local server (performance, accessibility, best practices):

| Page | Phone before | Phone after | Desktop after |
|---|---|---|---|
| Homepage | 88, 100, 100 | 88, 100, 100 | 100, 100, 100 |
| Guided demo | 98, 100, 100 | 98, 100, 100 | 100, 100, 100 |
| Sign-up | 92, 100, 100 | 91, 100, 100 | 100, 100, 100 |
| Patient plan | 90, 100, 100 | 89, 100, 100 | 100, 100, 100 |
| Clinic overview | 100, 100, 100 | 100, 100, 100 | 100, 100, 100 |

**The goal of 90 on phones is missed by two points on the homepage and one on the patient plan.** This is Lighthouse's estimate. When the slow network is really applied, the homepage goes from 87 to 93 or 94 (the main picture shows after 2.9 seconds, not 3.7) and the patient plan stays at about 91.

A score such as 9.5 out of 10 for the design is an opinion, so none is given here.

## Not checked

- A real phone, Safari and Firefox. Only Chromium was available.
- A screen reader.
- Native speakers for the new words: "Not yet" (अभी नहीं, ಇನ್ನೂ ಇಲ್ಲ) and the three sign-up headings (आपके बारे में, आपका क्लिनिक, साइन इन की जानकारी, ನಿಮ್ಮ ಬಗ್ಗೆ, ನಿಮ್ಮ ಕ್ಲಿನಿಕ್, ಸೈನ್ ಇನ್ ವಿವರಗಳು).
- Older adults and clinic staff using it. This matters more than any score above.

## Known limits

- A draft opened again later does not list the parts of the note that were not turned into tasks.
- The account and phone forms in Settings are partly in English for Hindi and Kannada patients.
- The page for joining a clinic has no emergency line.
- The multi-clinic workspace kept most of its old layout.

## Picture tests

`web/e2e/visual.spec.ts` compares 11 screens with approved pictures. They read recorded answers of the demo clinic with a stopped clock, so dates do not move. The pictures are for Linux and Chromium. On another system the comparison is skipped. After a wanted change, run `npm run e2e -- visual --update-snapshots` and look at the new pictures before committing them. CI does not run them, because its fonts and Chrome version can differ.

## Going back

Redeploy the previous version in Vercel. There is no database change to undo.

## Checkpoint

Built, merged into one branch and tested. Next: pull request, preview check, Kunal's approval, merge, read-only check of the live site.

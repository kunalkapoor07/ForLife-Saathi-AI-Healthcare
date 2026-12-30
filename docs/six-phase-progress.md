# Six-phase redesign: progress

One phase at a time. Each phase is its own pull request, and the next one starts only when Kunal says so.

| Phase | State |
|---|---|
| 1. Reliable alerts and available actions | Live, see below |
| 2. Patient home and mobile design | Built and tested, see below |
| 3. Clinic dashboard and staff workflows | Not started |
| 4. Onboarding, family access and consent | Not started |
| 5. Clinical review, calls, reminders and analytics | Not started |
| 6. Regression testing and release readiness | Not started |

On 30 December 2026 Kunal asked for one full UI and UX transformation. It takes the place of the design work left in phases 3 to 6. See [ui-transformation.md](ui-transformation.md).

## Phase 2

Baseline: `e77b367` (main on 27 December 2026).

**Now**
- The patient dashboard starts with a small name and clinic line, then the next task with its two answers. Details and Listen follow.
- A visit on or before the task's day is a short reminder above the task. Otherwise the appointment card sits below it.
- The demo's way back to the clinic is in a "Demo" menu. "Share with family" is on the dashboard instead of inside Settings.
- With no task left to do, the panel lists what is with the clinic. After "I have done this", the message says the clinic will check.
- On a plan link and in the care plan, the two answers moved above the description and Listen.
- At 320 px with the largest text, the language button no longer spills into the text size buttons.
- Ask Saathi and the dashboard pick the next task in one place.

**Answer buttons at 390×844 with A+** (same fictional patient and task, one visit booked five days ahead; top and bottom in px)

| | "I have done this" before | after | "I need help" before | after |
|---|---|---|---|---|
| Dashboard, English | 775–839 | 535–599 | 856–920 | 616–680 |
| Dashboard, Hindi | 849–913 | 563–627 | 930–994 | 644–708 |
| Dashboard, Kannada | 928–1020 | 629–721 | 1037–1101 | 739–803 |
| Plan link, English | 795–859 | 587–651 | 871–935 | 663–727 |
| Plan link, Hindi | 897–961 | 678–742 | 973–1037 | 754–818 |
| Plan link, Kannada | 875–967 | 619–712 | 979–1043 | 724–788 |

At 320 px with A++ the answers need scrolling (dashboard: 857 to 1297 px), and nothing scrolls sideways.

**Checks.** Server tests 372 pass, type checks and build pass. All 103 browser tests passed, in one full run plus a second run of the two files that had four failures. The failures came from the tests themselves: one still counted eight dashboard links, and one inherited the largest text from an earlier test.

**Not checked:** a real phone, a screen reader and native speakers. The only new words are the "Demo" menu label in Hindi and Kannada.

No database, server, clinical wording or emergency rule changed. Rollback is a redeploy of the previous version.

## Quick fixes before phase 2

Six small fixes from a review of the whole app on 27 December 2026.

- A consultation note, report text, changed report words and a half-typed question are still there after a look at another page. They live in the tab's memory only, belong to one patient, and go when someone signs out or opens another clinic. Closing the tab asks staff first. The tick "I have checked" has to be given again.
- A visit stops being the "next appointment" when its booked time ends, whether or not its outcome is recorded.
- The Notifications button shows how many items its page lists, in red when one is urgent.
- An unknown address shows "This page does not exist", still with status 404. A missing file or API address gets no page.
- Patient page headings have one size, and the date on a follow-up no longer touches the text on phones.
- Every clinic page has its own title, without patient names, and starts at its heading for keyboards and screen readers.

The database is unchanged, and rollback is a redeploy of the previous version. Tests are in `web/e2e/quick-fixes.spec.ts` and `tests/visit-over.test.ts`. One older browser test booked a visit for 10:00 today, which is now over after 10:30, so it books tomorrow instead.

A Hindi and a Kannada sentence on the "does not exist" page are new. A native speaker should check them.

## Phase 1

Baseline: `0c84fa5` (main on 27 December 2026).

**Before.** Opening an urgent message stopped the second alert, even if the person closed it and did nothing. Naming an owner took effect without that person agreeing. With patient questions off, the Ask Saathi tile led to a dead end, and two screens showed "Call clinic" twice.

**Now**
- "I'll handle this" is the only thing, besides closing the message, that stops the second alert. Looking is kept in the history.
- The first person to press it gets the message. Anyone else sees who has it. To hand it over, that person asks a colleague and stays responsible until the colleague accepts.
- The Overview says when no browser can be rung, and links to the setting.
- With patient questions off, the tile becomes "Ask the clinic to call me". A view-only family member does not get it. An old link to Ask shows one way to reach the clinic.
- README, CONTRACT, OPERATIONS and the other docs match the app.

No clinical wording, emergency rule, clinic hours or waiting time changed.

**Database.** Three empty columns and one index on `urgent_alerts`. Release order, the effect on old open messages, and rollback are in [OPERATIONS.md](OPERATIONS.md#release-and-rollback-of-ill-handle-this).

**Checks**

| Check | Baseline | Phase 1 |
|---|---|---|
| Offline checks | 4 pass | 4 pass |
| Server tests | 359 pass | 371 pass |
| Browser tests | Not run on the unchanged code | 89: 87 passed in the first full run, the other 2 passed when run again |
| Rollback: the baseline build on a database already upgraded by this one | | Its alert and golden path browser tests pass (3) |
| Type checks, build, evaluation checksums | Pass | Pass |

- The new regression test failed on the old code first: nobody was rung after a view.
- First full browser run, two failures. `alerts.spec.ts`, "the browser alert has fixed words", found no notification within five seconds while four servers shared one machine. Run by itself afterwards it passed three times out of three. The cause is probably load, which is not proven. `reliability.spec.ts`, "what a signed-in patient sees", hit the limit of five clinic sign-ups an hour because of how the files were grouped. It passed on a fresh server.
- The new screens were looked at in 320, 390 and 1280 px, and the patient ones in English, Hindi and Kannada. Axe finds nothing on them.

**Remaining risks**
- Push was tested against a stand-in, not the real services of Google, Apple, Mozilla or Microsoft.
- The second person is rung at most once for each sign. If that push fails, only the screens show it.
- After the release, an old urgent message that was opened but never closed can ring the second person once.
- For messages that are not urgent, naming an owner still takes effect at once.
- No patient text was newly translated. One Hindi and one Kannada sentence was shortened, and existing wording is used in a new place. A native speaker should check both.

**Pull request 2** was compared and not used or merged. Its work on navigation and an agenda view may help in phase 3.

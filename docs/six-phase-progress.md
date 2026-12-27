# Six-phase redesign: progress

One phase at a time. Each phase is its own pull request, and the next one starts only when Kunal says so.

| Phase | State |
|---|---|
| 1. Reliable alerts and available actions | Built and tested, see below |
| 2. Patient home and mobile design | Not started |
| 3. Clinic dashboard and staff workflows | Not started |
| 4. Onboarding, family access and consent | Not started |
| 5. Clinical review, calls, reminders and analytics | Not started |
| 6. Regression testing and release readiness | Not started |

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

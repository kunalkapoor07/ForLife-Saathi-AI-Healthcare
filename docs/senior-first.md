# Senior-first polish

Baseline: `54238d1` (main on 31 December 2026). Branch: `senior-first-polish`. Asked by Kunal: a 12-part prompt for people aged 60+, doctors, coordinators and caregivers.

No server, database, permission, clinical wording, emergency rule, task-state or priority-order change. Everything was tested with invented data.

## Problems found and what changed

| Severity | Problem | Now |
|---|---|---|
| High | A double tap on "I have done this" could report care as done, without a choice | The second tap is ignored |
| High | In landscape and on a 320 px phone, the patient's task was below the first screen | Title and first answer are in the first screen in most cases. See Limits |
| High | The patient page used 728 px of any desktop | Two columns, 1200 px: the task on the left; visit, shortcuts, clinic and family on the right |
| High | The demo promised that the clinic would call | It says that this is a demo and nobody will call. Real clinics keep their words |
| High | Changing Hindi to Kannada mixed the languages, and stayed mixed if the request failed | The whole page changes together, with a way back if loading fails |
| High | After asking for help, the page could show the state of another task | It says "With the clinic now" |
| High | Opening the Patient step of the guided demo marked the doctor's step as done, and Result invented a history | Not started, Previewed, In progress, Completed. Only the real action completes a step, and Result lists only what was done |
| High | The homepage had two different compositions, below and above 1600 px | One at every desktop width |
| High | The product pictures were old | Taken again from this version. `scripts/screens.mjs` repeats it |
| High | At 1024 px the clinic name was cut and the role hidden | Both show |
| High | The plan review said "6 of 6 decided" before the doctor touched anything | "Included as drafted", and tasks without a date are named |
| High | Analytics blamed the internet for server faults, and did not say that a new period had not loaded | Separate messages, Try again, and the period still shown is named |
| High | "Start over" dropped the demo clinic without asking | "Leave demo" asks first |
| Medium | A lost reply could make a second patient or a second draft plan | The saved one is found and offered |
| Medium | Summary numbers could not be told apart from text | Five numbers that filter, or open today's visits, with an on and a reset state |
| Medium | Follow-up rows were not aligned | Patient, Task, Due date, Reason, Owner, Action. Stacked on small screens. Sort by priority, due date or name |
| Medium | Analytics was 3,579 px long at 1366 | 2,328 px. One place explains how things are counted |
| Medium | A long answer in Ask Saathi opened at its end | It opens at its beginning |
| Medium | Ask Saathi hid voice, and speech could not be corrected | One box, typing and speaking side by side, review before sending, Stop and Cancel. Answers say whether they come from the care plan or are general |
| Medium | The homepage and sign-in downloaded 258 KB of fonts | 58 KB |
| Medium | Windows high contrast hid the chosen item | Outlined |
| Medium | `/admin` looked unfinished | Clinics first, forms behind buttons, shared header |

## Checks

| Check | Result |
|---|---|
| Type checks and build | Pass. The repository has no lint script |
| Unit and server tests | 462 of 462 |
| Offline tests | 4 of 4 |
| Browser tests | 163 of 163, including the full loop from the doctor's note to Analytics with a language change |
| Picture tests | 11 of 11, all approved again because the design changed |
| Size matrix | 796 layouts: 27 screens, 17 window sizes, 125, 150 and 200% zoom, three languages and three text sizes. Problems before: 19. In the last full run: 2, one timeline row at 320 px with the largest text. That was fixed, and the 144 affected layouts then had none |
| Accessibility (axe, WCAG 2.2 AA) | No violations on the 124 checked layouts |
| Lighthouse, mobile | Homepage 95 (was 88 to 89), demo 97, sign-up 96 (was 91), patient plan 89 (was 88) |
| Lighthouse, desktop | 100 on all four |

Older tests were adjusted where the layout or a label changed on purpose. One was rewritten, because it expected the guided demo to complete steps by itself.

## Design ratings

The final reviewer had not built any of it. These are a judgement, not a measurement.

| Area | Before | After round one |
|---|---|---|
| Homepage | 6.5 | 8 |
| Guided demo | 5 | 7.5 |
| Clinic Overview | 6.5 | 7.5 |
| Clinic patient page, plan, appointments | 7 | 8 |
| Analytics | 6 | 6 |
| Patient home | 6 | 8 |
| Other patient pages | 6 | 7.5 |
| Ask Saathi | 6 | 7.5 |
| Sign in and sign up | 6.5 | 6.5 |
| Overall | 6 | 7.5 |

The reviewer expected about 8 after a second round, which has now been done, but nobody has rated it again. It is not 9.5. Getting closer needs real people, not more code: see below.

## Limits

- Not tested: a real phone, Safari, Firefox, a screen reader, a real microphone or voice, signed-in patient accounts on every page.
- The new Hindi and Kannada lines need a native speaker: `web/src/patient/demoWords.ts`, the `ask…`, `sentDone` and `reports` lines in `shared/i18n.ts`, the page words in `web/src/patient/` and the account page.
- With the largest text on a 320 px phone, the first answer can be partly below the first screen in English and Kannada.
- In landscape with the largest text, the first help choice is cut by about 10 px in Hindi and 49 px in Kannada.
- On a small phone, "Tap and speak" in Ask Saathi is below the first screen, because the safety notice comes first.
- "At this clinic" and "Somewhere else" still send with one tap, with Undo. Only a quick double tap is blocked.
- A demo is recognised by its address or its impossible phone number. A server flag would be safer.

## Decisions for a person

- For an unclear question, Ask Saathi shows the danger signs before the answer. The order may be clinical, so it was not changed.
- The Hindi question "यह क्यों ज़रूरी है?" (Why is this needed?) is read as "I feel fine". That is a server rule.
- Approving a new plan stops the patient's earlier link. The page now says so; the rule itself is unchanged.

## Going back

Redeploy the previous version in Vercel. There is no database change to undo.

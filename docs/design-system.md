# Design system

The look is fountain-pen ink on clinic paper, with the marigold of a wall calendar. The tear-off calendar leaf is the one strong shape. The tokens are in `web/src/styles.css`. Use a token, never a new colour value.

## Colour

| Token | Meaning | Contrast |
|---|---|---|
| `ink` | Text | 14.7 on `canvas` |
| `soft` | Second line of text | 7.9 on `canvas` |
| `pen` | The main action, links, the selected item | 10.5 with white |
| `marigold` | Needs help, or look here. Never decoration | 10.1 with `ink` |
| `leaf` | Done or confirmed | 7.6 with white |
| `rust` | Late | 7.1 on `rust-wash` |
| `alarm` | Emergencies only | 7.8 with white |
| `data-done`, `data-known`, `data-unknown`, `data-plain` | Chart marks | A written number always stands beside them |

Colour never carries a meaning alone. A word or an icon says the same thing.

## Type

One family, "Saathi": Anek Latin, Noto Sans Devanagari and Noto Sans Kannada, served by the app. The language buttons use two small fonts with only their own words, so an English page does not download the Hindi and Kannada fonts (`scripts/language-names-font.sh`). Clinic pages use 16 px. Patient pages use 20, 23 or 27 px (A, A+ and A++). Hindi and Kannada get taller lines. Spacing is in px, so it does not grow with the text.

## Wide windows

The homepage has one composition at every desktop width: words and a rounded photo inside the page column. From 1600 px the public pages use a wider column. From 2200 px `--scale` in `web/src/styles.css` makes every page larger in steps, so a large monitor, or a window zoomed out to 50%, is not mostly empty. Print is not scaled. `zoom` also multiplies `dvh` and `vw`: use `min-h-window` and `full-screen`, or divide by `--scale`. `web/e2e/wide-screens.spec.ts` checks this.

## Shape and depth

- Corners: 8 px for controls, 12 to 16 px for panels, 20 px for dialogs and patient cards.
- Two shadows: `shadow-raised` for something to act on, `shadow-float` for dialogs. A sheet at rest has none.
- Lists share one sheet with thin `hair` dividers, instead of one box per item. Do not put a card inside a card.

## Parts

| Part | Use |
|---|---|
| `.btn`, with `.btn-pen`, `.btn-done`, `.btn-help`, `.btn-urgent`, `.btn-plain` | 44 px high in the clinic. One filled button per region |
| `.btn-xl` | Patient size, at least 60 px high |
| `.segmented` | Two to four choices, one selected |
| `.banner[data-tone]` | A message above the content |
| `.tag` | A short state |
| `Leaf` (clinic), `DayLeaf` (patient) | A date. The same date is always in words beside it |
| `Empty` | Nothing here yet, and what to do next |
| `Loading` | Grey shapes while data loads, with words for screen readers |
| `ErrorNote`, `PatientError` | What failed, and a way to try again |
| `Sheet` | A dialog. On phones it rises from the bottom |

## Less on a screen

- One main button for each task, the same on the Overview and on the patient page. Everything else is under "More".
- The Overview shows one follow-up per patient in full. The others are named in one line. Urgent items, requests for help and items for the doctor are never folded, and a search or filter shows everything.
- Say what is there, not what is missing: no "No owner yet" on every row.
- On phones and tablets the clinic has a bar at the bottom. Pages where people write (plan, call, report) do not, because they need the space. Anything fixed to the bottom has to stand above `--bar`.
- A list that opens again shows what it had a moment ago and refreshes at once (`useLoad` with `keepAs`). Pages where someone writes or approves never do this.

## Words

Short, plain sentences in sentence case. A button says what it does. "Done" from a patient is never written as "confirmed". A patient page says who acts next.

## Motion

140 to 250 ms, only to explain a change. With reduced motion switched on, nothing moves.

## Pictures of the product

The homepage shows real screens. After a change to the clinic Overview or the patient home, take them again with `node scripts/screens.mjs <local address>`. The steps are at the top of that file.

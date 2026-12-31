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

One family, "Saathi": Anek Latin, Noto Sans Devanagari and Noto Sans Kannada, served by the app. Clinic pages use 16 px. Patient pages use 20, 23 or 27 px (A, A+ and A++). Hindi and Kannada get taller lines. Spacing is in px, so it does not grow with the text.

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

## Words

Short, plain sentences in sentence case. A button says what it does. "Done" from a patient is never written as "confirmed". A patient page says who acts next.

## Motion

140 to 250 ms, only to explain a change. With reduced motion switched on, nothing moves.

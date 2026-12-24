# Training sentences

`en.jsonl`, `hi.jsonl`, `hinglish.jsonl` and `kn.jsonl` hold one sentence per line: `{"intent", "text"}`.
`{t}` stands for a task name; `scripts/train.ts` fills it in from its own list.

All sentences were written for this project with an AI assistant. None come from a patient, a clinic or
another dataset, and no native speaker has checked the Hindi and Kannada. The first 1,107 lines were written before
anyone working on the engine opened `eval/` (tag `engine-freeze`). The later lines were added after reading the
v1 failures: new sentences for the kinds of question that failed, not copies of the test items.

Rebuild the model with `npm run train`. The same input always gives the same `weights.json`.

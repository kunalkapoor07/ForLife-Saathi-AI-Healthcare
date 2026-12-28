# AI

Design rule: **about a person's care, the model may choose and only approved words speak.** Software reads notes, reports and questions. What a patient reads about their own care comes from a doctor or from fixed text. There is one exception, off by default: a language model may write the answer to a general question, such as "what is a cell?". The screen says that AI wrote it.

## State of the demo

Everything below runs on rules and one small classifier. Support for OpenAI, Anthropic, Gemini and Groq is written and tested against a stand-in server. If a host sets one up, a demo may send it a whole question about an approved health topic, such as "walk me through blood pressure", so that it can pick which approved passage to show. With `LLM_GENERAL_ANSWERS=true` a demo also sends general questions that name no person. With `LLM_SYMPTOM_ANSWERS=true` it also sends messages about symptoms. Other typed questions and doctors' notes are not sent unless `LLM_FREE_TEXT=true`. Real clinic workspaces never use a model.

## The four parts

### 1. Drafting tasks from a note (`server/ai/extract.ts`, `noteCues.ts`, `due.ts`, `lexicon.ts`)

The note is split into sentences and clauses. In each clause the rules look for a test, vaccine or visit, a date, and what the doctor said about it.

- Refused, already done, "if needed" and past results do not become tasks. They are listed with the reason.
- Medicines, doses and diagnoses never become tasks.
- Every task keeps the exact words it came from, with their position in the note.
- "2/52", "3 monthly", "15 din baad" and "by 15 Jan" are understood. A month counts as 30 days. "After Diwali" leaves the date empty for the doctor.
- `confidence` is a fixed table of deductions. It is not a probability.

The doctor must accept or remove each task. Until then the patient sees nothing.

### 2. Explaining a report (`server/ai/report.ts`)

- A number is compared only with the range printed on that report. No range means "unknown".
- Named bands, such as "prediabetes", are not treated as a normal range.
- Damaged or impossible numbers are flagged and kept out of the patient's text.
- The draft uses fixed sentences. It says whether a number is inside, above or below the range, and not what that means.

This feature is off by default. A doctor reads, edits and releases each text.

### 3. Patient questions (`server/ai/intent.ts`, `redflags.ts`, `classifier.ts`, `answers.ts`)

In this order:

1. Emergency signs, by rules in English, Hindi, Hinglish and Kannada. The answer is fixed: 112 first, then 108. For self-harm: 14416 (Tele MANAS) or 112. Two rules here do not depend on describing a symptom:
   - A wrong dose: someone took too much, twice, the wrong medicine or another person's medicine. A question about a dose not yet taken goes to the clinic as before.
   - A dangerous reading (`server/ai/readings.ts`): sugar under 70 or over 400 mg/dL, oxygen at 92% or lower, or blood pressure of 180/120 or more together with feeling unwell. High pressure alone is told to rest five minutes and measure again, and the clinic gets it as urgent. The limits and their sources are in that file. No clinician has approved them yet.
2. Medicine and symptom words. These always go to the clinic.
3. A classifier picks one of 20 intents: multinomial logistic regression on words, shared concepts and character pieces. About 210 KB, trained on 1,235 sentences we wrote with an AI assistant. `npm run train` rebuilds the same file every time.
4. Not sure: the clinic gets the question, and the answer includes the 112 line.
5. After a symptom question, "not sure", or a medicine question that says a dose was taken, the screen asks "Is any of this happening right now?" with eight signs and "none of these". A sign gives the same reply and urgent item as rule 1. No AI takes part, and the emergency screen opens before the network answers. In the second blind set, 15 of the 17 missed emergencies reach this question. So do 16 of 80 calm messages.

General health questions about a topic with reviewed text are answered from that text (`knowledge.ts`, `education.ts`): what it is, causes, symptoms, normal values, what helps. `education.ts` answers only when it knows every word of the question, so one word such as "my" or "pregnancy" sends it to the clinic. A question that names a test the person does not have on the plan is never answered with another test.

Asking never changes a task. The answer may offer a button, and the person has to press it.

### 4. An outside language model, if one is set up (`server/ai/llm/`)

- It may pick a passage about an approved health topic. With `LLM_FREE_TEXT=true` it may also propose tasks and pick an intent. All are choices from a list.
- With `LLM_GENERAL_ANSWERS=true` it may write the answer to a general question that no reviewed text covers (`generalAnswer.ts`). This is the only place where a patient reads a model's words.
  - The emergency, medicine and symptom rules run first. An emergency or a medicine question is never sent.
  - Unless `LLM_FREE_TEXT` is on, a question is sent only if it has no "my" or "I have", no relative, no name of this patient, no email address and no long number. This is a word list, so a private detail can still slip through.
  - The model may instead say that the question is urgent, about self-harm, about a medicine, personal or for the clinic. Then the usual fixed reply appears, and nothing the model wrote.
  - An answer with a dose, a link, the wrong script or too much text is dropped. These checks do not show whether the facts are right.
  - It has been tested only against a stand-in. No clinician has judged real answers.
- A message about an everyday complaint ("I have leg pain", "I ate too much") gets reviewed home care text with its warning signs (`complaints.ts`), in demo and real workspaces. The clinic still gets the message and the warning-sign buttons still follow. No clinician has checked this wording.
- With `LLM_SYMPTOM_ANSWERS=true` a demo sends such a message to the model, without the patient's name, numbers or email, and shows its advice as written by AI. A reply that names a drug or a dose is dropped for the reviewed text. It is off by default because the words are personal health information. It has been tested only against a stand-in.
- With `LLM_SAFETY_CHECK=true` as well, it reads every question in which the rules saw no emergency, including those the rules can answer. It answers `emergency`, `self_harm` or `neither`. The first two give the same fixed reply and urgent item as a rule. It is not asked when the rules have already raised the alarm, so it cannot cancel one. If it fails or is slow, the rules' answer stands. This adds one call and its waiting time to each question.
- `npm run eval:safety -- <file.jsonl>` compares the rules, the model and both together. It has not been run with a real model. Both sets in this repository were read while the engine was being built, so a fair score needs a new one.
- The rules run every time. A proposal is dropped if the task type is unknown, the quote is not exactly in the note, or the rules read that phrase as refused, done, conditional or a medicine.
- The patient's name and phone-like numbers are masked first. Other names in the note are not.
- 8 seconds per try, one retry, a daily limit, then back to the rules.
- We store the size and cost of a call. We do not store or log the text.

Set `LLM_PROVIDER`, `LLM_API_KEY` and `LLM_MODEL` to use it. There is no default model. Leave `LLM_FREE_TEXT` off on any site the public can reach: people type private details, and masking misses most of them.

## How good is it?

All test sets are synthetic. An AI model wrote and labelled them. No clinician or native speaker has checked them. Details and every failure: [`eval/RESULTS.md`](../eval/RESULTS.md).

| | v1, held-out | v2, not held-out |
|---|---|---|
| Emergency signs caught | 56 of 68 | 68 of 68 |
| False alarms | 4 of 256 | 0 of 256 |
| Intent accuracy | 77.2% | 92.3% |
| Note tasks, F1 | 0.824 | 1.000 |
| Forbidden text turned into a task | 4 | 0 |
| Wrong lab numbers | 3 | 0 |

v2 was scored after its author had read the v1 failures, so it says little about real use. A second author then wrote a fresh set and scored it once: **63 of 80** emergency signs caught ([`eval/BLIND2.md`](../eval/BLIND2.md)). Because of that result, patient questions are off by default for a clinic. They are on in this demo only, marked as a trial. Every patient screen has an emergency button that uses no AI.

## Limits

- Reading rules have a time test: no text the API accepts may take longer than 200 ms (`tests/speed.test.ts`).
- Text recognition often reads "HbA1c" as "HbAlc". Such misread names count as HbA1c, never as haemoglobin, and the doctor is asked to check the value (`server/ai/report.ts`).
- The software misses emergencies that people describe in new ways. Self-harm and Kannada were weakest. Never rely on it.
- Hindi and Kannada wording needs a review by native-speaking clinicians.
- Notes were typed text. Handwriting, photos and real lab PDFs were not tested. Speech was not tested.
- Nobody has measured whether patients understand the texts better.

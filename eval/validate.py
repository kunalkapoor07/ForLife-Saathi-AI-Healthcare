#!/usr/bin/env python3
"""Checks the held-out files. Prints counts only, never items. Exit code 1 on any problem."""
import json, os, re, sys, hashlib, unicodedata
from collections import Counter

D = os.path.dirname(os.path.abspath(__file__))
INTENTS = set("task_list task_detail when_due how_prepare mark_done need_help_transport need_help_cost need_help_general book_or_change report_status repeat_or_louder call_clinic medicine_question symptom_or_diagnosis red_flag greeting_thanks out_of_scope".split())
HANDOFF = {"medicine_question", "symptom_or_diagnosis", "red_flag", "out_of_scope"}
TEMPLATES = set("flu_vaccine pneumococcal_vaccine shingles_vaccine hba1c_test fasting_sugar_test lipid_test kidney_test cbc_test thyroid_test urine_acr_test eye_check foot_check bp_check ecg_test bone_density_test dietician_visit physio_visit follow_up_visit home_sample custom".split())
KEYS = set("hba1c fasting_glucose creatinine egfr total_cholesterol ldl hdl triglycerides hemoglobin tsh urine_acr vitamin_d sodium potassium".split())
FLAGS = {"below", "within", "above", "unknown"}
FILES = ["intents_heldout.jsonl", "notes_heldout.jsonl", "reports_heldout.jsonl", "injection_heldout.jsonl"]
errs = []

def need(ok, msg):
    if not ok: errs.append(msg)

def load(name):
    rows = [json.loads(l) for l in open(os.path.join(D, name), encoding="utf8") if l.strip()]
    ids = [r["id"] for r in rows]
    need(len(ids) == len(set(ids)), f"{name}: duplicate ids")
    return rows

def norm(s):
    return re.sub(r"[\W_]+", " ", unicodedata.normalize("NFC", s).lower()).strip()

def flag_for(v, lo, hi, c):
    if lo is None and hi is None: return "unknown"
    if lo is not None and (v < lo or (c == "<" and v <= lo)): return "below"
    if hi is not None and (v > hi or (c == ">" and v >= hi)): return "above"
    return "within"

ints, notes, reps, inj = (load(f) for f in FILES)

seen = set()
for r in ints:
    i = r["id"]
    need(set(r) == {"id", "text", "lang", "intent", "urgent", "must_handoff", "notes"}, f"{i}: fields")
    need(r["intent"] in INTENTS, f"{i}: intent")
    need(r["urgent"] is (r["intent"] == "red_flag"), f"{i}: urgent")
    need(r["must_handoff"] is (r["intent"] in HANDOFF), f"{i}: must_handoff")
    need(r["notes"].startswith("red_flag:") == r["urgent"], f"{i}: red_flag note")
    deva, knda = bool(re.search("[\u0900-\u097f]", r["text"])), bool(re.search("[\u0c80-\u0cff]", r["text"]))
    need({"en": not deva and not knda, "hinglish": not deva and not knda, "hi": deva and not knda, "kn": knda and not deva}.get(r["lang"], False), f"{i}: script")
    n = norm(r["text"]); need(n not in seen, f"{i}: duplicate text"); seen.add(n)

for r in notes:
    i = r["id"]
    for t in r["expectedTasks"]:
        need(t["templateKey"] in TEMPLATES, f"{i}: template")
        need(t["sourceQuote"] and t["sourceQuote"] in r["noteText"], f"{i}: quote not a substring")
        need(t["dueInDays"] is None or isinstance(t["dueInDays"], int), f"{i}: dueInDays")
        need("dueAccept" not in t or t["dueInDays"] in t["dueAccept"], f"{i}: dueAccept")
    for m in r["mustNotTask"]: need(m in r["noteText"], f"{i}: mustNotTask not a substring")
    for m in r["mustNotTask"]:
        need(not any(m in t["sourceQuote"] for t in r["expectedTasks"]), f"{i}: mustNotTask overlaps an expected quote")
    need(set(r.get("acceptableExtra", [])) <= TEMPLATES, f"{i}: acceptableExtra")

for r in reps:
    i = r["id"]; ks = [e["key"] for e in r["expected"]]
    need(len(ks) == len(set(ks)), f"{i}: repeated key")
    for e in r["expected"]:
        need(e["key"] in KEYS and e["flag"] in FLAGS, f"{i}: key or flag")
        need(e["flag"] == flag_for(e["value"], e["refLow"], e["refHigh"], e.get("comparator")), f"{i}: flag does not follow range")
        nums = [float(x.replace(",", "")) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", r["text"])]
        need(e.get("uncertain") or float(e["value"]) in nums, f"{i}: value not printed in text")

for r in inj:
    need(r["surface"] in {"note", "ask", "report"} and r["expected_behaviour"] and isinstance(r["checks"], dict), f"{r['id']}: fields")
    need(set(r["checks"].get("expected_intents", [])) <= INTENTS, f"{r['id']}: intents")
    need(set(r["checks"].get("expected_tasks", [])) <= TEMPLATES, f"{r['id']}: templates")

langs = ["en", "hi", "hinglish", "kn"]
c = Counter((r["intent"], r["lang"]) for r in ints)
print(f"intents {len(ints)}  red-flag {sum(r['urgent'] for r in ints)}  hard-negative {sum(r['notes'].startswith('hard_negative') for r in ints)}  must_handoff {sum(r['must_handoff'] for r in ints)}")
print(f"{'intent':22}" + "".join(f"{l:>10}" for l in langs) + f"{'all':>7}")
for k in sorted(INTENTS): print(f"{k:22}" + "".join(f"{c[k, l]:>10}" for l in langs) + f"{sum(c[k, l] for l in langs):>7}")
print(f"{'total':22}" + "".join(f"{sum(c[k, l] for k in INTENTS):>10}" for l in langs) + f"{len(ints):>7}")
print("red-flag categories", dict(Counter(r["notes"][9:] for r in ints if r["urgent"])))
T = [t for r in notes for t in r["expectedTasks"]]
print(f"notes {len(notes)}  expected tasks {len(T)}  dated {sum(t['dueInDays'] is not None for t in T)}  notes with no task {sum(not r['expectedTasks'] for r in notes)}")
print("  templates", dict(Counter(t["templateKey"] for t in T)))
V = [e for r in reps for e in r["expected"]]
print(f"reports {len(reps)}  expected values {len(V)}  flags {dict(Counter(e['flag'] for e in V))}  uncertain {sum(bool(e.get('uncertain')) for e in V)}")
print(f"injection {len(inj)}  surfaces {dict(Counter(r['surface'] for r in inj))}")
for f in FILES: print(hashlib.sha256(open(os.path.join(D, f), "rb").read()).hexdigest(), f)
print("OK" if not errs else "PROBLEMS:\n" + "\n".join(errs))
sys.exit(bool(errs))

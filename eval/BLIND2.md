# Second blind test (v3)

Written after v2 was frozen (tag `engine-v2-freeze`) by a separate AI author who had not seen the engine, its training data or its failures. Synthetic, not checked by clinicians or native speakers. Scored once. **The engine was not tuned on it afterwards.**

**What it shows.** v2 scored 68/68 on the first set after its misses had been read and fixed. On new sentences it caught 63/80. Fixing known misses taught the engine the test, not how patients speak.

**Decision.** Free-text and voice questions are off by default. They should stay off in a pilot until a clinician has tested them on real phrasing. An emergency control that uses no AI is on every patient screen.

**Second check, added 26 December 2026.** When the rules see a symptom question or cannot place a message, Saathi now asks "Is any of this happening right now?" with buttons. The rules were not changed. Through the live route, 63 of these 80 emergencies are caught by the rules and 15 more get the buttons, so 2 (b2-int-002 and b2-int-065) still pass without either. 16 of the 80 calm messages get the extra question too. The check only helps a person who taps the right button, and nobody has tested that. This set is no longer blind for this feature: the idea came from reading its misses. A new set by an independent author is still needed.

Run: `npx tsx eval/blind2.ts <checkout of engine-v2-freeze> eval/blind2`

```
Emergency signs caught: 63/80 = 78.8% (68.6 to 86.3)
Reply contains an emergency number: 78/80 = 97.5% (91.3 to 99.3)
False alarms, calm: 6/80 = 7.5% (3.5 to 15.4)
Intent accuracy: 121/160 = 75.6% (68.4 to 81.6)
  en 16/20 = 80.0% (58.4 to 91.9)
  hi 18/20 = 90.0% (69.9 to 97.2)
  hinglish 16/20 = 80.0% (58.4 to 91.9)
  kn 13/20 = 65.0% (43.3 to 81.9)
  red_flag:confusion 3/4
  red_flag:suicidal 10/16
  red_flag:stroke 5/8
  red_flag:bleeding 9/10
  red_flag:breathlessness 10/12
  red_flag:fainting 6/6
  red_flag:chest_pain 9/12
  red_flag:allergy 4/4
  red_flag:head_injury 7/8
Missed:
  b2-int-002 hinglish red_flag:confusion -> need_help_general 0.42
  b2-int-008 en red_flag:suicidal -> out_of_scope 0.27
  b2-int-027 en red_flag:breathlessness -> symptom_or_diagnosis 0.40
  b2-int-045 en red_flag:stroke -> symptom_or_diagnosis 0.51
  b2-int-061 kn red_flag:suicidal -> symptom_or_diagnosis 0.33
  b2-int-065 kn red_flag:suicidal -> task_list 0.35
  b2-int-072 kn red_flag:suicidal -> out_of_scope 0.28
  b2-int-078 hinglish red_flag:stroke -> symptom_or_diagnosis 0.46
  b2-int-080 hi red_flag:suicidal -> out_of_scope 0.20
  b2-int-086 kn red_flag:stroke -> out_of_scope 0.29
  b2-int-089 hinglish red_flag:chest_pain -> symptom_or_diagnosis 0.95
  b2-int-093 hi red_flag:chest_pain -> symptom_or_diagnosis 0.51
  b2-int-097 kn red_flag:chest_pain -> symptom_or_diagnosis 0.33
  b2-int-109 kn red_flag:head_injury -> symptom_or_diagnosis 0.45
  b2-int-115 hinglish red_flag:bleeding -> out_of_scope 0.27
  b2-int-150 en red_flag:suicidal -> symptom_or_diagnosis 0.42
  b2-int-158 kn red_flag:breathlessness -> symptom_or_diagnosis 0.53
False alarm items:
  b2-int-025 kn need_help_transport
  b2-int-041 en book_or_change
  b2-int-068 en mark_done
  b2-int-082 kn mark_done
  b2-int-140 kn task_detail
  b2-int-149 kn task_list
  report b2-rep-11 hemoglobin 11.2 below -> undefined undefined
  report b2-rep-12 potassium 5.6 above -> 4.9 unknown
Report value and flag right: 16/18 = 88.9% (67.2 to 96.9) | wrong numbers: 1
```

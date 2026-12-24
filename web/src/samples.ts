import type { ReportKind } from '../../shared/types.ts';

/** Invented consult notes and reports. No real person or laboratory. */
export const SAMPLE_NOTES: Array<{ id: string; label: string; text: string }> = [
  {
    id: 'diabetes',
    label: 'Diabetes review, 68 years',
    text: 'Seen for routine review. Known type 2 diabetes, feels well. Continue Metformin 500 mg twice daily after food. Repeat HbA1c after 3 months. Eye check within 1 month. Flu vaccine this month. Avoid sugary drinks and walk daily. Review after 3 months with reports.',
  },
  {
    id: 'mixed',
    label: 'Hindi and English mixed, 72 years',
    text: 'BP 148/86 today. Telmisartan 40 mg same dose. KFT and urine ACR in 2 weeks. BP check 10 din baad clinic mein. Consider ECG if any discomfort. Pneumonia vaccine next month. No need for repeat lipid profile now. Review 1 month.',
  },
  {
    id: 'falls',
    label: 'Knee pain and balance, 76 years',
    text: 'Knee pain for 6 months, unsteady on stairs. Physiotherapy visit within 10 days. DEXA scan for bone density in 1 month. CBC next week. Paracetamol 650 mg SOS. Daughter to accompany for visits. Follow up in 6 weeks.',
  },
];

export const SAMPLE_REPORTS: Array<{ id: string; kind: ReportKind; label: string; text: string }> = [
  {
    id: 'hba1c',
    kind: 'hba1c',
    label: 'HbA1c',
    text: 'SAMPLE DIAGNOSTICS (synthetic)\nTest                      Result   Unit    Biological Ref. Interval\nHbA1c (HPLC)              7.4      %       4.0 - 5.6\nEstimated Avg Glucose     166      mg/dL   70 - 126',
  },
  {
    id: 'kidney',
    kind: 'kidney',
    label: 'Kidney function',
    text: 'SAMPLE DIAGNOSTICS (synthetic)\nTest                      Result   Unit      Biological Ref. Interval\nSerum Creatinine          1.1      mg/dL     0.7 - 1.3\nBlood Urea                46       mg/dL     17 - 43\nSodium                    139      mmol/L    136 - 145\nPotassium                 4.4      mmol/L    3.5 - 5.1',
  },
  {
    id: 'cbc',
    kind: 'cbc',
    label: 'Blood count (one range missing)',
    text: 'SAMPLE DIAGNOSTICS (synthetic)\nTest                      Result   Unit      Biological Ref. Interval\nHaemoglobin               11.2     g/dL      12.0 - 15.0\nTotal WBC Count           7400     /uL       4000 - 11000\nPlatelet Count            2.6      lakh/uL',
  },
];

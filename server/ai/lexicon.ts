import type { TaskKind, TemplateKey } from '../../shared/types.ts';

/**
 * Words doctors in Indian clinics use, mapped to task templates.
 * Notes are mostly English shorthand, often mixed with Hindi in Latin script.
 */

/** A pattern that must stand as whole words, in any script. */
export const words = (source: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${source})(?![\\p{L}\\p{M}\\p{N}])`, 'giu');

export interface Entry {
  key: TemplateKey;
  pattern: RegExp;
  /** Counts only when the note has a vaccine word ("flu" alone may be an illness). */
  needsVaccineWord?: true;
  /** For key 'custom' only. */
  kind?: TaskKind;
}

export const VACCINE_WORD = words(
  'vaccin\\w*|vacc?|vax|immuni[sz]ation|shots?|jabs?|boosters?|t(?:ee|i|ii)ka\\w*|टीका|टीके|ಲಸಿಕೆ[\\p{L}\\p{M}]*',
);

/** Order matters: the first entry to claim a stretch of text wins. */
export const ENTRIES: readonly Entry[] = [
  // Vaccines
  { key: 'flu_vaccine', pattern: words('(?:quadrivalent\\s+|trivalent\\s+|annual\\s+|yearly\\s+|seasonal\\s+|inj\\.?\\s+)*(?:flu|infl(?:uenza)?\\.?)\\s*(?:vaccin\\w*|vacc?|vax|shots?|jabs?|t(?:ee|i|ii)ka|immuni[sz]ation)') },
  { key: 'flu_vaccine', pattern: words('(?:inj\\.?\\s+)?(?:fluarix|influvac|vaxigrip|fluquadri|vaxiflu|fluad|flucelvax)(?:\\s*[- ]?tetra)?') },
  { key: 'flu_vaccine', pattern: words('फ्लू\\s*(?:का\\s*)?(?:टीका|वैक्सीन)|ಫ್ಲೂ\\s*ಲಸಿಕೆ[\\p{L}\\p{M}]*|flu\\s+ka\\s+(?:t(?:ee|i|ii)ka|injection)') },
  { key: 'flu_vaccine', pattern: words('(?:flu|influenza)(?![- ]?(?:like|symptoms?|illness))'), needsVaccineWord: true },
  { key: 'pneumococcal_vaccine', pattern: words('(?:inj\\.?\\s+)?(?:pneumococcal|pneumonia|pneumo)\\s*(?:conjugate\\s+|polysaccharide\\s+)?(?:vaccin\\w*|vacc?|vax|shots?|jabs?|t(?:ee|i|ii)ka)(?:\\s*\\(?(?:pcv|ppsv)[- ]?\\d*\\)?)?') },
  { key: 'pneumococcal_vaccine', pattern: words('(?:inj\\.?\\s+)?(?:pcv[- ]?(?:7|10|13|15|20|21)?|ppsv[- ]?(?:23)?|ppv[- ]?23|prevn?enar(?:[- ]?\\d+)?|pneumovax(?:[- ]?23)?|vaxneuvance)(?:\\s+(?:vaccin\\w*|vacc?|shot|dose))?') },
  { key: 'pneumococcal_vaccine', pattern: words('निमोनिया\\s*(?:का\\s*)?(?:टीका|वैक्सीन)|ನ್ಯುಮೋನಿಯಾ\\s*ಲಸಿಕೆ[\\p{L}\\p{M}]*|nimonia\\s+ka\\s+t(?:ee|i|ii)ka') },
  { key: 'pneumococcal_vaccine', pattern: words('pneumococcal(?!\\s+(?:pneumonia|infection|disease))') },
  { key: 'pneumococcal_vaccine', pattern: words('pneumo|pneumonia(?=\\s*(?:,|&|\\+|/|and)\\s*[\\w ]{0,20}vacc)'), needsVaccineWord: true },
  { key: 'shingles_vaccine', pattern: words('(?:inj\\.?\\s+)?(?:shingrix|zostavax)(?:\\s+(?:vaccin\\w*|dose))?') },
  { key: 'shingles_vaccine', pattern: words('(?:shingles|(?:herpes\\s+)?zoster|rzv)\\s*(?:vaccin\\w*|vacc?|vax|shots?|jabs?|t(?:ee|i|ii)ka)') },
  { key: 'shingles_vaccine', pattern: words('shingles|herpes\\s+zoster|zoster'), needsVaccineWord: true },
  { key: 'custom', kind: 'vaccine', pattern: words('(?:tdap|td|tetanus|typhoid|covid(?:-19)?|hep(?:atitis)?[- ]?[ab]|hpv|rsv|mmr)\\s*(?:vaccin\\w*|vacc?|shots?|boosters?|dose)') },

  // Tests
  { key: 'home_sample', pattern: words('(?:home|ghar\\s+(?:se|par|pe))\\s*(?:blood\\s+|visit\\s+)?(?:for\\s+)?(?:sample|collection|blood\\s+collection)(?:\\s+collection)?|samples?\\s+(?:collection\\s+)?(?:at|from)\\s+home|(?:blood\\s+)?collection\\s+(?:at|from)\\s+home') },
  { key: 'urine_acr_test', pattern: words('(?:spot\\s+)?(?:urine|urinary)\\s*(?:for\\s+)?(?:acr|(?:micro)?albumin(?:[\\s/:-]*creatinine)?(?:\\s*ratio)?|protein(?:[\\s/:-]*creatinine\\s*ratio)?)|u-?acr|acr|(?:micro)?albumin(?:uria)?(?:[\\s/:-]*creatinine\\s*ratio)?|a[:/]c\\s*ratio|peshab\\s+(?:ki|mein)\\s+protein\\s*(?:ki\\s+jaa?nch)?') },
  { key: 'hba1c_test', pattern: words('(?:hb\\s*a1\\s*c|hba1|a1c|glycated\\s+h(?:a)?emoglobin|glycosylated\\s+h(?:a)?emoglobin|(?:3|three|teen)[- ]?(?:months?|mahine\\s+(?:ki|wali))\\s+(?:average\\s+)?sugar|एचबीए1सी)(?:\\s*(?:test|level|report))?') },
  { key: 'fasting_sugar_test', pattern: words('(?:fbs|ppbs|rbs|fbg|fpg|ppg|smbg|bsl|f\\s*/\\s*pp|fbs\\s*/\\s*ppbs)(?:\\s*(?:&|/|and|\\+)\\s*(?:ppbs|pp|pplbs))?') },
  { key: 'fasting_sugar_test', pattern: words('(?:fasting|blood|random|post[- ]?prandial|pp|home)\\s*(?:(?:&|/|and|\\+)\\s*(?:pp|post[- ]?prandial)\\s*)?(?:blood\\s+)?(?:sugars?|glucose)(?:\\s*(?:fasting|f)?\\s*(?:(?:&|/|and|\\+)\\s*pp)?)?(?:\\s*(?:test\\w*|levels?|monitoring|check|charting|chart|log|profile))?') },
  { key: 'fasting_sugar_test', pattern: words('(?:sugars?|sugr|glucose)\\s*(?:fasting|test\\w*|levels?|monitoring|check|charting|chart|profile|ki\\s+jaa?nch|jaa?nch)|(?:check|monitor|test|recheck|repeat)\\s+sugars?|शुगर(?:\\s*(?:की)?\\s*(?:जाँच|जांच|टेस्ट))|ಶುಗರ್\\s*(?:ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್)[\\p{L}\\p{M}]*') },
  { key: 'lipid_test', pattern: words('(?:fasting\\s+)?(?:lipids?|flp|cholesterol|ldl(?:-c)?)(?:\\s*(?:prof(?:ile)?|panel|test|level))?|कोलेस्ट्रॉल(?:\\s*(?:की)?\\s*(?:जाँच|जांच))?|ಕೊಲೆಸ್ಟ್ರಾಲ್(?:\\s*ಪರೀಕ್ಷೆ)?') },
  { key: 'kidney_test', pattern: words('(?:kft|rft|e-?gfr|(?:kidney|renal)\\s+(?:function|profile|panel|test)(?:\\s+tests?)?|(?:s\\.?|serum|sr\\.?)?\\s*creat(?:inine)?|bun|blood\\s+urea|urea)(?:\\s*(?:test|level))?|kidney\\s+ki\\s+jaa?nch|किडनी\\s*(?:की)?\\s*(?:जाँच|जांच)|ಕಿಡ್ನಿ\\s*ಪರೀಕ್ಷೆ') },
  { key: 'cbc_test', pattern: words('(?:cbc|h(?:a)?emogram|complete\\s+blood\\s+(?:count|picture)|full\\s+blood\\s+count|fbc|cbp|(?:hb|h(?:a)?emoglobin))(?:\\s*(?:with\\s+esr|test|level))?|khoon\\s+ki\\s+(?:poori\\s+)?jaa?nch') },
  { key: 'thyroid_test', pattern: words('(?:tsh|tft|f?t3|f?t4|thyroid\\s+(?:function|profile|panel|tests?|check|screen\\w*)(?:\\s+tests?)?)(?:\\s*(?:test|level))?|थायरॉ?[इि]ड\\s*(?:की)?\\s*(?:जाँच|जांच|टेस्ट)|ಥೈರಾಯ್ಡ್\\s*(?:ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್)') },
  { key: 'ecg_test', pattern: words('(?:12[- ]lead\\s+)?(?:ecg|ekg)|electrocardiogram|ईसीजी|ಇಸಿಜಿ') },
  { key: 'bone_density_test', pattern: words('(?:dexa|dxa|bmd|bone\\s+(?:mineral\\s+)?density|bone\\s+densitometry)(?:\\s*(?:scan|test))?') },

  // Checks and visits
  // "eye and foot check": one check word for two checks.
  { key: 'eye_check', pattern: words('eyes?(?=\\s*(?:,|&|\\+|/|and)\\s*(?:foot|feet)\\s+(?:check|exam|screening))') },
  { key: 'foot_check', pattern: words('(?:foot|feet)(?=\\s*(?:,|&|\\+|/|and)\\s*eyes?\\s+(?:check|exam|screening))') },
  { key: 'eye_check', pattern: words('(?:dilated\\s+)?(?:fundus|fundoscopy|retinal?|retinopathy|eyes?|vision|ophthal\\w*|opthal\\w*)\\s*(?:che?c?k\\w*(?:[- ]?up)?|e?xam\\w*|screening|evaluation|test\\w*|review|consult\\w*|referral|ref|opinion|visit|specialist|doctor|photo\\w*)|fundus|fundoscopy|ophthal\\w*|opthal\\w*|(?:aankh|ankh|aankhon)\\s+(?:ki\\s+)?(?:jaa?nch|check)|आँखों?\\s*की\\s*(?:जाँच|जांच)|ಕಣ್ಣಿನ\\s*ಪರೀಕ್ಷೆ[\\p{L}\\p{M}]*') },
  { key: 'foot_check', pattern: words('(?:diabetic\\s+)?(?:foot|feet)\\s*(?:che?c?k\\w*(?:[- ]?up)?|e?xam\\w*|screening|evaluation|assessment|review|care\\s+visit|clinic)|monofilament(?:\\s+test)?|podiat\\w*|pair(?:on)?\\s+ki\\s+jaa?nch|पैरों\\s*की\\s*(?:जाँच|जांच)|ಪಾದ[\\p{L}\\p{M}]*\\s*ಪರೀಕ್ಷೆ') },
  { key: 'bp_check', pattern: words('(?:re-?)?(?:check|monitor|measure|record|repeat|chart|log|watch|review)\\s+(?:his\\s+|her\\s+|the\\s+|home\\s+)?(?:bp|b\\.p\\.?|blood\\s+pressure)|(?:home\\s+)?(?:bp|b\\.p\\.?|blood\\s+pressure)\\s*(?:re-?)?(?:check\\w*|monitoring|chart\\w*|log|record\\w*|readings?|measurement|review|naapna|napna|ki\\s+jaa?nch|jaa?nch)|बीपी\\s*(?:की)?\\s*(?:जाँच|जांच|चेक)|ಬಿಪಿ\\s*(?:ಪರೀಕ್ಷೆ|ಚೆಕ್)') },
  { key: 'dietician_visit', pattern: words('(?:dieti[ct]ians?|nutritionist)(?:\\s*(?:visit|consult\\w*|referral|review|appointment|opinion|f\\s?/\\s?u|follow[- ]?up))?|(?:diet(?:ary)?|nutrition)\\s*(?:consult\\w*|counsel\\w*|referral|review)|डा[यइ]टी?शि?यन|ಆಹಾರ\\s*ತಜ್ಞ[\\p{L}\\p{M}]*') },
  { key: 'physio_visit', pattern: words('physio(?:therap(?:y|ist))?(?:\\s*(?:visit|consult\\w*|referral|review|sessions?|appointment|f\\s?/\\s?u|follow[- ]?up))?|physical\\s+therapy|फिज़?ियो[\\p{L}\\p{M}]*|ಫಿಸಿಯೋ[\\p{L}\\p{M}]*') },

  // Ordered, but no template: keep the doctor's own words as a custom task.
  { key: 'custom', kind: 'test', pattern: words('(?:usg|ultrasound|sonography)(?:\\s+(?:of\\s+)?(?:the\\s+)?(?:whole\\s+)?(?:abdomen|abd|kub|pelvis|neck|thyroid|breast)(?:\\s*(?:&|and|\\+|/)\\s*pelvis)?)?') },
  { key: 'custom', kind: 'test', pattern: words('(?:chest\\s+x-?\\s?ray|cxr|x-?\\s?rays?(?:\\s+(?:of\\s+)?(?:both\\s+|b/l\\s+|left\\s+|right\\s+|lt\\s+|rt\\s+)?(?:chest|knees?|ls\\s+spine|spine|hips?|shoulder|foot|hand))?)') },
  { key: 'custom', kind: 'test', pattern: words('(?:2d\\s*[- ]?)?echo(?:cardiogra\\w+)?|tmt|stress\\s+test|holter(?:\\s+monitoring)?|mammogra\\w+|colonoscopy|endoscopy|spirometry|pft|ct\\s+scan(?:\\s+\\w+)?|mri(?:\\s+(?:brain|spine|knee|ls\\s+spine))?|pap\\s+smear|psa|audiometry|hearing\\s+(?:test|check)|carotid\\s+doppler|(?:venous\\s+)?doppler') },
  { key: 'custom', kind: 'test', pattern: words('(?:lft|sgpt|sgot|alt|ast|liver\\s+function(?:\\s+tests?)?|(?:s\\.?\\s*|serum\\s+)?(?:electrolytes|uric\\s+acid|ferritin)|(?:s\\.\\s*|serum\\s+)(?:calcium|sodium|potassium)|(?<!(?:tabs?|caps?|inj|syp|sachets?)\\.?\\s)vit(?:amin)?\\.?\\s*(?:d3?|b\\s?12)(?:\\s+levels?|(?!\\s*(?:\\d|od|bd|weekly|daily|monthly|once|sachets?|tabs?|caps?|inj\\w*|supplement\\w*|deficien\\w*|x)))|urine\\s+(?:routine|r/?[em]|culture)(?:\\s*(?:/|&|and)?\\s*(?:microscopy|m))?|inr|pt[/-]inr|esr|crp|stool\\s+(?:test|occult\\s+blood|routine))') },
  { key: 'custom', kind: 'visit', pattern: words('(?:cardio(?:logy|logist)?|neuro(?:logy|logist)?|ortho(?:paedics?|pedics?|paedician)?|ent|dermat\\w*|uro(?:logy|logist)|nephro(?:logy|logist)|gastro\\w*|pulmono\\w*|gyna?ec\\w*|psychiat\\w*|dent(?:al|ist))\\s*(?:consult\\w*|opinion|referral|ref|review|check\\w*(?:[- ]?up)?|visit|evaluation|appointment)') },
  { key: 'custom', kind: 'visit', pattern: words('(?:refer(?:red)?|ref\\.?|referral)\\s+(?:to\\s+)?(?:an?\\s+|the\\s+)?(?:cardio\\w*|neuro\\w*|ortho\\w*|ent|dermat\\w*|uro\\w*|nephro\\w*|gastro\\w*|pulmono\\w*|gyna?ec\\w*|psychiat\\w*|dent\\w*)') },
];

/**
 * The follow-up visit. "Review" is also a verb ("review reports"), so the
 * extractor drops this match when a test or paper follows directly.
 */
export const FOLLOW_UP = words(
  '(?:f\\s?/\\s?u(?:p)?|fu|fol+ow(?:ed)?[- ]?up|r\\s?/\\s?v|rv|rev|rtc|review|revisit|meet(?=\\s+(?:me|again|in|after|on|next))|recheck\\s+(?:visit|with me)|see\\s+(?:me|him|her|again|pt|patient|back)(?:\\s+again)?|come\\s+(?:back|again)|call\\s+back|tca|next\\s+visit|return\\s+visit|opd\\s+visit|dobara\\s+(?:aana|aaye\\w*|dikha\\w*|aayein)|(?:wapas|phir\\s+se|phir)\\s+(?:aana|aaye\\w*|dikha\\w*)|dikhana|milna|दोबारा\\s*(?:आना|आएँ|दिखाना|दिखाएँ)|फिर\\s*(?:आना|दिखाना)|ಮರುಭೇಟಿ|ಮತ್ತೆ\\s*(?:ಬನ್ನಿ|ಭೇಟಿ))(?:\\s+(?:visit|opd|appointment|consult\\w*))?',
);

/**
 * Words that only point at a check. They become a task when the note gives a
 * date for them ("BP after 1 week") or asks to repeat them ("BP 160/90,
 * recheck in 3 days"). On their own they are findings.
 */
export const WEAK_ENTRIES: readonly Entry[] = [
  { key: 'bp_check', pattern: words('bp|b\\.p\\.?|blood\\s+pressure|बीपी|ಬಿಪಿ') },
  { key: 'fasting_sugar_test', pattern: words('sugars?|glucose|शुगर|ಶುಗರ್') },
];

/** Medicines and dose language. Anything matching is left to the prescription. */
export const MEDICINE = words(
  [
    // How medicines are written
    '(?:tabs?|caps?|syp|syr|syrup|inj|injection|oint|drops?|inhaler|nebuli[sz]\\w*|sachets?)\\.?\\s+(?=[a-z])[a-z][\\w-]+',
    '\\d+(?:\\.\\d+)?\\s*(?:mg|mcg|µg|ug|g|ml|iu|units?|u)(?:\\s*/\\s*(?:day|dose|hr))?',
    '(?:od|bd|bid|tds|tid|qid|qds|hs|bbf|abf|1-0-1|1-0-0|0-0-1|1-1-1|0-1-0|½-0-½)',
    '(?:doses?|dosage|medicines?|medications?|meds|dawai|dawa|dawaiyan|goli|tablets?|capsules?|insulin|statins?|antibiotics?|painkillers?|nsaids?|steroids?|supplements?|inhalers?)',
    'दवा|दवाई|दवाएँ|गोली|ಔಷಧಿ[\\p{L}\\p{M}]*|ಮಾತ್ರೆ[\\p{L}\\p{M}]*',
    // Common names in Indian adult practice
    'metformin|glycomet|glimepiride|amaryl|gliclazide|sitagliptin|januvia|vildagliptin|galvus|teneligliptin|linagliptin|dapagliflozin|forxiga|empagliflozin|jardiance|pioglitazone|voglibose|acarbose|semaglutide|ozempic|wegovy|rybelsus|tirzepatide|mounjaro|liraglutide|glargine|lantus|actrapid|mixtard|novomix|humalog',
    'telmisartan|telma|losartan|olmesartan|amlodipine|amlong|cilnidipine|ramipril|enalapril|metoprolol|bisoprolol|atenolol|nebivolol|carvedilol|hydrochlorothiazide|chlorthalidone|furosemide|lasix|torsemide|spironolactone|prazosin',
    'atorvastatin|atorva|rosuvastatin|rosuvas|fenofibrate|aspirin|ecosprin|clopidogrel|clopilet|warfarin|apixaban|rivaroxaban|dabigatran|ticagrelor|nitroglycerin|sorbitrate|digoxin|amiodarone',
    'thyronorm|eltroxin|levothyroxine|thyroxine|carbimazole|prednisolone|wysolone|dexamethasone',
    'paracetamol|dolo|crocin|calpol|ibuprofen|brufen|combiflam|diclofenac|aceclofenac|tramadol|pregabalin|gabapentin|amitriptyline',
    'pantoprazole|pan\\s?-?40|pan\\s?-?d|omeprazole|omez|rabeprazole|esomeprazole|ranitidine|domperidone|ondansetron|lactulose|isabgol',
    'azithromycin|amoxicillin|augmentin|cefixime|ciprofloxacin|levofloxacin|doxycycline|nitrofurantoin',
    'calcium\\s+(?:tablets?|supplements?|carbonate|citrate)|shelcal|calcirol|cholecalciferol|(?:vit(?:amin)?\\s*(?:d3?|b\\s?12)|iron)(?=\\s+(?:weekly|sachet|tablets?|supplement|\\d|od|bd|60k))|folic\\s+acid|methylcobalamin|neurobion',
    'salbutamol|asthalin|budecort|foracort|montelukast|cetirizine|levocetirizine|donepezil|levodopa|syndopa|tamsulosin|alendronate|zoledronic\\s+acid|escitalopram|sertraline|clonazepam|alprazolam',
  ].join('|'),
);

/** Advice we show nowhere as a task: nobody can confirm "walk more" as done. */
export const ADVICE = words(
  'walk\\w*|exercis\\w*|yoga|salt|low[- ]fat|low[- ]salt|diet|sugar\\s+intake|avoid|reduce|restrict|quit|stop\\s+smoking|smoking|alcohol|tobacco|sleep|hydrat\\w*|fluids?|water|lifestyle|weight\\s+(?:loss|reduction)|lose\\s+weight|footwear|foot\\s+care|elevate|rest|steam|gargles?|fall\\s+precautions?|fibre|fiber|fruits?|vegetables?|sweets?|fried|namak|paani|chalna|sair|meetha',
);

/** Openers that make the rest history or examination, whatever follows. */
export const HISTORY = words('k/c/o|kco|c/o|h/o|o/e|s/p|dx|diagnos\\w*|complain\\w*|known|presents?|presenting');

/** History, symptoms, examination and diagnoses. */
export const FINDING = words(
  'history|hx|symptoms?|stable|controlled|uncontrolled|normal|wnl|nad|raised|elevated|deranged|high|low|borderline|positive|negative|t[12]?\\s?dm2?|dm2?|dm-?2|htn|hypertensi\\w*|diabet\\w*|cad|ihd|copd|asthma|ckd|hypothyroid\\w*|hyperthyroid\\w*|dyslipid\\w*|an(?:a)?emi\\w*|obes\\w*|osteo\\w*|arthritis|oa|neuropathy|retinopathy|nephropathy|cataract|fever|cough|cold|pain|ache|swelling|o?edema|tired\\w*|fatigue|weakness|breathless\\w*|giddiness|dizz\\w*|vertigo|constipation|acidity|chest|abdomen|cvs|rs|cns|p/a|pulse|spo2|bmi|wt|weight|afebrile|euglyc\\w*|y/o|yr\\s+old|male|female',
);

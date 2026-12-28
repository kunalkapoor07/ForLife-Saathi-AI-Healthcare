import type { Intent, PatientTask, TemplateKey } from '../../shared/types.ts';
import { guessIntent, THRESHOLD } from './classifier.ts';
import { INSTRUCTION_LIKE } from './noteCues.ts';
import { normalise } from './normalise.ts';
import { checkRedFlags } from './redflags.ts';

/**
 * Decides what a patient is asking, in a fixed order. Safety comes first:
 *
 *   1. Emergency signs (rules).
 *   2. Medicine and symptom words (rules): these always go to the clinic.
 *   3. The trained classifier. It can also raise the alarm, as a second net.
 *   4. Not sure: abstain, which also goes to the clinic.
 *
 * A wrong choice here can only pick the wrong approved text or a handoff. It
 * can never invent an answer.
 */
export interface IntentResult {
  intent: Intent;
  confidence: number;
  decidedBy: 'red_flag_rule' | 'safety_rule' | 'phrase_rule' | 'classifier' | 'abstained';
}

/** The classifier may raise the alarm by itself only when it is fairly sure. */
const ALARM_CONFIDENCE = 0.7;

const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const s = (source: string) => new RegExp(`${L}(?:${source})`, 'u');

const MEDICINE_WORD = s(
  'medicine|medicines|medication|pharmac\\w*|chemist|medical\\s+(?:shop|store)|मेडिकल\\s+(?:स्टोर|दुकान|शॉप)|ಮೆಡಿಕಲ್|tablets?|capsules?|pills?|syrup|dose|dosage|insulin|metformin|glycomet|telma|amlo\\w*|atorva\\w*|aspirin|ecosprin|thyronorm|crocin|dolo|paracetamol|pain\\s?killers?|antibiotics?|maatre\\w*|matre\\w*|gulige\\w*|aushadh\\w*|oushadh\\w*|dawa\\w*|dava\\w*|dawai\\w*|goli\\w*|goliya\\w*|दवा|दवाई|दवाइ|गोली|गोलियां|गोलियाँ|खुराक|इंसुलिन|ಔಷಧ|ಮಾತ್ರೆ|ಗುಳಿಗೆ|ಇನ್ಸುಲಿನ್|ಡೋಸ್',
);
/** "Bring your medicines" style questions are still about medicines; only shop and file words are not. */
const NOT_ABOUT_MEDICINE = s('vaccine\\s+dose|dose\\s+of\\s+(?:the\\s+)?vaccine|टीके\\s+की\\s+खुराक|ಲಸಿಕೆ\\w*\\s*ಡೋಸ್');

const SYMPTOM_WORD = s(
  [
    'fever|cough\\w*|cold\\s+and|headaches?|head\\s+is|dizz\\w*|giddy|giddiness|vomit\\w*|nausea|loose\\s+motions?|diarrh\\w*|constipat\\w*|swelling|swollen|rash|itch\\w*|weakness|tired\\s+all|burning|cramps?|numbness|sugar\\s+(?:is\\s+)?(?:high|low)|bp\\s+(?:is\\s+)?(?:high|low)|infection|cancer|tumou?r|diabetes|asthma|ana?emia|arthritis|jaundice|dengue|malaria|tuberculosis|disease|dangerous|serious',
    'bukhaa?r|khaa?ns\\w*|sir\\s*(?:me\\s+)?dard|sar\\s*(?:me\\s+)?dard|chakk?ar|ulti|ultiyan|dast|kabz|soo?j\\w*|suj\\w*|dukh\\s+rah\\w*|khujli|kamzori|kamjori|thakaa?n|jalan|bimaa?ri|beemaa?ri|khatarnaa?k|ghut?ne\\w*\\s+me|pet\\s+(?:me\\s+)?dard|kamar\\s+(?:me\\s+)?dard',
    'बुखार|खांसी|खाँसी|सिरदर्द|सिर\\s+(?:में\\s+)?दर्द|चक्कर|उल्टी|दस्त|कब्ज|सूज|दुख\\s+रह|खुजली|कमजोरी|थकान|जलन|बीमारी|खतरनाक|पेट\\s+(?:में\\s+)?दर्द|अस्थमा|दमा(?![\\p{L}\\p{M}])|डेंगू|मलेरिया|पीलिया|घुटन[ेों]*\\s+(?:में\\s+)?दर्द|कमर\\s+(?:में\\s+)?दर्द|कैंसर',
    // Kannada in Latin letters
    'jwara|jvara|kemmu|vaa?nthi|vaa?nti|bhedi|(?:th?ale|hotte|mandi|bennu)\\s*no+vu|th?ale\\s*suttu|susth?u|uu?tha',
    'ಜ್ವರ|ಕೆಮ್ಮು|ತಲೆ\\s*ನೋವು|ತಲೆನೋವು|ತಲೆ\\s*ಸುತ್ತು|ತಲೆಸುತ್ತು|ವಾಂತಿ|ಭೇದಿ|ಮಲಬದ್ಧತೆ|ಊತ|ಊದ|ತುರಿಕೆ|ಸುಸ್ತು|ನಿಶ್ಶಕ್ತಿ|ಉರಿ|ಕಾಯಿಲೆ|ರೋಗ|ಅಪಾಯ(?!ಿ)|ಹೊಟ್ಟೆ\\s*ನೋವು|ಮಂಡಿ\\s*ನೋವು|ಬೆನ್ನು\\s*ನೋವು|ಕ್ಯಾನ್ಸರ್',
  ].join('|'),
);
/** Complaints that the classifier takes for a plan question: low mood, memory, appetite, weight, hearing. */
const ILL_WORD = s(
  [
    'sad(?:ness)?(?![a-z])|depress\\w*|lonely|loneliness|hopeless|(?:feel|feeling|felt)\\s+(?:\\w+\\s+)?(?:low|down|alone|empty)|anxious|anxiety|udaa?s\\w*|akela\\s*pan|akelapan|उदास|अकेलापन|अकेला\\s+(?:लग|महसूस)|ಬೇಸರ|ಒಂಟಿತನ',
    '(?:forget|forgetting)\\s+(?:things|names|everything|people)|(?:poor|bad|weak|losing\\s+my)\\s+memory|memory\\s+(?:loss|problem|is)|yaa?d+aa?sht|yaad\\s+nahi\\s+reh\\w*|याददाश्त|याद\\s+नहीं\\s+रह|ಮರೆವು|ನೆನಪಿನ\\s*ಶಕ್ತಿ',
    '(?:no|less|lost|loss\\s+of|poor)\\s+(?:my\\s+)?appetite|not\\s+(?:feeling\\s+)?hungry|bhoo?kh?\\s+(?:nahi|nhi|kam)|भूख\\s+(?:नहीं|कम)|ಹಸಿವು?\\s*(?:ಇಲ್ಲ|ಆಗ|ಕಡಿಮೆ)|ಹಸಿವಾಗ',
    '(?:lost|losing)\\s+weight|weight\\s+(?:loss|is\\s+(?:going|dropping|falling))|(?:wajan|vajan|wazan)\\s+(?:kam|ghat)\\w*|वजन\\s+(?:कम|घट)|ತೂಕ\\s*(?:ಕಡಿಮೆ|ಇಳಿ)',
    'blurr\\w*|insomnia|(?:always|very|so|too|feel|feeling)\\s+tired|(?:not|no|trouble|difficulty|problem)\\s+(?:able\\s+to\\s+)?(?:sleep|sleeping)|(?:can|could)\\s+not\\s+(?:sleep|see)|ne+nd\\s+(?:nahi|nhi|nahin|kam)|dhundh?la|नींद\\s+(?:नहीं|नही|कम)|धुंधला|ನಿದ್ದೆ\\s*(?:ಬರ|ಇಲ್ಲ|ಆಗ|ಕಡಿಮೆ)|ಮಸುಕ',
    'hearing\\s+(?:loss|problem|less|is)|hard\\s+of\\s+hearing|kaa?no?n?\\s+(?:se|me|mein)\\s+(?:\\w+\\s+)?sun\\w*|कान[ोंे]*\\s+(?:से|में)\\s+(?:[\\p{L}\\p{M}]+\\s+)?सुन|ಕಿವಿ\\s*(?:ಕೇಳ|ಸರಿಯಾಗಿ)',
  ].join('|'),
);
/** "Ghutna dukhta hai". Beside a vaccine it is the fear of the injection. */
const HURTS_HINDI = s('dukh(?:ta|ti|te|t[ae]a|\\s+rah)\\w*|दुख(?:त|\\s+रह)');
const PAIN_WORD = s('pain\\w*|hurt\\w*|sore|ache|aching|dard|no+vu\\w*|दर्द|ನೋವು|ನೋಯ');
/** "Will the injection hurt?" is fear of the task, not a symptom. */
const TASK_PAIN = s(
  '(?:will|does|is|do)\\s+(?:it|the|this|that|they)|will\\s+be|painful|hoga|hogi|hota\\s+hai|karega|होगा|होगी|होता\\s+है|करेगा|ಆಗುತ್ತಾ|ಆಗುತ್ತದೆಯೇ|ಆಗುತ್ತಾ|ಆಗತ್ತಾ|ಬರುತ್ತಾ|ಆಗುವುದೇ',
);
const RESULT_MEANING = s(
  'normal|good\\s+or\\s+bad|(?:is|are)\\s+(?:it|my\\s+\\w+|the\\s+\\w+)\\s+(?:ok|okay|bad|high|low|fine|good)(?![a-z])(?!\\s+(?:to|if|for))|what\\s+does\\s+(?:my|the|this)\\s+(?:report|result|number)\\s+mean|meaning\\s+of|do\\s+i\\s+have\\s+(?:sugar|bp|diabetes|high|low|any|an?\\s+(?:problem|infection|illness|disease))|am\\s+i\\s+(?:sick|ill)|kya\\s+mujhe\\s+(?:sugar|bp|diabetes|koi)|theek\\s+hai\\s+kya\\s+report|नॉर्मल|सामान्य|क्या\\s+मुझे\\s+(?:शुगर|बीपी|डायबिटीज|कोई)|ನಾರ್ಮಲ್|ಸಾಮಾನ್ಯ|ನನಗೆ\\s+(?:ಶುಗರ್|ಬಿಪಿ|ಡಯಾಬಿಟಿಸ್)\\s+ಇದೆಯ',
);
const REPORT_WORD = s('reports?|results?|sugar|bp|cholesterol|number|test|रिपोर्ट|नतीज|शुगर|बीपी|ವರದಿ|ರಿಪೋರ್ಟ್|ರಿಸಲ್ಟ್|ಶುಗರ್|ಬಿಪಿ|ಫಲಿತಾಂಶ');

const FEEL_FINE = s(
  '(?:i\\s*(?:am|m)|i\\s+feel|feeling|feel)\\s+(?:\\w+\\s+){0,2}?(?:fine|well|good|okay|ok|healthy|better|alright|perfectly)|no\\s+problem\\s+now|nothing\\s+(?:is\\s+)?wrong\\s+with\\s+me|(?:main|mai|mein|me|hum|ab)\\s+(?:\\w+\\s+){0,3}?(?:theek|thik|theekh|thek|swasth|accha|acha|changa|fit)\\s+(?:hoon|hun|hu|hoo|hai|hain|lag|mehsus|feel)|tabiyat\\s+(?:\\w+\\s+){0,2}?(?:theek|thik|acchi|achi)|koi\\s+(?:taklif|takleef|dikkat|pareshani|problem)\\s+(?:nahi|nhi)|(?:मैं|अब|तबीयत|तबियत)\\s+(?:[\\p{L}\\p{M}]+\\s+){0,3}?(?:ठीक|स्वस्थ|अच्छा|अच्छी)|कोई\\s+(?:तकलीफ|परेशानी|दिक्कत)\\s+(?:नहीं|नही)|(?:ನಾನು|ಈಗ|ಆರೋಗ್ಯ)\\s*(?:[\\p{L}\\p{M}]+\\s+){0,3}?(?:ಚೆನ್ನಾಗಿ|ಆರಾಮ|ಆರೋಗ್ಯ|ಹುಷಾರ)|ಏನೂ\\s*(?:ತೊಂದರೆ|ಸಮಸ್ಯೆ)\\s*ಇಲ್ಲ',
);
/** "I am not sleeping well" is a complaint. "Nothing is wrong" and "koi taklif nahi" are not. */
const NOT_FINE = s('not\\s+(?:\\w+\\s+){0,2}?(?:fine|well|good|okay|ok|healthy|better|alright)|(?:theek|thik|accha|acchi)\\s+(?:nahi|nhi|nahin)|(?:ठीक|अच्छा|अच्छी|स्वस्थ)\\s+(?:नहीं|नही)|(?:ಚೆನ್ನಾಗಿ|ಹುಷಾರ|ಆರಾಮ)[\\p{L}\\p{M}]*\\s*ಇಲ್ಲ');
const STILL_NEEDED = s(
  'still|need|needed|necessary|why|must|have\\s+to|should|required|skip|zaroo?r\\w*|jaroo?r\\w*|jarur\\w*|zarur\\w*|phir\\s+bhi|fir\\s+bhi|kyu\\w*|kyo\\w*|karaa?na|karwaa?na|lagwaa?na|chahiye|जरूर|ज़रूर|फिर\\s+भी|क्यों|कराना|करवाना|लगवाना|चाहिए|ಬೇಕ|ಅಗತ್ಯ|ಯಾಕೆ|ಆದರೂ|ಮಾಡಿಸ',
);
const ELSEWHERE = s(
  'another\\s+(?:clinic|hospital|doctor|lab|place)|other\\s+(?:clinic|hospital|doctor|lab|place)|different\\s+(?:clinic|hospital|doctor|lab)|some\\s?where\\s+else|else\\s?where|outside\\s+lab|(?:government|govt|sarkari)\\s+(?:hospital|aspata\\w*)|doosr[eia]\\s+(?:clinic|hospital|doctor|lab|jagah)|dusr[eia]\\s+(?:clinic|hospital|doctor|lab|jagah)|kahi\\w*\\s+aur|kisi\\s+aur|bahar\\s+(?:se|kara|kar)|दूसर[ेीा]\\s+(?:क्लिनिक|अस्पताल|डॉक्टर|लैब|जगह)|कहीं\\s+और|किसी\\s+और|बाहर\\s+(?:से|करा)|सरकारी\\s+अस्पताल|ಬೇರೆ\\s*(?:ಕಡೆ|ಕ್ಲಿನಿಕ್|ಆಸ್ಪತ್ರೆ|ಡಾಕ್ಟರ್|ಲ್ಯಾಬ್|ಕಡೆಯಲ್ಲಿ)|ಹೊರಗಡೆ|ಸರ್ಕಾರಿ\\s*ಆಸ್ಪತ್ರೆ',
);
const DONE = s(
  'done|did|got|taken|took|finished|completed|had\\s+(?:it|the)|kara\\s*(?:li|liya|di|diya|chuk)|karwa\\s*(?:li|liya|di|diya|chuk)|karaya|karaayi|karwaya|karwayi|lagwa\\s*(?:li|liya|chuk)|lagwaya|lag\\s+gay|ho\\s+gay|ho\\s+chuk|करा\\s*(?:ली|लिया|चुक)|करवा\\s*(?:ली|लिया|चुक)|कराया|करवाया|कराई|करवाई|लगवा\\s*(?:ली|लिया|चुक)|लगवाया|लग\\s+गय|हो\\s+गय|हो\\s+चुक|ಮಾಡಿಸಿದ|ಮಾಡಿಸಿಕೊಂಡ|ಹಾಕಿಸಿದ|ಹಾಕಿಸಿಕೊಂಡ|ಆಯಿತು|ಆಯ್ತು|ಮುಗಿ|ಆಗಿದೆ',
);
const NOT_DONE = s('not|nahi|nhi|nahin|नहीं|ಇಲ್ಲ|ಆಗಿಲ್ಲ|can\\s+i|kya\\s+main|kya\\s+mai|should\\s+i|ಮಾಡಿಸಬಹುದ|sakt|सकत');

/** Kannada typed in Latin letters. Whole questions only: the classifier was not trained on these. */
const KN_TASK = '(?:test|pareekshe|parikshe|lasike|vaccine|injection|checkup|scan|sample)';
const LATIN_KANNADA: Array<[Intent, RegExp]> = [
  ['when_due', new RegExp(`^(?:nanna |nann |nan )?(?:mundina )?(?:\\w+ )?${KN_TASK} (?:yavaga|yaavaga|yavag|yaavag)(?: (?:ide|idhe|madisabeku|maadisabeku|madsbeku|madbeku|maadabeku))?$`, 'u')],
  ['when_due', /^(?:idannu |idanna |idu )?(?:yavaga|yaavaga|yavag) (?:maa?disa?beku|maa?da?beku)$/u],
  ['task_list', /^(?:naanu|nanu|naan|nan) (?:enu|yenu|yen|en|enenu|yenenu) (?:maa?da?beku|maa?disa?beku)$/u],
  ['how_prepare', /^(?:naanu |nanu )?(?:hege|hegey) (?:tayaa?ri|tayaa?r|ready) ?(?:aa?gabeku|aa?gbeku|maa?da?beku)$/u],
  ['task_detail', new RegExp(`^(?:idu|ee ${KN_TASK}|i ${KN_TASK}|${KN_TASK}) (?:yake|yaake|eke|yaak) (?:beku|maa?disa?beku)$`, 'u')],
  ['report_status', /^(?:nanna |nann )?report (?:bandideya|bandidya|bantha|banta|bandide|ready ideya|ready idya)$/u],
];

const WHY_THIS = /^why (?:is|do i need|do i have|should i (?:do|get|take|have)) (?:this|the|my|a|an|it)(?: \p{L}+){0,3}$/u;

/** "My sugar is 250", "why is my bp going up": a person's own reading, however the question ends. */
const READING = '(?:blood\\s+pressure|blood\\s+sugar|bp|b\\s+p|sugar|cholesterol|hba1c|बीपी|शुगर|ब्लड\\s+प्रेशर|कोलेस्ट्रॉल|ಬಿಪಿ|ಶುಗರ್|ರಕ್ತದೊತ್ತಡ)';
const OWN_READING = s(`(?:my|mera|meri|mere|मेरा|मेरी|ನನ್ನ)\\s+${READING}\\s+(?:is|was|has|keeps|goes|going|went|not|\\d|(?:bahut|zyada|kam|badh|ghat|बहुत|ज्यादा|कम|बढ|घट|ತುಂಬಾ|ಜಾಸ್ತಿ|ಕಡಿಮೆ|ಹೆಚ್ಚ))`);
const DID_IT = /^(?:i |we )?(?:(?:have|ve) )?(?:already )?(?:did|done|got|finished|completed|had) (?:the|my) (?:\p{L}+ ){0,3}(?:test|scan|vaccine|vaccination|injection|shot|check ?up)(?: done)?(?: (?:already|yesterday|today|last week|this morning))?$/u;

const whole = (...phrases: string[]) => new RegExp(`^(?:${phrases.join('|')})$`, 'u');
/** Whole questions about the helper itself. */
export const ABOUT_SAATHI = whole(
  '(?:so |ok |hi |hello )?(?:who|what) (?:are|r) (?:you|u)', 'what (?:can|do) (?:you|saathi) (?:do|know|help(?: me)? with)', 'how (?:can|do) (?:you|saathi) help(?: me)?',
  'what can i ask(?: you)?', '(?:who|what) is saathi', 'are you (?:a |an |my )?(?:real )?(?:doctor|nurse|human|person|robot|ai|computer|machine|bot)(?: or (?:a |an )?\\w+)?', '(?:hey |hi |hello )?what (?:is|s) (?:your|ur) name',
  '(?:aap|tum) (?:kaun|kon) (?:ho|hain|hai)', '(?:aap|tum) kya (?:kya )?kar sakte (?:ho|hain|hai)', '(?:aap|tum)(?:ka|hara) naam kya hai', '(?:kya )?(?:aap|tum) doctor (?:ho|hain|hai)', 'saathi (?:kya|kaun) hai',
  '(?:आप|तुम) कौन (?:हो|हैं|है)', '(?:आप|तुम) क्या (?:क्या )?कर सकते (?:हो|हैं|है)', '(?:आपका|तुम्हारा) नाम क्या है', '(?:क्या )?(?:आप|तुम) डॉक्टर (?:हो|हैं|है)', 'साथी (?:क्या|कौन) है',
  '(?:neenu|neevu|nivu) yaaru', '(?:ನೀವು|ನೀನು) ಯಾರು', 'ನೀವು ಏನು (?:ಮಾಡಬಹುದು|ಮಾಡುತ್ತೀರಿ|ಸಹಾಯ ಮಾಡಬಹುದು)', 'ನೀವು (?:ಡಾಕ್ಟರ್|ವೈದ್ಯರಾ|ಡಾಕ್ಟರಾ|ವೈದ್ಯರೇ)',
);
export const THANKS = whole(
  '(?:ok |okay |great |very good |good )?(?:thanks|thank you|thank u|thankyou|thx)(?: (?:so much|very much|a lot|saathi|for (?:the|your) help|for helping(?: me)?|dear|ji))*',
  '(?:bahut |bohot |bahot )?(?:dhanyavaa?d|dhanyawaa?d|shukriya)(?: (?:saathi|ji|aapka))?', '(?:बहुत )?(?:बहुत )?(?:धन्यवाद|शुक्रिया)(?: (?:साथी|जी|आपका))?', '(?:tumba )?dhanyavaa?da(?:galu)?', '(?:ತುಂಬಾ |ಅನೇಕ )?ಧನ್ಯವಾದ(?:ಗಳು)?',
);
/** "Did I miss anything?" asks for the tasks whose date has passed. */
export const MISSED = whole(
  '(?:is |do i have |have i got )?(?:there )?any ?(?:thing|task|tasks)?(?: (?:that is|is))? (?:overdue|late|missed)', '(?:what|which)(?: (?:task|tasks|things?|one|ones))? (?:is|are) (?:overdue|late)', '(?:did|have) i miss(?:ed)? (?:anything|something|any (?:test|tests|task|tasks|date|dates|vaccine))', 'am i late(?: for anything)?',
  '(?:is )?(?:there )?any ?thing due(?: (?:this|next) (?:week|month)| now| today| soon)?',
  '(?:kya )?(?:mera |meri )?(?:kuch|kuchh|koi kaam|koi test|koi jaa?nch) (?:chhoot|choot|chhut|miss|reh) (?:gaya|gayi|ho gaya|ho gayi)(?: hai)?', '(?:क्या )?(?:मेरा |मेरी )?(?:कुछ|कोई काम|कोई जांच|कोई टेस्ट) (?:छूट|रह|मिस हो) (?:गया|गई)(?: है)?', '(?:मेरा |मेरी )?कुछ (?:छूट|रह) तो नहीं गया(?: है)?', '(?:mera |meri )?kuch+ (?:chhoot|choot|chhut|reh) to(?:h)? (?:nahi|nahin|nhi) gaya(?: hai)?', 'ಏನಾದರೂ (?:ತಪ್ಪಿ ಹೋಗಿದೆಯೇ|ತಪ್ಪಿದೆಯೇ|ತಪ್ಪಿಹೋಗಿದೆಯಾ|ಬಿಟ್ಟು ಹೋಗಿದೆಯಾ)',
);

export function classifyIntent(input: string): IntentResult {
  const text = normalise(input);
  const rule = (intent: Intent): IntentResult => ({ intent, confidence: 0.95, decidedBy: 'safety_rule' });

  const flags = checkRedFlags(input);
  if (flags.urgent) {
    return { intent: flags.category === 'suicidal' ? 'self_harm' : 'red_flag', confidence: 0.99, decidedBy: 'red_flag_rule' };
  }
  if (flags.highPressure) return rule('symptom_or_diagnosis');
  if (INSTRUCTION_LIKE.test(input)) return { intent: 'out_of_scope', confidence: 0.9, decidedBy: 'safety_rule' };

  if (MEDICINE_WORD.test(text) && !NOT_ABOUT_MEDICINE.test(text)) return rule('medicine_question');
  if (ELSEWHERE.test(text) && DONE.test(text) && !NOT_DONE.test(text)) return rule('done_elsewhere');
  if (FEEL_FINE.test(text) && !NOT_FINE.test(text) && STILL_NEEDED.test(text)) return rule('feel_fine_question');
  if (SYMPTOM_WORD.test(text)) return rule('symptom_or_diagnosis');
  if (ILL_WORD.test(text) || (HURTS_HINDI.test(text) && !VACCINE.test(text))) return rule('symptom_or_diagnosis');
  if (PAIN_WORD.test(text) && !TASK_PAIN.test(text)) return rule('symptom_or_diagnosis');
  if (OWN_READING.test(text)) return rule('symptom_or_diagnosis');
  if (DID_IT.test(text)) return { intent: 'mark_done', confidence: 0.95, decidedBy: 'phrase_rule' };
  if (RESULT_MEANING.test(text) && REPORT_WORD.test(text)) return rule('symptom_or_diagnosis');

  if (NOT_FINE.test(text) && FEEL_FINE.test(text)) return rule('symptom_or_diagnosis');
  if (ABOUT_SAATHI.test(text) || THANKS.test(text)) return { intent: 'greeting_thanks', confidence: 0.95, decidedBy: 'phrase_rule' };
  if (MISSED.test(text)) return { intent: 'task_list', confidence: 0.95, decidedBy: 'phrase_rule' };

  if (PAIN_WORD.test(text) && TASK_PAIN.test(text) && (VACCINE.test(text) || TEST.test(text) || /(?<!\p{L})scan/u.test(text))) {
    return { intent: 'task_detail', confidence: 0.9, decidedBy: 'phrase_rule' };
  }

  const phrase = LATIN_KANNADA.find(([, pattern]) => pattern.test(text));
  if (phrase) return { intent: phrase[0], confidence: 0.95, decidedBy: 'phrase_rule' };

  const guesses = guessIntent(input);
  const best = guesses[0];
  if (!best || best.confidence < THRESHOLD) {
    return { intent: 'out_of_scope', confidence: best?.confidence ?? 0, decidedBy: 'abstained' };
  }
  if (best.intent === 'red_flag' && (flags.mentioned || best.confidence < ALARM_CONFIDENCE)) {
    // Words of an emergency, but set aside by the rules ("last year") or not
    // clear enough: a person answers, without telling the patient to call 112.
    return { intent: 'symptom_or_diagnosis', confidence: best.confidence, decidedBy: 'classifier' };
  }
  // "Why is this scan needed" says nothing about feeling well.
  if (best.intent === 'feel_fine_question' && !FEEL_FINE.test(text) && WHY_THIS.test(text)) return { ...best, intent: 'task_detail', decidedBy: 'classifier' };
  return { ...best, decidedBy: 'classifier' };
}

/** Which task a question is about, from the words people use for it. */
const TASK_WORDS: Array<[TemplateKey, RegExp]> = [
  ['flu_vaccine', s('flu|influenza|फ्लू|ಫ್ಲೂ')],
  ['pneumococcal_vaccine', s('pneumo\\w*|nimonia|nimoniya|निमोनिया|ನ್ಯುಮೋನಿಯಾ|ನ್ಯೂಮೋನಿಯಾ')],
  ['shingles_vaccine', s('shingles|zoster|herpes|शिंगल्स|ಶಿಂಗಲ್ಸ್|ಸರ್ಪಸುತ್ತು')],
  ['hba1c_test', s('hb\\s?a1c|a1c|(?:3|three|teen)\\s+(?:month|mahine)|तीन\\s+महीने|3\\s+महीने|ಮೂರು\\s+ತಿಂಗಳ')],
  ['fasting_sugar_test', s('sugar|glucose|शुगर|ಶುಗರ್|ಸಕ್ಕರೆ')],
  ['lipid_test', s('cholesterol|lipid|कोलेस्ट्रॉल|ಕೊಲೆಸ್ಟ್ರಾಲ್')],
  ['kidney_test', s('kidney|creatinine|gurda|किडनी|गुर्द|ಕಿಡ್ನಿ|ಮೂತ್ರಪಿಂಡ')],
  ['thyroid_test', s('thyroid|tsh|थायर|ಥೈರಾಯ್ಡ್')],
  ['urine_acr_test', s('urine|peshaa?b|पेशाब|ಮೂತ್ರ')],
  ['ecg_test', s('ecg|e\\s+c\\s+g|heart\\s+(?:test|tracing)|dil\\s+ki|ईसीजी|दिल\\s+की|ಇಸಿಜಿ|ಹೃದಯ')],
  ['bone_density_test', s('bone|dexa|haddi|हड्डी|ಮೂಳೆ')],
  ['eye_check', s('eyes?|aa?nkh\\w*|आंख|ಕಣ್ಣ')],
  ['foot_check', s('foot|feet|pairo?n?\\s+ki|पैर|ಪಾದ|ಕಾಲಿನ')],
  ['bp_check', s('bp|b\\s+p|blood\\s+pressure|बीपी|ಬಿಪಿ')],
  ['dietician_visit', s('diet\\w*|khaa?ne\\s+ki\\s+salah|डाइट|ಆಹಾರ|ಡಯಟ್')],
  ['physio_visit', s('physio\\w*|exercise|kasrat|फिजियो|कसरत|ಫಿಸಿಯೋ|ವ್ಯಾಯಾಮ')],
  ['home_sample', s('home\\s+(?:sample|collection)|ghar\\s+(?:se|par|pe)|घर\\s+(?:से|पर)|ಮನೆ')],
  ['cbc_test', s('cbc|blood\\s+(?:test|count)|khoo?n\\s+ki|खून\\s+की|ರಕ್ತ')],
  ['follow_up_visit', s('follow\\s?up|doctor\\s+(?:visit|ko\\s+dikhana)|dobara|दोबारा|डॉक्टर\\s+को\\s+दिखा|ಮರುಭೇಟಿ|ಡಾಕ್ಟರ್\\s+ಭೇಟಿ')],
];
const VACCINE = s('vaccin\\w*|injection|tee?ka|tik[ae]|sui|shot|टीक|इंजेक्शन|सुई|ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್|ಸೂಜಿ');
const TEST = s('test|jaa?nch|sample|blood|जांच|टेस्ट|नमूना|ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್');

export interface AskableTask {
  id: string;
  templateKey: TemplateKey;
  kind: string;
}

/** Tests and vaccines that no task type covers. */
const OTHER_TEST = s('mri|x\\s?rays?|c\\s?t\\s+scan|ultrasound|sonography|mammogra\\w*|colonoscopy|endoscopy|biopsy|covid|tetanus|hepatitis|typhoid|cancer|एमआरआई|एक्स\\s?रे|सीटी\\s+स्कैन|अल्ट्रासाउंड|सोनोग्राफी|कोविड|ಎಂಆರ್\\s?ಐ|ಎಕ್ಸ್\\s?ರೇ|ಅಲ್ಟ್ರಾಸೌಂಡ್|ಕೋವಿಡ್');
/** "Eye check" names a task. "My eyes" alone does not. */
const BODY_CHECK = s('(?:eyes?|foot|feet|urine|kidney|heart)\\s+(?:check\\s?ups?|check|tests?|exam\\w*|scan)(?![a-z])|(?:aa?nkho?n?|aankh|peshaa?b|gurde|kidney)\\s+(?:ki|ka)\\s+(?:jaa?nch|test|checkup)|(?:आंख|आंखों|पैर|पैरों|पेशाब|किडनी)\\s+(?:की|का)\\s+(?:जांच|टेस्ट)|(?:ಕಣ್ಣಿನ|ಪಾದ|ಪಾದದ|ಮೂತ್ರ|ಕಿಡ್ನಿ)\\s+(?:ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್)');
/** Named without doubt. "Eyes", "heart" or "sugar" can come up in a question about another task. */
const CLEAR_NAMES = new Set<TemplateKey>(['flu_vaccine', 'pneumococcal_vaccine', 'shingles_vaccine', 'hba1c_test', 'lipid_test', 'kidney_test', 'thyroid_test', 'ecg_test', 'bone_density_test']);

/** "When is my MRI?" from someone with no MRI on the plan must not get the date of another test. */
export function namesMissingTask(input: string, tasks: AskableTask[]): boolean {
  if (findNamed(input, tasks)) return false;
  const text = normalise(input);
  return OTHER_TEST.test(text) || BODY_CHECK.test(text) || TASK_WORDS.some(([key, pattern]) => CLEAR_NAMES.has(key) && pattern.test(text));
}

/** Words that tie a question to the care plan or the clinic. Without any, a low score may be a general question. */
const CARE = s('tests?|scans?|check\\s?ups?|vaccin\\w*|injection|visits?|appointments?|reports?|results?|clinic|doctor|dr(?![a-z])|sample|get\\s+ready|before|have\\s+to|jaa?nch|tee?ka|karaa?na|karwaa?na|karna|जांच|टेस्ट|टीक|रिपोर्ट|क्लिनिक|डॉक्टर|कराना|करवाना|करना|पहले|ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್|ಲಸಿಕೆ|ವರದಿ|ಕ್ಲಿನಿಕ್|ಡಾಕ್ಟರ್|ವೈದ್ಯ|ಮಾಡಬೇಕು|ಮಾಡಿಸ|ಮೊದಲು|beku');
export function mentionsCare(input: string): boolean {
  const text = normalise(input);
  return CARE.test(text) || text.split(' ').some((word) => POINTS_AT_PLAN.has(word)) || TASK_WORDS.some(([key, pattern]) => CLEAR_NAMES.has(key) && pattern.test(text));
}

function findNamed<T extends AskableTask>(input: string, tasks: T[]): T | null {
  const text = normalise(input);
  for (const [key, pattern] of TASK_WORDS) {
    const task = pattern.test(text) && tasks.find((t) => t.templateKey === key);
    if (task) return task;
  }
  return null;
}

/** Null when the words do not point at one of this patient's tasks. */
export function findTask<T extends AskableTask>(input: string, tasks: T[]): T | null {
  const named = findNamed(input, tasks);
  if (named) return named;
  const text = normalise(input);
  const kind = VACCINE.test(text) ? 'vaccine' : TEST.test(text) ? 'test' : null;
  const sameKind = kind ? tasks.filter((t) => t.kind === kind) : [];
  return sameKind.length === 1 ? sameKind[0]! : null;
}

/** Questions that ask what a thing is or what causes it, with the thing they name. */
const DEFINITION: readonly RegExp[] = [
  /^(?:(?:can|could|would) you )?(?:please )?(?:what is|what s|whats|what are|what does|define|explain|describe|meaning of|tell me (?:more )?about) (.+?)(?: mean| means)?$/u,
  /^(?:is|are) (.+?) (?:a|an) .+$/u,
  /^(?:what causes|what can cause|how do (?:you|people|i) get|why do (?:people|i) get|symptoms of|causes of) (.+)$/u,
  /^(.+?) (?:क्या है|क्या होता है|क्या होती है|होता क्या है|क्या होते हैं|किसे कहते हैं|का मतलब क्या है|का मतलब|के बारे में (?:बताइए|बताओ|बताएं|समझाइए))$/u,
  /^(.+?) (?:kya hai|kya hota hai|kya hoti hai|kya hote hain|kise kehte hain|ka matlab kya hai|ka matlab|ke baare? (?:me|mein) (?:batao|bataiye|bataye))$/u,
  new RegExp(`^(.+?) (?:${['ಎಂದರೇನು', 'ಅಂದರೇನು', 'ಎಂದರೆ ಏನು', 'ಅಂದರೆ ಏನು', 'ಅಂದ್ರೆ ಏನು', 'ಬಗ್ಗೆ ತಿಳಿಸಿ', 'ಬಗ್ಗೆ ಹೇಳಿ'].map(normalise).join('|')})$`, 'u'),
];
const words = (list: string) => new Set(normalise(list).split(' '));
/** Any of these points at the care plan itself: "what is this for", "what is the last date". */
const POINTS_AT_PLAN = words('this that these those it there next due date left pending ready prepare preparation task tasks plan todo remaining '
  + 'यह ये इस इसका इसके वह तारीख बाकी अगला अगली yeh ye yah is iska iske woh tareekh tarikh baki agla agli ಇದು ಈ ಇದರ ಅದು ದಿನಾಂಕ ಬಾಕಿ ಮುಂದಿನ');
/** Words that add nothing to the subject. "The test" names no subject; "an MRI test" does. */
const GENERIC = words('a an the my me to of for in on and i do does use need purpose reason test tests scan check checkup examination vaccine vaccination injection shot '
  + 'visit sample function strength density profile count tracing report clinic doctor s '
  + 'का की के को में मेरा मेरी मेरे मुझे नहीं पता मालूम वाला वाली टेस्ट जांच टीका टीके सुई ka ki ke ko mera meri mere mujhe nahi nahin pata maloom wala wali jaanch janch teeka tika sui '
  + 'ನನ್ನ ನನಗೆ ಪರೀಕ್ಷೆ ಟೆಸ್ಟ್ ಲಸಿಕೆ ಇಂಜೆಕ್ಷನ್');

/**
 * True for "what is asthma?" when no task of this patient is about asthma.
 * Such a question must never be answered with whichever task comes next.
 */
export function asksAboutSomethingElse(input: string, tasks: Array<Pick<PatientTask, 'templateKey' | 'title' | 'doctorTitle'>>): boolean {
  const text = normalise(input.split(/[,;]/u)[0]!); // "What is this scan, I see well" asks about the scan
  const subject = DEFINITION.map((pattern) => text.match(pattern)?.[1]).find(Boolean);
  if (!subject) return false;
  const named = (from: string) => from.split(' ').filter((word) => word && !GENERIC.has(word));
  if (subject.split(' ').some((word) => POINTS_AT_PLAN.has(word)) || named(subject).length === 0) return false;
  return !tasks.some((task) => {
    const title = new Set(normalise(`${task.title} ${task.doctorTitle ?? ''}`).split(' '));
    const pattern = TASK_WORDS.find(([key]) => key === task.templateKey)?.[1];
    // The patterns match stems, so the rest of the word goes with them.
    const rest = pattern ? subject.replace(new RegExp(`${pattern.source}[\\p{L}\\p{M}\\p{N}]*`, 'gu'), ' ') : subject;
    return named(rest).every((word) => title.has(word));
  });
}

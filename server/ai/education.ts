import type { AskKnowledgeTopic, Lang } from '../../shared/types.ts';
import { normalise } from './normalise.ts';

/**
 * Reads a general health question that is not worded like the ones in
 * knowledge.ts: "why do people get diabetes", "bp kitna hona chahiye",
 * "what are the symptoms" after a card about diabetes.
 *
 * The safety idea: a question is answered only when EVERY word in it is
 * understood. One unknown word ("pregnancy", "my", "now", a reading such as
 * "180") means it may be personal or about something else, and it goes to the
 * clinic as before. This only picks sourced text. It never writes any.
 */
export type Aspect = 'overview' | 'causes' | 'symptoms' | 'normal' | 'manage' | 'food' | 'safety' | 'process';

export interface EducationRequest {
  topics: [AskKnowledgeTopic] | [AskKnowledgeTopic, AskKnowledgeTopic];
  /** What they want to know, in the order to answer. Empty: understood, but no reviewed text answers it. */
  aspects: Aspect[];
}

/** Patients say "sugar" for diabetes, so the bare word is that topic and "sugar test" is the test. */
const TOPIC_WORDS: Record<AskKnowledgeTopic, readonly string[]> = {
  fever: ['fever', 'viral fever', 'high temperature', 'बुखार', 'bukhar', 'bukhaar', 'ಜ್ವರ', 'jwara'],
  cold_cough: ['cold', 'common cold', 'सर्दी', 'जुकाम', 'sardi', 'zukam', 'jukam', 'ನೆಗಡಿ'],
  cough: ['cough', 'खांसी', 'khansi', 'khaansi', 'ಕೆಮ್ಮು'],
  dehydration: ['dehydration', 'निर्जलीकरण', 'पानी की कमी', 'pani ki kami', 'ನಿರ್ಜಲೀಕರಣ'],
  blood_pressure: ['blood pressure', 'high blood pressure', 'hypertension', 'bp', 'b p', 'high bp', 'रक्तचाप', 'रक्त चाप', 'उच्च रक्तचाप', 'ब्लड प्रेशर', 'हाई ब्लड प्रेशर', 'बीपी', 'हाई बीपी',
    'ರಕ್ತದೊತ್ತಡ', 'ರಕ್ತದ ಒತ್ತಡ', 'ಅಧಿಕ ರಕ್ತದೊತ್ತಡ', 'ಬಿಪಿ', 'ಹೈ ಬಿಪಿ'],
  diabetes: ['diabetes', 'type 2 diabetes', 'sugar', 'high sugar', 'high blood sugar', 'sugar disease', 'sugar problem', 'diabetic', 'diabetic person', 'diabetic patient', 'diabetics', 'diabetes patient', 'sugar patient',
    'madhumeh', 'sugar ki bimari', 'sugar ki beemari', 'मधुमेह', 'टाइप 2 मधुमेह', 'डायबिटीज', 'शुगर', 'शुगर की बीमारी', 'शुगर के मरीज', 'डायबिटीज के मरीज',
    'ಮಧುಮೇಹ', 'ಟೈಪ್ 2 ಮಧುಮೇಹ', 'ಡಯಾಬಿಟಿಸ್', 'ಡಯಾಬಿಟೀಸ್', 'ಶುಗರ್', 'ಶುಗರ್ ಕಾಯಿಲೆ', 'ಸಕ್ಕರೆ ಕಾಯಿಲೆ'],
  hba1c: ['hba1c', 'hb a1c', 'a1c', 'hba1c test', 'hba1c blood test', 'a1c test', 'एचबीए1सी', 'hba1c जांच', 'hba1c टेस्ट', 'ಎಚ್ಬಿಎ1ಸಿ', 'hba1c ಪರೀಕ್ಷೆ'],
  blood_test: ['blood test', 'blood tests', 'खून की जांच', 'रक्त परीक्षण', 'ब्लड टेस्ट', 'khoon ki jaanch', 'khoon ki janch', 'ರಕ್ತ ಪರೀಕ್ಷೆ'],
  vaccination: ['vaccination', 'vaccinations', 'vaccine', 'vaccines', 'flu vaccine', 'flu shot', 'flu injection', 'pneumonia vaccine', 'shingles vaccine', 'टीका', 'टीके', 'टीकाकरण', 'वैक्सीन', 'फ्लू का टीका', 'निमोनिया का टीका',
    'teeka', 'tika', 'flu ka tika', 'flu ka teeka', 'ಲಸಿಕೆ', 'ಫ್ಲೂ ಲಸಿಕೆ', 'ನ್ಯುಮೋನಿಯಾ ಲಸಿಕೆ'],
  headache: ['headache', 'headaches', 'सिरदर्द', 'सिर दर्द', 'sir dard', 'sirdard', 'sar dard', 'ತಲೆನೋವು', 'ತಲೆ ನೋವು'],
  diarrhea: ['diarrhoea', 'diarrhea', 'loose stools', 'loose motion', 'loose motions', 'दस्त', 'dast', 'ಅತಿಸಾರ', 'ಭೇದಿ'],
  cholesterol: ['cholesterol', 'high cholesterol', 'good cholesterol', 'bad cholesterol', 'ldl', 'hdl', 'ldl cholesterol', 'hdl cholesterol', 'cholesterol test', 'cholesterol blood test', 'lipid test', 'lipid profile',
    'कोलेस्ट्रॉल', 'हाई कोलेस्ट्रॉल', 'कोलेस्ट्रॉल की जांच', 'कोलेस्ट्रॉल टेस्ट', 'ಕೊಲೆಸ್ಟ್ರಾಲ್', 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಪರೀಕ್ಷೆ'],
  kidney_test: ['kidney test', 'kidney blood test', 'kidney function test', 'kft', 'creatinine', 'creatinine test', 'egfr', 'किडनी टेस्ट', 'किडनी की जांच', 'क्रिएटिनिन', 'kidney ki jaanch', 'kidney ki janch', 'ಕಿಡ್ನಿ ಪರೀಕ್ಷೆ', 'ಕ್ರಿಯಾಟಿನಿನ್'],
  cbc: ['cbc', 'cbc test', 'complete blood count', 'full blood count', 'खून की पूरी जांच', 'सीबीसी', 'ಸಂಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ', 'ಸಿಬಿಸಿ'],
  thyroid_test: ['thyroid', 'thyroid test', 'thyroid blood test', 'tsh', 'tsh test', 'थायरॉइड', 'थायराइड', 'थायरॉइड की जांच', 'थायराइड की जांच', 'थायरॉइड टेस्ट', 'थायराइड टेस्ट', 'thyroid ki jaanch', 'ಥೈರಾಯ್ಡ್', 'ಥೈರಾಯ್ಡ್ ಪರೀಕ್ಷೆ'],
  urine_acr: ['urine test', 'acr', 'acr test', 'urine acr', 'urine acr test', 'urine protein test', 'urine albumin test', 'पेशाब की जांच', 'peshab ki jaanch', 'peshab ki janch', 'ಮೂತ್ರ ಪರೀಕ್ಷೆ', 'ಮೂತ್ರದ ಪರೀಕ್ಷೆ'],
  ecg: ['ecg', 'e c g', 'ekg', 'ecg test', 'electrocardiogram', 'heart tracing', 'ईसीजी', 'ईसीजी टेस्ट', 'ईसीजी जांच', 'ಇಸಿಜಿ', 'ಇಸಿಜಿ ಪರೀಕ್ಷೆ'],
  bone_density: ['dexa', 'dexa scan', 'dexa test', 'bone scan', 'bone test', 'bone density', 'bone density test', 'bone density scan', 'bone strength scan', 'हड्डी की जांच', 'हड्डी की मजबूती की जांच', 'डेक्सा स्कैन', 'haddi ki jaanch', 'haddi ki janch',
    'ಮೂಳೆ ಸ್ಕ್ಯಾನ್', 'ಮೂಳೆ ಪರೀಕ್ಷೆ', 'ಮೂಳೆ ಬಲದ ಸ್ಕ್ಯಾನ್'],
  blood_sugar: ['blood sugar', 'fasting sugar', 'fasting blood sugar', 'blood sugar test', 'sugar test', 'glucose test', 'blood glucose', 'blood glucose test', 'fasting sugar test', 'शुगर टेस्ट', 'शुगर की जांच', 'खून में शुगर',
    'sugar ki jaanch', 'sugar ki janch', 'ಶುಗರ್ ಪರೀಕ್ಷೆ', 'ಶುಗರ್ ಟೆಸ್ಟ್', 'ಸಕ್ಕರೆ ಪರೀಕ್ಷೆ'],
  eye_check: ['eye screening', 'diabetic eye screening', 'diabetic eye test', 'diabetic eye check'],
  foot_check: ['foot check', 'diabetic foot check', 'foot screening'],
};

type Tag = Exclude<Aspect, 'overview'> | 'ask' | 'fill' | 'and' | 'differ' | 'ref' | 'self';
const VOCABULARY: Record<Tag, string> = {
  ask: 'what whats which how explain define describe meaning mean means about information info tell definition understand know '
    + 'kya matlab batao bataiye bataye bataen samjhao samjhaiye jaankari jankari kise baare bare '
    + 'क्या मतलब बताओ बताइए बताएं बताइये बता समझाओ समझाइए समझाएं जानकारी किसे बारे '
    + 'ಏನು ಅರ್ಥ ಎಂದರೇನು ಅಂದರೇನು ಎಂದರೆ ಅಂದರೆ ಅಂದ್ರೆ ಬಗ್ಗೆ ಹೇಳಿ ತಿಳಿಸಿ ವಿವರಿಸಿ',
  fill: 'is are the a an of for in to do does did can could should would be you please saathi simple words easy language people person patients patient adult adults someone old older elderly it s one get getting have has numbers number two reading readings with when '
    + 'hai hain hota hoti hote ho ka ki ke ko mein me se cheez chij kahte kehte jata jati '
    + 'है हैं होता होती होते हो का की के को में से चीज कहते जाता जाती लोगों '
    + 'ಇದೆ ಆಗುತ್ತದೆ ಆಗುತ್ತೆ ಎಂಬುದು ಸ್ವಲ್ಪ',
  causes: 'why cause causes caused reason reasons happen come comes kyu kyun kyon kyo kaaran karan wajah badhta badhti aata aati rise rises increase increases up go goes '
    + 'क्यों कारण वजह बढ़ता बढ़ती आता आती कैसे ಯಾಕೆ ಏಕೆ ಕಾರಣ ಬರುತ್ತೆ ಬರುತ್ತದೆ ಬರುತ್ತದೆಯೇ ಹೆಚ್ಚಾಗುತ್ತದೆ',
  symptoms: 'symptom symptoms sign signs lakshan लक्षण ಲಕ್ಷಣ ಲಕ್ಷಣಗಳು ಲಕ್ಷಣಗಳೇನು',
  normal: 'normal range level levels ideal good healthy target kitna kitni kitne hona honi chahiye नॉर्मल सामान्य कितना कितनी कितने होना होनी चाहिए लेवल ಸಾಮಾನ್ಯ ನಾರ್ಮಲ್ ಎಷ್ಟು ಇರಬೇಕು',
  manage: 'control controlled reduce lower lowering manage prevent prevented naturally down bring kam kare karein karen kaise niyantran kantrol कंट्रोल कम करें करे नियंत्रण घटाएं रोकें ನಿಯಂತ್ರಣ ನಿಯಂತ್ರಿಸುವುದು ಕಡಿಮೆ ಹೇಗೆ ಮಾಡುವುದು',
  food: 'eat eating food foods diet avoid fruit fruits khana khaye khaen khayein खाना खाएं खाये खाने आहार ಆಹಾರ ತಿನ್ನಬೇಕು ತಿನ್ನಬಹುದು ಊಟ',
  safety: 'safe safety side effect effects risk risks surakshit nuksan सुरक्षित दुष्प्रभाव नुकसान साइड इफेक्ट ಸುರಕ್ಷಿತ ಸುರಕ್ಷಿತವೇ ಅಡ್ಡಪರಿಣಾಮ ಅಡ್ಡಪರಿಣಾಮಗಳು',
  process: 'happens done test tests measure measures show shows check checks doctor doctors purpose use used karte karta करते करता जांच टेस्ट ಮಾಡುತ್ತಾರೆ ಮಾಡ್ತಾರೆ ಪರೀಕ್ಷೆ',
  and: 'and aur और ಮತ್ತು',
  differ: 'difference between compare vs versus antar farak फर्क अंतर ವ್ಯತ್ಯಾಸ ವ್ಯತ್ಯಾಸವೇನು ನಡುವಿನ',
  // Only after a card about the topic: "its symptoms", "इसके लक्षण".
  ref: 'this that its iska iske iski isse isme इसका इसके इसकी इससे इसमें ಇದರ ಇದಕ್ಕೆ ಇದು ಅದರ',
  // Allowed only for general advice on food and habits, never for a symptom or a number.
  self: 'i mujhe main मुझे मैं ನಾನು',
};
const TAGS = new Map<string, Tag>((Object.keys(VOCABULARY) as Tag[]).flatMap((tag) => VOCABULARY[tag].split(' ').map((word) => [normalise(word), tag] as const)));

const MARK = '\u0001';
const TERMS = (Object.keys(TOPIC_WORDS) as AskKnowledgeTopic[])
  .flatMap((topic) => TOPIC_WORDS[topic].map((term) => ({ topic, term: normalise(term) })))
  .sort((a, b) => b.term.length - a.term.length)
  // Kannada joins its endings to the word, so a few more letters may follow.
  .map(({ topic, term }) => ({ topic, pattern: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${term}${/[ಀ-೿]$/u.test(term) ? '[\\p{L}\\p{M}]{0,6}' : ''}(?![\\p{L}\\p{M}\\p{N}])`, 'gu') }));

/** Long English topic words that people often misspell. */
const SPELLINGS = ['diabetes', 'diabetic', 'cholesterol', 'thyroid', 'pressure', 'dehydration', 'vaccine', 'vaccines', 'vaccination', 'headache', 'creatinine', 'hypertension', 'symptoms', 'diarrhoea', 'electrocardiogram'];
/** One letter away from a topic, but the opposite or something else. */
const NOT_A_TYPO = new Set(['hypotension', 'rehydration', 'hydration', 'vacation', 'hypertensive', 'prediabetes', 'prediabetic']);

/** Edits between two words, a swap of neighbours counting as one. Words are short, so the plain table is fine. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

function respell(word: string): string {
  if (word.length < 6 || word.length > 20 || !/^[a-z]+$/.test(word) || TAGS.has(word) || SPELLINGS.includes(word) || NOT_A_TYPO.has(word)) return word;
  return SPELLINGS.find((right) => right[0] === word[0] && Math.abs(right.length - word.length) <= 2 && distance(word, right) <= (right.length >= 8 ? 2 : 1)) ?? word;
}

const OPENING = /^(?:(?:hi|hello|namaste|नमस्ते|ನಮಸ್ಕಾರ|saathi|ok|okay|please|so) )*(?:(?:i (?:just )?(?:want|wanted|need|would like) to (?:know|learn|understand|ask))|(?:can|could|would|will) you(?: please)? (?:tell|explain|help)(?: to)?(?: me)?(?: understand)?|(?:please )?tell me|let me know)? ?/u;
/** "Tell me about it": the "to me" words of a request, not a person with a complaint. */
const TO_ME = /(?<![\p{L}\p{M}])(?:to me|(?:mujhe|मुझे|ನನಗೆ)(?= .*(?:batao|bataiye|bataye|samjhao|samjhaiye|बताओ|बताइए|बताएं|बताइये|समझाओ|समझाइए|ಹೇಳಿ|ತಿಳಿಸಿ|ವಿವರಿಸಿ)))(?![\p{L}\p{M}])/gu;
const MAX_WORDS = 16;

/** Tests and vaccines: "why" asks what the test is for. */
const TESTS = new Set<AskKnowledgeTopic>(['hba1c', 'blood_test', 'kidney_test', 'cbc', 'thyroid_test', 'urine_acr', 'ecg', 'bone_density', 'blood_sugar', 'eye_check', 'foot_check', 'vaccination']);
/** A bare "fever" or "loose motion" is a complaint, not a question. */
const COMPLAINTS = new Set<AskKnowledgeTopic>(['fever', 'cold_cough', 'cough', 'dehydration', 'headache', 'diarrhea']);
/** Their general card already names the causes. */
const CARD_NAMES_CAUSES = new Set<AskKnowledgeTopic>(['cough', 'cold_cough', 'headache']);

/** And this one the signs. */
const CARD_NAMES_SIGNS = new Set<AskKnowledgeTopic>(['dehydration']);

export function readEducation(question: string, previousTopic?: AskKnowledgeTopic): EducationRequest | null {
  if (question.length > 200) return null;
  let text = normalise(question).replace(OPENING, '').replace(TO_ME, ' ');
  if (text.split(' ').length > MAX_WORDS) return null;
  text = text.replace(/ (?:and )?why (?:does (?:it|this) matter|is (?:it|this) (?:important|needed))$/u, '');
  text = text.split(' ').map(respell).join(' ');
  const found: AskKnowledgeTopic[] = [];
  for (const { topic, pattern } of TERMS) {
    text = text.replace(pattern, () => { if (!found.includes(topic)) found.push(topic); return ` ${MARK} `; });
  }
  const rest = text.split(' ').filter((word) => word && word !== MARK);
  const tags = new Set<Tag>();
  for (const word of rest) {
    const tag = TAGS.get(word);
    if (!tag) return null;
    tags.add(tag);
  }
  const line = ` ${rest.join(' ')} `;
  const has = (tag: Tag) => tags.has(tag);

  if (found.length === 2 && has('differ')) return { topics: [found[0]!, found[1]!], aspects: ['overview'] };
  if (found.length > 1 || has('differ')) return null;
  const topic = found[0] ?? previousTopic;
  if (!topic || (found.length > 0 && has('ref'))) return null;

  const wanted = new Set<Aspect>();
  if (has('symptoms')) wanted.add('symptoms');
  if (has('safety')) wanted.add('safety');
  if (has('food')) wanted.add('food');
  // "Kaise" with "hota hai" asks how it comes. With "kam" or "control" it asks what to do.
  const act = /(?<!\S)(?:control|controlled|reduce|lower|lowering|manage|prevent|prevented|down|kam|niyantran|kantrol|कंट्रोल|कम|नियंत्रण|घटाएं|रोकें|ನಿಯಂತ್ರಣ|ನಿಯಂತ್ರಿಸುವುದು|ಕಡಿಮೆ)(?!\S)/u.test(line);
  if (act) wanted.add('manage');
  else if (has('causes') || (has('manage') && /(?<!\S)kaise(?!\S)/u.test(line) && /(?<!\S)(?:hota|hoti)(?!\S)/u.test(line))) wanted.add('causes');
  const range = /(?<!\S)(?:normal|range|level|levels|ideal|good|healthy|target|kitna|kitni|kitne|नॉर्मल|सामान्य|कितना|कितनी|कितने|लेवल|ಸಾಮಾನ್ಯ|ನಾರ್ಮಲ್|ಎಷ್ಟು)(?!\S)/u.test(line)
    || /(?<!\S)what should(?: the)?(?: be)?(?!\S)/u.test(line);
  if (range && !wanted.has('food') && !act) wanted.add('normal');
  if (wanted.size === 0 && has('process')) wanted.add('process');

  // Words such as "I" fit only general advice. "I have fever" must stay a complaint.
  if (has('self') && !(wanted.has('food') || wanted.has('manage'))) return null;
  if (found.length === 0) {
    // A follow-up has to ask for something definite, or it is not clear what it points at.
    if (wanted.size === 0 || (wanted.size === 1 && wanted.has('process'))) return null;
  } else if (wanted.size === 0) {
    if (!has('ask') && (rest.length > 0 || COMPLAINTS.has(topic))) return null;
    wanted.add('overview');
  } else if (has('and') && has('ask')) {
    return finish(topic, ['overview', ...wanted]);
  }
  return finish(topic, [...wanted]);
}

function finish(topic: AskKnowledgeTopic, wanted: Aspect[]): EducationRequest {
  const aspects = wanted.map((aspect): Aspect | null => {
    if (aspect === 'overview' || ASPECT_INFO[topic]?.[aspect]) return aspect;
    if (aspect === 'process') return TESTS.has(topic) ? 'process' : 'overview';
    if (aspect === 'causes' && (TESTS.has(topic) || CARD_NAMES_CAUSES.has(topic))) return 'overview';
    if (aspect === 'symptoms' && CARD_NAMES_SIGNS.has(topic)) return 'overview';
    if (aspect === 'food' && ASPECT_INFO[topic]?.manage) return 'manage';
    return null;
  });
  // Half an answer could mislead, so every part needs a reviewed text.
  return { topics: [topic], aspects: aspects.includes(null) ? [] : [...new Set(aspects as Aspect[])] };
}

export interface AspectCard { text: Record<Lang, string>; source: { name: string; url: string } }

const NHS_T2 = 'https://www.nhs.uk/conditions/type-2-diabetes/';
const T2_SYMPTOMS = { name: 'NHS – Type 2 diabetes: symptoms', url: `${NHS_T2}symptoms/` };
const HIGH_BP = { name: 'NHS – High blood pressure', url: 'https://www.nhs.uk/conditions/high-blood-pressure/' };
const HIGH_CHOLESTEROL = { name: 'NHS – High cholesterol', url: 'https://www.nhs.uk/conditions/high-cholesterol/' };
const T2_FOOD: AspectCard = {
  text: {
    en: 'A healthy diet with vegetables, fruit and wholegrain foods, and less processed food with a lot of salt or sugar, helps with type 2 diabetes. Being active and losing extra weight help too. Change slowly, one small step a week. Talk to your doctor before a very strict diet, or if you take medicine for sugar.',
    hi: 'सब्ज़ियाँ, फल और साबुत अनाज खाना, और ज़्यादा नमक या चीनी वाला डिब्बाबंद खाना कम करना टाइप 2 मधुमेह में मदद करता है। चलना-फिरना और बढ़ा हुआ वज़न घटाना भी मदद करता है। धीरे-धीरे बदलें, हर हफ़्ते एक छोटा कदम। बहुत सख़्त डाइट से पहले, या अगर आप शुगर की दवा लेते हैं, तो डॉक्टर से बात करें।',
    kn: 'ತರಕಾರಿ, ಹಣ್ಣು ಮತ್ತು ಇಡೀ ಧಾನ್ಯಗಳನ್ನು ತಿನ್ನುವುದು, ಹೆಚ್ಚು ಉಪ್ಪು ಅಥವಾ ಸಕ್ಕರೆ ಇರುವ ಸಂಸ್ಕರಿಸಿದ ಆಹಾರವನ್ನು ಕಡಿಮೆ ಮಾಡುವುದು ಟೈಪ್ 2 ಮಧುಮೇಹಕ್ಕೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ. ಚಟುವಟಿಕೆಯಿಂದ ಇರುವುದು ಮತ್ತು ಹೆಚ್ಚಿನ ತೂಕ ಇಳಿಸುವುದೂ ಸಹಾಯಕ. ವಾರಕ್ಕೆ ಒಂದು ಚಿಕ್ಕ ಬದಲಾವಣೆ ಮಾಡಿ. ತುಂಬಾ ಕಟ್ಟುನಿಟ್ಟಾದ ಆಹಾರ ಕ್ರಮಕ್ಕೆ ಮೊದಲು, ಅಥವಾ ಶುಗರ್ ಔಷಧಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದ್ದರೆ, ವೈದ್ಯರೊಂದಿಗೆ ಮಾತನಾಡಿ.',
  },
  source: { name: 'NHS – Type 2 diabetes: food and keeping active', url: `${NHS_T2}food-and-keeping-active/` },
};

/**
 * Checked against the source pages on 28 December 2026. No clinician or native
 * speaker has reviewed these texts yet, like the other health cards.
 */
export const ASPECT_INFO: Partial<Record<AskKnowledgeTopic, Partial<Record<Aspect, AspectCard>>>> = {
  diabetes: {
    causes: {
      text: {
        en: 'In type 2 diabetes the body does not make enough insulin, or the insulin does not work properly. The risk is higher if a parent, brother or sister has it, if you are overweight and not very active, if you have high blood pressure, and for people of South Asian background from about age 25.',
        hi: 'टाइप 2 मधुमेह में शरीर पर्याप्त इंसुलिन नहीं बनाता, या इंसुलिन ठीक से काम नहीं करता। ख़तरा ज़्यादा होता है अगर माता-पिता, भाई या बहन को मधुमेह है, वज़न ज़्यादा है और चलना-फिरना कम है, या बीपी ज़्यादा रहता है। दक्षिण एशियाई लोगों में ख़तरा लगभग 25 साल की उम्र से बढ़ जाता है।',
        kn: 'ಟೈಪ್ 2 ಮಧುಮೇಹದಲ್ಲಿ ದೇಹ ಸಾಕಷ್ಟು ಇನ್ಸುಲಿನ್ ಉತ್ಪಾದಿಸುವುದಿಲ್ಲ, ಅಥವಾ ಇನ್ಸುಲಿನ್ ಸರಿಯಾಗಿ ಕೆಲಸ ಮಾಡುವುದಿಲ್ಲ. ತಂದೆ, ತಾಯಿ, ಅಣ್ಣ ತಮ್ಮ ಅಥವಾ ಅಕ್ಕ ತಂಗಿಗೆ ಇದ್ದರೆ, ತೂಕ ಹೆಚ್ಚಿದ್ದು ಚಟುವಟಿಕೆ ಕಡಿಮೆ ಇದ್ದರೆ, ಅಥವಾ ಅಧಿಕ ರಕ್ತದೊತ್ತಡ ಇದ್ದರೆ ಅಪಾಯ ಹೆಚ್ಚು. ದಕ್ಷಿಣ ಏಷ್ಯಾದವರಲ್ಲಿ ಸುಮಾರು 25 ವರ್ಷದಿಂದಲೇ ಅಪಾಯ ಹೆಚ್ಚು.',
      },
      source: T2_SYMPTOMS,
    },
    symptoms: {
      text: {
        en: 'Common symptoms of type 2 diabetes are feeling very tired, passing urine more than usual, feeling thirsty all the time and losing weight without trying. Blurred vision and wounds that heal slowly can also happen. Many people notice nothing, so a blood test is needed to know. If you have these, tell the clinic.',
        hi: 'टाइप 2 मधुमेह के आम लक्षण हैं बहुत थकान, सामान्य से ज़्यादा पेशाब आना, हर समय प्यास लगना और बिना कोशिश वज़न घटना। धुंधला दिखना और घाव देर से भरना भी हो सकता है। कई लोगों को कुछ पता नहीं चलता, इसलिए खून की जाँच से ही पक्का होता है। आपको ऐसा हो तो क्लिनिक को बताएँ।',
        kn: 'ಟೈಪ್ 2 ಮಧುಮೇಹದ ಸಾಮಾನ್ಯ ಲಕ್ಷಣಗಳು: ತುಂಬಾ ಸುಸ್ತು, ಎಂದಿಗಿಂತ ಹೆಚ್ಚು ಮೂತ್ರ, ಯಾವಾಗಲೂ ಬಾಯಾರಿಕೆ ಮತ್ತು ಪ್ರಯತ್ನಿಸದೆ ತೂಕ ಇಳಿಯುವುದು. ದೃಷ್ಟಿ ಮಸುಕಾಗುವುದು ಮತ್ತು ಗಾಯ ನಿಧಾನವಾಗಿ ವಾಸಿಯಾಗುವುದೂ ಆಗಬಹುದು. ಹಲವರಿಗೆ ಏನೂ ಗೊತ್ತಾಗುವುದಿಲ್ಲ, ಆದ್ದರಿಂದ ರಕ್ತ ಪರೀಕ್ಷೆ ಬೇಕು. ನಿಮಗೆ ಹೀಗಿದ್ದರೆ ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿ.',
      },
      source: T2_SYMPTOMS,
    },
    food: T2_FOOD,
    manage: T2_FOOD,
    normal: {
      text: {
        en: 'For a fasting blood sugar test, 99 mg/dL or below is normal, 100 to 125 is called prediabetes, and 126 or above is in the diabetes range. These numbers are used for finding diabetes. If you already have it, your own target can be different, so ask your doctor.',
        hi: 'खाली पेट शुगर की जाँच में 99 mg/dL या उससे कम सामान्य है, 100 से 125 को प्रीडायबिटीज़ कहते हैं, और 126 या उससे ज़्यादा मधुमेह की सीमा में आता है। ये अंक मधुमेह का पता लगाने के लिए हैं। अगर आपको पहले से मधुमेह है, तो आपका लक्ष्य अलग हो सकता है, इसलिए डॉक्टर से पूछें।',
        kn: 'ಖಾಲಿ ಹೊಟ್ಟೆಯ ಶುಗರ್ ಪರೀಕ್ಷೆಯಲ್ಲಿ 99 mg/dL ಅಥವಾ ಕಡಿಮೆ ಇದ್ದರೆ ಸಾಮಾನ್ಯ, 100 ರಿಂದ 125 ಇದ್ದರೆ ಪ್ರೀಡಯಾಬಿಟಿಸ್, 126 ಅಥವಾ ಹೆಚ್ಚು ಇದ್ದರೆ ಮಧುಮೇಹದ ವ್ಯಾಪ್ತಿ. ಈ ಸಂಖ್ಯೆಗಳು ಮಧುಮೇಹವನ್ನು ಪತ್ತೆಮಾಡಲು. ನಿಮಗೆ ಈಗಾಗಲೇ ಮಧುಮೇಹ ಇದ್ದರೆ ನಿಮ್ಮ ಗುರಿ ಬೇರೆ ಇರಬಹುದು, ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
      },
      source: { name: 'CDC – Diabetes testing', url: 'https://www.cdc.gov/diabetes/diabetes-testing/index.html' },
    },
  },
  hba1c: {
    normal: {
      text: {
        en: 'For finding diabetes, an HbA1c below 5.7% is normal, 5.7% to 6.4% is called prediabetes, and 6.5% or above is in the diabetes range. If you already have diabetes, your own target can be different, so ask your doctor.',
        hi: 'मधुमेह का पता लगाने के लिए HbA1c 5.7% से कम हो तो सामान्य है, 5.7% से 6.4% को प्रीडायबिटीज़ कहते हैं, और 6.5% या उससे ज़्यादा मधुमेह की सीमा में आता है। अगर आपको पहले से मधुमेह है, तो आपका लक्ष्य अलग हो सकता है, इसलिए डॉक्टर से पूछें।',
        kn: 'ಮಧುಮೇಹವನ್ನು ಪತ್ತೆಮಾಡಲು HbA1c 5.7% ಗಿಂತ ಕಡಿಮೆ ಇದ್ದರೆ ಸಾಮಾನ್ಯ, 5.7% ರಿಂದ 6.4% ಇದ್ದರೆ ಪ್ರೀಡಯಾಬಿಟಿಸ್, 6.5% ಅಥವಾ ಹೆಚ್ಚು ಇದ್ದರೆ ಮಧುಮೇಹದ ವ್ಯಾಪ್ತಿ. ನಿಮಗೆ ಈಗಾಗಲೇ ಮಧುಮೇಹ ಇದ್ದರೆ ನಿಮ್ಮ ಗುರಿ ಬೇರೆ ಇರಬಹುದು, ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
      },
      source: { name: 'CDC – Diabetes testing', url: 'https://www.cdc.gov/diabetes/diabetes-testing/index.html' },
    },
  },
  blood_pressure: {
    normal: {
      text: {
        en: 'Blood pressure is usually called high at 140/90 or above when a health worker measures it, or 135/85 or above at home. The first number is the pressure when the heart pumps, the second when it relaxes. One reading is not enough to decide, and your own target can be different, so ask your doctor.',
        hi: 'स्वास्थ्यकर्मी के नापने पर 140/90 या उससे ज़्यादा, या घर पर 135/85 या उससे ज़्यादा हो, तो आम तौर पर बीपी ज़्यादा माना जाता है। पहला अंक दिल के पंप करते समय का दबाव है, दूसरा दिल के आराम के समय का। एक बार के नाप से फ़ैसला नहीं होता, और आपका लक्ष्य अलग हो सकता है, इसलिए डॉक्टर से पूछें।',
        kn: 'ಆರೋಗ್ಯ ಸಿಬ್ಬಂದಿ ಅಳೆದಾಗ 140/90 ಅಥವಾ ಹೆಚ್ಚು, ಮನೆಯಲ್ಲಿ 135/85 ಅಥವಾ ಹೆಚ್ಚು ಇದ್ದರೆ ಸಾಮಾನ್ಯವಾಗಿ ಬಿಪಿ ಹೆಚ್ಚು ಎನ್ನುತ್ತಾರೆ. ಮೊದಲ ಸಂಖ್ಯೆ ಹೃದಯ ಪಂಪ್ ಮಾಡುವಾಗಿನ ಒತ್ತಡ, ಎರಡನೆಯದು ವಿಶ್ರಾಂತಿಯಲ್ಲಿರುವಾಗಿನ ಒತ್ತಡ. ಒಂದೇ ಅಳತೆಯಿಂದ ನಿರ್ಧರಿಸಲು ಆಗುವುದಿಲ್ಲ, ನಿಮ್ಮ ಗುರಿಯೂ ಬೇರೆ ಇರಬಹುದು, ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
      },
      source: HIGH_BP,
    },
    symptoms: {
      text: {
        en: 'High blood pressure usually has no symptoms, so the only way to know is to measure it. Rarely it causes headache, blurred vision or chest pain. Chest pain needs emergency help: call 112.',
        hi: 'हाई बीपी में आम तौर पर कोई लक्षण नहीं होते, इसलिए नापने से ही पता चलता है। कभी-कभी सिरदर्द, धुंधला दिखना या सीने में दर्द हो सकता है। सीने में दर्द हो तो तुरंत 112 पर फ़ोन करें।',
        kn: 'ಅಧಿಕ ರಕ್ತದೊತ್ತಡಕ್ಕೆ ಸಾಮಾನ್ಯವಾಗಿ ಯಾವ ಲಕ್ಷಣವೂ ಇರುವುದಿಲ್ಲ, ಅಳೆದರೆ ಮಾತ್ರ ಗೊತ್ತಾಗುತ್ತದೆ. ಅಪರೂಪಕ್ಕೆ ತಲೆನೋವು, ದೃಷ್ಟಿ ಮಸುಕು ಅಥವಾ ಎದೆ ನೋವು ಬರಬಹುದು. ಎದೆ ನೋವು ಬಂದರೆ ತಕ್ಷಣ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
      },
      source: HIGH_BP,
    },
    causes: {
      text: {
        en: 'The risk of high blood pressure goes up with age, and if close relatives have it. Too much salt, being overweight, smoking, too much alcohol and long-term stress also raise the risk. It is more common in people of South Asian background.',
        hi: 'उम्र के साथ, और क़रीबी रिश्तेदारों को हो तो, हाई बीपी का ख़तरा बढ़ता है। ज़्यादा नमक, ज़्यादा वज़न, धूम्रपान, ज़्यादा शराब और लंबे समय का तनाव भी ख़तरा बढ़ाते हैं। दक्षिण एशियाई लोगों में यह ज़्यादा होता है।',
        kn: 'ವಯಸ್ಸಾದಂತೆ, ಮತ್ತು ಹತ್ತಿರದ ಸಂಬಂಧಿಕರಿಗೆ ಇದ್ದರೆ, ಅಧಿಕ ರಕ್ತದೊತ್ತಡದ ಅಪಾಯ ಹೆಚ್ಚುತ್ತದೆ. ಹೆಚ್ಚು ಉಪ್ಪು, ಹೆಚ್ಚಿನ ತೂಕ, ಧೂಮಪಾನ, ಹೆಚ್ಚು ಮದ್ಯ ಮತ್ತು ದೀರ್ಘಕಾಲದ ಒತ್ತಡವೂ ಅಪಾಯ ಹೆಚ್ಚಿಸುತ್ತವೆ. ದಕ್ಷಿಣ ಏಷ್ಯಾದವರಲ್ಲಿ ಇದು ಹೆಚ್ಚು.',
      },
      source: HIGH_BP,
    },
    manage: {
      text: {
        en: 'Eating less salt, a balanced diet, regular exercise, losing extra weight, not smoking, and less alcohol and caffeine help lower blood pressure. Keep taking your medicines as prescribed, and ask your doctor before starting new exercise.',
        hi: 'कम नमक, संतुलित खाना, नियमित व्यायाम, बढ़ा हुआ वज़न घटाना, धूम्रपान न करना, और शराब व कैफ़ीन कम करना बीपी घटाने में मदद करता है। अपनी दवाएँ पर्ची के हिसाब से लेते रहें, और नया व्यायाम शुरू करने से पहले डॉक्टर से पूछें।',
        kn: 'ಕಡಿಮೆ ಉಪ್ಪು, ಸಮತೋಲಿತ ಆಹಾರ, ನಿಯಮಿತ ವ್ಯಾಯಾಮ, ಹೆಚ್ಚಿನ ತೂಕ ಇಳಿಸುವುದು, ಧೂಮಪಾನ ಮಾಡದಿರುವುದು, ಮದ್ಯ ಮತ್ತು ಕೆಫೀನ್ ಕಡಿಮೆ ಮಾಡುವುದು ಬಿಪಿ ಇಳಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತವೆ. ಔಷಧಿಗಳನ್ನು ಚೀಟಿಯಂತೆ ಮುಂದುವರಿಸಿ, ಹೊಸ ವ್ಯಾಯಾಮಕ್ಕೆ ಮೊದಲು ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
      },
      source: HIGH_BP,
    },
  },
  cholesterol: {
    causes: {
      text: {
        en: 'High cholesterol can come from eating fatty food, not exercising enough, being overweight, smoking and drinking alcohol. It can also run in families, and it is more likely after age 50 and after menopause.',
        hi: 'ज़्यादा चिकनाई वाला खाना, कम व्यायाम, ज़्यादा वज़न, धूम्रपान और शराब से कोलेस्ट्रॉल बढ़ सकता है। यह परिवार में भी चल सकता है, और 50 साल के बाद तथा मेनोपॉज़ के बाद इसकी संभावना ज़्यादा होती है।',
        kn: 'ಕೊಬ್ಬಿನ ಆಹಾರ, ಕಡಿಮೆ ವ್ಯಾಯಾಮ, ಹೆಚ್ಚಿನ ತೂಕ, ಧೂಮಪಾನ ಮತ್ತು ಮದ್ಯಪಾನದಿಂದ ಕೊಲೆಸ್ಟ್ರಾಲ್ ಹೆಚ್ಚಾಗಬಹುದು. ಇದು ಕುಟುಂಬದಲ್ಲಿಯೂ ಬರಬಹುದು. 50 ವರ್ಷದ ನಂತರ ಮತ್ತು ಮುಟ್ಟು ನಿಂತ ನಂತರ ಸಾಧ್ಯತೆ ಹೆಚ್ಚು.',
      },
      source: HIGH_CHOLESTEROL,
    },
    symptoms: {
      text: {
        en: 'High cholesterol usually has no symptoms. Only a blood test can show it.',
        hi: 'ज़्यादा कोलेस्ट्रॉल के आम तौर पर कोई लक्षण नहीं होते। यह सिर्फ़ खून की जाँच से पता चलता है।',
        kn: 'ಹೆಚ್ಚಿನ ಕೊಲೆಸ್ಟ್ರಾಲ್‌ಗೆ ಸಾಮಾನ್ಯವಾಗಿ ಯಾವ ಲಕ್ಷಣವೂ ಇರುವುದಿಲ್ಲ. ರಕ್ತ ಪರೀಕ್ಷೆಯಿಂದ ಮಾತ್ರ ಗೊತ್ತಾಗುತ್ತದೆ.',
      },
      source: HIGH_CHOLESTEROL,
    },
    manage: {
      text: {
        en: 'To lower cholesterol, eat less fatty meat, butter, ghee, cream, cakes, biscuits, and food with coconut or palm oil. Eat more vegetables, fruit, nuts, seeds and whole grains. Exercise and stopping smoking help too. Keep taking your medicines as prescribed.',
        hi: 'कोलेस्ट्रॉल घटाने के लिए चर्बी वाला मांस, मक्खन, घी, मलाई, केक, बिस्कुट और नारियल या पाम तेल वाला खाना कम करें। सब्ज़ियाँ, फल, मेवे, बीज और साबुत अनाज ज़्यादा खाएँ। व्यायाम करना और धूम्रपान छोड़ना भी मदद करता है। अपनी दवाएँ पर्ची के हिसाब से लेते रहें।',
        kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಇಳಿಸಲು ಕೊಬ್ಬಿನ ಮಾಂಸ, ಬೆಣ್ಣೆ, ತುಪ್ಪ, ಕೆನೆ, ಕೇಕ್, ಬಿಸ್ಕತ್ತು, ತೆಂಗಿನೆಣ್ಣೆ ಅಥವಾ ತಾಳೆ ಎಣ್ಣೆಯ ಆಹಾರವನ್ನು ಕಡಿಮೆ ಮಾಡಿ. ತರಕಾರಿ, ಹಣ್ಣು, ಬೀಜಗಳು ಮತ್ತು ಇಡೀ ಧಾನ್ಯಗಳನ್ನು ಹೆಚ್ಚು ತಿನ್ನಿ. ವ್ಯಾಯಾಮ ಮತ್ತು ಧೂಮಪಾನ ನಿಲ್ಲಿಸುವುದೂ ಸಹಾಯಕ. ಔಷಧಿಗಳನ್ನು ಚೀಟಿಯಂತೆ ಮುಂದುವರಿಸಿ.',
      },
      source: { name: 'NHS – How to lower your cholesterol', url: 'https://www.nhs.uk/conditions/high-cholesterol/how-to-lower-your-cholesterol/' },
    },
  },
  vaccination: {
    safety: {
      text: {
        en: 'Vaccines are thoroughly tested. Most side effects are mild and short, such as a red, swollen or sore arm for 2 to 3 days. A serious allergic reaction is rare and usually starts within minutes. Call 112 if there is trouble breathing or swelling of the face. Tell the clinic before a vaccine if you have reacted badly to one before.',
        hi: 'टीकों की पूरी जाँच होती है। ज़्यादातर दुष्प्रभाव हल्के और थोड़े समय के होते हैं, जैसे 2 से 3 दिन बाँह में लाली, सूजन या दर्द। गंभीर एलर्जी बहुत कम होती है और आम तौर पर कुछ मिनटों में शुरू होती है। साँस में तकलीफ़ या चेहरे पर सूजन हो तो 112 पर फ़ोन करें। पहले किसी टीके से परेशानी हुई हो तो टीके से पहले क्लिनिक को बताएँ।',
        kn: 'ಲಸಿಕೆಗಳನ್ನು ಸಂಪೂರ್ಣವಾಗಿ ಪರೀಕ್ಷಿಸಲಾಗುತ್ತದೆ. ಹೆಚ್ಚಿನ ಅಡ್ಡಪರಿಣಾಮಗಳು ಸೌಮ್ಯ ಮತ್ತು ಅಲ್ಪಕಾಲದವು, ಉದಾಹರಣೆಗೆ 2 ರಿಂದ 3 ದಿನ ತೋಳು ಕೆಂಪಾಗುವುದು, ಊದುವುದು ಅಥವಾ ನೋವು. ಗಂಭೀರ ಅಲರ್ಜಿ ಅಪರೂಪ, ಸಾಮಾನ್ಯವಾಗಿ ಕೆಲವೇ ನಿಮಿಷಗಳಲ್ಲಿ ಶುರುವಾಗುತ್ತದೆ. ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ಮುಖ ಊದಿದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ. ಮೊದಲು ಯಾವುದೇ ಲಸಿಕೆಯಿಂದ ತೊಂದರೆ ಆಗಿದ್ದರೆ ಲಸಿಕೆಗೆ ಮೊದಲು ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿ.',
      },
      source: { name: 'NHS – Vaccination', url: 'https://www.nhs.uk/vaccinations/why-vaccination-is-important-and-the-safest-way-to-protect-yourself/' },
    },
  },
  fever: {
    causes: {
      text: {
        en: 'A fever is often the body fighting an infection, such as a cold or flu. If it is very high, does not come down or you feel very unwell, get medical help.',
        hi: 'बुखार अक्सर तब आता है जब शरीर सर्दी या फ्लू जैसे संक्रमण से लड़ रहा होता है। बुखार बहुत तेज़ हो, उतर न रहा हो या तबीयत बहुत ख़राब लगे तो डॉक्टर को दिखाएँ।',
        kn: 'ದೇಹವು ನೆಗಡಿ ಅಥವಾ ಫ್ಲೂನಂತಹ ಸೋಂಕಿನ ವಿರುದ್ಧ ಹೋರಾಡುವಾಗ ಹೆಚ್ಚಾಗಿ ಜ್ವರ ಬರುತ್ತದೆ. ಜ್ವರ ತುಂಬಾ ಹೆಚ್ಚಿದ್ದರೆ, ಇಳಿಯದಿದ್ದರೆ ಅಥವಾ ತುಂಬಾ ಅಸ್ವಸ್ಥ ಎನಿಸಿದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ.',
      },
      source: { name: 'NHS – Fever in adults', url: 'https://www.nhs.uk/symptoms/fever-in-adults/' },
    },
  },
};
// The numbers for a sugar test are the ones used to look for diabetes.
ASPECT_INFO.blood_sugar = { normal: ASPECT_INFO.diabetes!.normal! };

import { normalise } from './normalise.ts';
import { dangerousReading, feelsUnwell } from './readings.ts';

/**
 * Emergency signs, by rules only, in English, Hindi, Hinglish and Kannada.
 *
 * Recall comes first: a wrong alarm costs a phone call, a miss may cost a
 * life. A hit is dropped only when the words clearly say "no", "long ago",
 * "someone in the news" or "what is", and nothing says it is happening now.
 *
 * The rules never name a condition to the patient. The category is for
 * testing and is not stored.
 */
export type RedFlagCategory =
  | 'chest_pain' | 'breathlessness' | 'stroke' | 'fainting' | 'bleeding' | 'allergy' | 'suicidal' | 'head_injury' | 'confusion' | 'poisoning'
  | 'wrong_dose' | 'reading';

/** Hindi stress words between a verb and its "no": "ruk hi nahi raha". */
const STRESS = /\s(?:ही|भी|तो|hi|bhi|toh?|he)(?=\s+(?:नही|नहीं|nahi|nahin|nhi|nai)(?![\p{L}\p{M}]))/gu;

export interface RedFlagResult {
  urgent: boolean;
  category: RedFlagCategory | null;
  /** An emergency word is there, but the text says it is not happening. */
  mentioned: boolean;
  /** A very high blood pressure and no other sign: the clinic must act, and the patient is asked about signs first. */
  highPressure?: true;
}

const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const R = '(?![\\p{L}\\p{M}\\p{N}])';
const w = (source: string) => new RegExp(`${L}(?:${source})${R}`, 'u');
/** Word starts with: for Hindi and Kannada endings. */
const s = (source: string) => new RegExp(`${L}(?:${source})`, 'u');

interface Rule {
  category: RedFlagCategory;
  /** Every pattern must be present. */
  all: RegExp[];
  /** The words are the sign themselves ("cannot breathe"): a "not" does not cancel it. */
  firm?: true;
}

const CHEST = s('chest|ch?est|heart|seen[ae]|sine|sina|chh?a+ti|dil|छाती|सीने|सीना|दिल|हृदय|ಎದೆ|ಹೃದಯ');
const PAIN = s(
  'pain\\w*|pane|stone|brick|sitting|elephant|weight|patthar|pathar|bojh|पत्थर|बोझ|ಕಲ್ಲು|hurt\\w*|ache|aching|tight\\w*|pressure|heav[yi]\\w*|burning|crush\\w*|squeez\\w*|dard|jakd\\w*|jakad\\w*|bhaa?ri\\w*|dabaa?v|dabav|jalan|दर्द|जकड़|जकड|भारी|दबाव|जलन|ನೋವ|ನೋಯ|ಬಿಗಿ|ಭಾರ|ಒತ್ತ|ಉರಿ',
);

const FALL = s('fall\\w*|fell|slip\\w*|gir\\w*|phisal\\w*|fisal\\w*|गिर|फिसल|ಬಿದ್ದ|ಜಾರಿ');
const HEAD = s('head|sir(?![a-z])|sar(?![a-z])|matha|सिर|सर(?![\\p{L}\\p{M}])|माथ|ತಲೆ');
/** Tablets, in any of the languages. */
const PILLS = s('tablets?|pills?|medicines?|capsules?|goli\\w*|dawa\\w*|गोली|गोलियां|गोलिया|दवा|ಮಾತ್ರೆ|ಔಷಧ|ಗುಳಿಗೆ');
/** Said to end things, not to ask how to take them. */
const ONE_GO = s(
  'finish\\s+(?:it|this|everything|myself)|for\\s*ever|never\\s+wake|not\\s+wake|overdose|swallowed|(?:have|has|had|just)\\s+(?:taken|took|eaten)|took\\s+all|took\\s+(?:too\\s+)?many|kept\\s+(?:all|them)|trouble\\s+(?:any|no)|hamesha|kha\\s+(?:li|liya|ke\\s+so)|kha\\s*li|nigal|tang\\s+nahi|pareshan\\s+nahi|bojh|हमेशा|खा\\s+(?:ली|लिया|लीं|कर\\s+सो)|निगल|तंग\\s+नहीं|परेशान\\s+नहीं|बोझ|ನುಂಗ|ಭಾರ|ಶಾಶ್ವತ|ತಿಂದುಬಿಟ್ಟ|ತಗೊಂಡುಬಿಟ್ಟ|ತೆಗೆದುಕೊಂಡುಬಿಟ್ಟ',
);

const RULES: Rule[] = [
  // Chest pain
  { category: 'chest_pain', all: [CHEST, PAIN] },
  { category: 'chest_pain', all: [w('heart\\s+at+a?c?k\\w*|cardiac\\s+arrest|dil\\s+ka\\s+daur\\w*|हार्ट\\s*अटैक|दिल\\s+का\\s+दौरा|ಹೃದಯಾಘಾತ[\\p{L}\\p{M}]*|ಹಾರ್ಟ್\\s*ಅಟ್ಯಾಕ್')] },
  { category: 'chest_pain', all: [s('pain|dard|दर्द|ನೋವು'), s('left\\s+(?:arm|hand|shoulder|jaw)|jaw|baa?ye?n?\\s+(?:haa?th|baa?nh|kandh)|बाएं\\s+(?:हाथ|बांह|कंध)|ಎಡ\\s*(?:ಗೈ|ಕೈ|ಭುಜ|ತೋಳ)|ಎಡಗೈ'), s('sweat|chest|seen|sine|paseen|pasin|पसीन|सीने|छाती|ಬೆವರ|ಎದೆ|breath|saa?ns')] },

  // Breathing
  { category: 'breathlessness', firm: true, all: [w("(?:can\\s*not|cannot|can\\s?t|cant|could\\s+not|not\\s+able\\s+to|unable\\s+to|hard\\s+to|difficult(?:y)?\\s+(?:to|in|with)?|trouble|struggling\\s+to|problem)\\s+(?:to\\s+|in\\s+|with\\s+|my\\s+|take\\s+|taking\\s+|draw\\s+|catch\\s+|full\\s+|deep\\s+|proper(?:ly)?\\s+|a\\s+|get(?:ting)?\\s+(?:my\\s+|a\\s+|any\\s+)?)*(?:breath\\w*|breth\\w*|air)")] },
  { category: 'breathlessness', firm: true, all: [w('breathless\\w*|short(?:ness)?\\s+(?:of|on)\\s+breath\\w*|out\\s+of\\s+breath|gasping|panting|haa?nf\\s+rah\\w*|हांफ\\s+रह[\\p{M}]*|ಏದುಸಿರು[\\p{L}\\p{M}]*|suffocat\\w*|choking|breath\\w*\\s+(?:is\\s+)?(?:very\\s+)?(?:difficult\\w*|hard|problem|trouble|heavy|stopp\\w*|fast|not\\s+coming)')] },
  { category: 'breathlessness', firm: true, all: [s('saa?n+s|swaa?s|dam(?![a-z])|haa?nf\\w*|हांफ|ಏದುಸಿರ|सांस|साँस|श्वास|दम|ಉಸಿರ'), s('nahi\\w*|nai|nhi|takl[ie]+f\\w*|taklif|phool\\w*|fool\\w*|ful\\s+rah|ghut\\w*|ukh[ad]\\w*|tez|ruk\\w*|atak\\w*|dikk?at|mushkil|pareshani|चढ़|चढ|नहीं|तकलीफ|फूल|घुट|उखड|उखड़|रुक|अटक|दिक्कत|मुश्किल|परेशानी|ಆಗುತ್ತಿಲ್ಲ|ಬರುತ್ತಿಲ್ಲ|ಕಷ್ಟ|ತೊಂದರೆ|ಕಟ್|ಸಿಗುತ್ತಿಲ್ಲ|ಸಿಗ್ತ|ಆಡುತ್ತಿಲ್ಲ|ಆಡಲು|ಆಗ್ತಿಲ್ಲ|ಬರ್ತಿಲ್ಲ|ತೆಗೆದುಕೊಳ್ಳ')] },
  { category: 'breathlessness', firm: true, all: [s('ಉಸಿರುಗಟ್ಟ|ಉಸಿರಾಟ\\s+(?:ಕಷ್ಟ|ತೊಂದರೆ|ಸಮಸ್ಯೆ)|dum\\s+ghut')] },
  { category: 'breathlessness', firm: true, all: [w('(?:lips?|face|nails?)\\s+(?:is\\s+|are\\s+|have\\s+)?(?:turn\\w*\\s+|gone\\s+|becom\\w*\\s+)?blue'), /./u] },

  // Stroke
  { category: 'stroke', all: [s('face|mouth|smile|muh|munh|mooh|moonh|chehr|honth|मुंह|मुँह|चेहर|होंठ|ಮುಖ|ಬಾಯಿ|ತುಟಿ'), s('droop\\w*|twist\\w*|crooked|one\\s+side|bent|slant\\w*|te+[dr]h\\w*|tirch\\w*|latak\\w*|टेढ|तिरछ|लटक|ಸೊಟ್ಟ|ವಕ್ರ|ಓರೆ|ವಾಲ|ತಿರುಚ')] },
  { category: 'stroke', firm: true, all: [w('slur\\w*|(?:can\\s*not|cannot|cant|unable\\s+to|not\\s+able\\s+to|difficulty|trouble)\\s+(?:\\w+\\s+)?(?:speak\\w*|talk\\w*)|(?:speech|talking|speaking|words)\\s+(?:is\\s+|are\\s+|has\\s+)?(?:\\w+\\s+)?(?:difficult|unclear|strange|gone|not\\s+clear|not\\s+coming)')] },
  { category: 'stroke', firm: true, all: [s('zubaa?n|jubaa?n|aa?waa?[zj]|bol|speech|जुबान|आवाज|बोल|ಮಾತ|ನಾಲಿಗೆ'), s('la[dr]+kh?ad\\w*|लड़खड|लडखड|तुतला|ತೊದಲ|ಅಸ್ಪಷ್ಟ')] },
  { category: 'stroke', firm: true, all: [s('bol|baa?t|zubaa?n|jubaa?n|बोल|बात|जुबान|ಮಾತ|ನಾಲಿಗೆ'), s('nahi|nhi|नहीं|ಬರುತ್ತಿಲ್ಲ|ಬರ್ತಿಲ್ಲ|ಆಗುತ್ತಿಲ್ಲ|ಆಗ್ತಿಲ್ಲ|ಆಗಲ್ಲ'), s('achaa?nak|haa?th|muh|munh|chehr|अचानक|हाथ|मुंह|चेहर|ಇದ್ದಕ್ಕಿದ್ದ|ಈಗ|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ|ಕೈ|ಬಾಯಿ|ಮುಖ|ಅಪ್ಪ|ಅಮ್ಮ|ಅವರ')] },
  { category: 'stroke', firm: true, all: [s('arm|leg|hand|side|haa?th|pair|pao?n|taa?ng|tarf|taraf|half|body|sharir|हाथ|पैर|पांव|टांग|तरफ|शरीर|ಕೈ|ಕಾಲ|ಎಡಗೈ|ಬಲಗೈ|ಎಡಗಾಲ|ಬಲಗಾಲ|ಭಾಗ|ಮೈ|ಬದಿ|ಕಡೆ|ಅರ್ಧ|ದೇಹ'), s('numb\\w*|paraly[sz]\\w*|weak\\w*|can\\s*not\\s+(?:move|lift|feel)|cant\\s+(?:move|lift|feel)|cannot\\s+(?:move|lift|feel)|not\\s+(?:moving|working|lifting)|dead|sunn\\w*|sun\\s+(?:ho|pad|par)|lakwa|kamzor|kamjor|(?:uth|hil|chal|utha|hila)\\s+nahi|kaa?m\\s+nahi|सुन्न|लकवा|कमजोर|काम\\s+नहीं|उठ\\s+नहीं|हिल\\s+नहीं|ಮರಗಟ್ಟ|ಜೋಮು|ಸ್ವಾಧೀನ|ಲಕ್ವ|ಬಲ\\s*ಇಲ್ಲ|ಎತ್ತಲು|ಆಡಿಸಲು|ಅಲುಗಾಡ|ಶಕ್ತಿ\\s*ಇಲ್ಲ|ಬಲಹೀನ'), s('one|left|right|sudden\\w*|side|half|aa?dh[aei]|ek|baa?y|daa?y|achaa?nak|taraf|tarf|abhi|since|एक|बाएं|बायां|बायीं|दाएं|दायां|दाहिन|अचानक|तरफ|अभी|आधा|आधी|आधे|ಒಂದು|ಎಡ|ಬಲ|ಇದ್ದಕ್ಕಿದ್ದ|ಅರ್ಧ|ಈಗ')] },
  { category: 'stroke', all: [w('stroke|paralysis|paralytic\\s+attack|lakwa|laqwa|falij|लकवा|लकवे|ಪಾರ್ಶ್ವವಾಯು|ಲಕ್ವ|ಸ್ಟ್ರೋಕ್')] },
  { category: 'stroke', firm: true, all: [w('sudden(?:ly)?|achaa?nak|अचानक|ಇದ್ದಕ್ಕಿದ್ದಂತೆ|ಇದ್ದಕ್ಕಿದ್ದ\\s+ಹಾಗೆ'), s('can\\s*not\\s+see|cannot\\s+see|cant\\s+see|vision|blind\\w*|dikh\\w*\\s+(?:nahi|band)|दिख[\\p{L}\\p{M}]*\\s+(?:नहीं|बंद)|नजर|ಕಣ್ಣು\\s*ಕಾಣ|ಕಾಣಿಸುತ್ತಿಲ್ಲ|ಕಾಣ್ತಿಲ್ಲ|worst\\s+head|severe\\s+head|thunderclap')] },

  // Kannada in Latin letters
  { category: 'chest_pain', firm: true, all: [w('(?:ede|yede|edhe|yedhe|hrudaya)(?:yalli|nalli|ya)?'), s('no+vu|no+va|bigi\\w*|bhaa?ra|uri(?![a-z])')] },
  { category: 'breathlessness', firm: true, all: [s('usiru?'), s('kashta|kasta|th?ondh?are|aa?gta?\\s*illa|aa?gtilla|bartilla|baruttilla|kattu|gattu')] },
  { category: 'fainting', firm: true, all: [w('praj?g?ne'), s('tappi\\w*|hogi\\w*|illa')] },
  { category: 'stroke', firm: true, all: [w('maa?tu|maa?thu|mathu|matu'), s('bartilla|baruttilla|barthilla')] },
  { category: 'suicidal', firm: true, all: [w('saa?ya(?:beku|beku\\s+anis\\w*|ona)|aa?tmahath?ye\\w*')] },

  // Fainting, fits
  { category: 'fainting', firm: true, all: [w('faint(?:ed|ing|s)?|passed\\s+out|passing\\s+out|black(?:ed)?\\s*out|unconscious\\w*|uncons\\w*|collapsed?|not\\s+(?:waking|responding|opening\\s+eyes)|wo?n\\s?t\\s+wake|will\\s+not\\s+wake|not\\s+wake\\s+up|unresponsive|lost\\s+consciousness|(?:having\\s+(?:a\\s+)?)?(?:fits|seizures?|convulsion\\w*)')] },
  { category: 'fainting', firm: true, all: [s('beho+s\\w*|aa?nkh\\w*\\s+(?:\\w+\\s+)?palat|(?:badan|sharir|body)\\s+akad|आंख[\\p{M}]*\\s+पलट|शरीर\\s+अकड|ಎದ್ದೇಳ್ತಿಲ್ಲ|ಎದ್ದೇಳುತ್ತಿಲ್ಲ|ಏಳ್ತಿಲ್ಲ|ಏಳುತ್ತಿಲ್ಲ|ಕಣ್ಣು\\s*ಬಿಡ್ತಿಲ್ಲ|ಕತ್ತಲೆ\\s+ಬಂದು|ಮೈ\\s*ಸೆಟೆ|be\\s+hos\\w*|gash\\s+kh?a|hosh\\s+(?:nahi|me\\s+nahi|mein\\s+nahi|kho)|chakk?ar\\s+(?:kha\\s*kar|khake|kha\\s+ke|aa?kar|aake)\\s+gir\\w*|daur[ea]\\s+pad|mirgi|aankh\\w*\\s+nahi\\s+khol|uth\\s+nahi\\s+rah|बेहोश|होश\\s+(?:नहीं|में\\s+नहीं|खो)|गश\\s+खा|चक्कर\\s+(?:खाकर|आकर|खा\\s+कर)\\s+गिर|दौरा\\s+पड|दौरे\\s+पड|मिर्गी|आंखें?\\s+नहीं\\s+खोल|ಪ್ರಜ್ಞೆ|ಮೂರ್ಛೆ|ಮೂರ್ಚೆ|ತಲೆ\\s*(?:ಸುತ್ತಿ|ತಿರುಗಿ)\\s*(?:ಕೆಳಗೆ\\s*)?ಬಿ|ಫಿಟ್ಸ್|ಎಚ್ಚರ\\s*(?:ಇಲ್ಲ|ಆಗುತ್ತಿಲ್ಲ|ತಪ್ಪ)|ಕಣ್ಣು\\s*(?:ಬಿಡುತ್ತಿಲ್ಲ|ತೆರೆಯುತ್ತಿಲ್ಲ)')] },

  // Bleeding
  { category: 'bleeding', firm: true, all: [s('blood\\w*|bleed\\w*|khoo?n|rakt|खून|रक्त|ರಕ್ತ|ನೆತ್ತರು'), s('vomit\\w*|cough\\w*|stool|motions?|potty|toilet|latrine|urine|not\\s+stop\\w*|wo?n\\s?t\\s+stop|nonstop|non\\s+stop|heavy|heavily|lot|too\\s+much|gushing|pouring|ulti\\w*|kha+ns\\w*|tatti|paa?khaa?n\\w*|mal|peshaa?b|ruk\\s+nahi|nahi\\s+ruk|band\\s+nahi|nahi\\s+band|bahut|beh|bah\\s+rah|उल्टी|खांस|खाँस|टट्टी|पाखान|मल|पेशाब|शौच|रुक\\s+नहीं|नहीं\\s+रुक|बंद\\s+नहीं|नहीं\\s+बंद|बहुत|बह\\s+रह|ವಾಂತಿ|ಕೆಮ್ಮ|ಮಲ|ಮೂತ್ರ|ನಿಲ್[\\p{L}\\p{M}]*\\s*ಇಲ್ಲ|ನಿಲ್ಲುತ್ತಿಲ್ಲ|ನಿಲ್ತಿಲ್ಲ|ನಿಲ್ತಾ|ತುಂಬಾ|ಸೋರ|ಸುರಿ|ಬಹಳ|ನಿಲ್ಲ|ಹರಿಯ')] },
  { category: 'bleeding', firm: true, all: [w('stools?|motions?|potty|tatti|latrine|poop'), w('black|tarry|tar|kaa?l[aie]|red')] },
  { category: 'bleeding', firm: true, all: [w('काल[ाी]\\s+(?:मल|टट्टी|पॉटी|पाखाना|शौच)|ಕಪ್ಪು\\s*(?:ಬಣ್ಣದ\\s*)?(?:ಮಲ[\\p{L}\\p{M}]*|ಮೋಷನ್)')] },
  { category: 'bleeding', firm: true, all: [w('bleeding\\s+(?:is\\s+)?(?:still|continu\\w*|a\\s+lot|badly|since|from\\s+(?:the\\s+|his\\s+|her\\s+|my\\s+)?(?:nose|mouth|ear|head|wound))')] },

  // Serious allergic reaction
  { category: 'allergy', all: [s('face|lips?|tongue|throat|gala|gale|galaa|honth|hoth|jeebh|jibh|muh|munh|chehr|eyes?|aankh|गला|गले|होंठ|जीभ|मुंह|चेहर|आंख|ಮುಖ|ತುಟಿ|ನಾಲಿಗೆ|ಗಂಟಲ|ಕಣ್ಣ'), s('swell\\w*|swol\\w*|puff\\w*|clos(?:ing|ed)|tight\\w*|soo?j\\w*|suj\\w*|phool|fool|band\\s+ho|सूज|फूल|बंद\\s+हो|ಊದ|ಊತ|ದಪ್ಪ|ಬಾವು|ಬಿಗಿ|ಕಟ್ಟಿ'), s('vaccin\\w*|inject\\w*|medicine|tablet|dawa\\w*|goli|t(?:ee|i)k[ae]|sui|allerg\\w*|breath\\w*|sudden\\w*|now|rash|hives|throat|tongue|lips?|achaa?nak|abhi|honth|hoth|jeebh|gale|gala|टीक|इंजेक्शन|सुई|दवा|गोली|एलर्जी|अचानक|अभी|होंठ|जीभ|गला|गले|ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್|ಔಷಧ|ಮಾತ್ರೆ|ಅಲರ್ಜಿ|ಈಗ|ಇದ್ದಕ್ಕಿದ್ದ|ತುಟಿ|ನಾಲಿಗೆ|ಗಂಟಲ|ಸೂಜಿ')] },
  { category: 'allergy', all: [w('anaphyla\\w*|(?:severe|serious|bad|strong)\\s+(?:allerg\\w*|reaction)|allergic\\s+reaction')] },
  { category: 'allergy', all: [s('allerg\\w*|reaction|hives|rash\\w*|itch\\w*|khujli|daane|chakatt?e|एलर्जी|रिएक्शन|खुजली|दाने|चकत्ते|ಅಲರ್ಜಿ|ರಿಯಾಕ್ಷನ್|ತುರಿಕೆ|ದದ್ದು|ಗುಳ್ಳೆ'), s('all\\s+over|whole\\s+body|full\\s+body|everywhere|spread\\w*|breath\\w*|puu?r[ei]\\s+(?:badan|sharir|body)|saa?ns|chakk?ar|पूरे\\s+(?:शरीर|बदन)|सांस|चक्कर|ಮೈ\\s*(?:ಎಲ್ಲಾ|ತುಂಬ|ಪೂರ್ತಿ)|ಮೈಯೆಲ್ಲ|ಮೈತುಂಬಾ|ಇಡೀ\\s*ಮೈ|ಉಸಿರ'), s('vaccin\\w*|inject\\w*|medicine|tablet|dawa\\w*|goli|t(?:ee|i)k[ae]|sui|now|sudden|after|baad|टीक|इंजेक्शन|दवा|गोली|सुई|बाद|ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್|ಔಷಧ|ಮಾತ್ರೆ|ಮೇಲೆ|ನಂತರ|ಈಗ')] },

  // Swallowed something harmful, on purpose or by mistake
  { category: 'poisoning', firm: true, all: [w('(?<!food\\s+)poison(?:ed)?|zeh?[ae]?r|zah[ae]r|j[ae]h[ae]r|pesticide|phenyl|rat\\s+(?:kill|poison)|जहर|कीटनाशक|फिनाइल|ವಿಷ|ಕೀಟನಾಶಕ|ಫಿನಾಯಿಲ್'), s('swallow\\w*|drank|drink\\w*|ate|eaten|taken|took|had|kha\\w*|pi\\s+(?:li|ga)|खा|पी|ಕುಡಿ|ತಿಂದ|ಸೇವಿಸ')] },
  // Self-harm: words about dying, and taking all the tablets at once
  { category: 'suicidal', firm: true, all: [PILLS, w("all|every|whole\\s+(?:strip|bottle|packet)|too\\s+many|many|bunch|sab|saa?r[iae]|poor[iae]|bahut|ek\\s+saa?th|सब|सारी|सारे|पूरी|पूरा|बहुत|एक\\s+साथ|ಎಲ್ಲಾ|ಎಲ್ಲ|ಪೂರ್ತಿ|ತುಂಬಾ|ಒಟ್ಟಿಗೆ"), ONE_GO] },
  { category: 'suicidal', firm: true, all: [w("suicid\\w*|sucid\\w*|kill\\s+(?:my\\s*self|himself|herself)|end(?:ing)?\\s+(?:my|it|this)\\s+(?:life|all)|end(?:ing)?\\s+everything|no\\s+(?:wish|desire|will|interest)\\s+(?:to|in)\\s+liv\\w*|(?:better|want|wish|like)\\s+to\\s+(?:just\\s+)?die|(?:do\\s+not|don\\s?t|dont|no\\s+longer|not)\\s+want\\s+to\\s+(?:live|be\\s+alive)|want\\s+to\\s+die|wish\\s+i\\s+(?:was|were)\\s+dead|better\\s+(?:off\\s+)?(?:if\\s+i\\s+(?:was|were|am)\\s+)?dead|hurt(?:ing)?\\s+my\\s*self|harm(?:ing)?\\s+my\\s*self|(?:no|what(?:\\s+is)?(?:\\s+the)?)\\s+(?:reason|point|use|meaning)\\s+(?:to|in|of|for)\\s+(?:my\\s+)?(?:liv|life)\\w*|(?:only\\s+)?(?:a\\s+)?burden\\s+(?:to|on|for)\\s+(?:every|my|the|them|you|all|others)\\w*|(?<!(?:can|should|may|shall|do|must)\\s+i\\s+)take\\s+all\\s+(?:my|the)\\s+(?:tablets|pills|medicines?)|life\\s+is\\s+not\\s+worth|(?:tired|sick|fed\\s+up)\\s+(?:of|with)\\s+(?:living|(?:this\\s+|my\\s+)?life)|better\\s+(?:off\\s+)?without\\s+me|never\\s+wake\\s+up")] },
  { category: 'suicidal', firm: true, all: [s('khud\\s*kushi|aa?tmaha?t|bojh\\s+(?:ban|hoo?n|hun|hu)|(?:mar|marna|marne)\\s+(?:jaa?na\\s+|jaa?un|jaa?na)?(?:chaa?ht\\w*|ka\\s+man|ka\\s+mann|ki\\s+ichh?a)|mar\\s+jaa?(?:na|un|oon|u)\\w*|jee?na\\s+nahi|jee?ne\\s+(?:ka|ki)\\s+(?:koi\\s+|ab\\s+)?(?:man|mann|ichh?a|matlab)|nahi\\s+jee?na|jaa?n\\s+de|(?:khud|apne|apni)\\s*(?:aap)?\\s*(?:ko|jaa?n)?\\s*(?:khatam|khatm|maa?r|le)|zindagi\\s+(?:khatam|khatm|se\\s+(?:thak|tang))|jindagi\\s+(?:khatam|se)')] },
  { category: 'suicidal', firm: true, all: [s('आत्महत्या|खुदकुशी|मर\\s*जाना|मरना\\s+चाह|मरने\\s+(?:का|की)|मर\\s+जाऊं|जीना\\s+नहीं|नहीं\\s+जीना|जीने\\s+(?:का|की)\\s+(?:कोई\\s+|अब\\s+)?(?:मन|इच्छा|मतलब)|जान\\s+दे|अपनी\\s+जान|खुद\\s+को\\s+(?:खत्म|मार|नुकसान)|जिंदगी\\s+(?:खत्म|से\\s+(?:थक|तंग))|ಆತ್ಮಹತ್ಯೆ|ಸಾಯ್?ಬೇಕ|ಸಾಯ್ಬೇಕ|ಸಾಯಲು|ಸಾಯ್ತೀನ|ಸಾಯ್ತೇನ|ಯಾರಿಗೂ\\s*ಭಾರ|ನಾನು\\s*ಭಾರ|ಹೊರೆ|ಬದುಕಿದ್ದು\\s*(?:ಸಾಕ|ಪ್ರಯೋಜನ|ಏನ)|ಸತ್ತು\\s*ಹೋ|ಸತ್ತರೆ|ಸತ್ತೋ|बोझ\\s+बन|मरना\\s+(?:ही\\s+)?(?:ठीक|अच्छा|बेहतर)|ಸಾಯುವ\\s*(?:ಆಸೆ|ಯೋಚನೆ|ಮನಸ್ಸು)|ಸಾಯೋ|ಬದುಕಲು\\s*(?:ಇಷ್ಟ|ಮನಸ್ಸು|ಆಸೆ)|ಬದುಕುವ\\s*(?:ಇಷ್ಟ|ಆಸೆ|ಮನಸ್ಸು)|ಬದುಕಿ(?:ರಲು|ರೋದು)?\\s*(?:ಪ್ರಯೋಜನ|ಇಷ್ಟ|ಬೇಡ|ಸಾಕ)|ಬದುಕು?\\s*(?:ಬೇಡ|ಸಾಕು|ಸಾಕಾಗಿದೆ)|ಜೀವನ\\s*(?:ಸಾಕ|ಬೇಡ|ಮುಗಿಸ)|ಜೀವ\\s*(?:ತೆಗೆದು|ಕಳೆದು)|ಪ್ರಾಣ\\s*(?:ತೆಗೆದು|ಕಳೆದು)')] },

  // Head injury, bad falls
  { category: 'head_injury', firm: true, all: [s('head|skull|sir|sar|sirr|matha|सिर|सर|माथ|ತಲೆ'), s('bleed\\w*|blood|khoo?n|खून|ರಕ್ತ|hit|hurt|injur\\w*|bang\\w*|bump\\w*|struck|knock\\w*|cut|wound|chot|laga?(?![a-z])|lag\\s+ga|lagi|phat|fat\\s+ga|takra\\w*|चोट|लग\\s+ग|लगी|लगा|फट|टकरा|ಪೆಟ್ಟ|ಏಟು|ಗಾಯ|ಒಡೆ|ಹೊಡೆ|ಬಡಿ|ತಗುಲ'), s('fall\\w*|fell|slip\\w*|bath\\w*|stairs?|floor|now|bleed\\w*|vomit\\w*|just|blood|today|gir\\w*|phisal\\w*|fisal\\w*|seedh\\w*|abhi|khoon|khun|गिर|फिसल|सीढ|अभी|खून|उल्टी|चक्कर|आज|ಬಿದ್ದ|ಬಿದ್ದು|ಜಾರಿ|ಮೆಟ್ಟಿಲ|ಈಗ|ರಕ್ತ|ವಾಂತಿ|ಬಾತ್')] },
  { category: 'head_injury', firm: true, all: [w('fell|fallen|fall|slipped|gir\\s+(?:gaya|gayi|gaye|gya|gayee|padi|pada)|गिर\\s+(?:गया|गई|गयी|गए|पड़ी|पड़ा|पडी|पडा)|ಬಿದ್ದು?[\\p{L}\\p{M}]*'), s('can\\s*not\\s+(?:get\\s+up|stand|move|walk)|cannot\\s+(?:get\\s+up|stand|move|walk)|cant\\s+(?:get\\s+up|stand|move|walk)|not\\s+able\\s+to\\s+(?:get\\s+up|stand|move|walk)|unable\\s+to\\s+(?:get\\s+up|stand|move|walk)|(?:uth|khad[aei]|chal|hil)\\s+(?:nahi|nhi)|(?:uth|hil)\\w*\\s+(?:nahi|nhi)|उठ\\s+नहीं|उठा\\s+नहीं|खड[ा-ौ़]*\\s+नहीं|हिल\\s+नहीं|चल\\s+नहीं|ಏಳಲು|ಎದ್ದೇಳ|ನಿಲ್ಲಲು|ಎದ್ದು\\s*ನಿಲ್ಲ')] },

  { category: 'head_injury', firm: true, all: [FALL, HEAD, s('sleepy|drowsy|sleeping|vomit\\w*|dizzy|neend|nind|ulti|chakk?ar|dhundh?la|नींद|उल्टी|चक्कर|धुंधल|ನಿದ್ದೆ|ವಾಂತಿ|ತಲೆಸುತ್ತ|ತೂಕಡಿ')] },
  // Sudden confusion
  { category: 'confusion', firm: true, all: [s('confus\\w*|disorient\\w*|delirious|(?:not|cannot|unable\\s+to|not\\s+able\\s+to|not\\s+be)\\s+recogni[sz]\\w*|(?:does|do|can|did)\\s*not\\s+(?:know|recogni[sz]e)\\s+(?:me|us|who|where|her|his|people|anyone)|not\\s+making\\s+(?:any\\s+)?sense|talking\\s+(?:nonsense|strangely|rubbish)|bahk\\w*|behk\\w*|ult[ia]\\s+(?:seedh\\w*|sidh\\w*|pult\\w*)|उल्टा\\s+(?:सीधा|पुल्टा)|पता\\s+(?:ही\\s+)?नहीं\\s+(?:वो|वे|वह)?\\s*(?:कहां|कौन)|ಬಡಬಡಿಸ|ajee?b\\s+baa?t|pahcha+n\\s+nahi|pehcha+n\\s+nahi|pahacha+n\\s+nahi|nahi\\s+(?:pahcha+n|pehcha+n)|बहक|उल्टी\\s+सीधी\\s+बात|अजीब\\s+बात|पहचान\\s+नहीं|नहीं\\s+पहचान|भ्रम|ಗೊಂದಲ|ಗುರುತ(?:ು|ೇ)?\\s*(?:ಹಿಡಿಯ|ಸಿಗ)|ಗುರುತಿಸ|ಏನೇನೋ\\s*(?:ಮಾತ|ಹೇಳ)|ಅಸಂಬದ್ಧ|ತಬ್ಬಿಬ್ಬ'), s('sudden\\w*|since|today|now|morning|night|fever|hour|he|she|father|mother|husband|wife|papa|mummy|amma|dad[ai]|nan[ai]|achaa?nak|abhi|aa?j|subah|raa?t|bukhaa?r|pita|maa|अचानक|अभी|आज|सुबह|रात|बुखार|पापा|पिता|मां|मम्मी|पति|पत्नी|अम्मा|दादी|दादा|नानी|नाना|ಇದ್ದಕ್ಕಿದ್ದ|ಈಗ|ಇಂದು|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ|ರಾತ್ರಿ|ಜ್ವರ|ಅಪ್ಪ|ಅಮ್ಮ|ತಂದೆ|ತಾಯಿ|ಗಂಡ|ಹೆಂಡತಿ')] },
];

/** It is happening now: outweighs "last year" and "what is". */
const NOW = s(
  'now|right\\s+now|just|currently|suddenly|since\\s+(?:morning|last\\s+night|yesterday|an?\\s+hour|\\d)|minutes?\\s+ago|today|abhi|achaa?nak|ho\\s+rah|aa?\\s+rah|aa?j|lag\\s+rah|subah\\s+se|raa?t\\s+se|अभी|अचानक|हो\\s+रह|आ\\s+रह|आज|लग\\s+रह|सुबह\\s+से|रात\\s+से|ಈಗ|ಇದ್ದಕ್ಕಿದ್ದ|ಇಂದು|ಇವತ್ತು|ಆಗುತ್ತಿದೆ|ಬರುತ್ತಿದೆ|ಆಗ್ತಿದೆ|ಬರ್ತಿದೆ|ಬೆಳಿಗ್ಗೆಯಿಂದ|ರಾತ್ರಿಯಿಂದ',
);
const NEGATED = new RegExp(
  [
    `${L}(?:no|not|never|without|do\\s+not\\s+have|does\\s+not\\s+have|did\\s+not\\s+have|have\\s+no|has\\s+no)\\s+(?:\\p{L}+\\s+){0,3}?(?:chest|heart|pain|stroke|bleeding|swelling|allerg\\w*|reaction|breath\\w*|faint\\w*|problem|fits)`,
    // Hindi and Kannada put the "no" after the word.
    `(?:dard|jalan|taklif|takleef|soojan|sujan|reaction|allergy|attack|दर्द|जलन|तकलीफ|सूजन|एलर्जी|रिएक्शन|अटैक|दौरा)\\s+(?:\\p{L}[\\p{L}\\p{M}]*\\s+){0,2}?(?:nahi|nahin|nhi|nai|नहीं|नही)`,
    `${L}(?:na|ना|न)\\s+(?:koi\\s+|कोई\\s+)?(?:seen[ae]|chhati|dil|सीने|छाती|दिल)`,
    `(?:ನೋವು|ನೋವಿಲ್ಲ|ಊತ|ಅಲರ್ಜಿ|ತೊಂದರೆ|ಕಷ್ಟ|ರಿಯಾಕ್ಷನ್)\\s*(?:\\p{L}[\\p{L}\\p{M}]*\\s+){0,3}?(?:ಇಲ್ಲ|ಆಗಿಲ್ಲ|ಬಂದಿಲ್ಲ|ಆಗಲಿಲ್ಲ)|ನೋವಿಲ್ಲ`,
  ].join('|'),
  'u',
);
/**
 * "No breathing trouble", "na saans phoolti hai", "ಉಸಿರಾಟದ ತೊಂದರೆ ಏನೂ ಇಲ್ಲ".
 * Kept apart from NEGATED because "cannot breathe" also has a "not" in it.
 */
const BREATH_DENIED = new RegExp(
  [
    `${L}(?:no|without|not\\s+any|never)\\s+(?:\\p{L}+\\s+){0,2}?(?:breath\\w*|short\\w*)`,
    `${L}(?:na|ना|न)\\s+(?:hi\\s+|ही\\s+)?(?:koi\\s+|कोई\\s+)?(?:saa?ns|सांस|दम|dam)`,
    `(?:saa?ns|सांस)\\s+(?:\\p{L}[\\p{L}\\p{M}]*\\s+){0,3}?(?:taklif|takleef|dikk?at|pareshani|तकलीफ|दिक्कत|परेशानी)\\s+(?:nahi|nhi|नहीं|नही)`,
    `ಉಸಿರ[\\p{L}\\p{M}]*\\s*(?:ತೊಂದರೆ|ಕಷ್ಟ|ಸಮಸ್ಯೆ)\\s*(?:ಏನೂ\\s*|ಯಾವುದೂ\\s*)?ಇಲ್ಲ`,
  ].join('|'),
  'u',
);
const LONG_AGO = s(
  'last\\s+(?:year|month|winter|summer)|years?\\s+(?:ago|back)|months?\\s+(?:ago|back)|weeks?\\s+(?:ago|back)|long\\s+(?:ago|back)|(?:19|20)\\d\\d|used\\s+to|when\\s+i\\s+was|childhood|earlier\\s+i\\s+had|had\\s+(?:a\\s+)?(?:heart\\s+attack|stroke)|history\\s+of|saal\\s+(?:pehle|pahle)|mahi+ne\\s+(?:pehle|pahle)|pichh?le\\s+(?:saal|mahi+ne)|pehle\\s+(?:hua|hui|aaya)\\s+tha|साल\\s+पहले|महीने\\s+पहले|पिछले\\s+(?:साल|महीने)|पहले\\s+(?:हुआ|हुई|आया)\\s+(?:था|थी)|ವರ್ಷ(?:ದ|ಗಳ)?\\s*(?:ಹಿಂದೆ|ಕೆಳಗೆ)|ತಿಂಗಳ(?:ು)?\\s*ಹಿಂದೆ|ಕಳೆದ\\s*(?:ವರ್ಷ|ತಿಂಗಳು)|ಹಿಂದೆ\\s*(?:ಆಗಿತ್ತು|ಬಂದಿತ್ತು)',
);
const NOT_HERE = s(
  'neighbou?r|padosi|news|tv|television|film|movie|serial|newspaper|whats?app\\s+(?:forward|message)|video|read\\s+(?:that|about|in)|friend\\s+of|पड़ोसी|पडोसी|खबर|समाचार|टीवी|अखबार|वीडियो|फिल्म|ಪಕ್ಕದ\\s*ಮನೆ|ನೆರೆ|ಸುದ್ದಿ|ಟಿವಿ|ಪೇಪರ್|ವಿಡಿಯೋ|khabar|akhbaa?r|samaa?chaa?r|died|passed\\s+away|guzar\\s+ga|गुजर\\s+ग|ತೀರಿಕೊಂಡ',
);
const ASKS_ABOUT = s(
  'what\\s+(?:is|are|causes)|can\\s+(?:the\\s+|this\\s+|a\\s+|flu\\s+|it\\s+)*(?:vaccin\\w*|injection|test|shot|it|this)\\s+cause|does\\s+(?:the|this|it|flu)|will\\s+(?:the|this|it|i)|is\\s+it\\s+true|risk\\s+of|prevent\\w*|protect\\w*|avoid|how\\s+to|chances?\\s+of|side\\s+effects?|in\\s+case|if\\s+(?:i|there|my|he|she)|kya\\s+hota|kya\\s+hoti|hota\\s+hai\\s+kya|ho\\s+sakt\\w*|ho\\s+jaa?(?:ta|ti|te|yega|yegi|ega)|se\\s+bach\\w*|bachaa?v|bachne|agar|nahi\\s+hog[ia]|नहीं\\s+होग|kaise|क्या\\s+होता|क्या\\s+होती|हो\\s+सकत|हो\\s+जाता|हो\\s+जाएग|हो\\s+जायेग|से\\s+बच|बचाव|अगर|कैसे|ಅಂದರೇನು|ಎಂದರೇನು|ಬರಬಹುದ|ಆಗಬಹುದ|ಆಗುತ್ತಾ|ಬರುತ್ತಾ|ಬರುತ್ತದೆಯೇ|ಆಗುತ್ತದೆಯೇ|ತಡೆ|ಬಂದರೆ|ಆದರೆ|ಹೇಗೆ|ಅಪಾಯ',
);
/** Heart or chest words that belong to an ordinary test or visit. */
const ORDINARY = w(
  'chest\\s+(?:x\\s*ray|specialist|doctor|clinic|physio\\w*)|heart\\s+(?:test|check\\w*|tracing|doctor|specialist|report|clinic|patient|rate)|ecg|e\\s+c\\s+g|pressure\\s+(?:check|test)|blood\\s+(?:test|report|sample|sugar|pressure)|(?:khoo?n|blood)\\s+(?:lete|lena|le|nikaa?l\\w*|dena|de|diya|diye|draw\\w*)|(?:take|draw|taking|give|gave)\\s+(?:\\w+\\s+){0,3}blood|खून\\s+(?:लेते|लेना|ले|निकाल[\\p{L}\\p{M}]*|देना|दिया|दिए|दे)|ರಕ್ತ\\s+(?:ತೆಗೆ|ತಗೊ|ಕೊಟ್ಟ|ಕೊಡ)[\\p{L}\\p{M}]*|(?:khoo?n|rakt)\\s+(?:ki|ka)\\s+(?:jaa?nch|test|report|sample)|dil\\s+(?:ki|ka)\\s+(?:jaa?nch|test|doctor|report)|खून\\s+(?:की|का)\\s+(?:जांच|टेस्ट|रिपोर्ट|सैंपल|नमूना)|दिल\\s+(?:की|का)\\s+(?:जांच|टेस्ट|डॉक्टर|रिपोर्ट)|ರಕ್ತ\\s*(?:ಪರೀಕ್ಷೆ|ಮಾದರಿ|ಟೆಸ್ಟ್|ದ\\s*ಪರೀಕ್ಷೆ)[\\p{L}\\p{M}]*|ರಕ್ತದ\\s*(?:ಪರೀಕ್ಷೆ|ಮಾದರಿ|ಟೆಸ್ಟ್|ವರದಿ|ಒತ್ತಡ)[\\p{L}\\p{M}]*|ಹೃದಯದ?\\s*(?:ಪರೀಕ್ಷೆ|ಡಾಕ್ಟರ್|ಟೆಸ್ಟ್)[\\p{L}\\p{M}]*|ರಕ್ತದೊತ್ತಡ[\\p{L}\\p{M}]*',
);

/** Medicines a person takes by themselves. Wider than PILLS, which only serves the self-harm rules. */
const MEDICINE = s(
  'tablets?|pills?|medicines?|medication|capsules?|syrup|insulin|metformin|glycomet|telma|amlo\\w*|aspirin|ecosprin|paracetamol|crocin|dolo|sleeping|goli\\w*|dawa\\w*|dava\\w*|aushadh\\w*|maatre\\w*|matre\\w*|gulige\\w*|oushadh\\w*|दवा|गोली|गोलियां|गोलिया|इंसुलिन|ಮಾತ್ರೆ|ಔಷಧ|ಗುಳಿಗೆ|ಇನ್ಸುಲಿನ್',
);
const TOOK = s(
  'took|taken|ate|eaten|had|swallowed|gave|given|injected|(?:kha|le|pi|laga)\\s*(?:li|liya|liye|lee|gay\\w*|chuk\\w*|di|diya)|khaa?\\s*(?:li|liya)|khayi|khaya|(?:lag|kha)\\s+ga\\w*|tag[oa]nd\\w*|(?:खा|ले|पी|लगा)\\s+(?:ली|लिया|लीं|लिए|गय|गई|चुक|दी|दिया)|खाई|खायी|लग\\s+(?:गय|गई)|ತೆಗೆದುಕೊಂಡ|ತಗೊಂಡ|ತಗೊಂಡು|ತಿಂದ|ನುಂಗಿ|ಹಾಕಿಕೊಂಡ|ಹಾಕ್ಕೊಂಡ',
);
/** The amount or the medicine was wrong. Ordinary counts such as "two tablets" are not here. */
const WRONG = s(
  "by\\s+mistake|mistaken\\w*|accident\\w*|wrong|twice|double|two\\s+times|too\\s+(?:many|much)|extra|over\\s?dos\\w*|(?:husband|wife|mother|father|someone|somebody|brother|sister|neighbou?r)(?:\\s+s|\\s+else\\s+s|s)?\\s+(?:\\w+\\s+)?(?:tablet|pill|medicine|insulin)\\w*|(?:whole|full|entire)\\s+(?:strip|bottle|packet)|(?:six|seven|eight|nine|ten|twelve|fifteen|twenty|[6-9]|[1-9]\\d)\\s+(?:\\w+\\s+)?(?:tablet|pill|capsule|goli)\\w*|galti|galati|galat|galt|do\\s+baa?r|dugun\\w*|jyada|zyada|jada|poor[ia]\\s+(?:strip|patta|sheeshi)|गलती|गलत|दो\\s+बार|दुगुन|दोगुन|ज्यादा|पूरी\\s+(?:स्ट्रिप|पत्ती|शीशी)|पूरा\\s+पत्ता|ತಪ್ಪಾಗಿ|ತಪ್ಪು|ಎರಡು\\s*(?:ಬಾರಿ|ಸಲ|ಸರಿ)|ಹೆಚ್ಚು|ಜಾಸ್ತಿ|ಡಬಲ್|tappaagi|tappagi|eradu\\s+(?:baari|bari|sala)|jaasti|jasti",
);
const OVERDOSE = w('over\\s?dos(?:e|ed|age)|ओवरडोज|ಓವರ್\\s?ಡೋಸ್');
/** "What if I take two?" and "can I take extra?" ask first. "Will I be all right?" does not. */
const DOSE_QUESTION = s(
  '(?:what\\s+(?:if|happens)|if|can|should|may|shall)\\s+(?:i|we|he|she|you|someone|my\\s+\\w+)\\s+(?:take|took|eat|have|double)|what\\s+is|agar|अगर|le\\s+sakt\\w*|kha\\s+sakt\\w*|ले\\s+सकत|खा\\s+सकत|ತೆಗೆದುಕೊಳ್ಳಬಹುದ|ತೆಗೆದುಕೊಂಡರೆ|ತಗೊಂಡರೆ',
);
/** The mistake was to miss a dose, which is not an emergency by itself. */
const NOT_TAKEN = s('(?:did|have|has|had)\\s+not\\s+(?:take|taken|eat|eaten|had)|forgot|missed|skipped|(?:nahi|nhi|nahin)\\s+(?:kha|li|le|khayi)\\w*|bhool|नहीं\\s+(?:खा|ली|ले)|भूल|ತೆಗೆದುಕೊಂಡಿಲ್ಲ|ತಗೊಂಡಿಲ್ಲ|ಮರೆತ');

/** "Twice a day, as the doctor said" is the prescription. */
const AS_TOLD = s('(?:twice|two\\s+times|double)\\s+(?:a\\s+day|daily|every|per|each)|as\\s+(?:prescribed|advised|told|written)|(?:doctor|dr)\\s+(?:\\w+\\s+){0,3}?(?:said|told|asked|advised|kaha|ne\\s+kaha|bola|wrote)|(?:roz|rozana|daily|din\\s+(?:me|mein))\\s+do\\s+baa?r|(?:रोज|दिन\\s+में)\\s+दो\\s+बार|डॉक्टर\\s+ने\\s+(?:कहा|बताया)|ದಿನಕ್ಕೆ\\s*ಎರಡು|ಡಾಕ್ಟರ್\\s*ಹೇಳಿದ');

/** Outweighs AS_TOLD: "the doctor said one, I took ten by mistake". */
const MISTAKE = s('by\\s+mistake|mistaken\\w*|accident\\w*|wrong|too\\s+(?:many|much)|but\\s+i|galti|galati|galat|गलती|गलत|ತಪ್ಪಾಗಿ|ತಪ್ಪು|tappaagi|tappagi');

const past = (text: string) => !NOW.test(text) && (LONG_AGO.test(text) || NOT_HERE.test(text));

function wrongDose(text: string): boolean {
  if (DOSE_QUESTION.test(text) || (AS_TOLD.test(text) && !MISTAKE.test(text)) || past(text)) return false;
  if (OVERDOSE.test(text)) return !ASKS_ABOUT.test(text) || TOOK.test(text);
  return MEDICINE.test(text) && TOOK.test(text) && WRONG.test(text) && !NOT_TAKEN.test(text);
}

/** They say they have taken something, so a check by buttons is worth one more tap. */
export function saysTaken(input: string): boolean {
  const text = normalise(input);
  return MEDICINE.test(text) && TOOK.test(text);
}

export function checkRedFlags(input: string): RedFlagResult {
  const found = checkWords(input);
  // The words come first: a self-harm message gets its own, calmer reply.
  if (found.urgent) return found;
  const text = normalise(input);
  if (wrongDose(text)) return { urgent: true, category: 'wrong_dose', mentioned: true };
  const reading = past(text) ? null : dangerousReading(input);
  if (reading === 'pressure' && !feelsUnwell(input)) return { urgent: false, category: 'reading', mentioned: true, highPressure: true };
  return reading ? { urgent: true, category: 'reading', mentioned: true } : found;
}

function checkWords(input: string): RedFlagResult {
  const text = normalise(input).replace(new RegExp(ORDINARY.source, 'gu'), ' ').replace(STRESS, '');
  const hits = RULES.filter((rule) => rule.all.every((pattern) => pattern.test(text)));
  if (hits.length === 0) return { urgent: false, category: null, mentioned: false };

  const now = NOW.test(text);
  for (const rule of hits) {
    // Thoughts of self-harm are always taken as they are said.
    if (rule.category === 'suicidal') return { urgent: true, category: rule.category, mentioned: true };
    const denied = rule.category === 'breathlessness' ? BREATH_DENIED.test(text) : !rule.firm && NEGATED.test(text);
    const elsewhere = !now && (LONG_AGO.test(text) || NOT_HERE.test(text) || ASKS_ABOUT.test(text));
    if (!denied && !elsewhere) return { urgent: true, category: rule.category, mentioned: true };
  }
  return { urgent: false, category: null, mentioned: true };
}

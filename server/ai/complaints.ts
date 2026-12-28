import type { Lang } from '../../shared/types.ts';
import { normalise } from './normalise.ts';

/**
 * Self-care text for everyday complaints: "I have leg pain", "I ate too much".
 *
 * It is shown only after the emergency and medicine rules found nothing. The
 * clinic still gets the message and the warning-sign buttons still follow, so
 * this adds to the handoff and never replaces it. It names no medicine and no
 * dose, and it does not say what the person has. A clinician and native
 * speakers still need to check the wording before use with real patients.
 */
export interface Complaint {
  key: string;
  source: { name: string; url: string };
  text: Record<Lang, string>;
}

const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const any = (source: string) => new RegExp(`${L}(?:${source.split('|').map(normalise).join('|')})`, 'u');
/** Words written as a pattern, not to be normalised. */
const re = (source: string) => new RegExp(`${L}(?:${source})`, 'u');

const PAIN = re('pain\\w*|paining|hurt\\w*|ache\\w*|aching|sore|cramp\\w*|stiff\\w*|dard|dukh\\w*|akad\\w*|दर्द|दुख|अकड़|अकड|ऐंठन|ನೋವ\\w*|ನೋವು|ನೋಯ|ಸೆಳೆತ|no+vu\\w*');
const nhs = (title: string, path: string) => ({ name: `NHS: ${title}`, url: `https://www.nhs.uk/${path}/` });

interface Entry extends Complaint { where?: RegExp; match?: RegExp }

/** The first two that fit are shown, so the narrower entries come first. */
const ENTRIES: Entry[] = [
  {
    key: 'overeating',
    match: re('(?:ate|eaten|had)\\s+(?:\\w+\\s+){0,3}?(?:too\\s+much|so\\s+much|a\\s+lot|heavy)|(?:ate|eaten)\\s+(?:too|so)\\s+(?:much|many)|over\\s?ate|over\\s?eat\\w*|stomach\\s+(?:is\\s+)?(?:too\\s+|very\\s+|so\\s+|feels?\\s+)?(?:full|heavy|bloated|upset)|bloat\\w*|indigestion|acidity|acid\\s+reflux|heart\\s?burn|gas(?![a-z])|(?:bahut|zyada|jyada|jada)\\s+kha\\s*(?:liya|li|lia|gaya|gayi)|pet\\s+(?:\\w+\\s+)?(?:bhar[ia]|phool\\w*|fool\\w*)|apach|badhazmi|(?:khana|khaana)\\s+(?:bahut\\s+)?(?:zyada|jyada|jada)\\s+(?:ho|kha)\\w*(?:\\s+gay\\w*)?|(?:बहुत|ज्यादा|ज़्यादा)\\s+खा\\s*(?:लिया|ली|गया|गई)|पेट\\s+(?:\\S+\\s+)?(?:भारी|फूल)|गैस|अपच|एसिडिटी|बदहजमी|ತುಂಬಾ\\s+ತಿಂದ|ಜಾಸ್ತಿ\\s+ತಿಂದ|ಹೊಟ್ಟೆ\\s*(?:ಭಾರ|ಉಬ್ಬ)|ಅಜೀರ್ಣ|ಗ್ಯಾಸ್|ಅಸಿಡಿಟಿ'),
    source: nhs('indigestion', 'conditions/indigestion'),
    text: {
      en: 'For a heavy or full stomach after eating: sit upright, do not lie down for 2 to 3 hours, take small sips of water and walk gently. Eat a light meal next time. See a doctor if it keeps coming back, or you have weight loss, repeated vomiting or trouble swallowing. Call 112 for chest pain or pressure, sweating, breathlessness, vomiting blood or black stool.',
      hi: 'ज़्यादा खाने के बाद पेट भारी हो तो: सीधे बैठें, 2 से 3 घंटे तक न लेटें, थोड़ा-थोड़ा पानी पिएँ और धीरे-धीरे टहलें। अगली बार हल्का खाना खाएँ। यह बार-बार हो, वज़न घटे, बार-बार उल्टी हो या निगलने में दिक्कत हो तो डॉक्टर को दिखाएँ। सीने में दर्द या दबाव, पसीना, साँस फूलना, खून की उल्टी या काला मल हो तो 112 पर फ़ोन करें।',
      kn: 'ಜಾಸ್ತಿ ತಿಂದ ನಂತರ ಹೊಟ್ಟೆ ಭಾರವಾಗಿದ್ದರೆ: ನೆಟ್ಟಗೆ ಕುಳಿತುಕೊಳ್ಳಿ, 2 ರಿಂದ 3 ಗಂಟೆ ಮಲಗಬೇಡಿ, ಸ್ವಲ್ಪ ಸ್ವಲ್ಪ ನೀರು ಕುಡಿಯಿರಿ ಮತ್ತು ನಿಧಾನವಾಗಿ ನಡೆಯಿರಿ. ಮುಂದಿನ ಬಾರಿ ಹಗುರ ಊಟ ಮಾಡಿ. ಮತ್ತೆ ಮತ್ತೆ ಆಗುತ್ತಿದ್ದರೆ, ತೂಕ ಕಡಿಮೆಯಾದರೆ, ಪದೇ ಪದೇ ವಾಂತಿಯಾದರೆ ಅಥವಾ ನುಂಗಲು ಕಷ್ಟವಾದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಎದೆನೋವು ಅಥವಾ ಒತ್ತಡ, ಬೆವರು, ಉಸಿರಾಟದ ತೊಂದರೆ, ರಕ್ತ ವಾಂತಿ ಅಥವಾ ಕಪ್ಪು ಮಲ ಇದ್ದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'leg_pain', match: PAIN,
    where: re('legs?(?![a-z])|calf|calves|thigh\\w*|shin\\w*|foot|feet|ankle\\w*|heel\\w*|pair(?![a-z])|pairo\\w*|pao?n(?![a-z])|taa?ng\\w*|pindli|edi|पैर|पांव|पाँव|टांग|टाँग|पिंडली|एड़ी|टखन|ಕಾಲ|ಪಾದ|ಮೀನಖಂಡ|kaalu|kalu'),
    source: nhs('joint and muscle pain', 'symptoms/joint-pain'),
    text: {
      en: 'For an ordinary aching leg: rest it, raise it on a pillow, and gently stretch and move it. A warm towel may ease a muscle ache. See a doctor today if one leg is swollen, warm or red, or if it is numb, cold or pale, or you cannot put weight on it. See a doctor if it lasts more than a few days or comes on with walking. Call 112 if you also have chest pain or breathlessness.',
      hi: 'पैर में साधारण दर्द हो तो: पैर को आराम दें, तकिए पर थोड़ा ऊँचा रखें, और धीरे-धीरे खींचें और हिलाएँ। गरम तौलिये से मांसपेशी का दर्द कम हो सकता है। एक पैर सूजा, गरम या लाल हो, सुन्न, ठंडा या पीला पड़े, या उस पर खड़े न हो पाएँ तो आज ही डॉक्टर को दिखाएँ। दर्द कुछ दिन से ज़्यादा रहे या चलने पर उठे तो भी दिखाएँ। साथ में सीने में दर्द या साँस फूले तो 112 पर फ़ोन करें।',
      kn: 'ಕಾಲಿನಲ್ಲಿ ಸಾಮಾನ್ಯ ನೋವಿದ್ದರೆ: ಕಾಲಿಗೆ ವಿಶ್ರಾಂತಿ ನೀಡಿ, ದಿಂಬಿನ ಮೇಲೆ ಸ್ವಲ್ಪ ಎತ್ತರದಲ್ಲಿ ಇಡಿ, ನಿಧಾನವಾಗಿ ಚಾಚಿ ಮತ್ತು ಅಲುಗಾಡಿಸಿ. ಬೆಚ್ಚಗಿನ ಟವೆಲ್ ಸ್ನಾಯು ನೋವು ಕಡಿಮೆ ಮಾಡಬಹುದು. ಒಂದು ಕಾಲು ಊದಿಕೊಂಡಿದ್ದರೆ, ಬಿಸಿ ಅಥವಾ ಕೆಂಪಾಗಿದ್ದರೆ, ಜೋಮು ಹಿಡಿದರೆ, ತಣ್ಣಗಾದರೆ ಅಥವಾ ಕಾಲೂರಲು ಆಗದಿದ್ದರೆ ಇಂದೇ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಕೆಲವು ದಿನಗಳಿಗಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ ಅಥವಾ ನಡೆಯುವಾಗ ಬಂದರೂ ತೋರಿಸಿ. ಜೊತೆಗೆ ಎದೆನೋವು ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇದ್ದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'knee_joint', match: PAIN,
    where: re('knee\\w*|joint\\w*|shoulder\\w*|elbow\\w*|wrist\\w*|hip(?![a-z])|hips|ghut\\w*|jod[ao]?\\w*|kandh\\w*|घुटन|जोड़|जोड|कंध|कूल्ह|कोहनी|कलाई|ಮೊಣಕಾಲ|ಮಂಡಿ|ಕೀಲು|ಭುಜ|mandi|monakal\\w*'),
    source: nhs('joint pain', 'symptoms/joint-pain'),
    text: {
      en: 'For an aching knee or joint: rest it for a day, then keep it moving gently. A cold pack helps after a strain, and a warm towel helps stiffness. Avoid heavy lifting and deep squatting. See a doctor if it is swollen, red or hot, if you cannot use or stand on it, or if it lasts more than two weeks. A fever with a hot painful joint needs a doctor the same day.',
      hi: 'घुटने या जोड़ में दर्द हो तो: एक दिन आराम दें, फिर धीरे-धीरे हिलाते रहें। मोच के बाद ठंडी सेंक और अकड़न में गरम सेंक से आराम मिल सकता है। भारी सामान न उठाएँ और उकड़ूँ न बैठें। सूजन, लाली या गरमी हो, उस पर खड़े न हो पाएँ, या दो हफ़्ते से ज़्यादा रहे तो डॉक्टर को दिखाएँ। बुखार के साथ गरम और दर्द वाला जोड़ हो तो उसी दिन दिखाएँ।',
      kn: 'ಮೊಣಕಾಲು ಅಥವಾ ಕೀಲು ನೋವಿದ್ದರೆ: ಒಂದು ದಿನ ವಿಶ್ರಾಂತಿ ನೀಡಿ, ನಂತರ ನಿಧಾನವಾಗಿ ಅಲುಗಾಡಿಸುತ್ತಿರಿ. ಉಳುಕಿದ ನಂತರ ತಣ್ಣನೆಯ ಶಾಖ, ಬಿಗಿತಕ್ಕೆ ಬೆಚ್ಚಗಿನ ಶಾಖ ಸಹಾಯ ಮಾಡಬಹುದು. ಭಾರ ಎತ್ತಬೇಡಿ, ಕುಕ್ಕರುಗಾಲಿನಲ್ಲಿ ಕೂರಬೇಡಿ. ಊತ, ಕೆಂಪು ಅಥವಾ ಬಿಸಿ ಇದ್ದರೆ, ಅದರ ಮೇಲೆ ನಿಲ್ಲಲು ಆಗದಿದ್ದರೆ, ಅಥವಾ ಎರಡು ವಾರಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಜ್ವರದ ಜೊತೆ ಕೀಲು ಬಿಸಿಯಾಗಿ ನೋಯುತ್ತಿದ್ದರೆ ಅದೇ ದಿನ ತೋರಿಸಿ.',
    },
  },
  {
    key: 'back_neck', match: PAIN,
    where: re('back(?![a-z])|backache|waist|neck|kamar|peeth|pith(?![a-z])|gardan|कमर|पीठ|गर्दन|ಬೆನ್ನ|ಸೊಂಟ|ಕುತ್ತಿಗೆ|bennu|sonta'),
    source: nhs('back pain', 'conditions/back-pain'),
    text: {
      en: 'For ordinary back or neck ache: stay gently active rather than in bed all day, use a warm or cold pack, and change your position often. Do not lift heavy things. See a doctor if it lasts more than a few weeks, follows a fall, or goes down the leg with numbness. Get urgent help for new loss of bladder or bowel control, numbness around the buttocks, or weakness in both legs.',
      hi: 'कमर या गर्दन के साधारण दर्द में: पूरा दिन लेटे न रहें, हल्का-फुल्का चलते रहें, गरम या ठंडी सेंक करें और बैठने का तरीका बदलते रहें। भारी सामान न उठाएँ। कुछ हफ़्तों से ज़्यादा रहे, गिरने के बाद हुआ हो, या सुन्नपन के साथ पैर में उतरे तो डॉक्टर को दिखाएँ। पेशाब या मल पर काबू न रहे, कूल्हों के आसपास सुन्नपन हो या दोनों पैर कमज़ोर हों तो तुरंत मदद लें।',
      kn: 'ಸಾಮಾನ್ಯ ಬೆನ್ನು ಅಥವಾ ಕುತ್ತಿಗೆ ನೋವಿಗೆ: ದಿನವಿಡೀ ಮಲಗಿರದೆ ಸ್ವಲ್ಪ ಓಡಾಡುತ್ತಿರಿ, ಬೆಚ್ಚಗಿನ ಅಥವಾ ತಣ್ಣನೆಯ ಶಾಖ ಕೊಡಿ ಮತ್ತು ಆಗಾಗ ಭಂಗಿ ಬದಲಿಸಿ. ಭಾರ ಎತ್ತಬೇಡಿ. ಕೆಲವು ವಾರಗಳಿಗಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಬಿದ್ದ ನಂತರ ಬಂದಿದ್ದರೆ ಅಥವಾ ಜೋಮಿನ ಜೊತೆ ಕಾಲಿಗೆ ಇಳಿಯುತ್ತಿದ್ದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಮೂತ್ರ ಅಥವಾ ಮಲದ ಹಿಡಿತ ತಪ್ಪಿದರೆ, ಪೃಷ್ಠದ ಸುತ್ತ ಜೋಮಿದ್ದರೆ ಅಥವಾ ಎರಡೂ ಕಾಲು ಶಕ್ತಿ ಕಳೆದುಕೊಂಡರೆ ತಕ್ಷಣ ಸಹಾಯ ಪಡೆಯಿರಿ.',
    },
  },
  {
    key: 'headache',
    match: re('head\\s?ache\\w*|head\\s+(?:is\\s+)?(?:pain\\w*|hurt\\w*|heavy|aching)|pain\\w*\\s+in\\s+(?:my\\s+|the\\s+)?head|(?:sir|sar)\\s*(?:me\\s+|mein\\s+)?(?:\\w+\\s+)?(?:dard|dukh\\w*|bhari)|सिर\\s*दर्द|(?:सिर|सर)\\s*(?:में\\s+)?(?:\\S+\\s+)?(?:दर्द|भारी|दुख)|ತಲೆ\\s*(?:ನೋವು|ಭಾರ|ನೋಯ)|th?ale\\s*no+vu'),
    source: nhs('headaches', 'symptoms/headaches'),
    text: {
      en: 'For an ordinary headache: drink water, rest in a quiet dim room, eat if you missed a meal and rest your eyes from screens. See a doctor if it keeps coming back or gets worse over days. Call 112 if it is sudden and very severe, or comes with weakness, trouble speaking, loss of vision, confusion, or fever with a stiff neck.',
      hi: 'साधारण सिरदर्द में: पानी पिएँ, शांत और कम रोशनी वाले कमरे में आराम करें, खाना छूटा हो तो खा लें और स्क्रीन से आँखों को आराम दें। बार-बार हो या कुछ दिनों में बढ़े तो डॉक्टर को दिखाएँ। अचानक बहुत तेज़ हो, या साथ में कमज़ोरी, बोलने में दिक्कत, दिखना बंद होना, उलझन, या बुखार के साथ गर्दन अकड़ना हो तो 112 पर फ़ोन करें।',
      kn: 'ಸಾಮಾನ್ಯ ತಲೆನೋವಿಗೆ: ನೀರು ಕುಡಿಯಿರಿ, ಶಾಂತ ಮತ್ತು ಮಂದ ಬೆಳಕಿನ ಕೋಣೆಯಲ್ಲಿ ವಿಶ್ರಮಿಸಿ, ಊಟ ತಪ್ಪಿದ್ದರೆ ತಿನ್ನಿ ಮತ್ತು ಪರದೆಯಿಂದ ಕಣ್ಣಿಗೆ ವಿಶ್ರಾಂತಿ ಕೊಡಿ. ಮತ್ತೆ ಮತ್ತೆ ಬಂದರೆ ಅಥವಾ ದಿನಗಳಲ್ಲಿ ಹೆಚ್ಚಾದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಇದ್ದಕ್ಕಿದ್ದಂತೆ ತುಂಬಾ ಜೋರಾಗಿದ್ದರೆ, ಅಥವಾ ಶಕ್ತಿಹೀನತೆ, ಮಾತಿನ ತೊಂದರೆ, ದೃಷ್ಟಿ ಹೋಗುವುದು, ಗೊಂದಲ, ಅಥವಾ ಜ್ವರದ ಜೊತೆ ಕುತ್ತಿಗೆ ಬಿಗಿತ ಇದ್ದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'stomach_ache', match: PAIN,
    where: re('stomach|tummy|abdomen|abdominal|belly|pet(?![a-z])|पेट|ಹೊಟ್ಟೆ|hotte'),
    source: nhs('stomach ache', 'symptoms/stomach-ache'),
    text: {
      en: 'For a mild stomach ache: rest, take small sips of water, and eat light food such as curd rice or khichdi. Avoid oily and spicy food for a day. See a doctor if it lasts more than two days or keeps coming back. Call 112 for sudden severe pain, a hard tender belly, vomiting blood, black stool, or pain spreading to the chest.',
      hi: 'हल्के पेट दर्द में: आराम करें, थोड़ा-थोड़ा पानी पिएँ और दही-चावल या खिचड़ी जैसा हल्का खाना खाएँ। एक दिन तला और मसालेदार न खाएँ। दो दिन से ज़्यादा रहे या बार-बार हो तो डॉक्टर को दिखाएँ। अचानक बहुत तेज़ दर्द, पेट सख़्त हो, खून की उल्टी, काला मल, या दर्द सीने तक जाए तो 112 पर फ़ोन करें।',
      kn: 'ಸೌಮ್ಯ ಹೊಟ್ಟೆನೋವಿಗೆ: ವಿಶ್ರಮಿಸಿ, ಸ್ವಲ್ಪ ಸ್ವಲ್ಪ ನೀರು ಕುಡಿಯಿರಿ ಮತ್ತು ಮೊಸರನ್ನ ಅಥವಾ ಖಿಚಡಿಯಂತಹ ಹಗುರ ಆಹಾರ ತಿನ್ನಿ. ಒಂದು ದಿನ ಎಣ್ಣೆ ಮತ್ತು ಖಾರ ಬೇಡ. ಎರಡು ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ ಅಥವಾ ಮತ್ತೆ ಮತ್ತೆ ಬಂದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಇದ್ದಕ್ಕಿದ್ದಂತೆ ತೀವ್ರ ನೋವು, ಹೊಟ್ಟೆ ಗಟ್ಟಿಯಾಗುವುದು, ರಕ್ತ ವಾಂತಿ, ಕಪ್ಪು ಮಲ, ಅಥವಾ ನೋವು ಎದೆಗೆ ಹರಡಿದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'body_ache',
    match: re('body\\s*(?:ache\\w*|pain\\w*)|body\\s+(?:is\\s+)?(?:paining|aching|hurting|breaking)|(?:whole|full)\\s+body\\s+(?:\\w+\\s+)?(?:pain\\w*|hurt\\w*|ache\\w*)|pain\\w*\\s+(?:all\\s+over|in\\s+(?:my\\s+)?(?:whole\\s+)?body)|muscle\\w*\\s+(?:\\w+\\s+)?(?:pain\\w*|ache\\w*|sore)|(?:badan|sharir|body)\\s+(?:me\\s+|mein\\s+)?(?:\\w+\\s+)?(?:dard|toot\\w*|dukh\\w*)|(?:बदन|शरीर)\\s*(?:में\\s+)?(?:\\S+\\s+)?(?:दर्द|टूट|दुख)|ಮೈ\\s*ಕೈ\\s*ನೋವು|ಮೈಕೈ\\s*ನೋವು|ದೇಹ\\S*\\s+ನೋವು|mai\\s*kai\\s*no+vu'),
    source: nhs('joint and muscle pain', 'symptoms/joint-pain'),
    text: {
      en: 'For body ache after a tiring day or with a mild cold: rest, drink enough fluids unless your doctor has limited them, take a warm bath and stretch gently. Check your temperature. See a doctor if it lasts more than a few days, comes with a fever that stays, or you feel very weak. Call 112 if you are confused, breathless or cannot stand.',
      hi: 'थकान या हल्की सर्दी के साथ बदन दर्द में: आराम करें, डॉक्टर ने मना न किया हो तो पूरा पानी पिएँ, गुनगुने पानी से नहाएँ और हल्का खिंचाव करें। तापमान नापें। कुछ दिन से ज़्यादा रहे, बुखार बना रहे या बहुत कमज़ोरी लगे तो डॉक्टर को दिखाएँ। उलझन हो, साँस फूले या खड़े न हो पाएँ तो 112 पर फ़ोन करें।',
      kn: 'ದಣಿವು ಅಥವಾ ಸೌಮ್ಯ ನೆಗಡಿಯ ಜೊತೆ ಮೈಕೈ ನೋವಿದ್ದರೆ: ವಿಶ್ರಮಿಸಿ, ವೈದ್ಯರು ನಿರ್ಬಂಧಿಸದಿದ್ದರೆ ಸಾಕಷ್ಟು ದ್ರವ ಕುಡಿಯಿರಿ, ಬೆಚ್ಚಗಿನ ನೀರಿನಲ್ಲಿ ಸ್ನಾನ ಮಾಡಿ ಮತ್ತು ನಿಧಾನವಾಗಿ ಮೈ ಚಾಚಿ. ತಾಪಮಾನ ಅಳೆಯಿರಿ. ಕೆಲವು ದಿನಗಳಿಗಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಜ್ವರ ಬಿಡದಿದ್ದರೆ ಅಥವಾ ತುಂಬಾ ಶಕ್ತಿಹೀನತೆ ಇದ್ದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಗೊಂದಲ, ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ನಿಲ್ಲಲು ಆಗದಿದ್ದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'constipation',
    match: re('constipat\\w*|(?:hard|no)\\s+(?:stools?|motion)|motion\\s+(?:is\\s+)?not\\s+(?:coming|clear)|kabz|kabj|pet\\s+saa?f\\s+nahi|कब्ज|पेट\\s+साफ\\s+नहीं|ಮಲಬದ್ಧತೆ'),
    source: nhs('constipation', 'conditions/constipation'),
    text: {
      en: 'For constipation: eat more vegetables, fruit and whole grains, drink enough water unless your doctor has limited it, walk daily and go when you feel the urge. See a doctor if it is new for you, lasts more than two weeks, or you see blood or lose weight. Severe belly pain with swelling or vomiting needs urgent care.',
      hi: 'कब्ज़ में: सब्ज़ी, फल और साबुत अनाज बढ़ाएँ, डॉक्टर ने मना न किया हो तो पूरा पानी पिएँ, रोज़ टहलें और हाजत होने पर न रोकें। यह आपके लिए नया हो, दो हफ़्ते से ज़्यादा रहे, खून दिखे या वज़न घटे तो डॉक्टर को दिखाएँ। तेज़ पेट दर्द के साथ सूजन या उल्टी हो तो तुरंत इलाज लें।',
      kn: 'ಮಲಬದ್ಧತೆಗೆ: ತರಕಾರಿ, ಹಣ್ಣು ಮತ್ತು ಸಂಪೂರ್ಣ ಧಾನ್ಯ ಹೆಚ್ಚು ತಿನ್ನಿ, ವೈದ್ಯರು ನಿರ್ಬಂಧಿಸದಿದ್ದರೆ ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ, ದಿನವೂ ನಡೆಯಿರಿ ಮತ್ತು ಶೌಚ ಬಂದಾಗ ತಡೆಯಬೇಡಿ. ಇದು ಹೊಸದಾಗಿದ್ದರೆ, ಎರಡು ವಾರಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ರಕ್ತ ಕಂಡರೆ ಅಥವಾ ತೂಕ ಕಡಿಮೆಯಾದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಊತ ಅಥವಾ ವಾಂತಿಯ ಜೊತೆ ತೀವ್ರ ಹೊಟ್ಟೆನೋವಿಗೆ ತುರ್ತು ಚಿಕಿತ್ಸೆ ಬೇಕು.',
    },
  },
  {
    key: 'loose_motion_vomiting',
    match: re('loose\\s+(?:motions?|stools?)|diarrh\\w*|vomit\\w*|nausea\\w*|feel\\w*\\s+like\\s+vomiting|dast|ulti\\w*|ji\\s+(?:machal|michla)\\w*|दस्त|उल्टी|उलटी|जी\\s+मिचल|ವಾಂತಿ|ಭೇದಿ|ಓಕರಿಕೆ|va+nt[hi]i|bhedi'),
    source: nhs('diarrhoea and vomiting', 'conditions/diarrhoea-and-vomiting'),
    text: {
      en: 'For loose motions or vomiting: take small, frequent sips of water or oral rehydration solution (ORS), unless your doctor has limited fluids, and eat light food when you can. See a doctor the same day if you cannot keep fluids down, pass very little urine, have a high fever or feel dizzy, or if it lasts more than two days. Call 112 for blood in vomit or stool, black stool, confusion or fainting.',
      hi: 'दस्त या उल्टी में: डॉक्टर ने पानी सीमित न किया हो तो थोड़ा-थोड़ा करके बार-बार पानी या ओआरएस पिएँ, और हो सके तो हल्का खाना खाएँ। पानी न टिके, पेशाब बहुत कम हो, तेज़ बुखार या चक्कर हो, या दो दिन से ज़्यादा रहे तो उसी दिन डॉक्टर को दिखाएँ। उल्टी या मल में खून, काला मल, उलझन या बेहोशी हो तो 112 पर फ़ोन करें।',
      kn: 'ಭೇದಿ ಅಥವಾ ವಾಂತಿಗೆ: ವೈದ್ಯರು ದ್ರವ ನಿರ್ಬಂಧಿಸದಿದ್ದರೆ ನೀರು ಅಥವಾ ಒಆರ್‌ಎಸ್ ಸ್ವಲ್ಪ ಸ್ವಲ್ಪವಾಗಿ ಪದೇ ಪದೇ ಕುಡಿಯಿರಿ, ಸಾಧ್ಯವಾದಾಗ ಹಗುರ ಆಹಾರ ತಿನ್ನಿ. ದ್ರವ ನಿಲ್ಲದಿದ್ದರೆ, ಮೂತ್ರ ತುಂಬಾ ಕಡಿಮೆಯಾದರೆ, ಜೋರು ಜ್ವರ ಅಥವಾ ತಲೆಸುತ್ತು ಇದ್ದರೆ, ಅಥವಾ ಎರಡು ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ ಅದೇ ದಿನ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ವಾಂತಿ ಅಥವಾ ಮಲದಲ್ಲಿ ರಕ್ತ, ಕಪ್ಪು ಮಲ, ಗೊಂದಲ ಅಥವಾ ಮೂರ್ಛೆಗೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'sore_throat_cold',
    match: re('sore\\s+throat|throat\\s+(?:is\\s+)?(?:pain\\w*|hurt\\w*|sore)|pain\\w*\\s+in\\s+(?:my\\s+|the\\s+)?throat|runny\\s+nose|blocked\\s+nose|sneez\\w*|(?:have|got|having)\\s+(?:a\\s+)?(?:cold|cough)|cough\\w*|gala\\s+(?:me\\s+)?(?:\\w+\\s+)?(?:dard|kharab)|gale\\s+me\\w*\\s+(?:dard|kharash)|khaa?nsi|zukaa?m|jukaa?m|sardi|गले\\s+में\\s+(?:दर्द|खराश)|गला\\s+(?:खराब|दर्द|बैठ)|खांसी|खाँसी|ज़ुकाम|जुकाम|सर्दी|ಗಂಟಲು?\\s*ನೋವು|ಕೆಮ್ಮು|ನೆಗಡಿ|kemmu|negadi'),
    source: nhs('sore throat', 'conditions/sore-throat'),
    text: {
      en: 'For a sore throat, cough or cold: rest, drink warm fluids, gargle with warm salt water and take steam carefully. See a doctor if it lasts more than a week, you have a high or lasting fever, or swallowing is very painful. Call 112 for difficulty breathing, coughing up blood, or if you cannot swallow your saliva.',
      hi: 'गले में दर्द, खाँसी या ज़ुकाम में: आराम करें, गरम तरल पिएँ, गुनगुने नमक वाले पानी से गरारे करें और सावधानी से भाप लें। एक हफ़्ते से ज़्यादा रहे, तेज़ या लगातार बुखार हो, या निगलने में बहुत दर्द हो तो डॉक्टर को दिखाएँ। साँस लेने में तकलीफ़, खाँसी में खून, या थूक भी न निगल पाएँ तो 112 पर फ़ोन करें।',
      kn: 'ಗಂಟಲು ನೋವು, ಕೆಮ್ಮು ಅಥವಾ ನೆಗಡಿಗೆ: ವಿಶ್ರಮಿಸಿ, ಬೆಚ್ಚಗಿನ ದ್ರವ ಕುಡಿಯಿರಿ, ಉಗುರುಬೆಚ್ಚಗಿನ ಉಪ್ಪು ನೀರಿನಿಂದ ಬಾಯಿ ಮುಕ್ಕಳಿಸಿ ಮತ್ತು ಎಚ್ಚರಿಕೆಯಿಂದ ಹಬೆ ತೆಗೆದುಕೊಳ್ಳಿ. ಒಂದು ವಾರಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಜೋರು ಅಥವಾ ಬಿಡದ ಜ್ವರ ಇದ್ದರೆ, ನುಂಗಲು ತುಂಬಾ ನೋವಾದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಉಸಿರಾಟದ ತೊಂದರೆ, ಕೆಮ್ಮಿನಲ್ಲಿ ರಕ್ತ, ಅಥವಾ ಉಗುಳೂ ನುಂಗಲು ಆಗದಿದ್ದರೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'fever',
    match: re('fever\\w*|temperature|bukhaa?r|बुखार|ಜ್ವರ|jw?ara|jvara'),
    source: nhs('fever in adults', 'symptoms/fever-in-adults'),
    text: {
      en: 'For fever: check your temperature, rest, wear light clothes and drink fluids unless your doctor has limited them. See a doctor the same day if it is very high, lasts more than two or three days, or you are elderly or diabetic and feel unwell. Call 112 for confusion, breathlessness, a stiff neck, fits or fainting.',
      hi: 'बुखार में: तापमान नापें, आराम करें, हल्के कपड़े पहनें और डॉक्टर ने मना न किया हो तो तरल पदार्थ पिएँ। बहुत तेज़ हो, दो-तीन दिन से ज़्यादा रहे, या आप बुज़ुर्ग या शुगर के मरीज़ हैं और तबीयत खराब लगे तो उसी दिन डॉक्टर को दिखाएँ। उलझन, साँस फूलना, गर्दन अकड़ना, दौरा या बेहोशी हो तो 112 पर फ़ोन करें।',
      kn: 'ಜ್ವರಕ್ಕೆ: ತಾಪಮಾನ ಅಳೆಯಿರಿ, ವಿಶ್ರಮಿಸಿ, ತೆಳು ಬಟ್ಟೆ ಹಾಕಿ ಮತ್ತು ವೈದ್ಯರು ನಿರ್ಬಂಧಿಸದಿದ್ದರೆ ದ್ರವ ಕುಡಿಯಿರಿ. ತುಂಬಾ ಜೋರಾಗಿದ್ದರೆ, ಎರಡು-ಮೂರು ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಅಥವಾ ನೀವು ವಯಸ್ಸಾದವರು ಇಲ್ಲವೇ ಮಧುಮೇಹಿಯಾಗಿದ್ದು ಅಸ್ವಸ್ಥವೆನಿಸಿದರೆ ಅದೇ ದಿನ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಗೊಂದಲ, ಉಸಿರಾಟದ ತೊಂದರೆ, ಕುತ್ತಿಗೆ ಬಿಗಿತ, ಫಿಟ್ಸ್ ಅಥವಾ ಮೂರ್ಛೆಗೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'dizziness',
    match: re('dizz\\w*|giddy|giddiness|light\\s?headed|head\\s+(?:is\\s+)?(?:spinning|reeling)|chakk?ar|चक्कर|ತಲೆ\\s*(?:ಸುತ್ತು|ತಿರುಗ)|th?ale\\s*suttu'),
    source: nhs('dizziness', 'conditions/dizziness'),
    text: {
      en: 'If you feel dizzy: sit or lie down at once so that you do not fall, get up slowly, sip water and eat something if you missed a meal. If you have diabetes, check your sugar if you can. Do not drive. See a doctor if it keeps happening. Call 112 if you faint, or have chest pain, weakness on one side, trouble speaking or a sudden severe headache.',
      hi: 'चक्कर आए तो: तुरंत बैठ या लेट जाएँ ताकि गिरें नहीं, धीरे-धीरे उठें, पानी के घूँट लें और खाना छूटा हो तो कुछ खा लें। शुगर है तो हो सके तो जाँच लें। गाड़ी न चलाएँ। बार-बार हो तो डॉक्टर को दिखाएँ। बेहोशी, सीने में दर्द, एक तरफ़ कमज़ोरी, बोलने में दिक्कत या अचानक तेज़ सिरदर्द हो तो 112 पर फ़ोन करें।',
      kn: 'ತಲೆ ಸುತ್ತಿದರೆ: ಬೀಳದಂತೆ ತಕ್ಷಣ ಕುಳಿತುಕೊಳ್ಳಿ ಅಥವಾ ಮಲಗಿ, ನಿಧಾನವಾಗಿ ಎದ್ದೇಳಿ, ನೀರು ಗುಟುಕರಿಸಿ ಮತ್ತು ಊಟ ತಪ್ಪಿದ್ದರೆ ಏನಾದರೂ ತಿನ್ನಿ. ಮಧುಮೇಹವಿದ್ದರೆ ಸಾಧ್ಯವಾದರೆ ಶುಗರ್ ಪರೀಕ್ಷಿಸಿ. ವಾಹನ ಓಡಿಸಬೇಡಿ. ಮತ್ತೆ ಮತ್ತೆ ಆದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಮೂರ್ಛೆ, ಎದೆನೋವು, ಒಂದು ಬದಿ ಶಕ್ತಿಹೀನತೆ, ಮಾತಿನ ತೊಂದರೆ ಅಥವಾ ಇದ್ದಕ್ಕಿದ್ದಂತೆ ತೀವ್ರ ತಲೆನೋವಿಗೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
  {
    key: 'sleep',
    match: re('insomnia|(?:not|no|trouble|difficulty|problem|unable)\\s+(?:able\\s+to\\s+|to\\s+|in\\s+)?(?:sleep\\w*)|(?:can|could)\\s*(?:not|t)\\s+sleep|cant\\s+sleep|ne+nd\\s+(?:nahi|nhi|nahin|kam)|नींद\\s+(?:नहीं|नही|कम)|ನಿದ್ದೆ\\s*(?:ಬರ|ಇಲ್ಲ|ಆಗ|ಕಡಿಮೆ)|nidde\\s+(?:bar\\w*\\s+)?illa'),
    source: nhs('insomnia', 'conditions/insomnia'),
    text: {
      en: 'For poor sleep: go to bed and get up at the same time each day, keep the room dark and quiet, stop tea and coffee after midday and put screens away an hour before bed. See a doctor if it goes on for weeks or affects your day. If worry or sadness keeps you awake, tell your doctor or someone you trust.',
      hi: 'नींद न आए तो: रोज़ एक ही समय पर सोएँ और उठें, कमरा अँधेरा और शांत रखें, दोपहर के बाद चाय-कॉफ़ी न लें और सोने से एक घंटा पहले स्क्रीन बंद करें। हफ़्तों तक रहे या दिन के काम पर असर पड़े तो डॉक्टर को दिखाएँ। चिंता या उदासी से नींद न आए तो डॉक्टर या किसी भरोसेमंद व्यक्ति को बताएँ।',
      kn: 'ನಿದ್ದೆ ಬರದಿದ್ದರೆ: ದಿನವೂ ಒಂದೇ ಸಮಯಕ್ಕೆ ಮಲಗಿ ಎದ್ದೇಳಿ, ಕೋಣೆ ಕತ್ತಲೆ ಮತ್ತು ಶಾಂತವಾಗಿರಲಿ, ಮಧ್ಯಾಹ್ನದ ನಂತರ ಚಹಾ-ಕಾಫಿ ಬೇಡ ಮತ್ತು ಮಲಗುವ ಒಂದು ಗಂಟೆ ಮೊದಲು ಪರದೆ ಬಿಡಿ. ವಾರಗಟ್ಟಲೆ ಮುಂದುವರಿದರೆ ಅಥವಾ ದಿನದ ಕೆಲಸಕ್ಕೆ ತೊಂದರೆಯಾದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಚಿಂತೆ ಅಥವಾ ದುಃಖದಿಂದ ನಿದ್ದೆ ಬರದಿದ್ದರೆ ವೈದ್ಯರಿಗೆ ಅಥವಾ ನಂಬುವವರಿಗೆ ತಿಳಿಸಿ.',
    },
  },
  {
    key: 'tired',
    match: re('tired\\w*|fatigue\\w*|exhaust\\w*|weakness|(?:feel\\w*|am|im)\\s+(?:\\w+\\s+)?weak|no\\s+energy|thakaa?n|thak\\s+(?:gaya|gayi|jata|jati)|thaka\\s+(?:hua|thaka)|kamzori|kamjori|थकान|थक\\s+(?:गया|गई|जाता|जाती)|कमजोरी|कमज़ोरी|ಸುಸ್ತು|ನಿಶ್ಶಕ್ತಿ|ಆಯಾಸ|susthu|sustu'),
    source: nhs('tiredness and fatigue', 'conditions/tiredness-and-fatigue'),
    text: {
      en: 'For tiredness: sleep at regular times, eat regular meals, drink enough water unless your doctor has limited it, and take a short walk each day. See a doctor if it lasts more than two weeks, or comes with weight loss, fever or breathlessness on small effort. Call 112 for sudden weakness on one side, chest pain or fainting.',
      hi: 'थकान में: समय पर सोएँ, समय पर खाना खाएँ, डॉक्टर ने मना न किया हो तो पूरा पानी पिएँ और रोज़ थोड़ा टहलें। दो हफ़्ते से ज़्यादा रहे, या वज़न घटे, बुखार हो या ज़रा से काम पर साँस फूले तो डॉक्टर को दिखाएँ। अचानक एक तरफ़ कमज़ोरी, सीने में दर्द या बेहोशी हो तो 112 पर फ़ोन करें।',
      kn: 'ಸುಸ್ತಿಗೆ: ನಿಯಮಿತ ಸಮಯಕ್ಕೆ ನಿದ್ದೆ ಮತ್ತು ಊಟ ಮಾಡಿ, ವೈದ್ಯರು ನಿರ್ಬಂಧಿಸದಿದ್ದರೆ ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ ಮತ್ತು ದಿನವೂ ಸ್ವಲ್ಪ ನಡೆಯಿರಿ. ಎರಡು ವಾರಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಅಥವಾ ತೂಕ ಕಡಿಮೆಯಾಗುವುದು, ಜ್ವರ, ಸ್ವಲ್ಪ ಕೆಲಸಕ್ಕೂ ಏದುಸಿರು ಇದ್ದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಇದ್ದಕ್ಕಿದ್ದಂತೆ ಒಂದು ಬದಿ ಶಕ್ತಿಹೀನತೆ, ಎದೆನೋವು ಅಥವಾ ಮೂರ್ಛೆಗೆ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
  },
];

/** These change what is safe to say, so a person answers. */
const LEAVE_TO_CLINIC = any('pregnan|baby|my child|chemo|dialysis|surgery|operation|stitches|गर्भ|प्रेग्नेंट|बच्चा|बच्चे|ऑपरेशन|ಗರ್ಭ|ಮಗು|ಆಪರೇಷನ್|bachcha|bacche');
/** Words for no pain at all. */
const NONE = re('no\\s+(?:more\\s+)?(?:pain|fever|cough)|pain\\s+(?:is\\s+)?gone|(?:pain|dard|fever|bukhar)\\s+(?:nahi|nhi|nahin)\\s+(?:hai|h)(?![a-z])');

/** Up to two complaints named in the question, or none. */
export function findComplaints(question: string): Complaint[] {
  const text = normalise(question);
  if (LEAVE_TO_CLINIC.test(text) || NONE.test(text)) return [];
  const found = ENTRIES.filter((entry) => (entry.match?.test(text) ?? false) && (!entry.where || entry.where.test(text)));
  return found.slice(0, 2).map(({ key, source, text: words }) => ({ key, source, text: words }));
}

/** Said after the advice: the clinic has the message. */
export const clinicHasIt = (lang: Lang, phone: string) => ({
  en: `I have also sent your message to the clinic. You can call ${phone}.`,
  hi: `आपका संदेश क्लिनिक को भी भेज दिया है। आप ${phone} पर फ़ोन कर सकते हैं।`,
  kn: `ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ಕ್ಲಿನಿಕ್‌ಗೂ ಕಳುಹಿಸಿದ್ದೇನೆ. ${phone} ಗೆ ಫೋನ್ ಮಾಡಬಹುದು.`,
})[lang];

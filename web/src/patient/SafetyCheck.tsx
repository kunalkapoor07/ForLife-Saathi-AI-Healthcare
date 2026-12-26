import { SAFETY_SIGNS, type Lang, type SafetyAnswer, type SafetySign } from '../../../shared/types.ts';

const COPY: Record<Lang, { title: string; sub: string; none: string; alone: string } & Record<SafetySign, string>> = {
  en: {
    title: 'Is any of this happening right now?',
    sub: 'Tap the one that fits, for you or for the person you are with.',
    chest_pain: 'Chest pain or pressure',
    breathing: 'Trouble breathing, or swelling of the face or throat',
    stroke: 'Sudden weakness on one side, a drooping face, trouble speaking, or confusion',
    bleeding: 'Heavy bleeding, or a blow to the head',
    fainted: 'Fainted, or cannot be woken',
    wrong_dose: 'Took too much medicine, or the wrong medicine',
    reading: 'Very low or very high sugar or blood pressure, or low oxygen',
    self_harm: 'Thoughts of hurting myself or ending my life',
    none: 'None of these',
    alone: 'You are not alone. Please call 14416 now. It is Tele MANAS, free, day and night. Or call 112. Please stay with someone.',
  },
  hi: {
    title: 'क्या अभी इनमें से कुछ हो रहा है?',
    sub: 'जो सही हो उसे दबाएँ, चाहे वह आपको हो रहा हो या आपके साथ वाले व्यक्ति को।',
    chest_pain: 'सीने में दर्द या दबाव',
    breathing: 'साँस लेने में तकलीफ़, या चेहरे या गले में सूजन',
    stroke: 'अचानक शरीर के एक तरफ़ कमज़ोरी, चेहरा टेढ़ा होना, बोलने में दिक्कत या उलझन',
    bleeding: 'बहुत खून बहना, या सिर में चोट',
    fainted: 'बेहोश होना, या जगाने पर न जागना',
    wrong_dose: 'ज़्यादा दवा या गलत दवा ले ली',
    reading: 'शुगर या बीपी बहुत कम या बहुत ज़्यादा, या ऑक्सीजन कम',
    self_harm: 'खुद को नुकसान पहुँचाने या जान देने के विचार',
    none: 'इनमें से कुछ नहीं',
    alone: 'आप अकेले नहीं हैं। कृपया अभी 14416 पर फ़ोन करें। यह टेली मानस है, मुफ़्त, दिन और रात। या 112 पर फ़ोन करें। किसी के साथ रहें।',
  },
  kn: {
    title: 'ಈಗ ಇವುಗಳಲ್ಲಿ ಯಾವುದಾದರೂ ಆಗುತ್ತಿದೆಯೇ?',
    sub: 'ಸರಿಯಾದುದನ್ನು ಒತ್ತಿ. ಅದು ನಿಮಗೆ ಅಥವಾ ನಿಮ್ಮ ಜೊತೆ ಇರುವವರಿಗೆ ಆಗುತ್ತಿರಬಹುದು.',
    chest_pain: 'ಎದೆ ನೋವು ಅಥವಾ ಎದೆ ಒತ್ತಡ',
    breathing: 'ಉಸಿರಾಟಕ್ಕೆ ತೊಂದರೆ, ಅಥವಾ ಮುಖ ಅಥವಾ ಗಂಟಲಿನ ಊತ',
    stroke: 'ಇದ್ದಕ್ಕಿದ್ದಂತೆ ದೇಹದ ಒಂದು ಬದಿಯ ದೌರ್ಬಲ್ಯ, ಮುಖ ಸೊಟ್ಟಗಾಗುವುದು, ಮಾತನಾಡಲು ಕಷ್ಟ ಅಥವಾ ಗೊಂದಲ',
    bleeding: 'ತುಂಬಾ ರಕ್ತಸ್ರಾವ, ಅಥವಾ ತಲೆಗೆ ಪೆಟ್ಟು',
    fainted: 'ಪ್ರಜ್ಞೆ ತಪ್ಪುವುದು, ಅಥವಾ ಎಬ್ಬಿಸಿದರೂ ಏಳದಿರುವುದು',
    wrong_dose: 'ಹೆಚ್ಚು ಔಷಧ ಅಥವಾ ತಪ್ಪು ಔಷಧ ತೆಗೆದುಕೊಂಡಿದ್ದು',
    reading: 'ಶುಗರ್ ಅಥವಾ ಬಿಪಿ ತುಂಬಾ ಕಡಿಮೆ ಅಥವಾ ತುಂಬಾ ಜಾಸ್ತಿ, ಅಥವಾ ಆಕ್ಸಿಜನ್ ಕಡಿಮೆ',
    self_harm: 'ನನಗೆ ನಾನೇ ಹಾನಿ ಮಾಡಿಕೊಳ್ಳುವ ಅಥವಾ ಜೀವ ಕಳೆದುಕೊಳ್ಳುವ ಯೋಚನೆ',
    none: 'ಇವುಗಳಲ್ಲಿ ಯಾವುದೂ ಇಲ್ಲ',
    alone: 'ನೀವು ಒಬ್ಬರೇ ಅಲ್ಲ. ದಯವಿಟ್ಟು ಈಗಲೇ 14416 ಗೆ ಫೋನ್ ಮಾಡಿ. ಇದು ಟೆಲಿ ಮಾನಸ್, ಉಚಿತ, ಹಗಲು ರಾತ್ರಿ. ಅಥವಾ 112 ಗೆ ಫೋನ್ ಮಾಡಿ. ಯಾರ ಜೊತೆಗಾದರೂ ಇರಿ.',
  },
};

/** Shown before the clinic has been told, so it does not say that it has. */
export const careWords = (lang: Lang) => COPY[lang].alone;

/** A second chance to catch an emergency that the rules did not recognise. No AI takes part. */
export function SafetyCheck({ lang, onAnswer }: { lang: Lang; onAnswer: (sign: SafetyAnswer) => void }) {
  const copy = COPY[lang];
  return (
    <section lang={lang} aria-labelledby="safety-title" className="mb-5 rounded-2xl border-2 border-alarm p-4">
      <h2 id="safety-title" className="mt-0 mb-1 text-[1.3rem]">{copy.title}</h2>
      <p className="mt-0 mb-4">{copy.sub}</p>
      <div className="grid gap-3">
        {SAFETY_SIGNS.map((sign) => <button key={sign} type="button" className="btn btn-xl justify-start text-left" onClick={() => onAnswer(sign)}>{copy[sign]}</button>)}
        <button type="button" className="btn btn-xl btn-pen" onClick={() => onAnswer('none')}>{copy.none}</button>
      </div>
    </section>
  );
}

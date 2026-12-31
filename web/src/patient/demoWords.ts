import type { UiKey } from '../../../shared/i18n.ts';
import type { Lang, PatientHome } from '../../../shared/types.ts';
import type { T } from './usePatient.ts';

/**
 * In the demo nobody can call back, so no sentence may promise it. Real clinics keep their own words.
 * The emergency panels do not change: their numbers are real everywhere.
 */
export const DEMO = {
  en: {
    helpSub: 'This is a demo: nobody will call you.',
    sentHelp: 'Your request is on the demo clinic’s list. This is a demo: nobody will call you.',
    sentFine: 'Your answer is on the demo clinic’s list. This is a demo: nobody will call you.',
    state_needs_help: 'You asked for help. Demo: nobody will call.',
    confirmDeclineBody: 'That is your choice. The demo clinic will see it. Nobody will call you.',
    callbackSent: 'Your request is on the demo clinic’s list. This is a demo: nobody will call you.',
    saidChange: 'You asked to change this visit. The demo clinic can see this, but nobody will call you. It stays booked until then.',
    phone: 'Demo clinic: this phone number does not work.',
    link: 'Demo links stop when the demo ends, after 24 hours at most.',
  },
  hi: {
    helpSub: 'यह डेमो है: कोई फ़ोन नहीं करेगा।',
    sentHelp: 'आपका अनुरोध डेमो क्लिनिक की सूची में है। यह डेमो है: कोई फ़ोन नहीं करेगा।',
    sentFine: 'आपका जवाब डेमो क्लिनिक की सूची में है। यह डेमो है: कोई फ़ोन नहीं करेगा।',
    state_needs_help: 'आपने मदद माँगी है। डेमो: कोई फ़ोन नहीं करेगा।',
    confirmDeclineBody: 'यह आपका फ़ैसला है। डेमो क्लिनिक इसे देखेगा। कोई फ़ोन नहीं करेगा।',
    callbackSent: 'आपका अनुरोध डेमो क्लिनिक की सूची में है। यह डेमो है: कोई फ़ोन नहीं करेगा।',
    saidChange: 'आपने यह अपॉइंटमेंट बदलने को कहा है। डेमो क्लिनिक इसे देख सकता है, पर कोई फ़ोन नहीं करेगा। तब तक यह बुक रहेगी।',
    phone: 'डेमो क्लिनिक: यह फ़ोन नंबर काम नहीं करता।',
    link: 'डेमो का लिंक डेमो के साथ बंद हो जाता है, ज़्यादा से ज़्यादा 24 घंटे में।',
  },
  kn: {
    helpSub: 'ಇದು ಡೆಮೊ: ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    sentHelp: 'ನಿಮ್ಮ ವಿನಂತಿ ಡೆಮೊ ಕ್ಲಿನಿಕ್ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ಇದು ಡೆಮೊ: ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    sentFine: 'ನಿಮ್ಮ ಉತ್ತರ ಡೆಮೊ ಕ್ಲಿನಿಕ್ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ಇದು ಡೆಮೊ: ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    state_needs_help: 'ಸಹಾಯ ಕೇಳಿದ್ದೀರಿ. ಡೆಮೊ: ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    confirmDeclineBody: 'ಇದು ನಿಮ್ಮ ನಿರ್ಧಾರ. ಡೆಮೊ ಕ್ಲಿನಿಕ್ ಇದನ್ನು ನೋಡುತ್ತದೆ. ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    callbackSent: 'ನಿಮ್ಮ ವಿನಂತಿ ಡೆಮೊ ಕ್ಲಿನಿಕ್ ಪಟ್ಟಿಯಲ್ಲಿದೆ. ಇದು ಡೆಮೊ: ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ.',
    saidChange: 'ಈ ಭೇಟಿಯನ್ನು ಬದಲಿಸಲು ಕೇಳಿದ್ದೀರಿ. ಡೆಮೊ ಕ್ಲಿನಿಕ್ ಇದನ್ನು ನೋಡಬಹುದು, ಆದರೆ ಯಾರೂ ಫೋನ್ ಮಾಡುವುದಿಲ್ಲ. ಅಲ್ಲಿಯವರೆಗೆ ಇದು ಕಾಯ್ದಿರಿಸಿರುತ್ತದೆ.',
    phone: 'ಡೆಮೊ ಕ್ಲಿನಿಕ್: ಈ ಫೋನ್ ಸಂಖ್ಯೆ ಕೆಲಸ ಮಾಡುವುದಿಲ್ಲ.',
    link: 'ಡೆಮೊ ಮುಗಿದಾಗ ಅದರ ಲಿಂಕ್ ಕೂಡ ನಿಲ್ಲುತ್ತದೆ, ಹೆಚ್ಚೆಂದರೆ 24 ಗಂಟೆಗಳಲ್ಲಿ.',
  },
};

/** Every demo clinic starts with a number in +91 00000, which cannot exist in India (server/seed.ts). A link from the showcase says so itself. */
export const isDemo = (home: Pick<PatientHome, 'clinic'>) =>
  home.clinic.phone.trim().startsWith('+91 00000 ') || new URLSearchParams(location.search).get('showcase') === '1';

export const demoWords = (home: Pick<PatientHome, 'clinic'>, lang: Lang) => isDemo(home) ? DEMO[lang] : null;

/** The same `t`, without promises that a demo cannot keep. */
export function honest(t: T, home: Pick<PatientHome, 'clinic'>, lang: Lang): T {
  const words: Partial<Record<UiKey, string>> | null = demoWords(home, lang);
  return words ? (key, vars) => words[key] ?? t(key, vars) : t;
}

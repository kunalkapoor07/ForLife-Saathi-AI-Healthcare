import type { Lang, PatientHome } from '../../../shared/types.ts';

/** Words the patient reads about themselves. */
const OWN = {
  en: {
    appointments: 'My appointments', reminders: 'My reminders', timeline: 'My care timeline', coming: 'I will come', change: 'Ask to change',
    saidComing: 'You told the clinic you will come.', saidChange: 'You asked to change this visit. The clinic will call you. It stays booked until then.',
  },
  hi: {
    appointments: 'मेरी अपॉइंटमेंट', reminders: 'मेरे रिमाइंडर', timeline: 'मेरी देखभाल की समयरेखा', coming: 'मैं आऊँगा/आऊँगी', change: 'समय बदलने को कहें',
    saidComing: 'आपने क्लिनिक को बता दिया है कि आप आएँगे।', saidChange: 'आपने यह अपॉइंटमेंट बदलने को कहा है। क्लिनिक आपको फ़ोन करेगा। तब तक यह बुक रहेगी।',
  },
  kn: {
    appointments: 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು', reminders: 'ನನ್ನ ಜ್ಞಾಪನೆಗಳು', timeline: 'ನನ್ನ ಆರೈಕೆ ಸಮಯರೇಖೆ', coming: 'ನಾನು ಬರುತ್ತೇನೆ', change: 'ಸಮಯ ಬದಲಿಸಲು ಕೇಳಿ',
    saidComing: 'ನೀವು ಬರುವುದಾಗಿ ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿದ್ದೀರಿ.', saidChange: 'ಈ ಭೇಟಿಯನ್ನು ಬದಲಿಸಲು ಕೇಳಿದ್ದೀರಿ. ಕ್ಲಿನಿಕ್ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತದೆ. ಅಲ್ಲಿಯವರೆಗೆ ಇದು ಕಾಯ್ದಿರಿಸಿರುತ್ತದೆ.',
  },
};
/** The same words for a family member, who must see whose care this is. */
const THEIRS: typeof OWN = {
  en: {
    appointments: '{name}’s appointments', reminders: '{name}’s reminders', timeline: '{name}’s care timeline', coming: '{name} will come', change: 'Ask to change',
    saidComing: 'The clinic knows that {name} will come.', saidChange: 'The clinic was asked to change this visit and will call {name}. It stays booked until then.',
  },
  hi: {
    appointments: '{name} की अपॉइंटमेंट', reminders: '{name} के रिमाइंडर', timeline: '{name} की देखभाल की समयरेखा', coming: '{name} आएँगे/आएँगी', change: 'समय बदलने को कहें',
    saidComing: 'क्लिनिक को पता है कि {name} आएँगे/आएँगी।', saidChange: 'क्लिनिक से यह अपॉइंटमेंट बदलने को कहा गया है। क्लिनिक {name} को फ़ोन करेगा। तब तक यह बुक रहेगी।',
  },
  kn: {
    appointments: '{name} ಅವರ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು', reminders: '{name} ಅವರ ಜ್ಞಾಪನೆಗಳು', timeline: '{name} ಅವರ ಆರೈಕೆ ಸಮಯರೇಖೆ', coming: '{name} ಬರುತ್ತಾರೆ', change: 'ಸಮಯ ಬದಲಿಸಲು ಕೇಳಿ',
    saidComing: '{name} ಬರುತ್ತಾರೆ ಎಂದು ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿದಿದೆ.', saidChange: 'ಈ ಭೇಟಿಯನ್ನು ಬದಲಿಸಲು ಕ್ಲಿನಿಕ್‌ಗೆ ಕೇಳಲಾಗಿದೆ. ಕ್ಲಿನಿಕ್ {name} ಅವರಿಗೆ ಕರೆ ಮಾಡುತ್ತದೆ. ಅಲ್ಲಿಯವರೆಗೆ ಇದು ಕಾಯ್ದಿರಿಸಿರುತ್ತದೆ.',
  },
};

export function ownerWords(home: Pick<PatientHome, 'role' | 'patient'>, lang: Lang): (typeof OWN)['en'] {
  if (home.role === 'patient') return OWN[lang];
  const theirs = { ...THEIRS[lang] };
  for (const key of Object.keys(theirs) as Array<keyof typeof theirs>) theirs[key] = theirs[key].replace('{name}', () => home.patient.name);
  return theirs;
}

import type { Lang } from '../../../shared/types.ts';

/** Sign-in, sign-up and recovery. The Hindi and Kannada still need a check by a native speaker. */
const en = {
  language: 'Language', home: 'Home', demo: 'Try demo', wait: 'Please wait…',
  createTitle: 'Create account', createPatientTitle: 'Create patient account', recoverTitle: 'Recover your account', requestTitle: 'Sign in to request clinic access', welcome: 'Welcome back',
  intro: 'Use your account to open your clinic or patient dashboard.',
  whoAreYou: 'Who is signing in?', iAmPatient: 'I am a patient', iAmStaff: 'I am clinic staff',
  introPatient: 'Sign in to see your care plan. If your clinic sent you a link, you can open that link without signing in.', introStaff: 'Sign in to open your clinic workspace.',
  accountType: 'Account type', clinic: 'Clinic / Doctor', patient: 'Patient',
  haveAccount: 'Already have a Saathi account?', haveInvite: 'I have an invitation',
  invite: 'Clinic invitation code', inviteOptional: 'Clinic invitation code (optional)', inviteHelp: 'Use the code supplied by your clinic.',
  username: 'Username', password: 'Password', newPassword: 'New password', confirm: 'Confirm password', show: 'Show password',
  usernameHint: 'Use 3–40 characters. Start with a letter or number. Dots, dashes and underscores are allowed.',
  rules: ['12–128 characters', 'At least one letter', 'At least one number', 'At least one special character, such as ! or @'], met: 'Met', required: 'Required',
  rulesError: 'Your password must meet all four requirements.', mismatch: 'Passwords do not match.',
  remember: 'Keep me signed in on this phone', rememberHelp: 'For patients on their own phone: 30 days. Clinic accounts always sign out after 12 hours.',
  code: 'Saved recovery code', codeHelp: 'No saved code? A patient can ask their clinic for a one-time code.',
  fullName: 'Full name', mobile: 'Mobile number', permission: 'I authorize storing these contact details for this fictional-data prototype.',
  create: 'Create account', signIn: 'Sign in', reset: 'Reset password', forgot: 'Forgot password?', join: 'Join an existing clinic',
  saveTitle: 'Save your recovery code', saveIntro: 'Keep this private code somewhere safe. It is used to recover your password and will not be shown again.', recoveryCode: 'Recovery code',
  copy: 'Copy code', copied: 'Code copied.', copyFailed: 'Select the code above to copy it.', print: 'Print code', saved: 'I have saved my code — continue',
  errors: {} as Record<number, string>, errorTitle: 'This did not work', offline: 'No internet right now',
};
type Words = typeof en;

const hi: Words = {
  language: 'भाषा', home: 'होम', demo: 'डेमो देखें', wait: 'कृपया रुकें…',
  createTitle: 'खाता बनाएँ', createPatientTitle: 'मरीज़ का खाता बनाएँ', recoverTitle: 'अपना खाता वापस पाएँ', requestTitle: 'क्लिनिक से जुड़ने के लिए साइन इन करें', welcome: 'फिर से स्वागत है',
  intro: 'अपना क्लिनिक या मरीज़ का पेज खोलने के लिए अपने खाते से साइन इन करें।',
  whoAreYou: 'कौन साइन इन कर रहा है?', iAmPatient: 'मैं मरीज़ हूँ', iAmStaff: 'मैं क्लिनिक स्टाफ़ हूँ',
  introPatient: 'अपनी देखभाल योजना देखने के लिए साइन इन करें। क्लिनिक ने लिंक भेजा हो, तो उसे बिना साइन इन किए खोल सकते हैं।', introStaff: 'अपने क्लिनिक का पेज खोलने के लिए साइन इन करें।',
  accountType: 'खाते का प्रकार', clinic: 'क्लिनिक / डॉक्टर', patient: 'मरीज़',
  haveAccount: 'क्या आपका साथी खाता पहले से है?', haveInvite: 'मेरे पास निमंत्रण है',
  invite: 'क्लिनिक का निमंत्रण कोड', inviteOptional: 'क्लिनिक का निमंत्रण कोड (ज़रूरी नहीं)', inviteHelp: 'क्लिनिक से मिला कोड डालें।',
  username: 'यूज़रनेम', password: 'पासवर्ड', newPassword: 'नया पासवर्ड', confirm: 'पासवर्ड फिर से डालें', show: 'पासवर्ड दिखाएँ',
  usernameHint: '3 से 40 अंग्रेज़ी अक्षर या अंक। पहला अक्षर या अंक होना चाहिए। बिंदु, डैश और अंडरस्कोर चलेंगे।',
  rules: ['12 से 128 अक्षर', 'कम से कम एक अक्षर', 'कम से कम एक अंक', 'कम से कम एक विशेष चिह्न, जैसे ! या @'], met: 'पूरा', required: 'ज़रूरी',
  rulesError: 'पासवर्ड में चारों बातें पूरी होनी चाहिए।', mismatch: 'दोनों पासवर्ड एक जैसे नहीं हैं।',
  remember: 'इस फ़ोन पर मुझे साइन इन रखें', rememberHelp: 'मरीज़ों के अपने फ़ोन के लिए: 30 दिन। क्लिनिक के खाते हमेशा 12 घंटे बाद साइन आउट होते हैं।',
  code: 'सहेजा हुआ रिकवरी कोड', codeHelp: 'सहेजा हुआ कोड नहीं है? मरीज़ अपने क्लिनिक से एक बार का कोड माँग सकते हैं।',
  fullName: 'पूरा नाम', mobile: 'मोबाइल नंबर', permission: 'मैं इस काल्पनिक जानकारी वाले प्रोटोटाइप में ये संपर्क विवरण रखने की अनुमति देता/देती हूँ।',
  create: 'खाता बनाएँ', signIn: 'साइन इन', reset: 'पासवर्ड बदलें', forgot: 'पासवर्ड भूल गए?', join: 'मौजूदा क्लिनिक से जुड़ें',
  saveTitle: 'अपना रिकवरी कोड सहेजें', saveIntro: 'यह निजी कोड सुरक्षित जगह रखें। पासवर्ड भूलने पर यह काम आएगा और दोबारा नहीं दिखेगा।', recoveryCode: 'रिकवरी कोड',
  copy: 'कोड कॉपी करें', copied: 'कोड कॉपी हो गया।', copyFailed: 'कॉपी करने के लिए ऊपर का कोड चुनें।', print: 'कोड प्रिंट करें', saved: 'मैंने कोड सहेज लिया, आगे बढ़ें',
  errors: { 400: 'भरी हुई जानकारी जाँचें और फिर कोशिश करें।', 401: 'यूज़रनेम, पासवर्ड या कोड सही नहीं है।', 403: 'इस क्लिनिक से जुड़ने के लिए अपने मरीज़ खाते का इस्तेमाल करें।', 409: 'यह यूज़रनेम नहीं मिल सकता। अगर यह आपका खाता है, तो साइन इन करें।', 429: 'बहुत बार कोशिश हुई। थोड़ी देर बाद फिर करें।' },
  errorTitle: 'यह नहीं हो पाया', offline: 'अभी इंटरनेट नहीं है',
};

const kn: Words = {
  language: 'ಭಾಷೆ', home: 'ಮುಖಪುಟ', demo: 'ಡೆಮೊ ನೋಡಿ', wait: 'ದಯವಿಟ್ಟು ಕಾಯಿರಿ…',
  createTitle: 'ಖಾತೆ ತೆರೆಯಿರಿ', createPatientTitle: 'ರೋಗಿಯ ಖಾತೆ ತೆರೆಯಿರಿ', recoverTitle: 'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಮರಳಿ ಪಡೆಯಿರಿ', requestTitle: 'ಕ್ಲಿನಿಕ್ ಸೇರಲು ಸೈನ್ ಇನ್ ಮಾಡಿ', welcome: 'ಮತ್ತೆ ಸ್ವಾಗತ',
  whoAreYou: 'ಯಾರು ಸೈನ್ ಇನ್ ಮಾಡುತ್ತಿದ್ದೀರಿ?', iAmPatient: 'ನಾನು ರೋಗಿ', iAmStaff: 'ನಾನು ಕ್ಲಿನಿಕ್ ಸಿಬ್ಬಂದಿ',
  introPatient: 'ನಿಮ್ಮ ಆರೈಕೆ ಯೋಜನೆ ನೋಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ. ಕ್ಲಿನಿಕ್ ಲಿಂಕ್ ಕಳುಹಿಸಿದ್ದರೆ, ಸೈನ್ ಇನ್ ಮಾಡದೆಯೇ ಅದನ್ನು ತೆರೆಯಬಹುದು.', introStaff: 'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್ ಪುಟ ತೆರೆಯಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
  intro: 'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್ ಅಥವಾ ರೋಗಿಯ ಪುಟ ತೆರೆಯಲು ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
  accountType: 'ಖಾತೆಯ ವಿಧ', clinic: 'ಕ್ಲಿನಿಕ್ / ವೈದ್ಯರು', patient: 'ರೋಗಿ',
  haveAccount: 'ನಿಮಗೆ ಈಗಾಗಲೇ ಸಾಥಿ ಖಾತೆ ಇದೆಯೇ?', haveInvite: 'ನನ್ನ ಬಳಿ ಆಹ್ವಾನ ಇದೆ',
  invite: 'ಕ್ಲಿನಿಕ್ ಆಹ್ವಾನ ಕೋಡ್', inviteOptional: 'ಕ್ಲಿನಿಕ್ ಆಹ್ವಾನ ಕೋಡ್ (ಕಡ್ಡಾಯವಲ್ಲ)', inviteHelp: 'ಕ್ಲಿನಿಕ್ ನೀಡಿದ ಕೋಡ್ ಹಾಕಿ.',
  username: 'ಬಳಕೆದಾರ ಹೆಸರು', password: 'ಪಾಸ್‌ವರ್ಡ್', newPassword: 'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್', confirm: 'ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತೆ ಹಾಕಿ', show: 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ',
  usernameHint: '3 ರಿಂದ 40 ಇಂಗ್ಲಿಷ್ ಅಕ್ಷರ ಅಥವಾ ಅಂಕಿಗಳು. ಅಕ್ಷರ ಅಥವಾ ಅಂಕಿಯಿಂದ ಪ್ರಾರಂಭಿಸಿ. ಚುಕ್ಕಿ, ಡ್ಯಾಶ್ ಮತ್ತು ಅಂಡರ್‌ಸ್ಕೋರ್ ಬಳಸಬಹುದು.',
  rules: ['12 ರಿಂದ 128 ಅಕ್ಷರಗಳು', 'ಕನಿಷ್ಠ ಒಂದು ಅಕ್ಷರ', 'ಕನಿಷ್ಠ ಒಂದು ಅಂಕಿ', 'ಕನಿಷ್ಠ ಒಂದು ವಿಶೇಷ ಚಿಹ್ನೆ, ಉದಾಹರಣೆಗೆ ! ಅಥವಾ @'], met: 'ಸರಿ ಇದೆ', required: 'ಬೇಕು',
  rulesError: 'ಪಾಸ್‌ವರ್ಡ್ ನಾಲ್ಕೂ ನಿಯಮಗಳನ್ನು ಪಾಲಿಸಬೇಕು.', mismatch: 'ಎರಡೂ ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಒಂದೇ ಆಗಿಲ್ಲ.',
  remember: 'ಈ ಫೋನ್‌ನಲ್ಲಿ ನನ್ನನ್ನು ಸೈನ್ ಇನ್ ಆಗಿಯೇ ಇಡಿ', rememberHelp: 'ರೋಗಿಗಳ ಸ್ವಂತ ಫೋನ್‌ಗೆ: 30 ದಿನಗಳು. ಕ್ಲಿನಿಕ್ ಖಾತೆಗಳು ಯಾವಾಗಲೂ 12 ಗಂಟೆಗಳ ನಂತರ ಸೈನ್ ಔಟ್ ಆಗುತ್ತವೆ.',
  code: 'ಉಳಿಸಿದ ರಿಕವರಿ ಕೋಡ್', codeHelp: 'ಉಳಿಸಿದ ಕೋಡ್ ಇಲ್ಲವೇ? ರೋಗಿಗಳು ತಮ್ಮ ಕ್ಲಿನಿಕ್‌ನಿಂದ ಒಂದು ಬಾರಿಯ ಕೋಡ್ ಕೇಳಬಹುದು.',
  fullName: 'ಪೂರ್ಣ ಹೆಸರು', mobile: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', permission: 'ಈ ಕಾಲ್ಪನಿಕ ಮಾಹಿತಿಯ ಪ್ರೋಟೋಟೈಪ್‌ನಲ್ಲಿ ಈ ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ಉಳಿಸಲು ನಾನು ಅನುಮತಿ ನೀಡುತ್ತೇನೆ.',
  create: 'ಖಾತೆ ತೆರೆಯಿರಿ', signIn: 'ಸೈನ್ ಇನ್', reset: 'ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ', forgot: 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?', join: 'ಇರುವ ಕ್ಲಿನಿಕ್ ಸೇರಿ',
  saveTitle: 'ನಿಮ್ಮ ರಿಕವರಿ ಕೋಡ್ ಉಳಿಸಿ', saveIntro: 'ಈ ಖಾಸಗಿ ಕೋಡ್ ಅನ್ನು ಸುರಕ್ಷಿತವಾಗಿಡಿ. ಪಾಸ್‌ವರ್ಡ್ ಮರೆತರೆ ಇದು ಬೇಕಾಗುತ್ತದೆ. ಇದನ್ನು ಮತ್ತೆ ತೋರಿಸುವುದಿಲ್ಲ.', recoveryCode: 'ರಿಕವರಿ ಕೋಡ್',
  copy: 'ಕೋಡ್ ನಕಲಿಸಿ', copied: 'ಕೋಡ್ ನಕಲಿಸಲಾಗಿದೆ.', copyFailed: 'ನಕಲಿಸಲು ಮೇಲಿನ ಕೋಡ್ ಆಯ್ಕೆಮಾಡಿ.', print: 'ಕೋಡ್ ಮುದ್ರಿಸಿ', saved: 'ಕೋಡ್ ಉಳಿಸಿದ್ದೇನೆ, ಮುಂದುವರಿಯಿರಿ',
  errors: { 400: 'ತುಂಬಿದ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.', 401: 'ಬಳಕೆದಾರ ಹೆಸರು, ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ ಕೋಡ್ ಸರಿಯಾಗಿಲ್ಲ.', 403: 'ಈ ಕ್ಲಿನಿಕ್ ಸೇರಲು ನಿಮ್ಮ ರೋಗಿ ಖಾತೆಯನ್ನು ಬಳಸಿ.', 409: 'ಈ ಬಳಕೆದಾರ ಹೆಸರು ಲಭ್ಯವಿಲ್ಲ. ಇದು ನಿಮ್ಮ ಖಾತೆಯಾಗಿದ್ದರೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.', 429: 'ಹಲವು ಬಾರಿ ಪ್ರಯತ್ನಿಸಲಾಗಿದೆ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' },
  errorTitle: 'ಇದು ಆಗಲಿಲ್ಲ', offline: 'ಈಗ ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ',
};

export const ACCOUNT_WORDS: Record<Lang, Words> = { en, hi, kn };

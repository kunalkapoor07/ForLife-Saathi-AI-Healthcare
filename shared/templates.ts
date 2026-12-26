/**
 * Fixed task wording in English, Hindi and Kannada.
 *
 * Rules for this file:
 *  - Say what the task is and that the doctor asked for it. Never say what
 *    illness the patient has or may have.
 *  - Never tell the patient to fast, stop or take anything. Fasting depends on
 *    the lab and the doctor, so the text says to ask the clinic.
 *  - Short sentences. They are read aloud to people aged 60 and above.
 *
 * Hindi and Kannada were written for this prototype. They need a review by a
 * native-speaking clinician before real patients see them.
 */
import type { Localized, TaskKind, TemplateKey } from './types.ts';

export interface TaskTemplate {
  key: TemplateKey;
  kind: TaskKind;
  title: Localized;
  what: Localized;
  why: Localized;
  prepare: Localized[];
}

/** Bump when wording changes, so an approved plan can be traced to its text. */
export const TEMPLATE_VERSION = '2026-12-24.1';

// Lines used by several tasks ------------------------------------------------

const WHY: Localized = {
  en: 'Your doctor asked for this after your visit.',
  hi: 'आपकी मुलाक़ात के बाद डॉक्टर ने यह कराने को कहा है।',
  kn: 'ನಿಮ್ಮ ಭೇಟಿಯ ನಂತರ ಡಾಕ್ಟರ್ ಇದನ್ನು ಮಾಡಿಸಲು ಹೇಳಿದ್ದಾರೆ.',
};

const ASK_FASTING: Localized = {
  en: 'Ask the clinic if you need to come without eating.',
  hi: 'क्लिनिक से पूछ लें कि क्या खाली पेट आना है।',
  kn: 'ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ ಬರಬೇಕೇ ಎಂದು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
};

const KEEP_REPORT: Localized = {
  en: 'Keep the report safe and send it to the clinic.',
  hi: 'रिपोर्ट सँभालकर रखें और क्लिनिक को भेजें।',
  kn: 'ವರದಿಯನ್ನು ಜೋಪಾನವಾಗಿಡಿ ಮತ್ತು ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸಿ.',
};

const LOOSE_SLEEVES: Localized = {
  en: 'Wear loose sleeves so your upper arm is easy to reach.',
  hi: 'ढीली बाँह के कपड़े पहनें ताकि ऊपरी बाँह आसानी से खुले।',
  kn: 'ತೋಳಿನ ಮೇಲ್ಭಾಗ ಸುಲಭವಾಗಿ ಸಿಗುವಂತೆ ಸಡಿಲ ತೋಳಿನ ಬಟ್ಟೆ ಹಾಕಿಕೊಳ್ಳಿ.',
};

const TELL_IF_UNWELL: Localized = {
  en: 'Tell the clinic before the vaccine if you have a fever, or if any vaccine or medicine has ever caused you a reaction.',
  hi: 'अगर बुखार है, या पहले किसी टीके या दवा से परेशानी हुई है, तो टीके से पहले क्लिनिक को बताएँ।',
  kn: 'ಜ್ವರ ಇದ್ದರೆ, ಅಥವಾ ಹಿಂದೆ ಯಾವುದೇ ಲಸಿಕೆ ಅಥವಾ ಔಷಧಿಯಿಂದ ತೊಂದರೆ ಆಗಿದ್ದರೆ, ಲಸಿಕೆಗೆ ಮುಂಚೆ ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿ.',
};

const BRING_PAPERS: Localized = {
  en: 'Bring your prescription, old reports and the medicines you take now.',
  hi: 'अपनी पर्ची, पुरानी रिपोर्ट और अभी चल रही दवाएँ साथ लाएँ।',
  kn: 'ನಿಮ್ಮ ಚೀಟಿ, ಹಳೆಯ ವರದಿಗಳು ಮತ್ತು ಈಗ ತೆಗೆದುಕೊಳ್ಳುವ ಔಷಧಿಗಳನ್ನು ತನ್ನಿ.',
};

export const BRING_SOMEONE: Localized = {
  en: 'Bring someone with you if you can.',
  hi: 'हो सके तो किसी को साथ लाएँ।',
  kn: 'ಸಾಧ್ಯವಾದರೆ ಯಾರನ್ನಾದರೂ ಜೊತೆಗೆ ಕರೆತನ್ನಿ.',
};

const bloodTest = (en: string, hi: string, kn: string): Localized => ({
  en: `A small blood sample is taken from your arm. ${en}`,
  hi: `बाँह से थोड़ा सा खून लिया जाता है। ${hi}`,
  kn: `ತೋಳಿನಿಂದ ಸ್ವಲ್ಪ ರಕ್ತ ತೆಗೆಯುತ್ತಾರೆ. ${kn}`,
});

const list: TaskTemplate[] = [
  // Vaccines -----------------------------------------------------------------
  {
    key: 'flu_vaccine',
    kind: 'vaccine',
    title: { en: 'Flu vaccine', hi: 'फ्लू का टीका', kn: 'ಫ್ಲೂ ಲಸಿಕೆ' },
    what: {
      en: 'One injection in the upper arm. It helps protect you from flu.',
      hi: 'ऊपरी बाँह में एक इंजेक्शन। यह फ्लू से बचाव में मदद करता है।',
      kn: 'ತೋಳಿನ ಮೇಲ್ಭಾಗಕ್ಕೆ ಒಂದು ಇಂಜೆಕ್ಷನ್. ಇದು ಫ್ಲೂನಿಂದ ರಕ್ಷಣೆಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.',
    },
    why: WHY,
    prepare: [LOOSE_SLEEVES, TELL_IF_UNWELL],
  },
  {
    key: 'pneumococcal_vaccine',
    kind: 'vaccine',
    title: { en: 'Pneumonia vaccine', hi: 'निमोनिया का टीका', kn: 'ನ್ಯುಮೋನಿಯಾ ಲಸಿಕೆ' },
    what: {
      en: 'An injection in the upper arm. It helps protect you from some kinds of pneumonia.',
      hi: 'ऊपरी बाँह में इंजेक्शन। यह कुछ तरह के निमोनिया से बचाव में मदद करता है।',
      kn: 'ತೋಳಿನ ಮೇಲ್ಭಾಗಕ್ಕೆ ಇಂಜೆಕ್ಷನ್. ಇದು ಕೆಲವು ಬಗೆಯ ನ್ಯುಮೋನಿಯಾದಿಂದ ರಕ್ಷಣೆಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.',
    },
    why: WHY,
    prepare: [LOOSE_SLEEVES, TELL_IF_UNWELL],
  },
  {
    key: 'shingles_vaccine',
    kind: 'vaccine',
    title: { en: 'Shingles vaccine', hi: 'शिंगल्स (हर्पीज़ ज़ोस्टर) का टीका', kn: 'ಶಿಂಗಲ್ಸ್ (ಸರ್ಪಸುತ್ತು) ಲಸಿಕೆ' },
    what: {
      en: 'An injection in the upper arm. It helps protect you from shingles, a painful rash. Ask the clinic how many doses you need.',
      hi: 'ऊपरी बाँह में इंजेक्शन। यह शिंगल्स नाम के दर्दभरे दानों से बचाव में मदद करता है। कितनी खुराक लगेंगी, यह क्लिनिक से पूछ लें।',
      kn: 'ತೋಳಿನ ಮೇಲ್ಭಾಗಕ್ಕೆ ಇಂಜೆಕ್ಷನ್. ಇದು ಸರ್ಪಸುತ್ತು ಎಂಬ ನೋವಿನ ಗುಳ್ಳೆಗಳಿಂದ ರಕ್ಷಣೆಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ. ಎಷ್ಟು ಡೋಸ್ ಬೇಕು ಎಂದು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
    },
    why: WHY,
    prepare: [LOOSE_SLEEVES, TELL_IF_UNWELL],
  },

  // Tests --------------------------------------------------------------------
  {
    key: 'hba1c_test',
    kind: 'test',
    title: { en: 'HbA1c blood test (3-month sugar)', hi: 'HbA1c खून की जाँच (3 महीने की शुगर)', kn: 'HbA1c ರಕ್ತ ಪರೀಕ್ಷೆ (3 ತಿಂಗಳ ಶುಗರ್)' },
    what: bloodTest(
      'It shows your average sugar over about the last three months.',
      'इससे पिछले लगभग तीन महीने की औसत शुगर पता चलती है।',
      'ಇದು ಸುಮಾರು ಕಳೆದ ಮೂರು ತಿಂಗಳ ಸರಾಸರಿ ಶುಗರ್ ತೋರಿಸುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [ASK_FASTING, KEEP_REPORT],
  },
  {
    key: 'fasting_sugar_test',
    kind: 'test',
    title: { en: 'Blood sugar test', hi: 'खून में शुगर की जाँच', kn: 'ರಕ್ತದ ಶುಗರ್ ಪರೀಕ್ಷೆ' },
    what: bloodTest(
      'It shows the sugar in your blood at that time.',
      'इससे उस समय खून में शुगर पता चलती है।',
      'ಇದು ಆ ಸಮಯದಲ್ಲಿ ರಕ್ತದಲ್ಲಿರುವ ಶುಗರ್ ತೋರಿಸುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [ASK_FASTING, KEEP_REPORT],
  },
  {
    key: 'lipid_test',
    kind: 'test',
    title: { en: 'Cholesterol blood test', hi: 'कोलेस्ट्रॉल की खून की जाँच', kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ರಕ್ತ ಪರೀಕ್ಷೆ' },
    what: bloodTest(
      'It measures cholesterol and other fats in your blood.',
      'इससे खून में कोलेस्ट्रॉल और दूसरी चर्बी नापी जाती है।',
      'ಇದು ರಕ್ತದಲ್ಲಿರುವ ಕೊಲೆಸ್ಟ್ರಾಲ್ ಮತ್ತು ಇತರ ಕೊಬ್ಬನ್ನು ಅಳೆಯುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [ASK_FASTING, KEEP_REPORT],
  },
  {
    key: 'kidney_test',
    kind: 'test',
    title: { en: 'Kidney blood test', hi: 'किडनी की खून की जाँच', kn: 'ಕಿಡ್ನಿ ರಕ್ತ ಪರೀಕ್ಷೆ' },
    what: bloodTest(
      'It shows how your kidneys are working.',
      'इससे पता चलता है कि किडनी कैसे काम कर रही है।',
      'ಕಿಡ್ನಿ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ ಎಂದು ಇದು ತೋರಿಸುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [ASK_FASTING, KEEP_REPORT],
  },
  {
    key: 'cbc_test',
    kind: 'test',
    title: { en: 'Full blood count test (CBC)', hi: 'खून की पूरी जाँच (CBC)', kn: 'ಸಂಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ (CBC)' },
    what: bloodTest(
      'It counts the different cells in your blood.',
      'इससे खून की अलग-अलग कोशिकाओं की गिनती होती है।',
      'ಇದು ರಕ್ತದಲ್ಲಿರುವ ಬೇರೆ ಬೇರೆ ಕಣಗಳನ್ನು ಎಣಿಸುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [ASK_FASTING, KEEP_REPORT],
  },
  {
    key: 'thyroid_test',
    kind: 'test',
    title: { en: 'Thyroid blood test', hi: 'थायरॉइड की खून की जाँच', kn: 'ಥೈರಾಯ್ಡ್ ರಕ್ತ ಪರೀಕ್ಷೆ' },
    what: bloodTest(
      'It shows how your thyroid gland is working.',
      'इससे पता चलता है कि थायरॉइड ग्रंथि कैसे काम कर रही है।',
      'ಥೈರಾಯ್ಡ್ ಗ್ರಂಥಿ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ ಎಂದು ಇದು ತೋರಿಸುತ್ತದೆ.',
    ),
    why: WHY,
    prepare: [
      {
        en: 'Ask the clinic if you need to come without eating, and when to take your morning medicines that day.',
        hi: 'क्लिनिक से पूछ लें कि क्या खाली पेट आना है, और उस दिन सुबह की दवाएँ कब लेनी हैं।',
        kn: 'ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ ಬರಬೇಕೇ, ಮತ್ತು ಆ ದಿನ ಬೆಳಗಿನ ಔಷಧಿ ಯಾವಾಗ ತೆಗೆದುಕೊಳ್ಳಬೇಕು ಎಂದು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
      },
      KEEP_REPORT,
    ],
  },
  {
    key: 'urine_acr_test',
    kind: 'test',
    title: { en: 'Urine protein test (ACR)', hi: 'पेशाब में प्रोटीन की जाँच (ACR)', kn: 'ಮೂತ್ರದ ಪ್ರೋಟೀನ್ ಪರೀಕ್ಷೆ (ACR)' },
    what: {
      en: 'You give a small urine sample in a clean cup. It measures protein in the urine.',
      hi: 'साफ़ डिब्बी में थोड़ा सा पेशाब देना होता है। इससे पेशाब में प्रोटीन नापा जाता है।',
      kn: 'ಸ್ವಚ್ಛವಾದ ಡಬ್ಬಿಯಲ್ಲಿ ಸ್ವಲ್ಪ ಮೂತ್ರ ಕೊಡಬೇಕು. ಇದು ಮೂತ್ರದಲ್ಲಿರುವ ಪ್ರೋಟೀನ್ ಅಳೆಯುತ್ತದೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Ask the lab for a clean cup and what time of day to give the sample.',
        hi: 'लैब से साफ़ डिब्बी लें और पूछें कि नमूना दिन में किस समय देना है।',
        kn: 'ಲ್ಯಾಬ್‌ನಿಂದ ಸ್ವಚ್ಛವಾದ ಡಬ್ಬಿ ಪಡೆಯಿರಿ ಮತ್ತು ಯಾವ ಸಮಯದಲ್ಲಿ ಮಾದರಿ ಕೊಡಬೇಕು ಎಂದು ಕೇಳಿ.',
      },
      KEEP_REPORT,
    ],
  },
  {
    key: 'ecg_test',
    kind: 'test',
    title: { en: 'Heart tracing (ECG)', hi: 'दिल की जाँच (ECG)', kn: 'ಹೃದಯದ ಇಸಿಜಿ (ECG)' },
    what: {
      en: 'Small stickers are placed on your chest, arms and legs while you lie still. It records your heartbeat. It does not hurt.',
      hi: 'लेटे हुए छाती, हाथ और पैर पर छोटे स्टिकर लगाए जाते हैं। इससे दिल की धड़कन दर्ज होती है। दर्द नहीं होता।',
      kn: 'ನೀವು ಮಲಗಿರುವಾಗ ಎದೆ, ಕೈ ಮತ್ತು ಕಾಲಿಗೆ ಸಣ್ಣ ಸ್ಟಿಕ್ಕರ್ ಹಾಕುತ್ತಾರೆ. ಇದು ಹೃದಯದ ಬಡಿತವನ್ನು ದಾಖಲಿಸುತ್ತದೆ. ನೋವಾಗುವುದಿಲ್ಲ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Wear a shirt or blouse that opens in front.',
        hi: 'ऐसे कपड़े पहनें जो सामने से खुलते हों।',
        kn: 'ಮುಂದೆ ತೆರೆಯುವಂತಹ ಬಟ್ಟೆ ಹಾಕಿಕೊಳ್ಳಿ.',
      },
      KEEP_REPORT,
    ],
  },
  {
    key: 'bone_density_test',
    kind: 'test',
    title: { en: 'Bone strength scan (DEXA)', hi: 'हड्डी की मज़बूती की जाँच (DEXA)', kn: 'ಮೂಳೆ ಬಲದ ಸ್ಕ್ಯಾನ್ (DEXA)' },
    what: {
      en: 'You lie on a table while a machine scans your bones. It does not hurt.',
      hi: 'आप मेज़ पर लेटते हैं और मशीन हड्डियों की जाँच करती है। दर्द नहीं होता।',
      kn: 'ನೀವು ಮೇಜಿನ ಮೇಲೆ ಮಲಗಿದಾಗ ಯಂತ್ರ ಮೂಳೆಗಳನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತದೆ. ನೋವಾಗುವುದಿಲ್ಲ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Wear clothes without metal buttons or zips.',
        hi: 'ऐसे कपड़े पहनें जिनमें धातु के बटन या ज़िप न हों।',
        kn: 'ಲೋಹದ ಗುಂಡಿ ಅಥವಾ ಜಿಪ್ ಇಲ್ಲದ ಬಟ್ಟೆ ಹಾಕಿಕೊಳ್ಳಿ.',
      },
      KEEP_REPORT,
    ],
  },
  {
    key: 'home_sample',
    kind: 'test',
    title: { en: 'Sample collection at home', hi: 'घर से खून या पेशाब का नमूना', kn: 'ಮನೆಯಲ್ಲೇ ಮಾದರಿ ಸಂಗ್ರಹ' },
    what: {
      en: 'A trained person comes to your home to take the sample.',
      hi: 'एक प्रशिक्षित व्यक्ति नमूना लेने आपके घर आता है।',
      kn: 'ತರಬೇತಿ ಪಡೆದವರು ಮಾದರಿ ತೆಗೆದುಕೊಳ್ಳಲು ನಿಮ್ಮ ಮನೆಗೆ ಬರುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Agree a time with the clinic. Ask for the name of the person who will come.',
        hi: 'क्लिनिक से समय तय करें। जो आएगा उसका नाम पूछ लें।',
        kn: 'ಕ್ಲಿನಿಕ್ ಜೊತೆ ಸಮಯ ನಿಗದಿ ಮಾಡಿ. ಬರುವವರ ಹೆಸರು ಕೇಳಿ.',
      },
      ASK_FASTING,
    ],
  },

  // Visits and checks ----------------------------------------------------------
  {
    key: 'eye_check',
    kind: 'visit',
    title: { en: 'Eye check', hi: 'आँखों की जाँच', kn: 'ಕಣ್ಣಿನ ಪರೀಕ್ಷೆ' },
    what: {
      en: 'An eye doctor looks at the back of your eyes and checks your sight.',
      hi: 'आँखों के डॉक्टर आँख के पीछे का हिस्सा और नज़र जाँचते हैं।',
      kn: 'ಕಣ್ಣಿನ ಡಾಕ್ಟರ್ ಕಣ್ಣಿನ ಹಿಂಭಾಗ ಮತ್ತು ದೃಷ್ಟಿ ಪರೀಕ್ಷಿಸುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Eye drops may blur your sight for a few hours. Bring someone with you and do not drive.',
        hi: 'आँख की बूँदों से कुछ घंटे धुंधला दिख सकता है। किसी को साथ लाएँ और गाड़ी न चलाएँ।',
        kn: 'ಕಣ್ಣಿನ ಹನಿಗಳಿಂದ ಕೆಲವು ಗಂಟೆ ಮಸುಕಾಗಿ ಕಾಣಬಹುದು. ಯಾರನ್ನಾದರೂ ಜೊತೆಗೆ ಕರೆತನ್ನಿ, ವಾಹನ ಓಡಿಸಬೇಡಿ.',
      },
      {
        en: 'Bring the glasses you use now.',
        hi: 'जो चश्मा अभी लगाते हैं, वह साथ लाएँ।',
        kn: 'ಈಗ ಬಳಸುವ ಕನ್ನಡಕ ತನ್ನಿ.',
      },
    ],
  },
  {
    key: 'foot_check',
    kind: 'visit',
    title: { en: 'Foot check', hi: 'पैरों की जाँच', kn: 'ಪಾದಗಳ ಪರೀಕ್ಷೆ' },
    what: {
      en: 'Someone at the clinic looks at your feet and checks the feeling in them.',
      hi: 'क्लिनिक में आपके पैर देखे जाते हैं और उनमें महसूस होना जाँचा जाता है।',
      kn: 'ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಪಾದಗಳನ್ನು ನೋಡಿ, ಸ್ಪರ್ಶದ ಅರಿವು ಪರೀಕ್ಷಿಸುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Wear footwear that is easy to take off. Bring the pair you wear most.',
        hi: 'आसानी से उतरने वाली चप्पल या जूते पहनें। जो सबसे ज़्यादा पहनते हैं, वही लाएँ।',
        kn: 'ಸುಲಭವಾಗಿ ತೆಗೆಯಬಹುದಾದ ಚಪ್ಪಲಿ ಹಾಕಿಕೊಳ್ಳಿ. ಹೆಚ್ಚು ಬಳಸುವ ಜೋಡಿಯನ್ನೇ ತನ್ನಿ.',
      },
    ],
  },
  {
    key: 'bp_check',
    kind: 'visit',
    title: { en: 'Blood pressure check', hi: 'बीपी की जाँच', kn: 'ಬಿಪಿ ಪರೀಕ್ಷೆ' },
    what: {
      en: 'A band is tightened on your arm for a minute to measure blood pressure.',
      hi: 'बीपी नापने के लिए बाँह पर एक पट्टी एक मिनट के लिए कसी जाती है।',
      kn: 'ಬಿಪಿ ಅಳೆಯಲು ತೋಳಿಗೆ ಒಂದು ಪಟ್ಟಿಯನ್ನು ಒಂದು ನಿಮಿಷ ಬಿಗಿಯುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Sit and rest for five minutes before the check.',
        hi: 'जाँच से पहले पाँच मिनट आराम से बैठें।',
        kn: 'ಪರೀಕ್ಷೆಗೆ ಮುಂಚೆ ಐದು ನಿಮಿಷ ಕುಳಿತು ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ.',
      },
      {
        en: 'If you write down readings at home, bring them.',
        hi: 'घर पर नापकर लिखते हैं तो वह साथ लाएँ।',
        kn: 'ಮನೆಯಲ್ಲಿ ಅಳತೆ ಬರೆದಿಟ್ಟಿದ್ದರೆ ಅದನ್ನು ತನ್ನಿ.',
      },
    ],
  },
  {
    key: 'dietician_visit',
    kind: 'visit',
    title: { en: 'Visit to the dietician', hi: 'डाइटीशियन से मुलाक़ात', kn: 'ಆಹಾರ ತಜ್ಞರ ಭೇಟಿ' },
    what: {
      en: 'The dietician asks what you eat and plans meals that suit you.',
      hi: 'डाइटीशियन आपका खाना पूछकर आपके लिए सही भोजन बताते हैं।',
      kn: 'ಆಹಾರ ತಜ್ಞರು ನಿಮ್ಮ ಊಟದ ಬಗ್ಗೆ ಕೇಳಿ, ನಿಮಗೆ ಹೊಂದುವ ಊಟ ಹೇಳುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Note what you ate in the last two days.',
        hi: 'पिछले दो दिन में क्या खाया, लिख लें।',
        kn: 'ಕಳೆದ ಎರಡು ದಿನ ಏನು ತಿಂದಿರಿ ಎಂದು ಬರೆದುಕೊಳ್ಳಿ.',
      },
      {
        en: 'If someone else cooks at home, bring them with you.',
        hi: 'घर में कोई और खाना बनाता है तो उन्हें साथ लाएँ।',
        kn: 'ಮನೆಯಲ್ಲಿ ಬೇರೆಯವರು ಅಡುಗೆ ಮಾಡಿದರೆ ಅವರನ್ನು ಜೊತೆಗೆ ಕರೆತನ್ನಿ.',
      },
    ],
  },
  {
    key: 'physio_visit',
    kind: 'visit',
    title: { en: 'Visit to the physiotherapist', hi: 'फिज़ियोथेरेपिस्ट से मुलाक़ात', kn: 'ಫಿಸಿಯೋಥೆರಪಿಸ್ಟ್ ಭೇಟಿ' },
    what: {
      en: 'The physiotherapist checks how you move and shows you exercises.',
      hi: 'फिज़ियोथेरेपिस्ट आपका चलना-फिरना देखकर कसरत सिखाते हैं।',
      kn: 'ಫಿಸಿಯೋಥೆರಪಿಸ್ಟ್ ನಿಮ್ಮ ಚಲನೆ ನೋಡಿ ವ್ಯಾಯಾಮ ಕಲಿಸುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      {
        en: 'Wear loose clothes and shoes that grip well.',
        hi: 'ढीले कपड़े और न फिसलने वाले जूते पहनें।',
        kn: 'ಸಡಿಲ ಬಟ್ಟೆ ಮತ್ತು ಜಾರದ ಚಪ್ಪಲಿ ಹಾಕಿಕೊಳ್ಳಿ.',
      },
      BRING_SOMEONE,
    ],
  },
  {
    key: 'follow_up_visit',
    kind: 'visit',
    title: { en: 'Follow-up visit with your doctor', hi: 'डॉक्टर से दोबारा मुलाक़ात', kn: 'ಡಾಕ್ಟರ್ ಮರುಭೇಟಿ' },
    what: {
      en: 'Your doctor sees you again and checks how you are doing.',
      hi: 'डॉक्टर आपको दोबारा देखते हैं और हाल पूछते हैं।',
      kn: 'ಡಾಕ್ಟರ್ ನಿಮ್ಮನ್ನು ಮತ್ತೆ ನೋಡಿ, ಹೇಗಿದ್ದೀರಿ ಎಂದು ವಿಚಾರಿಸುತ್ತಾರೆ.',
    },
    why: WHY,
    prepare: [
      BRING_PAPERS,
      {
        en: 'Write down the questions you want to ask.',
        hi: 'जो सवाल पूछने हैं, उन्हें लिख लें।',
        kn: 'ಕೇಳಬೇಕಾದ ಪ್ರಶ್ನೆಗಳನ್ನು ಬರೆದುಕೊಳ್ಳಿ.',
      },
    ],
  },
  {
    key: 'custom',
    kind: 'visit',
    // The doctor always writes the title for a custom task.
    title: { en: 'Task from your doctor', hi: 'डॉक्टर का बताया काम', kn: 'ಡಾಕ್ಟರ್ ಹೇಳಿದ ಕೆಲಸ' },
    what: {
      en: 'Your doctor wrote this task for you. Call the clinic if it is not clear.',
      hi: 'यह काम डॉक्टर ने आपके लिए लिखा है। साफ़ न हो तो क्लिनिक को फ़ोन करें।',
      kn: 'ಈ ಕೆಲಸವನ್ನು ಡಾಕ್ಟರ್ ನಿಮಗಾಗಿ ಬರೆದಿದ್ದಾರೆ. ಅರ್ಥವಾಗದಿದ್ದರೆ ಕ್ಲಿನಿಕ್‌ಗೆ ಫೋನ್ ಮಾಡಿ.',
    },
    why: WHY,
    prepare: [],
  },
];

export const TEMPLATES = Object.fromEntries(list.map((t) => [t.key, t])) as Record<TemplateKey, TaskTemplate>;
export const TEMPLATE_KEYS = list.map((t) => t.key) as [TemplateKey, ...TemplateKey[]];

export function isTemplateKey(value: unknown): value is TemplateKey {
  return typeof value === 'string' && Object.hasOwn(TEMPLATES, value);
}

import type { AskKnowledgeTopic, Lang } from '../../shared/types.ts';

// Small curated retrieval corpus: concise general education only, not diagnosis.
// Sources are provider-authored public health pages; no unvalidated generated advice.
export const EXTRA_HEALTH_INFO = {
  cough: {
    en: 'A cough helps clear or protect the airways. It can happen with a cold, and it can also have other causes such as allergies or acid reflux.',
    hi: 'खाँसी साँस की नलियों को साफ़ रखने या उनकी रक्षा करने में मदद करती है। यह सर्दी के साथ हो सकती है। एलर्जी या एसिड रिफ्लक्स भी इसके कारण हो सकते हैं।',
    kn: 'ಕೆಮ್ಮು ಉಸಿರಿನ ಮಾರ್ಗಗಳನ್ನು ಸ್ವಚ್ಛಗೊಳಿಸಲು ಅಥವಾ ರಕ್ಷಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ. ನೆಗಡಿಯ ಜೊತೆಗೆ ಕೆಮ್ಮು ಬರಬಹುದು. ಅಲರ್ಜಿ ಅಥವಾ ಆಮ್ಲ ಹಿಮ್ಮುಖ ಹರಿವಿನಿಂದಲೂ ಕೆಮ್ಮು ಬರಬಹುದು.',
  },
  blood_pressure: {
    en: 'Blood pressure measures the force of blood against blood vessel walls. The first number is pressure when the heart pumps, and the second when it relaxes. High blood pressure often has no symptoms; a clinician can interpret your readings.',
    hi: 'रक्तचाप खून का रक्त वाहिकाओं की दीवारों पर पड़ने वाला दबाव है। पहला अंक दिल के पंप करने के समय का और दूसरा आराम की स्थिति का दबाव बताता है। बढ़े हुए रक्तचाप के अक्सर कोई लक्षण नहीं होते; अपने नतीजे डॉक्टर से समझें।',
    kn: 'ರಕ್ತದೊತ್ತಡ ಎಂದರೆ ರಕ್ತನಾಳಗಳ ಗೋಡೆಗಳ ಮೇಲೆ ರಕ್ತ ಬೀರುವ ಒತ್ತಡ. ಮೊದಲ ಸಂಖ್ಯೆ ಹೃದಯ ರಕ್ತವನ್ನು ಪಂಪ್ ಮಾಡುವಾಗಿನ ಒತ್ತಡ, ಎರಡನೆಯದು ಹೃದಯ ವಿಶ್ರಾಂತಿಯಾಗಿರುವಾಗಿನ ಒತ್ತಡ. ಅಧಿಕ ರಕ್ತದೊತ್ತಡಕ್ಕೆ ಅನೇಕ ಬಾರಿ ಲಕ್ಷಣಗಳಿರುವುದಿಲ್ಲ; ನಿಮ್ಮ ಫಲಿತಾಂಶವನ್ನು ವೈದ್ಯರಿಂದ ತಿಳಿದುಕೊಳ್ಳಿ.',
  },
  diabetes: {
    en: 'Diabetes is a group of conditions involving high blood sugar. In type 2 diabetes the body does not make enough insulin or use insulin effectively. Regular monitoring and a clinician-approved care plan can help manage it. Do not change medicines on your own.',
    hi: 'मधुमेह ऐसी स्थितियों का समूह है जिनमें रक्त शर्करा बढ़ती है। टाइप 2 मधुमेह में शरीर पर्याप्त इंसुलिन नहीं बनाता या उसका प्रभावी उपयोग नहीं कर पाता। नियमित जांच और डॉक्टर की देखभाल योजना इसे संभालने में मदद कर सकती है। अपनी दवाइयां खुद न बदलें।',
    kn: 'ಮಧುಮೇಹ ಎಂದರೆ ರಕ್ತದ ಸಕ್ಕರೆ ಹೆಚ್ಚುವ ಹಲವು ಪರಿಸ್ಥಿತಿಗಳು. ಟೈಪ್ 2 ಮಧುಮೇಹದಲ್ಲಿ ದೇಹ ಸಾಕಷ್ಟು ಇನ್ಸುಲಿನ್ ಉತ್ಪಾದಿಸುವುದಿಲ್ಲ ಅಥವಾ ಅದನ್ನು ಸಮರ್ಪಕವಾಗಿ ಬಳಸುವುದಿಲ್ಲ. ಇದರಿಂದ ರಕ್ತದಲ್ಲಿ ಸಕ್ಕರೆ ಹೆಚ್ಚುತ್ತದೆ. ನಿಯಮಿತ ತಪಾಸಣೆ ಮತ್ತು ವೈದ್ಯರ ಆರೈಕೆ ಯೋಜನೆ ಸಹಾಯಕ. ಸ್ವಂತವಾಗಿ ಔಷಧಗಳನ್ನು ಬದಲಾಯಿಸಬೇಡಿ.',
  },
  hba1c: {
    en: 'HbA1c is a blood test that estimates your average blood sugar over about the previous two to three months. A clinician uses it alongside other information to assess and monitor diabetes. Your personal target depends on your health and treatment.',
    hi: 'HbA1c एक खून की जांच है जो लगभग पिछले दो से तीन महीनों की औसत रक्त शर्करा बताती है। डॉक्टर अन्य जानकारी के साथ इसका उपयोग मधुमेह की जांच और निगरानी में करते हैं। आपका व्यक्तिगत लक्ष्य आपके स्वास्थ्य और उपचार पर निर्भर करता है।',
    kn: 'HbA1c ರಕ್ತ ಪರೀಕ್ಷೆಯು ಹಿಂದಿನ ಎರಡು ಅಥವಾ ಮೂರು ತಿಂಗಳ ಸರಾಸರಿ ರಕ್ತದ ಸಕ್ಕರೆಯನ್ನು ಅಂದಾಜಿಸುತ್ತದೆ. ಮಧುಮೇಹವನ್ನು ಪತ್ತೆಮಾಡಲು ಮತ್ತು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಲು ವೈದ್ಯರು ಇತರ ಮಾಹಿತಿಯೊಂದಿಗೆ ಬಳಸುತ್ತಾರೆ. ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಗುರಿ ಆರೋಗ್ಯ ಮತ್ತು ಚಿಕಿತ್ಸೆಯ ಮೇಲೆ ಅವಲಂಬಿತವಾಗಿದೆ.',
  },
  blood_test: {
    en: 'A blood test uses a small blood sample to measure information about your health. Some tests need special preparation and others do not. Follow your laboratory or clinician’s instructions; do not fast or stop medicines unless instructed.',
    hi: 'खून की जांच में खून का छोटा नमूना लेकर स्वास्थ्य से जुड़ी जानकारी मिलती है। कुछ जांचों के लिए तैयारी जरूरी होती है, सभी के लिए नहीं। लैब या डॉक्टर के निर्देश मानें; बिना निर्देश के भूखे न रहें और दवा बंद न करें।',
    kn: 'ರಕ್ತ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಸಣ್ಣ ಪ್ರಮಾಣದ ರಕ್ತದ ಮಾದರಿಯಿಂದ ಆರೋಗ್ಯದ ಮಾಹಿತಿ ಪಡೆಯಲಾಗುತ್ತದೆ. ಕೆಲವು ಪರೀಕ್ಷೆಗಳಿಗೆ ವಿಶೇಷ ತಯಾರಿ ಬೇಕು, ಎಲ್ಲಕ್ಕೂ ಅಲ್ಲ. ಪ್ರಯೋಗಾಲಯ ಅಥವಾ ವೈದ್ಯರ ಸೂಚನೆಗಳನ್ನು ಪಾಲಿಸಿ; ಸೂಚನೆಯಿಲ್ಲದೆ ಉಪವಾಸ ಮಾಡಬೇಡಿ ಅಥವಾ ಔಷಧ ನಿಲ್ಲಿಸಬೇಡಿ.',
  },
  vaccination: {
    en: 'Vaccines prepare the immune system to recognize specific infections. They reduce the risk of serious disease and can help protect the community. Ask your care team which vaccinations are appropriate for your age and circumstances.',
    hi: 'टीके शरीर की प्रतिरक्षा प्रणाली को खास संक्रमण पहचानने के लिए तैयार करते हैं। वे गंभीर बीमारी का खतरा कम करते हैं और समुदाय की सुरक्षा में मदद कर सकते हैं। अपनी उम्र और परिस्थिति के अनुसार कौन सा टीका उचित है, डॉक्टर से पूछें।',
    kn: 'ಲಸಿಕೆಗಳು ರೋಗನಿರೋಧಕ ವ್ಯವಸ್ಥೆಗೆ ನಿರ್ದಿಷ್ಟ ಸೋಂಕುಗಳನ್ನು ಗುರುತಿಸಲು ತಯಾರಿಸುತ್ತವೆ. ಅವು ಗಂಭೀರ ಕಾಯಿಲೆಯ ಅಪಾಯವನ್ನು ಕಡಿಮೆ ಮಾಡುತ್ತವೆ ಮತ್ತು ಸಮುದಾಯವನ್ನು ರಕ್ಷಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತವೆ. ನಿಮ್ಮ ವಯಸ್ಸು ಮತ್ತು ಪರಿಸ್ಥಿತಿಗೆ ಸೂಕ್ತವಾದ ಲಸಿಕೆಗಳ ಬಗ್ಗೆ ವೈದ್ಯರನ್ನು ಕೇಳಿ.',
  },
  headache: {
    en: 'Headaches can have different causes, including stress, insufficient rest or illness. If headaches recur or worsen, arrange a medical review. Sudden severe pain, weakness, confusion, or a serious head injury needs emergency assessment.',
    hi: 'सिरदर्द के अलग-अलग कारण हो सकते हैं, जैसे तनाव, पर्याप्त आराम न मिलना या बीमारी। बार-बार या बढ़ते सिरदर्द की जांच डॉक्टर से कराएं। अचानक बहुत तेज दर्द, कमजोरी, उलझन या सिर की गंभीर चोट में आपात चिकित्सा लें।',
    kn: 'ತಲೆನೋವಿಗೆ ಒತ್ತಡ, ಸಾಕಷ್ಟು ವಿಶ್ರಾಂತಿ ಇಲ್ಲದಿರುವುದು ಅಥವಾ ಅನಾರೋಗ್ಯದಂತಹ ಹಲವು ಕಾರಣಗಳಿರಬಹುದು. ಪುನರಾವರ್ತಿತ ಅಥವಾ ಹೆಚ್ಚುತ್ತಿರುವ ತಲೆನೋವಿಗೆ ವೈದ್ಯಕೀಯ ತಪಾಸಣೆ ಮಾಡಿಸಿ. ಹಠಾತ್ ತೀವ್ರ ನೋವು, ದೌರ್ಬಲ್ಯ, ಗೊಂದಲ ಅಥವಾ ಗಂಭೀರ ತಲೆಗಾಯಕ್ಕೆ ತುರ್ತು ಚಿಕಿತ್ಸೆ ಪಡೆಯಿರಿ.',
  },
  diarrhea: {
    en: 'Diarrhoea means passing loose or watery stools. Fluid loss can lead to dehydration. Adults can take small sips of water unless their clinician has restricted fluids. If symptoms persist, fluids cannot be kept down, or blood appears, seek medical care promptly.',
    hi: 'दस्त में मल पतला या पानी जैसा हो जाता है। इससे शरीर में पानी की कमी हो सकती है। वयस्क थोड़ा-थोड़ा पानी पी सकते हैं, यदि डॉक्टर ने तरल सीमित न किया हो। परेशानी बनी रहे, पानी न टिके या खून आए तो शीघ्र चिकित्सा लें।',
    kn: 'ಅತಿಸಾರ ಎಂದರೆ ಸಡಿಲ ಅಥವಾ ನೀರಿನಂತಹ ಮಲ ವಿಸರ್ಜನೆ. ದ್ರವ ನಷ್ಟದಿಂದ ನಿರ್ಜಲೀಕರಣ ಆಗಬಹುದು. ವೈದ್ಯರು ದ್ರವ ಸೇವನೆಗೆ ಮಿತಿ ಹಾಕದಿದ್ದರೆ ವಯಸ್ಕರು ಸ್ವಲ್ಪ ಸ್ವಲ್ಪ ನೀರು ಕುಡಿಯಬಹುದು. ಲಕ್ಷಣಗಳು ಮುಂದುವರಿದರೆ, ದ್ರವ ಉಳಿಯದಿದ್ದರೆ ಅಥವಾ ರಕ್ತ ಕಂಡುಬಂದರೆ ಬೇಗ ವೈದ್ಯಕೀಯ ನೆರವು ಪಡೆಯಿರಿ.',
  },
} as const;

export const HEALTH_SOURCES = {
  fever: { name: 'NHS – Fever in adults', url: 'https://www.nhs.uk/symptoms/fever-in-adults/' },
  cold_cough: { name: 'NHS – Common cold', url: 'https://www.nhs.uk/conditions/common-cold/' },
  cough: { name: 'NHS – Cough', url: 'https://www.nhs.uk/symptoms/cough/' },
  dehydration: { name: 'NHS – Dehydration', url: 'https://www.nhs.uk/conditions/dehydration/' },
  blood_pressure: { name: 'NHS – Blood pressure test', url: 'https://www.nhs.uk/tests-and-treatments/blood-pressure-test/' },
  diabetes: { name: 'NHS – Type 2 diabetes', url: 'https://www.nhs.uk/conditions/type-2-diabetes/what-is-type-2-diabetes/' },
  hba1c: { name: 'Diabetes UK – HbA1c', url: 'https://www.diabetes.org.uk/about-diabetes/looking-after-diabetes/hba1c' },
  blood_test: { name: 'NHS – Blood tests', url: 'https://www.nhs.uk/tests-and-treatments/blood-tests/' },
  vaccination: { name: 'NHS – Vaccination', url: 'https://www.nhs.uk/vaccinations/why-vaccination-is-important-and-the-safest-way-to-protect-yourself/' },
  headache: { name: 'NHS – Headaches', url: 'https://www.nhs.uk/symptoms/headaches/' },
  diarrhea: { name: 'NHS – Diarrhoea and vomiting', url: 'https://www.nhs.uk/symptoms/diarrhoea-and-vomiting/' },
} as const satisfies Record<AskKnowledgeTopic, { name: string; url: string }>;

export function healthReferences(topics: readonly AskKnowledgeTopic[]) {
  // The cold passage also describes coughs, so it cites both pages. A set avoids repeats.
  return [...new Set(topics.flatMap<{ name: string; url: string }>((topic) => topic === 'cold_cough' ? [HEALTH_SOURCES.cold_cough, HEALTH_SOURCES.cough] : [HEALTH_SOURCES[topic]]))];
}

export type KnowledgeTopic = AskKnowledgeTopic;
export type KnowledgeLanguage = Lang;
const ALIASES: Record<KnowledgeTopic, readonly string[]> = {
  fever: ['fever','high temperature','बुखार','bukhar','bukhaar','ಜ್ವರ'],
  cold_cough: ['cold','a cold','common cold','सर्दी','जुकाम','ज़ुकाम','sardi','zukam','ನೆಗಡಿ'],
  cough: ['cough','a cough','खांसी','खाँसी','khansi','ಕೆಮ್ಮು'],
  dehydration: ['dehydration','निर्जलीकरण','पानी की कमी','pani ki kami','dehydration ka matlab','ನಿರ್ಜಲೀಕರಣ'],
  blood_pressure: ['blood pressure','high blood pressure','hypertension','bp','रक्तचाप','ब्लड प्रेशर','बीपी','रक्त चाप','ರಕ್ತದೊತ್ತಡ','ರಕ್ತದ ಒತ್ತಡ','ಅಧಿಕ ರಕ್ತದೊತ್ತಡ'],
  diabetes: ['type 2 diabetes','type ii diabetes','diabetes','मधुमेह','टाइप 2 मधुमेह','डायबिटीज','डायबिटीज़','madhumeh','ಮಧುಮೇಹ','ಟೈಪ್ 2 ಮಧುಮೇಹ'],
  hba1c: ['hba1c','hba1c test','a1c','a1c test','एचबीए1सी','एचबीए1सी जांच','एचबीए1सी टेस्ट','ಎಚ್‌ಬಿಎ1ಸಿ'],
  blood_test: ['blood test','a blood test','blood tests','खून की जांच','खून की जाँच','रक्त परीक्षण','ब्लड टेस्ट','blood test ka matlab','ರಕ್ತ ಪರೀಕ್ಷೆ'],
  vaccination: ['vaccination','vaccine','vaccines','a vaccine','टीका','टीकाकरण','वैक्सीन','teeka','tika','ಲಸಿಕೆ','ಲಸಿಕಾಕರಣ'],
  headache: ['headache','a headache','सिरदर्द','सिर दर्द','sir dard','sirdard','ತಲೆನೋವು'],
  diarrhea: ['diarrhoea','diarrhea','loose stools','दस्त','loose motion','dast','ಅತಿಸಾರ'],
};

const TOPIC_INDEX = new Map(Object.entries(ALIASES).flatMap(([topic, terms]) =>
  terms.map((term) => [normalize(term), topic as KnowledgeTopic] as const),
));

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim().replace(/[?.!।]+$/u,'').trim().replace(/\s+/g,' ')
    .replace(/^please\s+/u, '').replace(/,?\s+please$/u, '');
}

// Each prompt maps to the specific detail covered by its source card.
export const EDUCATION_QUESTIONS = {
  fever: { en: 'Can you feel feverish below 38°C?', hi: 'क्या 38°C से कम पर भी बुखार जैसा लग सकता है?', kn: '38°C ಗಿಂತ ಕಡಿಮೆ ಇದ್ದರೂ ಜ್ವರದ ಅನುಭವವಾಗಬಹುದೇ?' },
  cold_cough: { en: 'How does a cold spread?', hi: 'सर्दी कैसे फैलती है?', kn: 'ನೆಗಡಿ ಹೇಗೆ ಹರಡುತ್ತದೆ?' },
  cough: { en: 'How is a cough usually checked?', hi: 'खाँसी की जाँच आम तौर पर कैसे होती है?', kn: 'ಕೆಮ್ಮನ್ನು ಸಾಮಾನ್ಯವಾಗಿ ಹೇಗೆ ಪರೀಕ್ಷಿಸಲಾಗುತ್ತದೆ?' },
  dehydration: { en: 'What are the signs of dehydration?', hi: 'निर्जलीकरण के संकेत क्या हैं?', kn: 'ನಿರ್ಜಲೀಕರಣದ ಲಕ್ಷಣಗಳು ಯಾವುವು?' },
  blood_pressure: { en: 'How is blood pressure measured?', hi: 'रक्तचाप कैसे मापा जाता है?', kn: 'ರಕ್ತದೊತ್ತಡವನ್ನು ಹೇಗೆ ಅಳೆಯುತ್ತಾರೆ?' },
  diabetes: { en: 'Why is managing type 2 diabetes important?', hi: 'टाइप 2 मधुमेह का प्रबंधन क्यों ज़रूरी है?', kn: 'ಟೈಪ್ 2 ಮಧುಮೇಹವನ್ನು ನಿರ್ವಹಿಸುವುದು ಏಕೆ ಮುಖ್ಯ?' },
  hba1c: { en: 'How is HbA1c different from a finger-prick test?', hi: 'HbA1c उंगली से ली गई शर्करा जाँच से कैसे अलग है?', kn: 'HbA1c ಬೆರಳಿನಿಂದ ಮಾಡುವ ಸಕ್ಕರೆ ಪರೀಕ್ಷೆಗಿಂತ ಹೇಗೆ ಭಿನ್ನವಾಗಿದೆ?' },
  blood_test: { en: 'What happens during a blood test?', hi: 'खून की जाँच कैसे होती है?', kn: 'ರಕ್ತ ಪರೀಕ್ಷೆ ಹೇಗೆ ನಡೆಯುತ್ತದೆ?' },
  vaccination: { en: 'How is vaccine safety checked?', hi: 'टीके की सुरक्षा कैसे जाँची जाती है?', kn: 'ಲಸಿಕೆಯ ಸುರಕ್ಷತೆಯನ್ನು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತಾರೆ?' },
  headache: { en: 'What goes in a headache diary?', hi: 'सिरदर्द की डायरी में क्या लिखें?', kn: 'ತಲೆನೋವಿನ ದಿನಚರಿಯಲ್ಲಿ ಏನು ಬರೆಯಬೇಕು?' },
  diarrhea: { en: 'Why does fluid loss matter in diarrhoea?', hi: 'दस्त में शरीर से तरल कम होना क्यों मायने रखता है?', kn: 'ಅತಿಸಾರದಲ್ಲಿ ದ್ರವದ ಕೊರತೆ ಏಕೆ ಮುಖ್ಯ?' },
} satisfies Record<KnowledgeTopic, Record<KnowledgeLanguage, string>>;

const DETAIL_TOPICS = new Map(
  (Object.keys(EDUCATION_QUESTIONS) as KnowledgeTopic[]).flatMap((topic) =>
    Object.values(EDUCATION_QUESTIONS[topic]).map((question) => [normalize(question), topic] as const)),
);

const KANNADA_MEANING_ENDINGS = [' ಎಂದರೇನು', ' ಅಂದರೆ ಏನು', ' ಎಂದರೆ ಏನು', 'ವೆಂದರೇನು']
  .map((ending) => ending.normalize('NFKC'));
// Questions are NFKC-normalized first, so the Kannada patterns must be too.
const KANNADA_COMPARISON = new RegExp('^(.+?) ಮತ್ತು (.+?) ನಡುವಿನ ವ್ಯತ್ಯಾಸವೇನು$'.normalize('NFKC'), 'u');
const KANNADA_MEASURE = new RegExp('^(.+?) ಏನನ್ನು ಅಳೆಯುತ್ತದೆ$'.normalize('NFKC'), 'u');

// Require the full remaining text to be an approved alias. Never use fuzzy keyword
// matches for no-handoff responses: mixed, personal, and injection prompts must abstain.
type Retrieval = { topics: [KnowledgeTopic] | [KnowledgeTopic, KnowledgeTopic]; detail: boolean };

/** Retrieve exact medical terms after recognizing a bounded educational request. */
export function retrieveEvidence(question: string): Retrieval | null {
  const q = normalize(question);
  const detailTopic = DETAIL_TOPICS.get(q) ?? DETAIL_TOPICS.get(stripEducationPrefix(q));
  if (detailTopic) return { topics: [detailTopic], detail: true };
  const comparison = q.match(/^(?:what is the difference between|compare) (.+?) (?:and|with|vs\.?) (.+)$/u)
    ?? q.match(/^(.+?) और (.+?) में क्या अंतर है$/u)
    ?? q.match(KANNADA_COMPARISON);
  if (comparison) {
    const first = TOPIC_INDEX.get(comparison[1]!);
    const second = TOPIC_INDEX.get(comparison[2]!);
    return first && second && first !== second ? { topics: [first, second], detail: false } : null;
  }
  const english = q.match(/^(?:(?:can (?:you|saathi)|could you) )?(?:what (?:is|are)|define|explain|tell me (?:more )?about) (.+)$/u);
  const meaning = q.match(/^what does (.+) mean$/u);
  const measure = q.match(/^what does (?:the |a |an )?(.+?) measure$/u)
    ?? q.match(/^(.+?) क्या मापता है$/u)
    ?? q.match(KANNADA_MEASURE);
  // "Is HbA1c a blood test?" asks what the test is, and its card answers that.
  const testKind = q.match(/^is (?:the |a |an )?(.+?) a (?:(?:kind|type) of )?blood test$/u);
  const indian = q.match(/^(.+?)\s+(?:क्या है|क्या होता है|क्या होती है|का मतलब क्या है|kya hai|kya hota hai|ka matlab kya hai)$/u);
  const kannadaEnding = KANNADA_MEANING_ENDINGS.find((ending) => q.endsWith(ending));
  const term = english?.[1] ?? meaning?.[1] ?? indian?.[1] ?? measure?.[1] ?? testKind?.[1] ?? (kannadaEnding ? q.slice(0, -kannadaEnding.length) : undefined);
  if (!term) return null;
  const topic = TOPIC_INDEX.get(term.trim());
  return topic ? { topics: [topic], detail: !!measure || asksForEducationDetail(topic, q) } : null;
}

function stripEducationPrefix(question: string): string {
  return question.replace(/^(?:can|could|would) you (?:explain|tell me) (?:to me )?/u, '');
}

export function knowledgeCitation(topic: KnowledgeTopic): string {
  const source = HEALTH_SOURCES[topic];
  return source.name + ' — ' + source.url;
}

export function isEducationFollowup(question: string): boolean {
  return /^(?:tell me more|explain more|what does that mean|can you explain more|और बताइए|और बताएं|और समझाइए|इसका क्या मतलब है|aur bataiye|aur batao|ಇನ್ನಷ್ಟು ಹೇಳಿ|ಇನ್ನಷ್ಟು ವಿವರಿಸಿ|ಅದಕ್ಕೆ ಅರ್ಥವೇನು)$/u.test(normalize(question));
}

// Second, still source-bound information paragraph for explicit topic follow-ups.
// It is emitted only after an educational query has resolved to a specific card.
const DETAILS: Record<KnowledgeTopic, Record<KnowledgeLanguage,string>> = {
  cough: {
    en: 'A clinician may ask how long you have been coughing and listen to your chest. Depending on what they find, they may arrange tests such as a chest X-ray or a sample of mucus.',
    hi: 'डॉक्टर पूछ सकते हैं कि खाँसी कब से है और छाती सुन सकते हैं। ज़रूरत के अनुसार वे छाती का एक्स-रे या बलगम की जाँच करा सकते हैं।',
    kn: 'ವೈದ್ಯರು ಕೆಮ್ಮು ಎಷ್ಟು ದಿನಗಳಿಂದ ಇದೆ ಎಂದು ಕೇಳಬಹುದು ಮತ್ತು ಎದೆಯ ಉಸಿರಾಟದ ಶಬ್ದವನ್ನು ಕೇಳಬಹುದು. ಅಗತ್ಯವಿದ್ದರೆ ಎದೆಯ ಎಕ್ಸ್‌ರೇ ಅಥವಾ ಕಫದ ಪರೀಕ್ಷೆ ಮಾಡಿಸಬಹುದು.',
  },
  fever:{
    en:'Temperature varies between people and throughout the day. Follow the instructions for your thermometer. A person can feel feverish even if the reading is below 38°C.',
    hi:'शरीर का तापमान व्यक्ति और दिन के समय के अनुसार बदलता है। थर्मामीटर के निर्देश मानें। 38°C से कम तापमान होने पर भी किसी को बुखार जैसा लग सकता है।',
    kn:'ದೇಹದ ತಾಪಮಾನ ವ್ಯಕ್ತಿಯಿಂದ ವ್ಯಕ್ತಿಗೆ ಮತ್ತು ದಿನದ ಸಮಯಕ್ಕೆ ಅನುಗುಣವಾಗಿ ಬದಲಾಗುತ್ತದೆ. ಥರ್ಮಾಮೀಟರ್ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ. 38°C ಗಿಂತ ಕಡಿಮೆ ಇದ್ದರೂ ಜ್ವರದ ಅನುಭವವಾಗಬಹುದು.',
  },
  cold_cough:{
    en:'Colds can spread through coughs and sneezes. Wash hands regularly, cover coughs, and avoid sharing cups or towels while ill.',
    hi:'सर्दी खांसी और छींक से फैल सकती है। हाथ नियमित धोएं, खांसते समय मुंह ढकें और बीमार रहने के दौरान कप या तौलिया साझा न करें।',
    kn:'ನೆಗಡಿ ಕೆಮ್ಮು ಮತ್ತು ಸೀನಿನಿಂದ ಹರಡಬಹುದು. ನಿಯಮಿತವಾಗಿ ಕೈ ತೊಳೆಯಿರಿ, ಕೆಮ್ಮುವಾಗ ಬಾಯಿ ಮುಚ್ಚಿ ಮತ್ತು ಅಸ್ವಸ್ಥವಾಗಿರುವಾಗ ಬಟ್ಟಲು ಅಥವಾ ಟವಲ್ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
  },
  dehydration:{
    en:'Common signs of fluid loss include thirst, dry mouth, darker urine, and less frequent urination. Older adults and young children can be more vulnerable.',
    hi:'प्यास, मुंह सूखना, गहरे रंग का पेशाब और कम पेशाब आना पानी की कमी के संकेत हो सकते हैं। बुजुर्ग और छोटे बच्चे अधिक जोखिम में हो सकते हैं।',
    kn:'ಬಾಯಾರಿಕೆ, ಒಣ ಬಾಯಿ, ಗಾಢ ಮೂತ್ರ ಮತ್ತು ಕಡಿಮೆ ಮೂತ್ರ ವಿಸರ್ಜನೆ ದ್ರವದ ಕೊರತೆಯ ಸೂಚನೆಗಳಾಗಬಹುದು. ವೃದ್ಧರು ಮತ್ತು ಚಿಕ್ಕ ಮಕ್ಕಳು ಹೆಚ್ಚು ಅಪಾಯದಲ್ಲಿರಬಹುದು.',
  },
  blood_pressure:{
    en:'During a pressure test a cuff inflates around the upper arm. A clinician may ask for repeat measurements instead of relying on one reading.',
    hi:'रक्तचाप की जांच में ऊपरी बांह पर कफ फुलाया जाता है। डॉक्टर एक ही नतीजे पर निर्भर रहने के बजाय दोबारा जांच करा सकते हैं।',
    kn:'ರಕ್ತದೊತ್ತಡ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಮೇಲ್ತೋಳಿನ ಸುತ್ತಲಿರುವ ಕಫ್ ಉಬ್ಬುತ್ತದೆ. ಒಂದೇ ಫಲಿತಾಂಶದ ಬದಲು ವೈದ್ಯರು ಪುನಃ ಅಳತೆ ಮಾಡಲು ಹೇಳಬಹುದು.',
  },
  diabetes:{
    en:'Managing blood sugar and following the agreed care plan can reduce the risk of long-term complications affecting the heart, kidneys, and nerves.',
    hi:'रक्त शर्करा का प्रबंधन और तय देखभाल योजना का पालन दिल, गुर्दे और नसों से जुड़ी लंबे समय की जटिलताओं का खतरा कम कर सकता है।',
    kn:'ರಕ್ತದ ಸಕ್ಕರೆಯ ನಿರ್ವಹಣೆ ಮತ್ತು ಒಪ್ಪಿದ ಆರೈಕೆ ಯೋಜನೆ ಪಾಲಿಸುವುದು ಹೃದಯ, ಮೂತ್ರಪಿಂಡ ಮತ್ತು ನರಗಳಿಗೆ ಸಂಬಂಧಿಸಿದ ದೀರ್ಘಕಾಲದ ತೊಂದರೆಗಳ ಅಪಾಯ ಕಡಿಮೆ ಮಾಡಬಹುದು.',
  },
  hba1c:{
    en:'HbA1c measures how much glucose has attached to haemoglobin in red blood cells. It is different from a single finger-prick glucose reading.',
    hi:'HbA1c लाल रक्त कोशिकाओं के हीमोग्लोबिन से जुड़ी ग्लूकोज की मात्रा मापता है। यह उंगली से ली गई एक समय की शर्करा जांच से अलग है।',
    kn:'HbA1c ಕೆಂಪು ರಕ್ತಕಣಗಳ ಹಿಮೋಗ್ಲೋಬಿನ್‌ಗೆ ಅಂಟಿಕೊಂಡ ಗ್ಲೂಕೋಸ್ ಪ್ರಮಾಣವನ್ನು ಅಳೆಯುತ್ತದೆ. ಇದು ಒಮ್ಮೆ ಬೆರಳಿನಿಂದ ಮಾಡುವ ಸಕ್ಕರೆ ಪರೀಕ್ಷೆಗಿಂತ ವಿಭಿನ್ನ.',
  },
  blood_test:{
    en:'A healthcare professional collects a sample, usually from an arm vein, and the lab analyses it. Tell the professional if you feel anxious about needles.',
    hi:'स्वास्थ्यकर्मी आमतौर पर बांह की नस से नमूना लेते हैं और लैब में जांच होती है। सुई से डर लगे तो स्वास्थ्यकर्मी को पहले बताएं।',
    kn:'ಆರೋಗ್ಯ ಸಿಬ್ಬಂದಿ ಸಾಮಾನ್ಯವಾಗಿ ಕೈಯ ರಕ್ತನಾಳದಿಂದ ಮಾದರಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ ಮತ್ತು ಪ್ರಯೋಗಾಲಯದಲ್ಲಿ ಪರೀಕ್ಷಿಸಲಾಗುತ್ತದೆ. ಸೂಜಿಯ ಬಗ್ಗೆ ಭಯವಿದ್ದರೆ ಸಿಬ್ಬಂದಿಗೆ ಮುಂಚಿತವಾಗಿ ಹೇಳಿ.',
  },
  vaccination:{
    en:'Vaccines go through safety testing before use and continue to be monitored afterward. Mild short-lived side effects can occur.',
    hi:'टीकों की इस्तेमाल से पहले सुरक्षा जांच होती है और बाद में भी निगरानी की जाती है। कुछ हल्के, थोड़े समय रहने वाले दुष्प्रभाव हो सकते हैं।',
    kn:'ಲಸಿಕೆಗಳನ್ನು ಬಳಸುವ ಮೊದಲು ಸುರಕ್ಷತಾ ಪರೀಕ್ಷೆ ನಡೆಯುತ್ತದೆ ಮತ್ತು ನಂತರವೂ ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಲಾಗುತ್ತದೆ. ಕೆಲವು ಸೌಮ್ಯ, ಅಲ್ಪಕಾಲದ ಅಡ್ಡಪರಿಣಾಮಗಳು ಉಂಟಾಗಬಹುದು.',
  },
  headache:{
    en:'A headache diary recording the timing, duration and possible triggers can help your clinician understand recurrent headaches.',
    hi:'सिरदर्द का समय, अवधि और संभावित कारण लिखने वाली डायरी बार-बार होने वाले सिरदर्द को डॉक्टर के समझने में मदद कर सकती है।',
    kn:'ಸಮಯ, ಅವಧಿ ಮತ್ತು ಸಂಭವನೀಯ ಕಾರಣಗಳನ್ನು ದಾಖಲಿಸುವ ತಲೆನೋವಿನ ದಿನಚರಿ ಪುನರಾವರ್ತಿತ ತಲೆನೋವು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ವೈದ್ಯರಿಗೆ ಸಹಾಯ ಮಾಡಬಹುದು.',
  },
  diarrhea:{
    en:'Fluid loss is important to monitor. If drinking is difficult, medical advice can help prevent dehydration; a pharmacist may recommend a suitable oral rehydration product.',
    hi:'शरीर से तरल की कमी पर ध्यान देना जरूरी है। पीने में कठिनाई हो तो चिकित्सा सलाह लें; फार्मासिस्ट उचित मौखिक पुनर्जलीकरण उत्पाद बता सकते हैं।',
    kn:'ದ್ರವ ನಷ್ಟವನ್ನು ಗಮನಿಸುವುದು ಮುಖ್ಯ. ಕುಡಿಯಲು ಕಷ್ಟವಾದರೆ ವೈದ್ಯಕೀಯ ಸಲಹೆ ಪಡೆಯಿರಿ; ಔಷಧಗಾರ ಸೂಕ್ತ ಮೌಖಿಕ ಪುನರ್ಜಲೀಕರಣ ಉತ್ಪನ್ನ ಸೂಚಿಸಬಹುದು.',
  },
};
export function asksForEducationDetail(topic: KnowledgeTopic, question: string): boolean {
  const normalized = normalize(question);
  const wording = [
    normalized,
    stripEducationPrefix(normalized),
  ];
  return wording.some((variant) => DETAIL_TOPICS.get(variant) === topic ||
    /^tell me more about\s/u.test(variant));
}

/** Only complete, general topic requests qualify for provider-assisted retrieval. */
export function educationBrowseTopic(question: string): KnowledgeTopic | null {
  const normalized = normalize(question);
  const term = normalized.match(/^(?:help me understand|what should i know about|give me an overview of|walk me through) (.+)$/u)?.[1]
    ?? normalized.match(/^(.+?) के बारे में (?:समझाइए|बताइए)$/u)?.[1]
    ?? normalized.match(/^(.+?) (?:ಬಗ್ಗೆ ವಿವರಿಸಿ|ಬಗ್ಗೆ ತಿಳಿಸಿ)$/u)?.[1];
  return term ? retrieveEvidence(`What is ${term}`)?.topics[0] ?? null : null;
}

export function educationPassages(topic: KnowledgeTopic, language: KnowledgeLanguage, overview: string) {
  return { overview, detail: DETAILS[topic][language] };
}

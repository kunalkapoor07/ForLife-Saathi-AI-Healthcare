import type { AskKnowledgeTopic, Lang, TemplateKey } from '../../shared/types.ts';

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
  cholesterol: {
    en: 'Cholesterol is a fatty substance in the blood. A cholesterol blood test can show the total amount, HDL, which is often called good cholesterol, and non-HDL, which is the rest. Your doctor looks at the result together with the rest of your health.',
    hi: 'कोलेस्ट्रॉल खून में पाया जाने वाला वसा जैसा पदार्थ है। इसकी खून की जाँच कुल मात्रा, HDL (जिसे अक्सर अच्छा कोलेस्ट्रॉल कहते हैं) और बाकी यानी नॉन-HDL बता सकती है। डॉक्टर नतीजे को आपकी बाकी सेहत के साथ मिलाकर देखते हैं।',
    kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ರಕ್ತದಲ್ಲಿರುವ ಕೊಬ್ಬಿನಂತಹ ವಸ್ತು. ಇದರ ರಕ್ತ ಪರೀಕ್ಷೆ ಒಟ್ಟು ಪ್ರಮಾಣ, HDL (ಇದನ್ನು ಒಳ್ಳೆಯ ಕೊಲೆಸ್ಟ್ರಾಲ್ ಎನ್ನುತ್ತಾರೆ) ಮತ್ತು ಉಳಿದ ನಾನ್-HDL ಅನ್ನು ತೋರಿಸಬಹುದು. ವೈದ್ಯರು ಫಲಿತಾಂಶವನ್ನು ನಿಮ್ಮ ಒಟ್ಟು ಆರೋಗ್ಯದೊಂದಿಗೆ ನೋಡುತ್ತಾರೆ.',
  },
  kidney_test: {
    en: 'A kidney blood test measures creatinine, a waste product made by the muscles. Healthy kidneys filter it out of the blood. Doctors use the test to check how the kidneys are working, and often use the result to work out a number called eGFR.',
    hi: 'किडनी की खून की जाँच क्रिएटिनिन नापती है, जो मांसपेशियों से बनने वाला बेकार पदार्थ है। स्वस्थ किडनी इसे खून से छान देती है। डॉक्टर इससे देखते हैं कि किडनी कैसे काम कर रही है, और अक्सर इससे eGFR नाम का अंक निकालते हैं।',
    kn: 'ಕಿಡ್ನಿ ರಕ್ತ ಪರೀಕ್ಷೆಯು ಕ್ರಿಯಾಟಿನಿನ್ ಅನ್ನು ಅಳೆಯುತ್ತದೆ. ಇದು ಸ್ನಾಯುಗಳಿಂದ ಉಂಟಾಗುವ ತ್ಯಾಜ್ಯ. ಆರೋಗ್ಯವಂತ ಕಿಡ್ನಿಗಳು ಇದನ್ನು ರಕ್ತದಿಂದ ಸೋಸುತ್ತವೆ. ಕಿಡ್ನಿಗಳು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತಿವೆ ಎಂದು ನೋಡಲು ವೈದ್ಯರು ಇದನ್ನು ಬಳಸುತ್ತಾರೆ, ಮತ್ತು ಇದರಿಂದ eGFR ಎಂಬ ಸಂಖ್ಯೆಯನ್ನು ಲೆಕ್ಕ ಹಾಕುತ್ತಾರೆ.',
  },
  cbc: {
    en: 'A CBC, or complete blood count, is a blood test that counts red cells, white cells and platelets. It also measures haemoglobin, which carries oxygen. Your doctor reads these numbers together, not one at a time.',
    hi: 'CBC यानी खून की पूरी जाँच में लाल कोशिकाएँ, सफ़ेद कोशिकाएँ और प्लेटलेट गिने जाते हैं। इसमें हीमोग्लोबिन भी नापा जाता है, जो ऑक्सीजन ले जाता है। डॉक्टर इन सब अंकों को साथ में देखते हैं, अलग-अलग नहीं।',
    kn: 'CBC ಅಂದರೆ ಸಂಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ. ಇದರಲ್ಲಿ ಕೆಂಪು ಕಣ, ಬಿಳಿ ಕಣ ಮತ್ತು ಪ್ಲೇಟ್‌ಲೆಟ್‌ಗಳನ್ನು ಎಣಿಸುತ್ತಾರೆ. ಆಮ್ಲಜನಕ ಸಾಗಿಸುವ ಹಿಮೋಗ್ಲೋಬಿನ್ ಅನ್ನೂ ಅಳೆಯುತ್ತಾರೆ. ವೈದ್ಯರು ಈ ಸಂಖ್ಯೆಗಳನ್ನು ಒಟ್ಟಿಗೆ ನೋಡುತ್ತಾರೆ.',
  },
  thyroid_test: {
    en: 'The thyroid is a small gland in the front of the neck. Its hormones control how the body uses energy. The usual blood test measures TSH, a signal from the brain that tells the thyroid how much hormone to make.',
    hi: 'थायरॉइड गर्दन के सामने की एक छोटी ग्रंथि है। इसके हार्मोन तय करते हैं कि शरीर ऊर्जा का इस्तेमाल कैसे करे। आम तौर पर खून की जाँच TSH नापती है। यह दिमाग से आने वाला संकेत है जो थायरॉइड को बताता है कि कितना हार्मोन बनाना है।',
    kn: 'ಥೈರಾಯ್ಡ್ ಕುತ್ತಿಗೆಯ ಮುಂಭಾಗದಲ್ಲಿರುವ ಚಿಕ್ಕ ಗ್ರಂಥಿ. ದೇಹ ಶಕ್ತಿಯನ್ನು ಹೇಗೆ ಬಳಸಬೇಕು ಎಂಬುದನ್ನು ಇದರ ಹಾರ್ಮೋನುಗಳು ನಿಯಂತ್ರಿಸುತ್ತವೆ. ಸಾಮಾನ್ಯ ರಕ್ತ ಪರೀಕ್ಷೆ TSH ಅನ್ನು ಅಳೆಯುತ್ತದೆ. ಎಷ್ಟು ಹಾರ್ಮೋನ್ ಬೇಕು ಎಂದು ಥೈರಾಯ್ಡ್‌ಗೆ ತಿಳಿಸುವ ಮೆದುಳಿನ ಸಂಕೇತ ಇದು.',
  },
  urine_acr: {
    en: 'This urine test compares two things: albumin, a protein, and creatinine, a waste product. Albumin in the urine can be an early sign that the kidneys need attention. Doctors often use it for people with diabetes or high blood pressure, even when they feel well.',
    hi: 'पेशाब की यह जाँच दो चीज़ों की तुलना करती है: एल्ब्यूमिन नाम का प्रोटीन और क्रिएटिनिन नाम का बेकार पदार्थ। पेशाब में एल्ब्यूमिन इस बात का शुरुआती संकेत हो सकता है कि किडनी पर ध्यान देने की ज़रूरत है। मधुमेह या ज़्यादा बीपी वालों के लिए डॉक्टर इसे अक्सर कराते हैं, भले ही वे ठीक महसूस करें।',
    kn: 'ಈ ಮೂತ್ರ ಪರೀಕ್ಷೆ ಎರಡು ವಸ್ತುಗಳನ್ನು ಹೋಲಿಸುತ್ತದೆ: ಅಲ್ಬುಮಿನ್ ಎಂಬ ಪ್ರೋಟೀನ್ ಮತ್ತು ಕ್ರಿಯಾಟಿನಿನ್ ಎಂಬ ತ್ಯಾಜ್ಯ. ಮೂತ್ರದಲ್ಲಿ ಅಲ್ಬುಮಿನ್ ಇದ್ದರೆ ಕಿಡ್ನಿಗೆ ಗಮನ ಬೇಕು ಎಂಬುದರ ಆರಂಭಿಕ ಸೂಚನೆ ಆಗಿರಬಹುದು. ಮಧುಮೇಹ ಅಥವಾ ಅಧಿಕ ಬಿಪಿ ಇರುವವರಿಗೆ, ಚೆನ್ನಾಗಿದ್ದರೂ, ವೈದ್ಯರು ಇದನ್ನು ಮಾಡಿಸುತ್ತಾರೆ.',
  },
  ecg: {
    en: 'An ECG records the electrical signals of the heart, including its rate and rhythm. Small sticky patches on the chest, arms and legs are joined to a machine. It is usually quick and painless.',
    hi: 'ECG दिल के विद्युत संकेत दर्ज करता है, जैसे धड़कन की गति और लय। छाती, हाथ और पैरों पर छोटे चिपकने वाले पैच लगाकर मशीन से जोड़े जाते हैं। यह आम तौर पर जल्दी हो जाता है और दर्द नहीं होता।',
    kn: 'ECG ಹೃದಯದ ವಿದ್ಯುತ್ ಸಂಕೇತಗಳನ್ನು, ಅಂದರೆ ಬಡಿತದ ವೇಗ ಮತ್ತು ಲಯವನ್ನು ದಾಖಲಿಸುತ್ತದೆ. ಎದೆ, ಕೈ ಮತ್ತು ಕಾಲುಗಳಿಗೆ ಚಿಕ್ಕ ಅಂಟು ಪಟ್ಟಿಗಳನ್ನು ಹಚ್ಚಿ ಯಂತ್ರಕ್ಕೆ ಜೋಡಿಸುತ್ತಾರೆ. ಇದು ಸಾಮಾನ್ಯವಾಗಿ ಬೇಗ ಮುಗಿಯುತ್ತದೆ ಮತ್ತು ನೋವಾಗುವುದಿಲ್ಲ.',
  },
  bone_density: {
    en: 'A DEXA scan uses low-dose X-rays to measure how dense the bones are. It is quick and painless, and the dose is much lower than a standard X-ray. It is mainly used to check for osteoporosis, which makes bones easier to break.',
    hi: 'DEXA स्कैन कम मात्रा वाले एक्स-रे से हड्डियों का घनत्व नापता है। यह जल्दी हो जाता है, दर्द नहीं होता, और इसमें किरणें सामान्य एक्स-रे से बहुत कम होती हैं। इसका मुख्य काम ऑस्टियोपोरोसिस देखना है, जिसमें हड्डियाँ आसानी से टूट सकती हैं।',
    kn: 'DEXA ಸ್ಕ್ಯಾನ್ ಕಡಿಮೆ ಪ್ರಮಾಣದ ಎಕ್ಸ್‌ರೇ ಬಳಸಿ ಮೂಳೆಗಳ ಸಾಂದ್ರತೆಯನ್ನು ಅಳೆಯುತ್ತದೆ. ಇದು ಬೇಗ ಮುಗಿಯುತ್ತದೆ, ನೋವಾಗುವುದಿಲ್ಲ, ಮತ್ತು ಕಿರಣಗಳು ಸಾಮಾನ್ಯ ಎಕ್ಸ್‌ರೇಗಿಂತ ತುಂಬಾ ಕಡಿಮೆ. ಮೂಳೆಗಳು ಸುಲಭವಾಗಿ ಮುರಿಯುವ ಆಸ್ಟಿಯೋಪೊರೋಸಿಸ್ ಇದೆಯೇ ಎಂದು ನೋಡಲು ಇದನ್ನು ಮುಖ್ಯವಾಗಿ ಬಳಸುತ್ತಾರೆ.',
  },
  blood_sugar: {
    en: 'A blood sugar test measures the glucose in your blood at the time of the test. It is used to check for diabetes and to follow it. A fasting test and a random test are done differently, so ask the clinic which one you have.',
    hi: 'शुगर की जाँच बताती है कि जाँच के समय खून में कितना ग्लूकोज़ है। इससे मधुमेह का पता लगाया जाता है और उस पर नज़र रखी जाती है। खाली पेट वाली और किसी भी समय वाली जाँच अलग होती हैं, इसलिए क्लिनिक से पूछें कि आपकी कौन सी है।',
    kn: 'ಶುಗರ್ ಪರೀಕ್ಷೆಯು ಆ ಸಮಯದಲ್ಲಿ ರಕ್ತದಲ್ಲಿರುವ ಗ್ಲೂಕೋಸ್ ಅನ್ನು ಅಳೆಯುತ್ತದೆ. ಮಧುಮೇಹವನ್ನು ಪತ್ತೆಮಾಡಲು ಮತ್ತು ಗಮನಿಸಲು ಇದನ್ನು ಬಳಸುತ್ತಾರೆ. ಖಾಲಿ ಹೊಟ್ಟೆಯ ಪರೀಕ್ಷೆ ಮತ್ತು ಯಾವುದೇ ಸಮಯದ ಪರೀಕ್ಷೆ ಬೇರೆ ಬೇರೆ, ಆದ್ದರಿಂದ ನಿಮ್ಮದು ಯಾವುದು ಎಂದು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
  },
  eye_check: {
    en: 'Diabetic eye screening looks for changes that diabetes can cause at the back of the eye. These can harm sight if they are not treated. You read letters on a chart, and then photos of the back of your eyes are taken.',
    hi: 'मधुमेह वालों की आँखों की जाँच में आँख के पीछे के वे बदलाव देखे जाते हैं जो मधुमेह से हो सकते हैं। इलाज न हो तो इनसे नज़र को नुकसान हो सकता है। आप चार्ट पर अक्षर पढ़ते हैं और फिर आँखों के पिछले हिस्से की फ़ोटो ली जाती है।',
    kn: 'ಮಧುಮೇಹ ಇರುವವರ ಕಣ್ಣಿನ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಕಣ್ಣಿನ ಹಿಂಭಾಗದಲ್ಲಿ ಮಧುಮೇಹದಿಂದ ಆಗಬಹುದಾದ ಬದಲಾವಣೆಗಳನ್ನು ನೋಡುತ್ತಾರೆ. ಚಿಕಿತ್ಸೆ ಇಲ್ಲದಿದ್ದರೆ ಇವು ದೃಷ್ಟಿಗೆ ಹಾನಿ ಮಾಡಬಹುದು. ನೀವು ಚಾರ್ಟ್‌ನಲ್ಲಿ ಅಕ್ಷರ ಓದುತ್ತೀರಿ, ನಂತರ ಕಣ್ಣಿನ ಹಿಂಭಾಗದ ಫೋಟೋ ತೆಗೆಯುತ್ತಾರೆ.',
  },
  foot_check: {
    en: 'A diabetic foot check looks at the skin of the feet, the blood flow and the feeling in them. You take off your shoes and socks, and the clinician looks at your whole foot, also between the toes.',
    hi: 'मधुमेह वालों के पैरों की जाँच में पैरों की त्वचा, खून का बहाव और छूने का एहसास देखा जाता है। आप जूते और मोज़े उतारते हैं, और पूरा पैर देखा जाता है, उँगलियों के बीच भी।',
    kn: 'ಮಧುಮೇಹ ಇರುವವರ ಪಾದಗಳ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಪಾದದ ಚರ್ಮ, ರಕ್ತದ ಹರಿವು ಮತ್ತು ಸ್ಪರ್ಶ ತಿಳಿಯುತ್ತದೆಯೇ ಎಂದು ನೋಡುತ್ತಾರೆ. ಚಪ್ಪಲಿ ಮತ್ತು ಕಾಲುಚೀಲ ತೆಗೆಯಬೇಕು. ಬೆರಳುಗಳ ನಡುವೆ ಸೇರಿ ಪೂರ್ತಿ ಪಾದವನ್ನು ನೋಡುತ್ತಾರೆ.',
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
  cholesterol: { name: 'NHS – Cholesterol levels', url: 'https://www.nhs.uk/conditions/high-cholesterol/cholesterol-levels/' },
  kidney_test: { name: 'MedlinePlus – Creatinine test', url: 'https://medlineplus.gov/lab-tests/creatinine-test/' },
  cbc: { name: 'MedlinePlus – CBC blood test', url: 'https://medlineplus.gov/ency/article/003642.htm' },
  thyroid_test: { name: 'MedlinePlus – TSH test', url: 'https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/' },
  urine_acr: { name: 'MedlinePlus – Microalbumin creatinine ratio', url: 'https://medlineplus.gov/lab-tests/microalbumin-creatinine-ratio/' },
  ecg: { name: 'NHS – Electrocardiogram (ECG)', url: 'https://www.nhs.uk/tests-and-treatments/electrocardiogram/' },
  bone_density: { name: 'NHS – Bone density scan (DEXA scan)', url: 'https://www.nhs.uk/tests-and-treatments/dexa-scan/' },
  blood_sugar: { name: 'MedlinePlus – Blood glucose test', url: 'https://medlineplus.gov/lab-tests/blood-glucose-test/' },
  eye_check: { name: 'NHS – Diabetic eye screening', url: 'https://www.nhs.uk/tests-and-treatments/diabetic-eye-screening/' },
  foot_check: { name: 'Diabetes UK – Annual foot check', url: 'https://www.diabetes.org.uk/about-diabetes/looking-after-diabetes/complications/feet/what-can-i-expect-at-my-annual-foot-check' },
} as const satisfies Record<AskKnowledgeTopic, { name: string; url: string }>;

export function healthReferences(topics: readonly AskKnowledgeTopic[]) {
  // The cold passage also describes coughs, so it cites both pages. A set avoids repeats.
  return [...new Set(topics.flatMap<{ name: string; url: string }>((topic) => topic === 'cold_cough' ? [HEALTH_SOURCES.cold_cough, HEALTH_SOURCES.cough] : [HEALTH_SOURCES[topic]]))];
}

/** A patient who has one of these on their plan hears about their own task, not the general card. */
export const TOPIC_TASKS: Partial<Record<AskKnowledgeTopic, TemplateKey>> = {
  cholesterol: 'lipid_test', kidney_test: 'kidney_test', cbc: 'cbc_test', thyroid_test: 'thyroid_test', urine_acr: 'urine_acr_test',
  ecg: 'ecg_test', bone_density: 'bone_density_test', blood_sugar: 'fasting_sugar_test', eye_check: 'eye_check', foot_check: 'foot_check',
};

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
  cholesterol: ['cholesterol','cholesterol test','cholesterol blood test','lipid test','lipid profile','कोलेस्ट्रॉल','कोलेस्ट्रॉल की जाँच','कोलेस्ट्रॉल की जांच','कोलेस्ट्रॉल टेस्ट','ಕೊಲೆಸ್ಟ್ರಾಲ್','ಕೊಲೆಸ್ಟ್ರಾಲ್ ಪರೀಕ್ಷೆ'],
  kidney_test: ['kidney test','kidney blood test','kidney function test','creatinine','creatinine test','egfr','किडनी टेस्ट','किडनी की जाँच','किडनी की जांच','किडनी की खून की जाँच','क्रिएटिनिन','ಕಿಡ್ನಿ ಪರೀಕ್ಷೆ','ಕಿಡ್ನಿ ರಕ್ತ ಪರೀಕ್ಷೆ','ಕ್ರಿಯಾಟಿನಿನ್'],
  cbc: ['cbc','cbc test','cbc blood test','complete blood count','full blood count','full blood count test','खून की पूरी जाँच','खून की पूरी जांच','सीबीसी','सीबीसी टेस्ट','ಸಂಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ','ಸಿಬಿಸಿ'],
  thyroid_test: ['thyroid','the thyroid','thyroid test','thyroid blood test','tsh','tsh test','थायरॉइड','थायराइड','थायरॉइड की जाँच','थायरॉइड की जांच','थायराइड टेस्ट','ಥೈರಾಯ್ಡ್','ಥೈರಾಯ್ಡ್ ಪರೀಕ್ಷೆ'],
  urine_acr: ['urine test','acr','acr test','urine acr','urine acr test','urine protein test','urine albumin test','पेशाब की जाँच','पेशाब की जांच','पेशाब में प्रोटीन की जाँच','peshab ki jaanch','peshab ki janch','ಮೂತ್ರ ಪರೀಕ್ಷೆ','ಮೂತ್ರದ ಪರೀಕ್ಷೆ'],
  ecg: ['ecg','an ecg','ecg test','ekg','electrocardiogram','heart tracing','ईसीजी','ईसीजी टेस्ट','ईसीजी जाँच','ಇಸಿಜಿ','ಇಸಿಜಿ ಪರೀಕ್ಷೆ'],
  bone_density: ['dexa','dexa scan','a dexa scan','bone scan','a bone scan','bone density','bone density test','bone density scan','bone strength scan','हड्डी की जाँच','हड्डी की जांच','हड्डी की मज़बूती की जाँच','डेक्सा स्कैन','ಮೂಳೆ ಸ್ಕ್ಯಾನ್','ಮೂಳೆ ಪರೀಕ್ಷೆ','ಮೂಳೆ ಬಲದ ಸ್ಕ್ಯಾನ್'],
  blood_sugar: ['blood sugar test','sugar test','a sugar test','glucose test','blood glucose test','fasting sugar test','शुगर टेस्ट','शुगर की जाँच','शुगर की जांच','खून में शुगर की जाँच','sugar ki jaanch','sugar ki janch','ಶುಗರ್ ಪರೀಕ್ಷೆ','ರಕ್ತದ ಶುಗರ್ ಪರೀಕ್ಷೆ','ಸಕ್ಕರೆ ಪರೀಕ್ಷೆ'],
  eye_check: ['eye screening','diabetic eye screening','diabetic eye test','diabetic eye check','मधुमेह में आँखों की जाँच','ಮಧುಮೇಹದ ಕಣ್ಣಿನ ಪರೀಕ್ಷೆ'],
  foot_check: ['foot check','a foot check','diabetic foot check','foot screening','मधुमेह में पैरों की जाँच','ಮಧುಮೇಹದ ಪಾದಗಳ ಪರೀಕ್ಷೆ'],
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
  cholesterol: { en: 'What does a cholesterol test show?', hi: 'कोलेस्ट्रॉल की जाँच क्या बताती है?', kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಪರೀಕ್ಷೆ ಏನು ತೋರಿಸುತ್ತದೆ?' },
  kidney_test: { en: 'What can change a creatinine result?', hi: 'क्रिएटिनिन का नतीजा किन बातों से बदल सकता है?', kn: 'ಕ್ರಿಯಾಟಿನಿನ್ ಫಲಿತಾಂಶ ಯಾವುದರಿಂದ ಬದಲಾಗಬಹುದು?' },
  cbc: { en: 'How is a CBC done?', hi: 'CBC जाँच कैसे होती है?', kn: 'CBC ಪರೀಕ್ಷೆ ಹೇಗೆ ಮಾಡುತ್ತಾರೆ?' },
  thyroid_test: { en: 'What happens after a TSH test?', hi: 'TSH जाँच के बाद क्या होता है?', kn: 'TSH ಪರೀಕ್ಷೆಯ ನಂತರ ಏನಾಗುತ್ತದೆ?' },
  urine_acr: { en: 'How is the urine sample collected?', hi: 'पेशाब का नमूना कैसे लिया जाता है?', kn: 'ಮೂತ್ರದ ಮಾದರಿ ಹೇಗೆ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ?' },
  ecg: { en: 'What happens during an ECG?', hi: 'ECG के दौरान क्या होता है?', kn: 'ECG ಸಮಯದಲ್ಲಿ ಏನಾಗುತ್ತದೆ?' },
  bone_density: { en: 'What happens during a DEXA scan?', hi: 'DEXA स्कैन के दौरान क्या होता है?', kn: 'DEXA ಸ್ಕ್ಯಾನ್ ಸಮಯದಲ್ಲಿ ಏನಾಗುತ್ತದೆ?' },
  blood_sugar: { en: 'What is the difference between fasting and random sugar tests?', hi: 'खाली पेट और किसी भी समय की शुगर जाँच में क्या अंतर है?', kn: 'ಖಾಲಿ ಹೊಟ್ಟೆ ಮತ್ತು ಯಾವುದೇ ಸಮಯದ ಶುಗರ್ ಪರೀಕ್ಷೆಗೆ ಏನು ವ್ಯತ್ಯಾಸ?' },
  eye_check: { en: 'Can I drive after diabetic eye screening?', hi: 'क्या आँखों की जाँच के बाद गाड़ी चला सकते हैं?', kn: 'ಕಣ್ಣಿನ ಪರೀಕ್ಷೆಯ ನಂತರ ವಾಹನ ಓಡಿಸಬಹುದೇ?' },
  foot_check: { en: 'What does the clinician test at a foot check?', hi: 'पैरों की जाँच में क्या-क्या देखा जाता है?', kn: 'ಪಾದಗಳ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಏನೇನು ನೋಡುತ್ತಾರೆ?' },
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
  const topic = TOPIC_INDEX.get(term.trim()) ?? TOPIC_INDEX.get(term.trim().replace(/^(?:a|an|the) /u, ''));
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
  cholesterol: {
    en: 'Non-HDL is the total minus HDL. You may be given only the total, so you can ask your doctor or nurse for the separate HDL and non-HDL results. Follow your clinic’s instructions about eating before the test.',
    hi: 'कुल मात्रा में से HDL घटाने पर नॉन-HDL मिलता है। कभी-कभी सिर्फ़ कुल मात्रा बताई जाती है, इसलिए आप डॉक्टर या नर्स से HDL और नॉन-HDL अलग से पूछ सकते हैं। जाँच से पहले खाने के बारे में क्लिनिक के निर्देश मानें।',
    kn: 'ಒಟ್ಟು ಪ್ರಮಾಣದಿಂದ HDL ಕಳೆದರೆ ನಾನ್-HDL ಸಿಗುತ್ತದೆ. ಕೆಲವೊಮ್ಮೆ ಒಟ್ಟು ಪ್ರಮಾಣವನ್ನು ಮಾತ್ರ ಹೇಳುತ್ತಾರೆ, ಆದ್ದರಿಂದ HDL ಮತ್ತು ನಾನ್-HDL ಫಲಿತಾಂಶಗಳನ್ನು ವೈದ್ಯರು ಅಥವಾ ನರ್ಸ್ ಬಳಿ ಕೇಳಬಹುದು. ಪರೀಕ್ಷೆಗೆ ಮುಂಚೆ ಊಟದ ಬಗ್ಗೆ ಕ್ಲಿನಿಕ್ ಸೂಚನೆ ಪಾಲಿಸಿ.',
  },
  kidney_test: {
    en: 'Muscle mass, food, age and activity can all change creatinine, so one number does not tell the whole story. The sample is usually taken from a vein in the arm. Ask your clinic how to prepare.',
    hi: 'मांसपेशियाँ, खाना, उम्र और शारीरिक मेहनत, इन सबसे क्रिएटिनिन बदल सकता है, इसलिए एक अंक से पूरी बात पता नहीं चलती। नमूना आम तौर पर बाँह की नस से लिया जाता है। तैयारी के बारे में क्लिनिक से पूछें।',
    kn: 'ಸ್ನಾಯುಗಳು, ಆಹಾರ, ವಯಸ್ಸು ಮತ್ತು ದೈಹಿಕ ಚಟುವಟಿಕೆಯಿಂದ ಕ್ರಿಯಾಟಿನಿನ್ ಬದಲಾಗಬಹುದು, ಆದ್ದರಿಂದ ಒಂದು ಸಂಖ್ಯೆ ಪೂರ್ಣ ವಿಷಯ ಹೇಳುವುದಿಲ್ಲ. ಸಾಮಾನ್ಯವಾಗಿ ತೋಳಿನ ರಕ್ತನಾಳದಿಂದ ಮಾದರಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ. ತಯಾರಿ ಬಗ್ಗೆ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
  },
  cbc: {
    en: 'A blood sample is taken with a needle, which can sting or leave a small bruise. This test usually needs no special preparation. Doctors use it to look into symptoms, to follow some long-term conditions, and during some treatments.',
    hi: 'सुई से खून का नमूना लिया जाता है। थोड़ी चुभन या छोटा नीला निशान हो सकता है। इस जाँच के लिए आम तौर पर कोई ख़ास तैयारी नहीं चाहिए। डॉक्टर इसे लक्षण समझने, लंबे समय की कुछ बीमारियों पर नज़र रखने और कुछ इलाज के दौरान कराते हैं।',
    kn: 'ಸೂಜಿಯಿಂದ ರಕ್ತದ ಮಾದರಿ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ. ಸ್ವಲ್ಪ ಚುಚ್ಚಿದಂತೆ ಅನಿಸಬಹುದು ಅಥವಾ ಚಿಕ್ಕ ಕಲೆ ಆಗಬಹುದು. ಈ ಪರೀಕ್ಷೆಗೆ ಸಾಮಾನ್ಯವಾಗಿ ವಿಶೇಷ ತಯಾರಿ ಬೇಕಿಲ್ಲ. ಲಕ್ಷಣಗಳನ್ನು ತಿಳಿಯಲು, ಕೆಲವು ದೀರ್ಘಕಾಲದ ಕಾಯಿಲೆಗಳನ್ನು ಗಮನಿಸಲು ಮತ್ತು ಕೆಲವು ಚಿಕಿತ್ಸೆಗಳ ಸಮಯದಲ್ಲಿ ವೈದ್ಯರು ಇದನ್ನು ಮಾಡಿಸುತ್ತಾರೆ.',
  },
  thyroid_test: {
    en: 'TSH can show that the thyroid may be making too much or too little hormone, but not why. If the result is outside the range, the doctor may ask for other tests such as T4 or T3. Do not stop any medicine before the test unless your doctor tells you to.',
    hi: 'TSH से पता चल सकता है कि थायरॉइड ज़्यादा या कम हार्मोन बना रहा है, पर इसका कारण नहीं। नतीजा सीमा से बाहर हो तो डॉक्टर T4 या T3 जैसी दूसरी जाँच करा सकते हैं। डॉक्टर के कहे बिना जाँच से पहले कोई दवा बंद न करें।',
    kn: 'ಥೈರಾಯ್ಡ್ ಹೆಚ್ಚು ಅಥವಾ ಕಡಿಮೆ ಹಾರ್ಮೋನ್ ಮಾಡುತ್ತಿರಬಹುದು ಎಂದು TSH ತೋರಿಸಬಹುದು, ಆದರೆ ಕಾರಣ ತಿಳಿಸುವುದಿಲ್ಲ. ಫಲಿತಾಂಶ ಮಿತಿಯ ಹೊರಗಿದ್ದರೆ ವೈದ್ಯರು T4 ಅಥವಾ T3 ಮುಂತಾದ ಬೇರೆ ಪರೀಕ್ಷೆ ಹೇಳಬಹುದು. ವೈದ್ಯರು ಹೇಳದೆ ಪರೀಕ್ಷೆಗೆ ಮುಂಚೆ ಯಾವ ಔಷಧವನ್ನೂ ನಿಲ್ಲಿಸಬೇಡಿ.',
  },
  urine_acr: {
    en: 'The clinic may ask for one sample at any time, an early morning sample from home, or all the urine from one day. Hard exercise the day before can change the result. Ask the clinic which sample they need.',
    hi: 'क्लिनिक किसी भी समय का एक नमूना, घर से सुबह का नमूना या पूरे एक दिन का पेशाब माँग सकता है। एक दिन पहले भारी कसरत से नतीजा बदल सकता है। क्लिनिक से पूछें कि कौन सा नमूना चाहिए।',
    kn: 'ಕ್ಲಿನಿಕ್ ಯಾವುದೇ ಸಮಯದ ಒಂದು ಮಾದರಿ, ಮನೆಯಿಂದ ಬೆಳಗಿನ ಮಾದರಿ ಅಥವಾ ಒಂದು ದಿನದ ಪೂರ್ತಿ ಮೂತ್ರ ಕೇಳಬಹುದು. ಹಿಂದಿನ ದಿನ ಕಠಿಣ ವ್ಯಾಯಾಮ ಮಾಡಿದರೆ ಫಲಿತಾಂಶ ಬದಲಾಗಬಹುದು. ಯಾವ ಮಾದರಿ ಬೇಕು ಎಂದು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
  },
  ecg: {
    en: 'For a resting ECG you lie still for a few minutes while the signals are recorded. Taking the patches off can feel like pulling off a plaster. Some people are asked to wear a small recorder for a day or more, or to have an ECG while walking.',
    hi: 'आराम वाले ECG में आप कुछ मिनट बिना हिले लेटते हैं और संकेत दर्ज होते हैं। पैच हटाते समय पट्टी खींचने जैसा लग सकता है। कुछ लोगों को एक दिन या ज़्यादा समय तक छोटी मशीन पहननी होती है, या चलते हुए ECG कराना होता है।',
    kn: 'ವಿಶ್ರಾಂತಿ ECG ಗೆ ಕೆಲವು ನಿಮಿಷ ಅಲುಗಾಡದೆ ಮಲಗಬೇಕು. ಪಟ್ಟಿ ತೆಗೆಯುವಾಗ ಬ್ಯಾಂಡೇಜ್ ಎಳೆದಂತೆ ಅನಿಸಬಹುದು. ಕೆಲವರಿಗೆ ಒಂದು ದಿನ ಅಥವಾ ಹೆಚ್ಚು ಕಾಲ ಚಿಕ್ಕ ಯಂತ್ರ ಧರಿಸಲು, ಅಥವಾ ನಡೆಯುತ್ತಾ ECG ಮಾಡಿಸಲು ಹೇಳುತ್ತಾರೆ.',
  },
  bone_density: {
    en: 'You lie on your back on a flat table and keep still while a scanning arm passes over you. It usually takes 10 to 20 minutes. You may need to take off clothes with metal zips, hooks or buckles, and you can go home afterwards.',
    hi: 'आप एक सपाट मेज़ पर पीठ के बल लेटते हैं और बिना हिले रहते हैं, और मशीन का हिस्सा ऊपर से गुज़रता है। इसमें आम तौर पर 10 से 20 मिनट लगते हैं। धातु की चेन, हुक या बकल वाले कपड़े उतारने पड़ सकते हैं। इसके बाद आप घर जा सकते हैं।',
    kn: 'ಸಮತಟ್ಟಾದ ಮೇಜಿನ ಮೇಲೆ ಬೆನ್ನ ಮೇಲೆ ಅಲುಗಾಡದೆ ಮಲಗಬೇಕು. ಯಂತ್ರದ ಭಾಗ ನಿಮ್ಮ ಮೇಲೆ ಚಲಿಸುತ್ತದೆ. ಸಾಮಾನ್ಯವಾಗಿ 10 ರಿಂದ 20 ನಿಮಿಷ ಬೇಕು. ಲೋಹದ ಜಿಪ್, ಹುಕ್ ಅಥವಾ ಬಕಲ್ ಇರುವ ಬಟ್ಟೆ ತೆಗೆಯಬೇಕಾಗಬಹುದು. ನಂತರ ಮನೆಗೆ ಹೋಗಬಹುದು.',
  },
  blood_sugar: {
    en: 'A fasting test is taken after at least 8 hours without food or drink, except water. A random test can be taken at any time, even after eating. Only fast if your clinic tells you to, and ask them first if you take medicine for diabetes.',
    hi: 'खाली पेट वाली जाँच कम से कम 8 घंटे बिना कुछ खाए-पिए होती है, सिर्फ़ पानी पी सकते हैं। दूसरी जाँच किसी भी समय हो सकती है, खाने के बाद भी। क्लिनिक कहे तभी खाली पेट रहें, और मधुमेह की दवा लेते हों तो पहले उनसे पूछें।',
    kn: 'ಖಾಲಿ ಹೊಟ್ಟೆಯ ಪರೀಕ್ಷೆಗೆ ಕನಿಷ್ಠ 8 ಗಂಟೆ ಏನೂ ತಿನ್ನಬಾರದು, ಕುಡಿಯಬಾರದು, ನೀರು ಮಾತ್ರ ಸರಿ. ಇನ್ನೊಂದು ಪರೀಕ್ಷೆಯನ್ನು ಊಟದ ನಂತರವೂ ಮಾಡಬಹುದು. ಕ್ಲಿನಿಕ್ ಹೇಳಿದರೆ ಮಾತ್ರ ಉಪವಾಸ ಮಾಡಿ, ಮಧುಮೇಹದ ಔಷಧ ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದ್ದರೆ ಮೊದಲು ಅವರನ್ನು ಕೇಳಿ.',
  },
  eye_check: {
    en: 'Eye drops are used to widen the pupils, and they may sting briefly. Sight can stay blurry for a few hours, so do not drive afterwards. Ask someone to take you home, and bring your glasses and sunglasses.',
    hi: 'पुतली फैलाने के लिए आँख में बूँदें डाली जाती हैं, जो थोड़ी देर चुभ सकती हैं। कुछ घंटे धुंधला दिख सकता है, इसलिए बाद में गाड़ी न चलाएँ। घर ले जाने के लिए किसी को साथ रखें, और अपना चश्मा व धूप का चश्मा लाएँ।',
    kn: 'ಕಣ್ಣಿನ ಪಾಪೆ ಅಗಲವಾಗಲು ಹನಿ ಹಾಕುತ್ತಾರೆ, ಸ್ವಲ್ಪ ಹೊತ್ತು ಉರಿಯಬಹುದು. ಕೆಲವು ಗಂಟೆ ಮಂಜಾಗಿ ಕಾಣಬಹುದು, ಆದ್ದರಿಂದ ನಂತರ ವಾಹನ ಓಡಿಸಬೇಡಿ. ಮನೆಗೆ ಕರೆದೊಯ್ಯಲು ಯಾರನ್ನಾದರೂ ಕೇಳಿ, ನಿಮ್ಮ ಕನ್ನಡಕ ಮತ್ತು ತಂಪು ಕನ್ನಡಕ ತನ್ನಿ.',
  },
  foot_check: {
    en: 'They feel the pulses in your feet and use a tuning fork and a thin thread to test feeling. They also ask about cuts, blisters, past foot problems and pain when walking. Then they tell you whether your risk of a foot problem is low, moderate or high.',
    hi: 'वे पैरों की नब्ज़ देखते हैं और एक खास काँटे तथा पतले धागे से छूने का एहसास जाँचते हैं। वे कट, छाले, पुरानी परेशानी और चलने पर दर्द के बारे में भी पूछते हैं। फिर बताते हैं कि पैरों की परेशानी का खतरा कम, मध्यम या ज़्यादा है।',
    kn: 'ಪಾದದ ನಾಡಿ ನೋಡುತ್ತಾರೆ, ಮತ್ತು ವಿಶೇಷ ಉಪಕರಣ ಹಾಗೂ ತೆಳುವಾದ ದಾರದಿಂದ ಸ್ಪರ್ಶವನ್ನು ಪರೀಕ್ಷಿಸುತ್ತಾರೆ. ಗಾಯ, ಗುಳ್ಳೆ, ಹಿಂದಿನ ತೊಂದರೆ ಮತ್ತು ನಡೆಯುವಾಗ ನೋವಿನ ಬಗ್ಗೆ ಕೇಳುತ್ತಾರೆ. ನಂತರ ಪಾದದ ತೊಂದರೆಯ ಅಪಾಯ ಕಡಿಮೆ, ಮಧ್ಯಮ ಅಥವಾ ಹೆಚ್ಚು ಎಂದು ಹೇಳುತ್ತಾರೆ.',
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

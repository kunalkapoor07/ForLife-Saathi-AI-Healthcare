import type { AskResult, HelpReason, Intent, Lang, Localized, PatientReport, PatientTask, SuggestedAction } from '../../shared/types.ts';
import { ABOUT_SAATHI, findTask, MISSED, THANKS } from './intent.ts';
import { normalise } from './normalise.ts';

/**
 * Builds the answers about a patient's care, from the doctor-approved plan and
 * the fixed sentences below. No model writes any of these. The only words from
 * a model are answers to general questions, in llm/generalAnswer.ts.
 *
 * Hindi and Kannada need a review by a native-speaking clinician.
 */
type Phrase = (vars: Record<string, string>) => Localized;

const P = {
  redFlag: ({ phone }) => ({
    en: `This may need help right now. Please call 112 now. If it does not connect, call 108. Go to the nearest hospital, and do not go alone. I am also telling the clinic. Their number is ${phone}.`,
    hi: `इसमें अभी मदद की ज़रूरत हो सकती है। कृपया अभी 112 पर फ़ोन करें। न लगे तो 108 पर करें। सबसे पास के अस्पताल जाएँ, और अकेले न जाएँ। मैं क्लिनिक को भी बता रहा हूँ। उनका नंबर ${phone} है।`,
    kn: `ಇದಕ್ಕೆ ಈಗಲೇ ಸಹಾಯ ಬೇಕಾಗಬಹುದು. ದಯವಿಟ್ಟು ಈಗಲೇ 112 ಗೆ ಫೋನ್ ಮಾಡಿ. ಸಿಗದಿದ್ದರೆ 108 ಗೆ ಮಾಡಿ. ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಹೋಗಿ, ಒಬ್ಬರೇ ಹೋಗಬೇಡಿ. ಕ್ಲಿನಿಕ್‌ಗೂ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ. ಅವರ ನಂಬರ್ ${phone}.`,
  }),
  selfHarm: ({ phone }) => ({
    en: `You are not alone. Please call 14416 now. It is Tele MANAS, free, day and night. Or call 112. Please stay with someone. I am asking the clinic to call you back. Their number is ${phone}.`,
    hi: `आप अकेले नहीं हैं। कृपया अभी 14416 पर फ़ोन करें। यह टेली मानस है, मुफ़्त, दिन और रात। या 112 पर फ़ोन करें। किसी के साथ रहें। मैं क्लिनिक से कह रहा हूँ कि आपको फ़ोन करें। उनका नंबर ${phone} है।`,
    kn: `ನೀವು ಒಬ್ಬರೇ ಅಲ್ಲ. ದಯವಿಟ್ಟು ಈಗಲೇ 14416 ಗೆ ಫೋನ್ ಮಾಡಿ. ಇದು ಟೆಲಿ ಮಾನಸ್, ಉಚಿತ, ಹಗಲು ರಾತ್ರಿ. ಅಥವಾ 112 ಗೆ ಫೋನ್ ಮಾಡಿ. ಯಾರ ಜೊತೆಗಾದರೂ ಇರಿ. ನಿಮಗೆ ಫೋನ್ ಮಾಡಲು ಕ್ಲಿನಿಕ್‌ಗೆ ಹೇಳುತ್ತಿದ್ದೇನೆ. ಅವರ ನಂಬರ್ ${phone}.`,
  }),
  /** A very high blood pressure with no other sign. The buttons that follow ask about the signs. */
  highPressure: ({ phone }) => ({
    en: `This blood pressure is very high. If you feel unwell in any way, call 112 now. If you feel well, sit quietly for five minutes and measure again. If it is still this high, get medical help today. I am also telling the clinic. Their number is ${phone}.`,
    hi: `यह बीपी बहुत ज़्यादा है। अगर तबीयत ज़रा भी ठीक न लगे, तो अभी 112 पर फ़ोन करें। अगर ठीक लग रहा है, तो पाँच मिनट शांति से बैठें और फिर से नापें। फिर भी इतना ही ज़्यादा हो, तो आज ही डॉक्टर को दिखाएँ। मैं क्लिनिक को भी बता रहा हूँ। उनका नंबर ${phone} है।`,
    kn: `ಈ ಬಿಪಿ ತುಂಬಾ ಜಾಸ್ತಿ ಇದೆ. ಸ್ವಲ್ಪವಾದರೂ ಹುಷಾರಿಲ್ಲ ಎನಿಸಿದರೆ ಈಗಲೇ 112 ಗೆ ಫೋನ್ ಮಾಡಿ. ಚೆನ್ನಾಗಿದ್ದರೆ, ಐದು ನಿಮಿಷ ಶಾಂತವಾಗಿ ಕುಳಿತು ಮತ್ತೆ ಅಳೆಯಿರಿ. ಆಗಲೂ ಇಷ್ಟೇ ಜಾಸ್ತಿ ಇದ್ದರೆ ಇಂದೇ ವೈದ್ಯರನ್ನು ಕಾಣಿ. ಕ್ಲಿನಿಕ್‌ಗೂ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ. ಅವರ ನಂಬರ್ ${phone}.`,
  }),
  /** Added whenever we did not understand, or only a doctor can answer. */
  ifSevere: () => ({
    en: 'If this feels sudden or severe, call 112 now.',
    hi: 'अगर यह अचानक हुआ है या बहुत ज़्यादा है, तो अभी 112 पर फ़ोन करें।',
    kn: 'ಇದು ಇದ್ದಕ್ಕಿದ್ದಂತೆ ಆಗಿದ್ದರೆ ಅಥವಾ ತುಂಬಾ ಜಾಸ್ತಿ ಇದ್ದರೆ, ಈಗಲೇ 112 ಗೆ ಫೋನ್ ಮಾಡಿ.',
  }),
  medicine: ({ phone }) => ({
    en: `I cannot answer questions about medicines. Please follow your prescription and do not change anything on your own. I have sent your question to the clinic. You can also call ${phone}.`,
    hi: `दवाओं के सवाल का जवाब मैं नहीं दे सकता। अपनी पर्ची के हिसाब से चलें और अपने आप कुछ न बदलें। आपका सवाल क्लिनिक को भेज दिया है। आप ${phone} पर फ़ोन भी कर सकते हैं।`,
    kn: `ಔಷಧಿಯ ಪ್ರಶ್ನೆಗೆ ನಾನು ಉತ್ತರಿಸಲು ಆಗುವುದಿಲ್ಲ. ನಿಮ್ಮ ಚೀಟಿಯಂತೆ ನಡೆಯಿರಿ, ನೀವಾಗಿಯೇ ಏನನ್ನೂ ಬದಲಾಯಿಸಬೇಡಿ. ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ${phone} ಗೆ ಫೋನ್ ಕೂಡ ಮಾಡಬಹುದು.`,
  }),
  symptom: ({ phone }) => ({
    en: `Only your doctor can answer this. I have sent your question to the clinic. You can also call ${phone}.`,
    hi: `इसका जवाब सिर्फ़ डॉक्टर दे सकते हैं। आपका सवाल क्लिनिक को भेज दिया है। आप ${phone} पर फ़ोन भी कर सकते हैं।`,
    kn: `ಇದಕ್ಕೆ ಡಾಕ್ಟರ್ ಮಾತ್ರ ಉತ್ತರಿಸಬಲ್ಲರು. ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ${phone} ಗೆ ಫೋನ್ ಕೂಡ ಮಾಡಬಹುದು.`,
  }),
  feelFine: ({ phone }) => ({
    en: `Good to hear you feel fine. Whether you still need this is for your doctor to say. I have asked the clinic to call you. You can also call ${phone}.`,
    hi: `अच्छा है कि आप ठीक महसूस कर रहे हैं। यह अब भी ज़रूरी है या नहीं, यह डॉक्टर बताएँगे। मैंने क्लिनिक से कहा है कि आपको फ़ोन करें। आप ${phone} पर फ़ोन भी कर सकते हैं।`,
    kn: `ನೀವು ಚೆನ್ನಾಗಿದ್ದೀರಿ ಎಂದು ಕೇಳಿ ಸಂತೋಷ. ಇದು ಇನ್ನೂ ಬೇಕೇ ಎಂಬುದನ್ನು ಡಾಕ್ಟರ್ ಹೇಳುತ್ತಾರೆ. ನಿಮಗೆ ಫೋನ್ ಮಾಡಲು ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿದ್ದೇನೆ. ${phone} ಗೆ ಫೋನ್ ಕೂಡ ಮಾಡಬಹುದು.`,
  }),
  notSure: ({ phone }) => ({
    en: `I am not able to answer that. I have sent your question to the clinic. You can also call ${phone}.`,
    hi: `इसका जवाब मेरे पास नहीं है। आपका सवाल क्लिनिक को भेज दिया है। आप ${phone} पर फ़ोन भी कर सकते हैं।`,
    kn: `ಇದಕ್ಕೆ ನನ್ನ ಬಳಿ ಉತ್ತರ ಇಲ್ಲ. ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ${phone} ಗೆ ಫೋನ್ ಕೂಡ ಮಾಡಬಹುದು.`,
  }),
  noTasks: () => ({
    en: 'You have nothing left to do right now.',
    hi: 'अभी आपका कोई काम बाकी नहीं है।',
    kn: 'ಸದ್ಯಕ್ಕೆ ನಿಮಗೆ ಯಾವುದೇ ಕೆಲಸ ಬಾಕಿ ಇಲ್ಲ.',
  }),
  tasksOpen: ({ n }) => ({
    en: n === '1' ? 'You have one thing to do.' : `You have ${n} things to do.`,
    hi: `आपके ${n} काम बाकी हैं।`,
    kn: `ನಿಮಗೆ ${n} ಕೆಲಸ ಬಾಕಿ ಇದೆ.`,
  }),
  doctorNote: ({ note }) => ({
    en: `Your doctor wrote: "${note}"`,
    hi: `डॉक्टर ने लिखा है: "${note}"`,
    kn: `ಡಾಕ್ಟರ್ ಬರೆದಿದ್ದಾರೆ: "${note}"`,
  }),
  noPrepare: () => ({
    en: 'There is nothing special written about getting ready. Ask the clinic if you are not sure.',
    hi: 'तैयारी के बारे में कुछ खास नहीं लिखा है। पक्का न हो तो क्लिनिक से पूछ लें।',
    kn: 'ತಯಾರಿ ಬಗ್ಗೆ ವಿಶೇಷವಾಗಿ ಏನೂ ಬರೆದಿಲ್ಲ. ಖಚಿತವಿಲ್ಲದಿದ್ದರೆ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
  }),
  noFood: () => ({
    en: 'Nothing is written here about food or water. Ask the clinic before you skip a meal.',
    hi: 'खाने या पानी के बारे में यहाँ कुछ नहीं लिखा है। खाना छोड़ने से पहले क्लिनिक से पूछ लें।',
    kn: 'ಊಟ ಅಥವಾ ನೀರಿನ ಬಗ್ಗೆ ಇಲ್ಲಿ ಏನೂ ಬರೆದಿಲ್ಲ. ಊಟ ಬಿಡುವ ಮೊದಲು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಕೇಳಿ.',
  }),
  markDone: ({ title }) => ({
    en: `Did you finish this: ${title}? Press the button to tell the clinic. They will check and confirm.`,
    hi: `क्या यह हो गया: ${title}? क्लिनिक को बताने के लिए बटन दबाएँ। वे देखकर पक्का करेंगे।`,
    kn: `ಇದು ಮುಗಿಯಿತೇ: ${title}? ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಲು ಬಟನ್ ಒತ್ತಿ. ಅವರು ನೋಡಿ ಖಚಿತಪಡಿಸುತ್ತಾರೆ.`,
  }),
  elsewhere: ({ title }) => ({
    en: `Did you do this at another place: ${title}? Press the button to tell the clinic. Keep the paper or report. They may ask for it.`,
    hi: `क्या यह दूसरी जगह करा लिया: ${title}? क्लिनिक को बताने के लिए बटन दबाएँ। पर्ची या रिपोर्ट सँभालकर रखें। वे माँग सकते हैं।`,
    kn: `ಇದನ್ನು ಬೇರೆ ಕಡೆ ಮಾಡಿಸಿದಿರಾ: ${title}? ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಲು ಬಟನ್ ಒತ್ತಿ. ಚೀಟಿ ಅಥವಾ ವರದಿಯನ್ನು ಜೋಪಾನವಾಗಿಡಿ. ಅವರು ಕೇಳಬಹುದು.`,
  }),
  chooseTask: () => ({
    en: 'Which one? Please open that task and press the button there.',
    hi: 'कौन सा काम? कृपया वह काम खोलें और वहाँ बटन दबाएँ।',
    kn: 'ಯಾವುದು? ದಯವಿಟ್ಟು ಆ ಕೆಲಸವನ್ನು ತೆರೆದು ಅಲ್ಲಿ ಬಟನ್ ಒತ್ತಿ.',
  }),
  transport: ({ phone }) => ({
    en: `The clinic can help you with travel. Press the button and they will call you. Or call ${phone}.`,
    hi: `आने-जाने में क्लिनिक मदद कर सकता है। बटन दबाएँ, वे आपको फ़ोन करेंगे। या ${phone} पर फ़ोन करें।`,
    kn: `ಓಡಾಟಕ್ಕೆ ಕ್ಲಿನಿಕ್ ಸಹಾಯ ಮಾಡಬಹುದು. ಬಟನ್ ಒತ್ತಿ, ಅವರು ನಿಮಗೆ ಫೋನ್ ಮಾಡುತ್ತಾರೆ. ಅಥವಾ ${phone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  }),
  cost: ({ phone }) => ({
    en: `The clinic will tell you the cost before you decide. Press the button and they will call you. Or call ${phone}.`,
    hi: `खर्च कितना होगा, यह क्लिनिक पहले ही बता देगा। बटन दबाएँ, वे आपको फ़ोन करेंगे। या ${phone} पर फ़ोन करें।`,
    kn: `ಖರ್ಚು ಎಷ್ಟು ಎಂದು ಕ್ಲಿನಿಕ್ ಮೊದಲೇ ತಿಳಿಸುತ್ತದೆ. ಬಟನ್ ಒತ್ತಿ, ಅವರು ನಿಮಗೆ ಫೋನ್ ಮಾಡುತ್ತಾರೆ. ಅಥವಾ ${phone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  }),
  help: ({ phone }) => ({
    en: `The clinic will help you. Press the button and they will call you. Or call ${phone}.`,
    hi: `क्लिनिक आपकी मदद करेगा। बटन दबाएँ, वे आपको फ़ोन करेंगे। या ${phone} पर फ़ोन करें।`,
    kn: `ಕ್ಲಿನಿಕ್ ನಿಮಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ. ಬಟನ್ ಒತ್ತಿ, ಅವರು ನಿಮಗೆ ಫೋನ್ ಮಾಡುತ್ತಾರೆ. ಅಥವಾ ${phone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  }),
  book: ({ phone }) => ({
    en: `The clinic fixes the date and time. Please call ${phone}.`,
    hi: `तारीख और समय क्लिनिक तय करता है। कृपया ${phone} पर फ़ोन करें।`,
    kn: `ದಿನ ಮತ್ತು ಸಮಯವನ್ನು ಕ್ಲಿನಿಕ್ ನಿಗದಿ ಮಾಡುತ್ತದೆ. ದಯವಿಟ್ಟು ${phone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  }),
  callClinic: ({ phone }) => ({
    en: `The clinic's number is ${phone}. Press the button to call.`,
    hi: `क्लिनिक का नंबर ${phone} है। फ़ोन करने के लिए बटन दबाएँ।`,
    kn: `ಕ್ಲಿನಿಕ್ ನಂಬರ್ ${phone}. ಫೋನ್ ಮಾಡಲು ಬಟನ್ ಒತ್ತಿ.`,
  }),
  reportReady: () => ({
    en: 'Your doctor has shared a report with you. You can read it or listen to it on this page.',
    hi: 'डॉक्टर ने आपकी रिपोर्ट भेज दी है। इसी पेज पर पढ़ या सुन सकते हैं।',
    kn: 'ಡಾಕ್ಟರ್ ನಿಮ್ಮ ವರದಿಯನ್ನು ಹಂಚಿಕೊಂಡಿದ್ದಾರೆ. ಇದೇ ಪುಟದಲ್ಲಿ ಓದಬಹುದು ಅಥವಾ ಕೇಳಬಹುದು.',
  }),
  reportWaiting: () => ({
    en: 'The clinic has your report. The doctor will read it first and then share it here.',
    hi: 'आपकी रिपोर्ट क्लिनिक में है। पहले डॉक्टर देखेंगे, फिर यहाँ भेजेंगे।',
    kn: 'ನಿಮ್ಮ ವರದಿ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿದೆ. ಮೊದಲು ಡಾಕ್ಟರ್ ನೋಡುತ್ತಾರೆ, ನಂತರ ಇಲ್ಲಿ ಹಂಚಿಕೊಳ್ಳುತ್ತಾರೆ.',
  }),
  reportNone: ({ phone }) => ({
    en: `No report has been shared here yet. To ask about it, call ${phone}.`,
    hi: `अभी यहाँ कोई रिपोर्ट नहीं आई है। पूछने के लिए ${phone} पर फ़ोन करें।`,
    kn: `ಇನ್ನೂ ಯಾವ ವರದಿಯೂ ಇಲ್ಲಿ ಬಂದಿಲ್ಲ. ಕೇಳಲು ${phone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  }),
  louder: () => ({
    en: 'I will say it again. You can also make the text bigger, or turn up the sound on your phone.',
    hi: 'मैं फिर से बोलता हूँ। आप अक्षर बड़े कर सकते हैं, या फ़ोन की आवाज़ बढ़ा सकते हैं।',
    kn: 'ಮತ್ತೆ ಹೇಳುತ್ತೇನೆ. ಅಕ್ಷರಗಳನ್ನು ದೊಡ್ಡದು ಮಾಡಬಹುದು, ಅಥವಾ ಫೋನಿನ ಶಬ್ದ ಹೆಚ್ಚಿಸಬಹುದು.',
  }),
  greeting: () => ({
    en: 'Namaste. You can ask me what to do, when to do it, or how to get ready.',
    hi: 'नमस्ते। आप मुझसे पूछ सकते हैं कि क्या करना है, कब करना है, या तैयारी कैसे करनी है।',
    kn: 'ನಮಸ್ಕಾರ. ಏನು ಮಾಡಬೇಕು, ಯಾವಾಗ ಮಾಡಬೇಕು, ಹೇಗೆ ತಯಾರಾಗಬೇಕು ಎಂದು ನೀವು ನನ್ನನ್ನು ಕೇಳಬಹುದು.',
  }),
  about: () => ({
    en: 'I am Saathi, a computer helper for your clinic. I am not a doctor. I can tell you what to do, when, and how to get ready. I can tell you your next appointment, and explain common health words. Questions about medicines or a new problem go to your clinic.',
    hi: 'मैं साथी हूँ, आपके क्लिनिक का कंप्यूटर सहायक। मैं डॉक्टर नहीं हूँ। मैं बता सकता हूँ कि क्या करना है, कब करना है और तैयारी कैसे करनी है। मैं आपकी अगली अपॉइंटमेंट बता सकता हूँ और सेहत के आम शब्द समझा सकता हूँ। दवा या नई तकलीफ़ के सवाल क्लिनिक को जाते हैं।',
    kn: 'ನಾನು ಸಾಥಿ, ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನ ಕಂಪ್ಯೂಟರ್ ಸಹಾಯಕ. ನಾನು ಡಾಕ್ಟರ್ ಅಲ್ಲ. ಏನು ಮಾಡಬೇಕು, ಯಾವಾಗ ಮಾಡಬೇಕು, ಹೇಗೆ ತಯಾರಾಗಬೇಕು ಎಂದು ಹೇಳಬಲ್ಲೆ. ನಿಮ್ಮ ಮುಂದಿನ ಭೇಟಿಯನ್ನು ತಿಳಿಸಬಲ್ಲೆ, ಆರೋಗ್ಯದ ಸಾಮಾನ್ಯ ಪದಗಳನ್ನು ವಿವರಿಸಬಲ್ಲೆ. ಔಷಧಿ ಅಥವಾ ಹೊಸ ತೊಂದರೆಯ ಪ್ರಶ್ನೆಗಳು ಕ್ಲಿನಿಕ್‌ಗೆ ಹೋಗುತ್ತವೆ.',
  }),
  welcome: () => ({
    en: 'You are welcome. Ask me any time.',
    hi: 'आपका स्वागत है। जब चाहें पूछें।',
    kn: 'ಸಂತೋಷ. ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ.',
  }),
  noneOverdue: () => ({
    en: 'You have not missed any date.',
    hi: 'आपकी कोई तारीख नहीं छूटी है।',
    kn: 'ನಿಮ್ಮ ಯಾವ ದಿನಾಂಕವೂ ತಪ್ಪಿಲ್ಲ.',
  }),
  alreadyTold: ({ title }) => ({
    en: `You have already told the clinic about this: ${title}. They will check and confirm.`,
    hi: `यह आप क्लिनिक को पहले ही बता चुके हैं: ${title}। वे देखकर पक्का करेंगे।`,
    kn: `ಇದನ್ನು ನೀವು ಈಗಾಗಲೇ ಕ್ಲಿನಿಕ್‌ಗೆ ತಿಳಿಸಿದ್ದೀರಿ: ${title}. ಅವರು ನೋಡಿ ಖಚಿತಪಡಿಸುತ್ತಾರೆ.`,
  }),
} satisfies Record<string, Phrase>;

export interface AnswerContext {
  lang: Lang;
  phone: string;
  tasks: PatientTask[];
  reports: PatientReport[];
  /** The task whose card is open, if any. */
  currentTaskId?: string | undefined;
  /** True when nothing was understood, as opposed to a clear question about something else. */
  abstained: boolean;
  highPressure?: boolean;
}

type Answer = Pick<AskResult, 'answer' | 'answerSource' | 'handoff' | 'urgent' | 'suggestedAction'>;

/** The question is about eating or drinking, or the plan says something about it. */
const FOOD = /(?<![\p{L}\p{M}])(?:eat|eating|food|breakfast|lunch|dinner|meal|drink|water|tea|coffee|fast|fasting|empty stomach|kha+na?|kha+ke|kha+ kar|khali pet|bhookha|pani|paani|chai|nashta|खाना|खाने|खाकर|खा कर|खा सकत|खाली पेट|भूखे|पानी|चाय|नाश्ता|ಊಟ|ತಿನ್ನ|ತಿಂದ|ತಿಂಡಿ|ಖಾಲಿ ಹೊಟ್ಟೆ|ಉಪವಾಸ|ನೀರು|ಕುಡಿ|ಕಾಫಿ|ಟೀ)/u;

const OPEN: readonly string[] = ['approved', 'understood', 'arranged', 'needs_help'];
const HELP: Partial<Record<Intent, HelpReason>> = {
  need_help_transport: 'transport', need_help_cost: 'cost', need_help_general: 'other',
};

export function answerFor(intent: Intent, question: string, context: AnswerContext): Answer {
  const { lang, tasks, reports } = context;
  const say = (phrase: Phrase, vars: Record<string, string> = {}) => phrase({ phone: context.phone, ...vars })[lang];
  const fixed = (text: string, action?: SuggestedAction): Answer => ({
    answer: text, answerSource: { type: 'fixed_template' }, handoff: false, urgent: false, ...(action ? { suggestedAction: action } : {}),
  });
  const handoff = (text: string, action: SuggestedAction = { type: 'call_clinic' }): Answer => ({ ...fixed(text, action), handoff: true });

  const open = tasks.filter((t) => OPEN.includes(t.state));
  const mentioned = findTask(question, open) ?? findTask(question, tasks);
  const current = tasks.find((t) => t.id === context.currentTaskId);
  // The task they named, else the one on screen, else the only or next one.
  const subject = mentioned ?? current ?? open[0];
  const planned = (task: PatientTask, text: string): Answer => ({
    answer: text, answerSource: { type: 'approved_plan', taskId: task.id }, handoff: false, urgent: false,
  });
  const sentence = (text: string) => (/[.।?!"]$/u.test(text) ? text : `${text}${lang === 'hi' ? '।' : '.'}`);
  const note = (task: PatientTask) => (task.doctorNote ? [say(P.doctorNote, { note: task.doctorNote })] : []);

  switch (intent) {
    case 'red_flag':
      return { ...handoff(say(P.redFlag), { type: 'call_emergency', number: '112' }), urgent: true };
    case 'self_harm':
      return { ...handoff(say(P.selfHarm), { type: 'call_emergency', number: '14416' }), urgent: true };
    case 'medicine_question':
      return handoff(say(P.medicine));
    case 'symptom_or_diagnosis':
      if (context.highPressure) return handoff(say(P.highPressure));
      return handoff(`${say(P.symptom)} ${say(P.ifSevere)}`);
    case 'out_of_scope':
      return handoff(context.abstained ? `${say(P.notSure)} ${say(P.ifSevere)}` : say(P.notSure));
    case 'feel_fine_question': {
      // The doctor's own line about this task may be read out; nothing else.
      const answer = handoff(subject ? [say(P.feelFine), ...note(subject)].join(' ') : say(P.feelFine));
      return subject?.doctorNote ? { ...answer, answerSource: { type: 'approved_plan', taskId: subject.id } } : answer;
    }

    case 'task_list': {
      if (open.length === 0) return fixed(say(P.noTasks));
      const missed = MISSED.test(normalise(question));
      const late = open.filter((t) => t.overdue);
      if (missed && late.length > 0) return { ...planned(late[0]!, late.map((t) => sentence(`${t.title}: ${t.dueText}`)).join(' ')), answerSource: { type: 'approved_plan' } };
      const list = open.map((t) => sentence(`${t.title}: ${t.dueText}`));
      return { ...planned(open[0]!, [...(missed ? [say(P.noneOverdue)] : []), say(P.tasksOpen, { n: String(open.length) }), ...list].join(' ')), answerSource: { type: 'approved_plan' } };
    }
    case 'task_detail':
      if (!subject) return fixed(say(P.noTasks));
      return planned(subject, [sentence(subject.title), subject.what, subject.why, ...note(subject)].join(' '));
    case 'when_due': {
      if (!subject) return fixed(say(P.noTasks));
      if (!mentioned && !current && open.length > 1) {
        return { ...planned(subject, open.map((t) => sentence(`${t.title}: ${t.dueText}`)).join(' ')), answerSource: { type: 'approved_plan' } };
      }
      return planned(subject, sentence(`${subject.title}: ${subject.dueText}`));
    }
    case 'how_prepare':
      if (!subject) return fixed(say(P.noTasks));
{
        const written = [...subject.prepare, subject.doctorNote ?? ''].join(' ');
        const food = FOOD.test(normalise(question)) && !FOOD.test(normalise(written)) ? [say(P.noFood)] : [];
        return planned(subject, [sentence(subject.title), ...food, ...(subject.prepare.length ? subject.prepare : food.length ? [] : [say(P.noPrepare)]), ...note(subject)].join(' '));
      }

    case 'mark_done':
    case 'done_elsewhere': {
      const to = intent === 'mark_done' ? 'done_reported' : 'done_elsewhere';
      const phrase = intent === 'mark_done' ? P.markDone : P.elsewhere;
      const target = mentioned ?? current ?? (open.length === 1 ? open[0] : undefined);
      if (!target) return open.length === 0 ? fixed(say(P.noTasks)) : fixed(say(P.chooseTask));
      if (target.state === 'done_reported' || target.state === 'done_elsewhere') return planned(target, say(P.alreadyTold, { title: target.title }));
      const text = say(phrase, { title: target.title });
      return target.allowed.includes(to) ? { ...planned(target, text), suggestedAction: { type: 'transition', taskId: target.id, to } } : fixed(say(P.callClinic), { type: 'call_clinic' });
    }
    case 'need_help_transport':
    case 'need_help_cost':
    case 'need_help_general': {
      const text = say(intent === 'need_help_transport' ? P.transport : intent === 'need_help_cost' ? P.cost : P.help);
      return subject?.allowed.includes('needs_help')
        ? fixed(text, { type: 'transition', taskId: subject.id, to: 'needs_help', helpReason: HELP[intent]! })
        : fixed(say(P.callClinic), { type: 'call_clinic' });
    }
    case 'book_or_change':
      return fixed(say(P.book), { type: 'call_clinic' });
    case 'call_clinic':
      return fixed(say(P.callClinic), { type: 'call_clinic' });
    case 'report_status': {
      if (reports.length > 0) return fixed(say(P.reportReady));
      const waiting = tasks.some((t) => t.state === 'report_received' || t.state === 'reviewed');
      return waiting ? fixed(say(P.reportWaiting)) : fixed(say(P.reportNone), { type: 'call_clinic' });
    }
    case 'repeat_or_louder':
      return fixed(say(P.louder), { type: 'repeat_louder' });
    case 'greeting_thanks': {
      const text = normalise(question);
      return fixed(say(ABOUT_SAATHI.test(text) ? P.about : THANKS.test(text) ? P.welcome : P.greeting));
    }
  }
}

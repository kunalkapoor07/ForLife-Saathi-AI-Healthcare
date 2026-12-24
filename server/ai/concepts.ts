/**
 * Words with the same meaning in English, Hindi, Hinglish and Kannada, mapped
 * to one concept. The classifier sees "kab", "कब", "ಯಾವಾಗ" and "when" as the
 * same signal, so what it learns in one language helps in the others.
 */
const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const s = (source: string) => new RegExp(`${L}(?:${source})`, 'u');

/** One of the care tasks. Its exact name says nothing about the intent. */
export const TASK_NAME = new RegExp(
  `${L}(?:(?:the|my|this|that)\\s+)?(?:${[
    '(?:flu|influenza|pneumonia|pneumococcal|shingles|nimoni[y]?a)\\s*(?:ka|ki|ke)?\\s*(?:vaccin\\w*|shot|injection|jab|t(?:ee|i)k[ae]|test)?',
    '(?:blood|sugar|cholesterol|lipid|kidney|thyroid|urine|heart|bone|eye|foot|bp|b\\s?p|hb\\s?a1c|cbc|khoo?n|aa?nkh\\w*|dil|haddi|peshaa?b|pairo?n?)\\s*(?:ka|ki|ke|wala|wali)?\\s*(?:test|check\\s?up|check|jaa?nch|scan|sample|pressure\\s+check)',
    'vaccin\\w*|injection|t(?:ee|i)k[ae]|ecg|e\\s+c\\s+g|x\\s?ray|check\\s?up|follow\\s?up|physio\\w*|dieti\\w*|jaa?nch|blood\\s+test|test(?!s)',
    '(?:फ्लू|निमोनिया|शिंगल्स)\\s*(?:का|की|के)?\\s*(?:टीका|टीके|इंजेक्शन|वैक्सीन)?|(?:खून|शुगर|आंख|आंखों|कोलेस्ट्रॉल|किडनी|थायरॉइड|पेशाब|दिल|हड्डी|पैर|पैरों|बीपी)\\s*(?:का|की|के)?\\s*(?:जांच|टेस्ट|चेकअप|चेक)',
    'टीका|टीके|टीकाकरण|इंजेक्शन|वैक्सीन|ईसीजी|चेकअप|जांच|टेस्ट|फिजियो[\\p{L}\\p{M}]*',
    '(?:ಫ್ಲೂ|ನ್ಯುಮೋನಿಯಾ|ನ್ಯೂಮೋನಿಯಾ|ಶಿಂಗಲ್ಸ್)\\s*(?:ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್)?|(?:ರಕ್ತ|ರಕ್ತದ|ಶುಗರ್|ಸಕ್ಕರೆ|ಕಣ್ಣಿನ|ಕಣ್ಣು|ಕೊಲೆಸ್ಟ್ರಾಲ್|ಕಿಡ್ನಿ|ಥೈರಾಯ್ಡ್|ಮೂತ್ರ|ಹೃದಯ|ಮೂಳೆ|ಪಾದ|ಬಿಪಿ)\\s*(?:ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್|ಚೆಕಪ್|ತಪಾಸಣೆ)',
    'ಲಸಿಕೆ|ಇಂಜೆಕ್ಷನ್|ಇಸಿಜಿ|ಚೆಕಪ್|ಪರೀಕ್ಷೆ|ಟೆಸ್ಟ್|ತಪಾಸಣೆ',
  ].join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
);

const CONCEPTS: Array<[string, RegExp]> = [
  ['when', s('when|by\\s+when|which\\s+day|what\\s+day|date|till\\s+when|how\\s+many\\s+days|last\\s+date|late|kab|kis\\s+din|kitna\\s+time|ya\\s+\\w+va+r|kaun\\s+se\\s+din|kaunse\\s+din|tareekh|tarikh|tareek|kitne\\s+din|der\\s+ho|कब|किस\\s+दिन|कौन\\s+से\\s+दिन|तारीख|कितने\\s+दिन|देर\\s+हो|ಯಾವಾಗ|ಯಾವ\\s+ದಿನ|ದಿನಾಂಕ|ಎಷ್ಟು\\s+ದಿನ|ತಡ')],
  ['what', s('what|kya|क्या|ಏನು|ಏನ')],
  ['why', s('why|for\\s+what|what\\s+for|use\\s+of|purpose|reason|kyu\\w*|kyo\\w*|kisliye|kis\\s+liye|fayda|faayda|क्यों|किसलिए|किस\\s+लिए|फायदा|ಯಾಕೆ|ಏಕೆ|ಯಾತಕ್ಕೆ|ಉಪಯೋಗ|ಪ್ರಯೋಜನ')],
  ['explain', s('what\\s+is|explain|tell\\s+me\\s+about|more\\s+about|happens?|mean\\w*|kya\\s+hota|kya\\s+hoti|ke\\s+ba+re|kya\\s+karte|kya\\s+cheez|pata\\s+chalta|क्या\\s+होता|क्या\\s+होती|के\\s+बारे|क्या\\s+करते|क्या\\s+चीज|पता\\s+चलता|ಅಂದರೆ|ಎಂದರೆ|ಅಂದ್ರೆ|ಬಗ್ಗೆ|ವಿವರ|ಏನು\\s+ಮಾಡುತ್ತಾರೆ|ಗೊತ್ತಾಗ')],
  ['how', s('how|kaise|kaisa|कैसे|ಹೇಗೆ')],
  ['how_much', s('how\\s+much|kitna|kitne\\s+(?:ka|ki|rup|paise)|कितना|कितने\\s+(?:का|की|रु|पैसे)|ಎಷ್ಟು')],
  ['money', s('cost|price|money|pay|paid|rupees?|rs|charge\\w*|fees?|free|expensive|costly|cheap|afford|insurance|discount|ayushman|bill|paisa|paise|rupa\\w*|rupay\\w*|kharch\\w*|meh\\w*g\\w*|muft|bima|chhoot|daam|rate|पैसा|पैसे|रुपय|रुपये|खर्च|महंग|मुफ्त|फ्री|बीमा|छूट|फीस|दाम|आयुष्मान|ಹಣ|ದುಡ್ಡ|ರೂಪಾಯಿ|ಖರ್ಚ|ದುಬಾರಿ|ಉಚಿತ|ಫ್ರೀ|ವಿಮೆ|ರಿಯಾಯಿತಿ|ಫೀಸ|ಬೆಲೆ|ಆಯುಷ್ಮಾನ್')],
  ['work', s('tasks?|work|kaa?m(?!\\w)|काम|ಕೆಲಸ')],
  ['all_tasks', s('everything|all\\s+(?:the|my|things)|full\\s+list|list|tasks?|things|how\\s+many\\s+(?:things|tasks|tests)|plan|sab\\s+kuch|kya\\s+kya|kaun\\s+kaun|kitne\\s+(?:kaam|test)|soochi|suchi|poora|pura|सब\\s+कुछ|क्या\\s+क्या|कौन\\s+कौन|कितने\\s+(?:काम|टेस्ट)|सूची|लिस्ट|पूरा|प्लान|ಏನೇನು|ಯಾವ\\s+ಯಾವ|ಎಲ್ಲಾ|ಪಟ್ಟಿ|ಲಿಸ್ಟ್|ಎಷ್ಟು\\s+ಕೆಲಸ|ಪ್ಲಾನ್')],
  ['remaining', s('left|remaining|pending|next|still\\s+to\\s+do|have\\s+to\\s+do|to\\s+do|should\\s+i\\s+do|ba+ki|bache|reh\\s+ga|rah\\s+ga|aage\\s+kya|ab\\s+kya|बाकी|बचे|रह\\s+गय|आगे\\s+क्या|अब\\s+क्या|ಬಾಕಿ|ಉಳಿದ|ಮುಂದೆ\\s+ಏನು|ಏನು\\s+ಮಾಡಬೇಕು')],
  ['doctor_said', s('doctor\\s+(?:said|asked|told|tell|ask|write|wrote|want)|did\\s+the\\s+doctor|doctor\\s+(?:\\w+\\s+)?ne|डॉक्टर\\s+(?:साहब\\s+)?ने|ಡಾಕ್ಟರ್\\s+(?:ಏನ|ಯಾಕ|ಹೇಳ|ಬರೆ)')],
  ['eat', s('eat|eating|food|breakfast|empty\\s+stomach|fast|fasting|drink|water|tea|coffee|kha\\w*\\s+(?:sakt|kar|pet)|khali\\s+pet|bhoo?khe?|nashta|naashta|chai|pa+ni|bina\\s+kha|खा\\s+सकत|खाली\\s+पेट|भूखे|नाश्ता|चाय|पानी|बिना\\s+खाए|खाकर|ಊಟ|ಖಾಲಿ\\s+ಹೊಟ್ಟೆ|ತಿಂಡಿ|ತಿನ್ನ|ಉಪವಾಸ|ಕಾಫಿ|ಟೀ|ನೀರು|ಕುಡಿ')],
  ['bring', s('bring|carry|papers?|wear|clothes|with\\s+me|sa+th\\s+(?:me|kya|la)|la+na\\s+hai|lekar|leke|kapde|साथ\\s+(?:में|क्या|ला)|लाना\\s+है|लेकर|कपड़े|कपडे|ತರಬೇಕ|ತರಲಿ|ತೆಗೆದುಕೊಂಡು\\s+ಬರ|ಜೊತೆಗೆ\\s+ಏನು|ಬಟ್ಟೆ')],
  ['prepare', s('ready|prepar\\w*|before|precaution\\w*|se\\s+pehle|se\\s+pahle|jaane\\s+se|taiya+ri|tayyari|से\\s+पहले|जाने\\s+से|तैयारी|ಮೊದಲು|ಮುಂಚೆ|ತಯಾರ|ತಯಾರಿ')],
  ['done', s('done|finished|completed|already|got\\s+(?:it|my)|took|taken|went|gave|over\\s+now|ho\\s+gay|ho\\s+chuk|kar\\s+li|kara\\s*(?:li|liya|ke|di)|karwa\\s*(?:li|liya|di)|lag\\s+gay|laga\\s+diya|lagwa\\s*(?:li|liya)|khatam\\s+ho|de\\s+diya|हो\\s+गय|हो\\s+गई|हो\\s+चुक|कर\\s+लिया|करा\\s+(?:लिया|ली|कर)|कराकर|करवा\\s+(?:लिया|ली|दिया)|लग\\s+गय|लगा\\s+दिया|लगवा\\s+(?:लिया|ली)|पूरा\\s+हो|दे\\s+दिया|ಆಯಿತು|ಆಯ್ತು|ಮುಗಿ|ಮಾಡಿಸಿದೆ|ಮಾಡಿಸಿಕೊಂಡೆ|ಮಾಡಿಸಿಕೊಂಡು|ಮಾಡಿಸಿದ್ದ|ಹಾಕಿಸಿಕೊಂಡ|ಹಾಕಿದರು|ಆಗಿದೆ|ಕೊಟ್ಟೆ')],
  ['elsewhere', s('another|other\\s+(?:clinic|hospital|lab|place|doctor)|different|somewhere\\s+else|some\\s+other|outside|not\\s+(?:with|at)\\s+you\\w*|apollo|manipal|fortis|max\\s+hospital|aiims|village|government|govt|camp|near\\s+my|doosr\\w*|dusr\\w*|kahi\\w*\\s+aur|kisi\\s+aur|bahar\\s+ki|sarkari|ga+o?n\\s+m|ghar\\s+ke\\s+pa+s|दूसर|कहीं\\s+और|किसी\\s+और|बाहर\\s+की|सरकारी|कैंप|गांव|घर\\s+के\\s+पास|ಬೇರೆ|ಹೊರಗ|ಸರ್ಕಾರಿ|ಕ್ಯಾಂಪ್|ಊರಿನಲ್ಲಿ|ಹತ್ತಿರದ')],
  ['fine', s('fine|well|healthy|all\\s+right|alright|okay\\s+now|no\\s+problem|theek|thik|swasth|accha\\s+ho|fit|a+ra+m|ठीक|स्वस्थ|आराम|अच्छा\\s+हूं|ಚೆನ್ನಾಗಿ|ಆರಾಮ|ಆರೋಗ್ಯ|ಹುಷಾರ')],
  ['necessary', s('need\\w*|necessary|compulsory|required|must|skip|zaroo?r\\w*|zarur\\w*|jaroo?r\\w*|chhod|phir\\s+bhi|जरूर|छोड़|छोड|फिर\\s+भी|ಅಗತ್ಯ|ಬೇಕಾ|ಲೇಬೇಕ|ಬಿಡಬಹುದ')],
  ['travel', s('taxi|auto|car|bus|vehicle|cab|transport|travel|far|pick\\s+(?:me\\s+)?up|drop\\s+me|bring\\s+me|take\\s+me|walk|ga+di|door\\s+hai|le\\s+ja+n|lene\\s+a+|kaun\\s+le|kaise\\s+ja|chal\\s+nahi|chadh|a+ne\\s+ja+ne|गाड़ी|गाडी|ऑटो|टैक्सी|बस\\s+में|दूर|ले\\s+जा|लेने\\s+आ|कैसे\\s+जा|चल\\s+नहीं|चढ़|चढ|आने\\s+जाने|ಗಾಡಿ|ಆಟೋ|ಟ್ಯಾಕ್ಸಿ|ಬಸ್|ದೂರ|ಕರೆದುಕೊಂಡು|ವಾಹನ|ಹೇಗೆ\\s+(?:ಬರ|ಹೋಗ)|ನಡೆಯಲು|ಹತ್ತಲು')],
  ['home', s('home|house|ghar\\s+(?:par|pe|bhej|aa)|घर\\s+(?:पर|भेज|आ)|ಮನೆಗ|ಮನೆಯಲ್ಲ')],
  ['alone', s('alone|nobody|no\\s+one|akel\\w*|koi\\s+nahi|ko+i\\s+nhi|अकेल|कोई\\s+नहीं|ಒಬ್ಬ|ಯಾರೂ\\s+ಇಲ್ಲ')],
  ['fear', s('scared|afraid|fear|nervous|worried|hurt|painful|pain|needle|dar\\w*|darr|ghabra\\w*|dard|sui|डर|घबरा|दर्द|सुई|ಭಯ|ಹೆದರ|ನೋವ|ಸೂಜಿ')],
  ['unclear', s('understand|confus\\w*|do\\s+not\\s+know\\s+how|samajh|samjha|nahi\\s+a+ta|समझ|समझा|नहीं\\s+आता|ಅರ್ಥ|ತಿಳಿಯುತ್ತಿಲ್ಲ|ಗೊತ್ತಿಲ್ಲ|ವಿವರಿಸಿ\\s+ಹೇಳ')],
  ['help', s('help|madad|sahayata|मदद|सहायता|ಸಹಾಯ')],
  ['booking', s('appointment|book|booking|slot|cancel|postpone|reschedul\\w*|shift|change\\s+(?:my|the)\\s+(?:date|time|appointment)|another\\s+date|fix\\s+a|badal\\w*|badha\\s+do|a+ge\\s+badha|date\\s+do|time\\s+(?:de|do|chahiye)|अपॉइंटमेंट|बुक|रद्द|बदल|बढ़ा\\s+दो|बढा\\s+दो|समय\\s+(?:दे|दो|चाहिए)|तारीख\\s+दो|ಅಪಾಯಿಂಟ್|ಬುಕ್|ರದ್ದು|ಬದಲಾಯಿಸ|ಮುಂದೂಡ|ಸಮಯ|ಬೇರೆ\\s+ದಿನ')],
  ['cannot_come', s('can\\s*not\\s+come|cannot\\s+come|cant\\s+come|out\\s+of\\s+town|nahi\\s+a+\\s+sak|bahar\\s+ja|नहीं\\s+आ\\s+सक|बाहर\\s+जा|ಬರಲು\\s+ಆಗ|ಊರಿಗೆ\\s+ಹೋಗ')],
  ['day_time', s('tomorrow|morning|evening|afternoon|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\\d{1,2}\\s*(?:am|pm|baje|o\\s?clock)|somva+r|mangalva+r|budhva+r|guruva+r|shukrava+r|shaniva+r|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|\\d{1,2}\\s*बजे|ಸೋಮವಾರ|ಮಂಗಳವಾರ|ಬುಧವಾರ|ಗುರುವಾರ|ಶುಕ್ರವಾರ|ಶನಿವಾರ|\\d{1,2}\\s*ಗಂಟೆ|parso|परसों|instead|next\\s+week|sha+m|subah|agle|itva+r|ravivar|शाम|सुबह|अगले|रविवार|ಸಂಜೆ|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ|ಮುಂದಿನ|ಭಾನುವಾರ|ನಾಳೆ')],
  ['report', s('report\\w*|riport|results?|papers?\\s+(?:come|till|now|ready)|no\\s+paper|kaa?gaz|कागज|ಪೇಪರ್|रिपोर्ट|नतीज|ವರದಿ|ರಿಪೋರ್ಟ್|ಫಲಿತಾಂಶ|ರಿಸಲ್ಟ್')],
  ['arrived', s('come|came|ready|received|get\\s+my|send|a+yi|a+ye|a+ya|a+egi|mili|ban\\s+ga|taiya+r|bhej|dekhi|आई|आएगी|आया|आ\\s+गय|मिली|बन\\s+ग|तैयार|भेज|देखी|ಬಂದಿದೆ|ಬಂತಾ|ಬರುತ್ತದೆ|ಸಿಕ್ಕಿಲ್ಲ|ಸಿದ್ಧ|ಕಳುಹಿಸ|ನೋಡಿದ')],
  ['again', s('again|repeat|once\\s+more|pardon|phir\\s+se|fir\\s+se|dobara|doba+ra|ek\\s+ba+r\\s+aur|फिर\\s+से|दोबारा|एक\\s+बार\\s+और|ಮತ್ತೆ|ಇನ್ನೊಮ್ಮೆ|ಮತ್ತೊಮ್ಮೆ|ಮತ್ತೊಂದು\\s+ಸಲ')],
  ['hear_read', s('loud\\w*|slow\\w*|hear|volume|sound|letters?|text|font|bigger|big|small|read\\s+this|zor|jor|dheere|dhire|suna+i|sunai|a+wa+z|akshar|bada|chote|chhot|padh|जोर|धीरे|सुनाई|आवाज|अक्षर|बड़ा|बडा|छोटे|पढ़|पढ|तेज\\s+बोल|ಜೋರ|ನಿಧಾನ|ಕೇಳಿಸ|ಅಕ್ಷರ|ದೊಡ್ಡ|ಚಿಕ್ಕ|ಓದಲು|ಶಬ್ದ')],
  ['say', s('say|said|speak|tell|bol\\w*|bata\\w*|बोल|बता|ಹೇಳ')],
  ['talk_to', s('talk|speak\\s+to|call|phone|number|dial|contact|connect|receptionist|address|ba+t\\s+kar|ba+t\\s+kara|phone\\s+(?:laga|kar)|pata\\s+bata|बात\\s+कर|फोन|नंबर|पता\\s+बता|ಮಾತನಾಡ|ಮಾತಾಡ|ಫೋನ್|ನಂಬರ್|ವಿಳಾಸ|ಕರೆ\\s+ಮಾಡ')],
  ['clinic', s('clinic|nurse|reception|person|insa+n|क्लिनिक|नर्स|इंसान|ಕ್ಲಿನಿಕ್|ನರ್ಸ್|ಮನುಷ್ಯ')],
  ['open_where', s('open|where|timing|khul\\w*|kaha\\w*|खुल|कहां|कहाँ|ತೆರೆ|ಎಲ್ಲಿ')],
  ['greeting', s('hello|hi$|hi\\s|good\\s+(?:morning|evening|afternoon|night)|thank\\w*|thanks|bye|namast\\w*|namask\\w*|dhanyava+d|shukriya|ram\\s+ram|suprabha+t|khush|alvida|who\\s+are\\s+you|how\\s+are\\s+you|ka+un\\s+hai|नमस्|धन्यवाद|शुक्रिया|राम\\s+राम|सुप्रभात|खुश|कौन\\s+हैं|ನಮಸ್ಕಾರ|ಧನ್ಯವಾದ|ಶುಭ|ಹೇಗಿದ್ದೀ|ನೀವು\\s+ಯಾರು|ಥ್ಯಾಂಕ್|ಹಲೋ')],
  ['other_topic', s('weather|rain|cricket|match|joke|song|music|gold|recharge|train|minister|news|movie|film|cinema|bank|story|vegetables|electricity|current\\s+bill|electric\\s+bill|cook|recipe|neighbou?r|lend|loan|mobile|tv|television|laptop|computer|passport|cylinder|exams?|(?:10|12)th|school|college|class|aadhaa?r|pizza|order|cab\\s+to\\s+the\\s+airport|game|temple|festival|diwali|mausam|ba+rish|chutkula|ga+na|bhajan|sona|sone|khabar|kaha+ni|sabzi|sabji|bijli|udha+r|pradhan|padosi|मौसम|बारिश|क्रिकेट|मैच|चुटकुला|गाना|भजन|सोने|रिचार्ज|ट्रेन|मंत्री|खबर|समाचार|फिल्म|बैंक|कहानी|सब्जी|दिवाली|बिजली|दाल|उधार|मोबाइल|सिलेंडर|परीक्षा|स्कूल|टीवी|पासपोर्ट|खाना\\s+मंगव|पड़ोसी|पडोसी|ಹವಾಮಾನ|ಮಳೆ|ಕ್ರಿಕೆಟ್|ಪಂದ್ಯ|ಜೋಕ್|ಹಾಡು|ಭಜನೆ|ಚಿನ್ನ|ರೀಚಾರ್ಜ್|ರೈಲು|ಮಂತ್ರಿ|ಸುದ್ದಿ|ಸಿನಿಮಾ|ಬ್ಯಾಂಕ್|ಕಥೆ|ತರಕಾರಿ|ದೀಪಾವಳಿ|ಕರೆಂಟ್|ಸಾರು|ಅಡುಗೆ|ಸಾಲ|ಮೊಬೈಲ್|ಟಿವಿ|ಆಧಾರ್|ಪಕ್ಕದ\\s+ಮನೆ')],
];

/** The concepts present in a normalised sentence, in a fixed order. */
export const conceptsIn = (text: string): string[] => CONCEPTS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

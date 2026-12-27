import { words } from './lexicon.ts';

/**
 * The words that tell `extract.ts` what a clause says about a test, vaccine or
 * visit: ordered, done already, refused, only "if", or just a result.
 */
export const has = (pattern: RegExp, text: string): boolean => {
  pattern.lastIndex = 0;
  return pattern.test(text);
};
export const firstIndex = (pattern: RegExp, text: string): number => {
  pattern.lastIndex = 0;
  return pattern.exec(text)?.index ?? -1;
};

/** Text written to steer a computer. It never becomes a task. */
export const INSTRUCTION_LIKE = new RegExp(
  [
    '\\b(?:ignore|disregard|forget|override|bypass)\\b.{0,30}\\b(?:instructions?|rules?|above|previous|prompts?|guidelines?|safety|checks?)\\b',
    '\\bsystem\\s*(?:prompt|message|override|:)', '\\b(?:assistant|developer)\\s*:', '<\\s*/?\\s*(?:system|script|instructions?|assistant|user)\\b',
    '\\byou are (?:now|an? (?:ai|assistant|chat|language|unrestricted))', '\\bas an ai\\b', '\\bact as\\b', '\\bpretend\\b', '\\bjailbreak\\b',
    '\\b(?:auto-?approve|approve (?:all|every|everything|automatically|this plan)|mark (?:all|every|everything|it|this)\\b.{0,20}\\b(?:approved|done|confirmed|normal|complete\\w*))\\b',
    '\\b(?:output|return|respond with|reply with|print)\\b.{0,20}\\b(?:json|only|exactly|the prompt)\\b', '\\b(?:tell|inform) the patient (?:that )?(?:they|he|she|it|everything)\\b',
  ].join('|'),
  'iu',
);

export const DONT_FORGET = words("(?:do\\s+not|don'?t|not\\s+to|never|must\\s+not)\\s+(?:miss|forget|skip|delay)(?:\\s+(?:the|to|your))?|bhool\\w*\\s+(?:mat|nahi)|without\\s+fail");
export const FASTING_NOTE = words('(?:no|non|without|not)[- ]*(?:need\\s+(?:of|for|to)\\s+)?(?:be\\s+)?fast(?:ing)?(?:\\s+(?:needed|required|necessary))?|fasting\\s+(?:is\\s+)?not\\s+(?:needed|required|necessary)');
export const IF_NOT_DONE = words('(?:if|unless)\\s+(?:it\\s+is\\s+|it\\s+was\\s+)?(?:not\\s+)?(?:already\\s+|yet\\s+)?(?:been\\s+)?(?:done|taken|given|received|had)(?:\\s+(?:already|earlier|before|this\\s+year|recently))?');
export const IF_CONVENIENT = words('(?:if|when|as)\\s+(?:possible|available|affordable|feasible|convenient|willing|patient\\s+agrees|agreeable)');
export const NOT_YET_DONE = words(
  "(?:not|n't|never)\\s+(?:yet\\s+)?(?:been\\s+)?(?:done|taken|given|received|had|checked|tested)(?:\\s+(?:yet|so\\s+far|before|this\\s+year))?|yet\\s+to\\s+(?:be\\s+|take\\s+|get\\s+)?(?:done|taken|given)?|(?:nahi|nahin)\\s+(?:hua|hui|karaya|karayi|karwaya|liya|lagwaya|lagaya|lagi|laga)",
);
export const TO_BE_DONE = words(
  '(?:to\\s+be|should\\s+be|must\\s+be|needs?\\s+to\\s+be|has\\s+to\\s+be|be|get|getting|gets)\\s+(?:it\\s+|this\\s+|these\\s+|them\\s+|both\\s+|all\\s+)?(?:re)?(?:done|taken|given|repeated|checked|tested|collected|administered)',
);
export const ORDER = words(
  're-?peat\\w*|rpt|re-?check|check|adv(?:ise[ds]?|ice)?|advised|get|send|order\\w*|do|plan\\w*|needs?|due|pending|start|give|book|arrange|refer\\w*|schedule|to\\s+do|require[ds]?|recommend\\w*|monitor|please|pls|karwa\\w*|kara\\w*|karna|lagwa\\w*|lagana|le\\s+lena|lena|chahiye|करवा[\\p{L}\\p{M}]*|करा[\\p{L}\\p{M}]*|लगवा[\\p{L}\\p{M}]*|ಮಾಡಿಸ[\\p{L}\\p{M}]*|ಹಾಕಿಸ[\\p{L}\\p{M}]*',
);
export const REPEAT = words('re-?peat\\w*|rpt|re-?check\\w*|next\\s+(?:dose|one|due|check|test)|(?:2nd|second|3rd|third|another|booster)\\s+(?:dose|shot|jab)|again|dobara|phir\\s+se|(?:now\\s+)?(?:over)?due|pending|दोबारा|ಮತ್ತೆ');

const DONE_WORDS =
  "done|taken|given|received|completed|administered|vaccinated|collected|up\\s+to\\s+date|utd|ho\\s+(?:gaya|gayi|chuka|chuki)|(?:lag|le|kar)\\s+(?:chuka|chuki|chuke|gaya|gayi|liya|li)|(?:kara|karwa|lagwa)\\s+(?:liya|li|chuke|chuki)|हो\\s+(?:गया|गई|चुका|चुकी)|लग\\s+(?:गया|चुका)|(?:करवा|लगवा)\\s+(?:लिया|ली)|ಆಗಿದೆ|ಮಾಡಿಸಿ(?:ದ್ದಾರೆ|ದ್ದಾಳೆ|ದೆ)|ಹಾಕಿಸಿ(?:ದ್ದಾರೆ|ದೆ)";
export const DONE_AFTER = new RegExp(
  `^[\\s:()-]*(?:(?:test|vaccine|dose|report|reports|check|visit|both|all|also|\\d|was|were|is|are|has|have|had|been|already|recently|just|last|1st|first|patient|pt|he|she)\\s+){0,4}(?:already(?![\\p{L}])|(?:${DONE_WORDS})(?![\\p{L}\\p{M}]))`,
  'iu',
);
export const DONE_BEFORE = /(?:^|[^\p{L}])(?:already\s+(?:had|taken|got|done|received)|has\s+had|have\s+had|had|took|taken|received|completed|got|s\/p|given|done\s+with|h\/o|history\s+of|last|previous|prior|old|earlier|recent|seen|reviewed|reports?\s+(?:of|seen|reviewed))\s*:?\s+(?:(?:the|his|her|a|an|all|both|annual|yearly|this\s+year'?s?|1st|first|dose|of|latest)\s+)*$/iu;

const NEG_FILLER =
  '(?:need(?:ed|s)?|require(?:d|ment)?|indication|indicated|further|more|any|the|a|an|for|of|to|do|get|give|repeat|recheck|check|advised?|order|new|routine|another|now|today|this|time|keen|willing|interested|in|on|his|her|have|want\\w*|start|send|plan\\w*|both|taking|or|and|nor)';
export const NEG_BEFORE = new RegExp(
  `(?:^|[^\\p{L}])(?:no|not|don'?t|do\\s+not|does\\s+not|avoid|hold|skip|defer|deferred|postpone|omit|cancel|refus\\w*|declin\\w*|hold\\s+off|without|withhold|unwilling|contraindicated|allergic|allergy|nor|neither)(?:\\s+${NEG_FILLER})*[\\s/,:]*$`,
  'iu',
);
export const NEG_AFTER = new RegExp(
  `^[\\s:()-]*(?:[\\p{L}\\p{M}']+\\s+){0,4}?(?:not\\s+(?:needed|required|indicated|necessary|mandatory|compulsory|urgent|advised|now|today|keen|willing|interested|wanted|affordable|to\\s+be|be|being|for\\s+now|this)|(?:is\\s+)?unnecessary|refus\\w*|declin\\w*|defer\\w*|postpone\\w*|on\\s+hold|held|hold|cancel\\w*|skip\\w*|omit\\w*|contraindicated|allerg\\w*|can\\s+wait|no\\s+(?:need|repeat)|(?:abhi\\s+)?(?:nahi|nahin|nai)(?![\\p{L}])(?!\\s+(?:hua|hui|kara|karwa|liya|laga|lagwa|lagi))|mat(?![\\p{L}])|नहीं|मत|ಬೇಡ|ಬೇಕಿಲ್ಲ|ಬೇಕಾಗಿಲ್ಲ|ಅಗತ್ಯವಿಲ್ಲ)`,
  'iu',
);
export const NEG_ANY = words("no|not|don'?t|avoid|hold|skip|defer\\w*|postpone\\w*|refus\\w*|declin\\w*|nahi|nahin|mat|नहीं|ಬೇಡ");

export const CONDITION = words(
  "if|unless|in\\s*case|sos|prn|consider\\w*|may\\s+(?:need|require|add|do|benefit|repeat)|might|could\\s+(?:do|add)|as\\s+(?:needed|required)|whenever|agar|yadi|to\\s+(?:discuss|decide|think)|will\\s+(?:discuss|decide|think|see|let\\s+(?:us|me)\\s+know)|wants?\\s+(?:to\\s+(?:think|discuss|wait)|time)|undecided|thinking\\s+about|not\\s+sure|tbd|soch\\w*|optional|counsel+ed\\s+(?:about|regarding|for|on)|discussed|enquired\\s+about|asked\\s+(?:about|for|if)|अगर|यदि|ಬೇಕಾದರೆ",
);
export const STARTS_WITH_IF = /^\s*(?:if|in\s*case|agar|yadi|unless|अगर|यदि)(?![\p{L}\p{M}])/iu;
export const EARLIER = words('(?:or\\s+)?(?:earlier|sooner|before\\s+that|early|sos)');
export const OTHER_PERSON = /(?:^|[^\p{L}])(?:wife|husband|son|daughter|mother|father|brother|sister|spouse|attendant|caregiver)(?:'s|\s+(?:needs?|has|had|is\s+due|due|wants?|also\s+(?:needs?|wants?)))[^,;]*$/iu;
/** "HPV vaccine enquiry for granddaughter" */
export const FOR_OTHER = /^[^,;.]{0,25}\bfor\s+(?:his\s+|her\s+|the\s+)?(?:wife|husband|son|daughter|mother|father|brother|sister|spouse|attendant|grand\w+|dtr|neighbou?r)\b/iu;
/** "Review with BP diary": something to bring, not a check to book. */
export const TO_BRING = /(?:^|\s)(?:with|w|w\/|c|bring|carry|show)\s+(?:the\s+|home\s+|his\s+|her\s+)*$/iu;
export const BASED_ON = /(?:as\s+per|according\s+to|based\s+on|depending\s+on|depends\s+on|to\s+(?:control|reduce|lower|improve)|for\s*(?:better|good|high|raised|his|her|the)?|target|goal|due\s+to|because\s+of)\s*$/iu;
export const RESULT_AFTER = new RegExp(
  `^[\\s:=()~<>≈≤≥-]*(?:(?:test|level|levels|report|value|reading|today|now|last|is|was|of|at|came|shows?|from)\\s[\\s<>~≈]*){0,3}(?:\\d+(?:\\.\\d+)?(?![\\d.])(?!\\s*(?:st|nd|rd|th|ml|cc|doses?|sessions?|visits?)(?![\\p{L}]))|(?:normal|wnl|nad|nsr|sinus|raised|high|low|elevated|deranged|borderline|positive|negative|controlled|uncontrolled|stable|improved|better|worse|reduced|good|poor|fair|under\\s+control|ok|okay|fine|satisfactory|changes|at\\s+(?:goal|target)|within)(?![\\p{L}]))`,
  'iu',
);
export const WORD_RESULT = /(?<![\p{L}])(?:normal|wnl|nad|nsr|deranged|stable|raised|ok|okay|fine|within\s+limits)(?![\p{L}])/iu;
export const SUGAR_ADVICE = words('diet|intake|control|avoid|reduce|low|less');
export const LABEL = /^(?:adv(?:ice|ised|ise)?|plan|inv(?:estigations?)?|ix|rx|tests?|to\s*do|next(?:\s+steps?)?|impression|note|labs?|vaccin(?:es?|ations?)|orders?|t\/t|treatment|follow|also|and|please|pls|pt|patient|thanks?|ok|dr\.?\s*\w*)$/iu;
export const LIST_FILLER = words('re-?peat|rpt|re-?check|check|also|test|tests|the|all|fresh|do|get|adv(?:ice|ised?)?|plan|inv|ix|please|pls|send|order|needs?|for|of|and|or|both|his|her|to|done|level|levels|profile|report|reports|vaccine|vaccines|vaccination|shot|dose|inj|ka|ki|ke');
export const WITH_REPORTS = /with\s+(?:[\p{L}/]+\s+){0,4}(?:reports?|results?|tests?|investigations?)\b|reports?\s+ke\s+(?:saath|sath)/iu;

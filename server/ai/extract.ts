import type {
  DraftWarning, IsoDate, SuggestionFlag, TaskKind, TemplateKey, Unmatched, UnmatchedWhy,
} from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { dueDate, findDue, plainDigits, type DueMatch } from './due.ts';
import { ADVICE, ENTRIES, FINDING, FOLLOW_UP, HISTORY, MEDICINE, VACCINE_WORD, WEAK_ENTRIES, words, type Entry } from './lexicon.ts';

/**
 * Turns a consultation note into draft tasks, with rules only.
 *
 * How it reads a note:
 *   1. Split into sentences, then into clauses (commas, "and", "+", dashes).
 *   2. In each clause find mentions (tests, vaccines, visits) and dates.
 *   3. Decide what the clause says about each mention: ordered, done already,
 *      refused, only "if", or just a result.
 *   4. Share a date or a "no" across a plain list ("HbA1c, lipid and TSH in 3
 *      months"), and link "repeat after 3 months" to what came before.
 *
 * Every task keeps the exact characters it came from. Everything that did not
 * become a task is returned with the reason, so nothing disappears silently.
 * Medicines, doses and diagnoses never become tasks.
 */
export interface ExtractedTask {
  templateKey: TemplateKey;
  kind: TaskKind;
  /** The doctor's words, for templateKey 'custom'. */
  customTitle?: string;
  start: number;
  end: number;
  quote: string;
  /** Set only when the note states an interval for this task ("in 3 months"). */
  dueInDays: number | null;
  /** Also set for written dates ("15 Jan") and for "review with reports". */
  dueOn: IsoDate | null;
  confidence: number;
  flags: SuggestionFlag[];
}

export interface Extraction {
  tasks: ExtractedTask[];
  unmatched: Unmatched[];
  warnings: DraftWarning[];
}

// ---------------------------------------------------------------------------
// Vocabulary for step 3
// ---------------------------------------------------------------------------

const has = (pattern: RegExp, text: string): boolean => {
  pattern.lastIndex = 0;
  return pattern.test(text);
};
const firstIndex = (pattern: RegExp, text: string): number => {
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

const DONT_FORGET = words("(?:do\\s+not|don'?t|not\\s+to|never|must\\s+not)\\s+(?:miss|forget|skip|delay)(?:\\s+(?:the|to|your))?|bhool\\w*\\s+(?:mat|nahi)|without\\s+fail");
const FASTING_NOTE = words('(?:no|non|without|not)[- ]*(?:need\\s+(?:of|for|to)\\s+)?(?:be\\s+)?fast(?:ing)?(?:\\s+(?:needed|required|necessary))?|fasting\\s+(?:is\\s+)?not\\s+(?:needed|required|necessary)');
const IF_NOT_DONE = words('(?:if|unless)\\s+(?:it\\s+is\\s+|it\\s+was\\s+)?(?:not\\s+)?(?:already\\s+|yet\\s+)?(?:been\\s+)?(?:done|taken|given|received|had)(?:\\s+(?:already|earlier|before|this\\s+year|recently))?');
const IF_CONVENIENT = words('(?:if|when|as)\\s+(?:possible|available|affordable|feasible|convenient|willing|patient\\s+agrees|agreeable)');
const NOT_YET_DONE = words(
  "(?:not|n't|never)\\s+(?:yet\\s+)?(?:been\\s+)?(?:done|taken|given|received|had|checked|tested)(?:\\s+(?:yet|so\\s+far|before|this\\s+year))?|yet\\s+to\\s+(?:be\\s+|take\\s+|get\\s+)?(?:done|taken|given)?|(?:nahi|nahin)\\s+(?:hua|hui|karaya|karayi|karwaya|liya|lagwaya|lagaya|lagi|laga)",
);
const TO_BE_DONE = words(
  '(?:to\\s+be|should\\s+be|must\\s+be|needs?\\s+to\\s+be|has\\s+to\\s+be|be|get|getting|gets)\\s+(?:it\\s+|this\\s+|these\\s+|them\\s+|both\\s+|all\\s+)?(?:re)?(?:done|taken|given|repeated|checked|tested|collected|administered)',
);
const ORDER = words(
  're-?peat\\w*|rpt|re-?check|check|adv(?:ise[ds]?|ice)?|advised|get|send|order\\w*|do|plan\\w*|needs?|due|pending|start|give|book|arrange|refer\\w*|schedule|to\\s+do|require[ds]?|recommend\\w*|monitor|please|pls|karwa\\w*|kara\\w*|karna|lagwa\\w*|lagana|le\\s+lena|lena|chahiye|करवा[\\p{L}\\p{M}]*|करा[\\p{L}\\p{M}]*|लगवा[\\p{L}\\p{M}]*|ಮಾಡಿಸ[\\p{L}\\p{M}]*|ಹಾಕಿಸ[\\p{L}\\p{M}]*',
);
const REPEAT = words('re-?peat\\w*|rpt|re-?check\\w*|next\\s+(?:dose|one|due|check|test)|(?:2nd|second|3rd|third|another|booster)\\s+(?:dose|shot|jab)|again|dobara|phir\\s+se|(?:now\\s+)?(?:over)?due|pending|दोबारा|ಮತ್ತೆ');

const DONE_WORDS =
  "done|taken|given|received|completed|administered|vaccinated|collected|up\\s+to\\s+date|utd|ho\\s+(?:gaya|gayi|chuka|chuki)|(?:lag|le|kar)\\s+(?:chuka|chuki|chuke|gaya|gayi|liya|li)|(?:kara|karwa|lagwa)\\s+(?:liya|li|chuke|chuki)|हो\\s+(?:गया|गई|चुका|चुकी)|लग\\s+(?:गया|चुका)|(?:करवा|लगवा)\\s+(?:लिया|ली)|ಆಗಿದೆ|ಮಾಡಿಸಿ(?:ದ್ದಾರೆ|ದ್ದಾಳೆ|ದೆ)|ಹಾಕಿಸಿ(?:ದ್ದಾರೆ|ದೆ)";
const DONE_AFTER = new RegExp(
  `^[\\s:()-]*(?:(?:test|vaccine|dose|report|reports|check|visit|both|all|also|\\d|was|were|is|are|has|have|had|been|already|recently|just|last|1st|first|patient|pt|he|she)\\s+){0,4}(?:already(?![\\p{L}])|(?:${DONE_WORDS})(?![\\p{L}\\p{M}]))`,
  'iu',
);
const DONE_BEFORE = /(?:^|[^\p{L}])(?:already\s+(?:had|taken|got|done|received)|has\s+had|have\s+had|had|took|taken|received|completed|got|s\/p|given|done\s+with|h\/o|history\s+of|last|previous|prior|old|earlier|recent|seen|reviewed|reports?\s+(?:of|seen|reviewed))\s*:?\s+(?:(?:the|his|her|a|an|all|both|annual|yearly|this\s+year'?s?|1st|first|dose|of|latest)\s+)*$/iu;

const NEG_FILLER =
  '(?:need(?:ed|s)?|require(?:d|ment)?|indication|indicated|further|more|any|the|a|an|for|of|to|do|get|give|repeat|recheck|check|advised?|order|new|routine|another|now|today|this|time|keen|willing|interested|in|on|his|her|have|want\\w*|start|send|plan\\w*|both|taking|or|and|nor)';
const NEG_BEFORE = new RegExp(
  `(?:^|[^\\p{L}])(?:no|not|don'?t|do\\s+not|does\\s+not|avoid|hold|skip|defer|deferred|postpone|omit|cancel|refus\\w*|declin\\w*|hold\\s+off|without|withhold|unwilling|contraindicated|allergic|allergy|nor|neither)(?:\\s+${NEG_FILLER})*[\\s/,:]*$`,
  'iu',
);
const NEG_AFTER = new RegExp(
  `^[\\s:()-]*(?:[\\p{L}\\p{M}']+\\s+){0,4}?(?:not\\s+(?:needed|required|indicated|necessary|mandatory|compulsory|urgent|advised|now|today|keen|willing|interested|wanted|affordable|to\\s+be|be|being|for\\s+now|this)|(?:is\\s+)?unnecessary|refus\\w*|declin\\w*|defer\\w*|postpone\\w*|on\\s+hold|held|hold|cancel\\w*|skip\\w*|omit\\w*|contraindicated|allerg\\w*|can\\s+wait|no\\s+(?:need|repeat)|(?:abhi\\s+)?(?:nahi|nahin|nai)(?![\\p{L}])(?!\\s+(?:hua|hui|kara|karwa|liya|laga|lagwa|lagi))|mat(?![\\p{L}])|नहीं|मत|ಬೇಡ|ಬೇಕಿಲ್ಲ|ಬೇಕಾಗಿಲ್ಲ|ಅಗತ್ಯವಿಲ್ಲ)`,
  'iu',
);
const NEG_ANY = words("no|not|don'?t|avoid|hold|skip|defer\\w*|postpone\\w*|refus\\w*|declin\\w*|nahi|nahin|mat|नहीं|ಬೇಡ");

const CONDITION = words(
  "if|unless|in\\s*case|sos|prn|consider\\w*|may\\s+(?:need|require|add|do|benefit|repeat)|might|could\\s+(?:do|add)|as\\s+(?:needed|required)|whenever|agar|yadi|to\\s+(?:discuss|decide|think)|will\\s+(?:discuss|decide|think|see|let\\s+(?:us|me)\\s+know)|wants?\\s+(?:to\\s+(?:think|discuss|wait)|time)|undecided|thinking\\s+about|not\\s+sure|tbd|soch\\w*|optional|counsel+ed\\s+(?:about|regarding|for|on)|discussed|enquired\\s+about|asked\\s+(?:about|for|if)|अगर|यदि|ಬೇಕಾದರೆ",
);
const STARTS_WITH_IF = /^\s*(?:if|in\s*case|agar|yadi|unless|अगर|यदि)(?![\p{L}\p{M}])/iu;
const EARLIER = words('(?:or\\s+)?(?:earlier|sooner|before\\s+that|early|sos)');
const OTHER_PERSON = /(?:^|[^\p{L}])(?:wife|husband|son|daughter|mother|father|brother|sister|spouse|attendant|caregiver)(?:'s|\s+(?:needs?|has|had|is\s+due|due|wants?|also\s+(?:needs?|wants?)))[^,;]*$/iu;
/** "HPV vaccine enquiry for granddaughter" */
const FOR_OTHER = /^[^,;.]{0,25}\bfor\s+(?:his\s+|her\s+|the\s+)?(?:wife|husband|son|daughter|mother|father|brother|sister|spouse|attendant|grand\w+|dtr|neighbou?r)\b/iu;
/** "Review with BP diary": something to bring, not a check to book. */
const TO_BRING = /(?:^|\s)(?:with|w|w\/|c|bring|carry|show)\s+(?:the\s+|home\s+|his\s+|her\s+)*$/iu;
const BASED_ON = /(?:as\s+per|according\s+to|based\s+on|depending\s+on|depends\s+on|to\s+(?:control|reduce|lower|improve)|for\s*(?:better|good|high|raised|his|her|the)?|target|goal|due\s+to|because\s+of)\s*$/iu;
const RESULT_AFTER = new RegExp(
  `^[\\s:=()~<>≈≤≥-]*(?:(?:test|level|levels|report|value|reading|today|now|last|is|was|of|at|came|shows?|from)\\s[\\s<>~≈]*){0,3}(?:\\d+(?:\\.\\d+)?(?![\\d.])(?!\\s*(?:st|nd|rd|th|ml|cc|doses?|sessions?|visits?)(?![\\p{L}]))|(?:normal|wnl|nad|nsr|sinus|raised|high|low|elevated|deranged|borderline|positive|negative|controlled|uncontrolled|stable|improved|better|worse|reduced|good|poor|fair|under\\s+control|ok|okay|fine|satisfactory|changes|at\\s+(?:goal|target)|within)(?![\\p{L}]))`,
  'iu',
);
const WORD_RESULT = /(?<![\p{L}])(?:normal|wnl|nad|nsr|deranged|stable|raised|ok|okay|fine|within\s+limits)(?![\p{L}])/iu;
const SUGAR_ADVICE = words('diet|intake|control|avoid|reduce|low|less');
const LABEL = /^(?:adv(?:ice|ised|ise)?|plan|inv(?:estigations?)?|ix|rx|tests?|to\s*do|next(?:\s+steps?)?|impression|note|labs?|vaccin(?:es?|ations?)|orders?|t\/t|treatment|follow|also|and|please|pls|pt|patient|thanks?|ok|dr\.?\s*\w*)$/iu;
const LIST_FILLER = words('re-?peat|rpt|re-?check|check|also|test|tests|the|all|fresh|do|get|adv(?:ice|ised?)?|plan|inv|ix|please|pls|send|order|needs?|for|of|and|or|both|his|her|to|done|level|levels|profile|report|reports|vaccine|vaccines|vaccination|shot|dose|inj|ka|ki|ke');
const WITH_REPORTS = /with\s+(?:[\p{L}/]+\s+){0,4}(?:reports?|results?|tests?|investigations?)\b|reports?\s+ke\s+(?:saath|sath)/iu;

// ---------------------------------------------------------------------------
// Steps 1 and 2: sentences, clauses, mentions
// ---------------------------------------------------------------------------

interface Span {
  start: number;
  end: number;
}

interface Mention extends Span {
  key: TemplateKey;
  kind: TaskKind;
  weak: boolean;
  /** "Flu" with the word "vaccine" somewhere else in the note. */
  implied: boolean;
}

type Verdict = 'task' | UnmatchedWhy;

interface Clause extends Span {
  /** Same length as the clause; phrases already understood are blanked out. */
  text: string;
  /** How it is joined to the clause before it. */
  joinedBy: 'and' | 'comma' | 'break';
  mentions: Mention[];
  dues: DueMatch[];
  verdicts: Map<Mention, Verdict>;
  flags: Map<Mention, SuggestionFlag[]>;
  due: Map<Mention, DateSource>;
}

interface DateSource {
  match: DueMatch;
  from: Clause;
}

const ABBREVIATION = /(?:^|[\s(])(?:dr|mr|mrs|ms|smt|tab|tabs|cap|caps|inj|syp|syr|oint|pt|pts|adv|rx|no|approx|cont|rpt|inv|ix|sr|s|vit|st|ref|b\.p|i\.e|e\.g|vs|h\.o|w\.r\.t)$/iu;

/** Drops spaces, bullets and numbering at the edges. Null when nothing is left. */
function trim(note: string, start: number, end: number): Span | null {
  const lead = /^(?:\s|[-*•–—>,.:)(]|\d{1,2}[.)]\s)+/u.exec(note.slice(start, end));
  if (lead) start += lead[0].length;
  const tail = /(?:[\s,.:;/–—-]|\s(?:or|and|with|then))+$/iu.exec(note.slice(start, end));
  if (tail) end -= tail[0].length;
  return start < end ? { start, end } : null;
}

/**
 * No sentence is longer than this. Rules compare every mention with every date
 * and clause around it, so an endless line would take minutes. Real sentences
 * in notes are far shorter; a longer one is cut at a space.
 */
const MAX_SENTENCE = 400;

function sentences(note: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const push = (end: number) => {
    let from = start;
    while (from < end) {
      let to = Math.min(end, from + MAX_SENTENCE);
      if (to < end) {
        const space = note.lastIndexOf(' ', to);
        if (space > from) to = space;
      }
      const span = trim(note, from, to);
      if (span) spans.push(span);
      from = to;
    }
  };
  for (let i = 0; i < note.length; i++) {
    const ch = note[i]!;
    if (ch === '\n' || ch === ';' || ch === '।' || ch === '•') {
      push(i);
      start = i + 1;
    } else if (ch === '.' || ch === '?' || ch === '!') {
      const next = note[i + 1];
      const before = note.slice(Math.max(start, i - 12), i);
      const newWord = next === undefined || /\s/.test(next) || (/\p{Lu}/u.test(next) && /\p{Ll}$/u.test(before));
      const numbered = i - start <= 12 && /^\s*\d{1,2}$/.test(note.slice(start, i)); // "1. HbA1c"
      if (!newWord || numbered || (ch === '.' && ABBREVIATION.test(before))) continue;
      push(i);
      start = i + 1;
    }
  }
  push(note.length);
  return spans;
}

const SEPARATOR = /(?<and>\s+(?:and|aur|plus|then|phir|और|ಮತ್ತು)\s+|\s*[&+]\s*)|(?<comma>,(?!\d{2,3}(?!\d))\s*)|(?<break>\s+(?:but|however|lekin|par)\s+|\s+[-–—]+\s+|\s*(?:→|->|=>|\|)\s*|:\s+(?!\s*[<>~]?\d)|(?<!\b(?:no|not|need|needs|for|on|to|with|and|or|of|in|at|came|regular|dietician|dietitian|physio))\s+(?=(?:continue|cont\.?|review|r\/v|f\/u|follow[- ]?up)\s))/giu;

function splitClauses(note: string, sentence: Span, mentions: Mention[], today: IsoDate): Clause[] {
  const text = note.slice(sentence.start, sentence.end);
  const result: Clause[] = [];
  let start = 0;
  let joinedBy: Clause['joinedBy'] = 'break';
  const push = (end: number) => {
    const span = trim(note, sentence.start + start, sentence.start + end);
    if (!span) return;
    const own = note.slice(span.start, span.end);
    result.push({
      ...span, joinedBy, text: own,
      mentions: mentions.filter((m) => m.start >= span.start && m.end <= span.end),
      dues: findDue(own, today)
        .map((d) => ({ ...d, start: d.start + span.start, end: d.end + span.start }))
        // "Annual flu shot", "annual eye check overdue": the kind of check, not its date.
        .filter((d) => !mentions.some((m) => d.start < m.end && (d.end > m.start || (/^(?:annual|yearly)$/iu.test(note.slice(d.start, d.end)) && d.end + 1 >= m.start)))),
      verdicts: new Map(), flags: new Map(), due: new Map(),
    });
  };
  for (const m of text.matchAll(SEPARATOR)) {
    const at = sentence.start + m.index;
    const inside = mentions.some((x) => at < x.end && at + m[0].length > x.start); // "PCV and PPSV", "F & PP"
    if (inside || m.index === 0) continue;
    push(m.index);
    start = m.index + m[0].length;
    joinedBy = m.groups?.and !== undefined ? 'and' : m.groups?.comma !== undefined ? 'comma' : 'break';
  }
  push(text.length);
  return result;
}

function findMentions(note: string, sentence: Span, vaccineNote: boolean): Mention[] {
  const text = plainDigits(note.slice(sentence.start, sentence.end));
  const found: Mention[] = [];
  const vaccineSentence = has(VACCINE_WORD, text);
  const add = (entry: Pick<Entry, 'key' | 'kind' | 'pattern' | 'needsVaccineWord'>, weak: boolean) => {
    for (const m of text.matchAll(entry.pattern)) {
      const start = sentence.start + m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue;
      found.push({ key: entry.key, kind: entry.kind ?? TEMPLATES[entry.key].kind, start, end, weak, implied: entry.needsVaccineWord === true && !vaccineSentence });
    }
  };
  for (const entry of ENTRIES) if (!entry.needsVaccineWord || vaccineNote) add(entry, false);
  add({ key: 'follow_up_visit', pattern: FOLLOW_UP }, false);
  for (const entry of WEAK_ENTRIES) add(entry, true);
  found.sort((a, b) => a.start - b.start);
  return found.filter((m, i) => m.key !== 'follow_up_visit' || isVisitToBook(note, sentence, m, found[i + 1]));
}

/** "Review reports", "review HbA1c" and "came for follow-up" are not visits to book. */
function isVisitToBook(note: string, sentence: Span, mention: Mention, next: Mention | undefined): boolean {
  const before = note.slice(sentence.start, mention.start);
  const after = note.slice(mention.end, sentence.end);
  if (/^\s*(?:of\s+|the\s+|all\s+|old\s+|previous\s+|these\s+)*(?:reports?|results?|records?|medicines?|medications?|meds|prescription|dose|doses|case|note|ed\b)/iu.test(after)) return false;
  const gap = next ? note.slice(mention.end, next.start) : '';
  if (next && !next.weak && /^\s*(?:(?:the|his|her|with|by|at|an?)\s+)*$/iu.test(gap)) {
    // "review HbA1c" is about the test; "follow up with dietician" is the dietician visit.
    if (!/with/iu.test(gap) || ['dietician_visit', 'physio_visit', 'eye_check', 'custom'].includes(next.key)) return false;
  }
  const timed = findDue(after, '2000-01-01').some((d) => !d.past && !d.withFollowUp);
  if (/(?:for|on|to|regular|routine|since|came|here)\s+(?:a\s+|his\s+|her\s+|the\s+)?$/iu.test(before) && !timed) return false;
  if (/^next/iu.test(note.slice(mention.start, mention.end)) && !timed) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Step 3: what does the clause say about each mention?
// ---------------------------------------------------------------------------

/** Replace with spaces, so that positions stay the same. */
const blank = (text: string, pattern: RegExp): string => text.replace(pattern, (m) => ' '.repeat(m.length));

const blankSpans = (text: string, offset: number, spans: Span[]): string => {
  let out = text;
  for (const s of spans) {
    const from = Math.max(0, s.start - offset);
    const to = Math.min(text.length, s.end - offset);
    if (to > from) out = out.slice(0, from) + ' '.repeat(to - from) + out.slice(to);
  }
  return out;
};

/** What the rules ask of a clause once for every mention in it. Worked out again only when its text changes. */
const readings = new WeakMap<Clause, { text: string; alone: string; medicines: Span[] | null }>();
function reading(clause: Clause) {
  let known = readings.get(clause);
  if (known?.text !== clause.text) {
    known = { text: clause.text, alone: blankSpans(clause.text, clause.start, clause.mentions), medicines: null };
    readings.set(clause, known);
  }
  return known;
}

/** The clause with its mentions blanked out. */
const withoutMentions = (clause: Clause): string => reading(clause).alone;

/** Medicines named in the clause, as positions in its text. */
function medicinesIn(clause: Clause): Span[] {
  const known = reading(clause);
  MEDICINE.lastIndex = 0; // matchAll starts where the last test() of this pattern stopped
  return (known.medicines ??= [...known.alone.matchAll(MEDICINE)].map((m) => ({ start: m.index, end: m.index + m[0].length })));
}

/** The 80 characters next to a mention, with single spaces. All these rules look only that far. */
const near = (text: string, side: 'start' | 'end'): string => {
  const single = text.replace(/\s+/g, ' ');
  return side === 'start' ? single.slice(0, 80) : single.slice(-80);
};

interface Cues {
  ordered: boolean;
  notYetDone: boolean;
  softCondition: boolean;
}

/** Blanks phrases such as "do not miss", so their "not" is not read as a no. */
function readCues(clause: Clause): Cues {
  let text = clause.text;
  const take = (pattern: RegExp): boolean => {
    const hit = has(pattern, text);
    if (hit) text = blank(text, pattern);
    return hit;
  };
  const dontForget = take(DONT_FORGET);
  take(FASTING_NOTE);
  const ifNotDone = take(IF_NOT_DONE);
  const ifConvenient = take(IF_CONVENIENT);
  const notYetDone = take(NOT_YET_DONE);
  const toBeDone = take(TO_BE_DONE);
  const getDone = /\bget\b.*\b(?:done|checked|tested|taken)\b/iu.test(text);
  if (getDone) text = blank(text, words('done|checked|tested|taken'));
  clause.text = text;
  return {
    ordered: dontForget || toBeDone || getDone || ifNotDone || has(ORDER, text),
    notYetDone,
    softCondition: ifNotDone || ifConvenient,
  };
}

/** A number after these is a count of visits, not a result. */
const SESSIONS: readonly TemplateKey[] = ['follow_up_visit', 'physio_visit', 'dietician_visit'];

function judgeClause(clause: Clause): void {
  const cues = readCues(clause);
  for (const mention of clause.mentions) {
    const flags: SuggestionFlag[] = [];
    clause.flags.set(mention, flags);
    clause.verdicts.set(mention, judgeMention(clause, mention, cues, flags));
  }
}

function judgeMention(clause: Clause, mention: Mention, cues: Cues, flags: SuggestionFlag[]): Verdict {
  const { text } = clause;
  // The words around this mention, with the other mentions removed.
  const alone = withoutMentions(clause);
  const before = near(alone.slice(0, mention.start - clause.start), 'end');
  const after = near(alone.slice(mention.end - clause.start), 'start');

  const due = ownDue(clause, mention);
  const future = due !== null && !due.calendar && due.days !== null && due.days > 0;
  const isVisit = mention.key === 'follow_up_visit';

  if (mention.weak && has(SUGAR_ADVICE, text)) return 'advice_not_tracked';
  if (OTHER_PERSON.test(before) || FOR_OTHER.test(after)) return 'not_recognised';
  if (mention.key === 'bp_check' && TO_BRING.test(before)) return 'not_recognised';
  if (NEG_BEFORE.test(before) || NEG_AFTER.test(after)) return 'negated';
  if (!isVisit && !cues.notYetDone && !future && (DONE_AFTER.test(after) || DONE_BEFORE.test(before))) return 'already_done';

  const conditionAt = firstIndex(CONDITION, text);
  if (conditionAt >= 0) {
    // "Review in 2 weeks or SOS": the visit stands, only the SOS part is conditional.
    const datedBefore = isVisit && due !== null && due.end - clause.start <= conditionAt;
    if (!datedBefore) return 'conditional';
  }
  if (mention.implied && !due && !cues.ordered && !isListItem(clause)) return 'diagnosis_or_finding';
  if (BASED_ON.test(before)) {
    // "Metformin for sugar control", "insulin as per sugar levels"
    if (mention.kind !== 'vaccine' && medicinesIn(clause).length > 0) return 'medicine_left_to_prescription';
    if (!cues.ordered && !due) return 'diagnosis_or_finding';
  }
  if (!SESSIONS.includes(mention.key) && mention.kind !== 'vaccine' && isResult(clause, mention, after)) {
    const asksRepeat = has(REPEAT, text) && (future || due?.repeats === true);
    if (!asksRepeat && !has(ORDER, before)) return 'diagnosis_or_finding';
  }
  if (mention.weak) {
    const dated = due !== null && (due.days !== null || due.repeats);
    if (!dated) return has(ADVICE, text) ? 'advice_not_tracked' : 'diagnosis_or_finding';
  }

  if (cues.softCondition) flags.push('conditional');
  if (has(NEG_ANY, alone)) flags.push('maybe_negated');
  return 'task';
}

/** A number right after a test is a result, unless it is part of a date ("HbA1c 3 months"). */
function isResult(clause: Clause, mention: Mention, after: string): boolean {
  const from = mention.end - clause.start;
  const withoutDates = near(blankSpans(clause.text, clause.start, clause.dues).slice(from), 'start');
  // "lipids last month WNL": the past date in between does not matter.
  const withoutPast = near(blankSpans(clause.text, clause.start, clause.dues.filter((d) => d.past)).slice(from), 'start');
  return (RESULT_AFTER.test(after) || RESULT_AFTER.test(withoutPast)) && RESULT_AFTER.test(withoutDates);
}

/** The date that belongs to a mention inside its own clause: the next one, else the one before. */
function ownDue(clause: Clause, mention: Mention): DueMatch | null {
  // "review x 2 wks" means after; "BP charting x 1 wk" is due when the week ends.
  const takesDuration = mention.key === 'follow_up_visit' || mention.key === 'bp_check';
  const usable = clause.dues.filter((d) => !d.past && (!d.duration || takesDuration));
  const nextMention = clause.mentions.find((m) => m.start > mention.start);
  const after = usable.find((d) => d.start >= mention.start);
  if (after && (!nextMention || after.start < nextMention.start)) return after;
  const before = usable.filter((d) => d.end <= mention.start).at(-1);
  // "HbA1c/lipid after 3 months": the date after the last one covers all.
  return before ?? after ?? null;
}

// ---------------------------------------------------------------------------
// Step 4: share refusals and dates across a list
// ---------------------------------------------------------------------------

/** Only mentions and joining words: an item in a list. */
function isListItem(clause: Clause): boolean {
  if (clause.mentions.length === 0) return false;
  const rest = blank(withoutMentions(clause), LIST_FILLER);
  return !/[\p{L}\p{N}]/u.test(rest);
}

const overrule = (clause: Clause, verdict: Verdict) => {
  for (const m of clause.mentions) if (clause.verdicts.get(m) === 'task') clause.verdicts.set(m, verdict);
};

function shareVerdicts(list: Clause[]): void {
  list.forEach((clause, i) => {
    if (clause.mentions.length > 0) shareWithinList(list, i);
    else applyToPrevious(list, i);
    // "If chest pain, ECG": the condition covers the rest of the sentence.
    if (STARTS_WITH_IF.test(clause.text)) {
      for (const later of list.slice(i + 1)) overrule(later, 'conditional');
    }
  });
}

function shareWithinList(list: Clause[], i: number): void {
  const clause = list[i]!;
  const verdict = [...clause.verdicts.values()].find((v) => v !== 'task' && v !== 'not_recognised');
  if (!verdict) return;
  // "HbA1c 8.2, lipid in 3 months": a number belongs to one test only.
  if (verdict === 'diagnosis_or_finding' && !WORD_RESULT.test(clause.text)) return;
  const lead = clause.text.slice(0, clause.mentions[0]!.start - clause.start);
  const wordCameFirst = (verdict === 'negated' && NEG_BEFORE.test(lead)) || (verdict === 'already_done' && DONE_BEFORE.test(lead));

  if (!wordCameFirst) {
    // "Flu and pneumococcal vaccine already taken": it covers the list before it.
    for (let j = i - 1; j >= 0 && list[j + 1]!.joinedBy !== 'break' && isListItem(list[j]!); j--) overrule(list[j]!, verdict);
    return;
  }
  // "No ECG, lipid or TSH": it covers what follows, when "and"/"or" closes the list.
  let j = i + 1;
  while (list[j] && list[j]!.joinedBy !== 'break' && isListItem(list[j]!) && list[j]!.dues.length === 0) j++;
  const items = list.slice(i + 1, j);
  const closed = items.some((c) => c.joinedBy === 'and' || c.mentions.length > 1);
  for (const item of items) {
    if (closed) overrule(item, verdict);
    else for (const m of item.mentions) item.flags.get(m)?.push('maybe_negated');
  }
}

const AGREED = /^\s*(?:(?:patient|pt|he|she|family)\s+)?(?:agreed|agrees|willing|consented|ok|okay|yes)(?![\p{L}])/iu;

/** A clause with no test of its own can still be about the ones before it: "ECG - not needed". */
function applyToPrevious(list: Clause[], i: number): void {
  const { text, dues } = list[i]!;
  if (!list[i - 1]?.mentions.length) return;
  if (AGREED.test(text)) {
    // "Counselled on flu vaccine - agreed"
    const before = list[i - 1]!;
    for (const m of before.mentions) if (before.verdicts.get(m) === 'conditional') before.verdicts.set(m, 'task');
    return;
  }
  const refused = NEG_AFTER.test(text) && !/^\s*no\s+(?!need)/iu.test(text);
  const done = DONE_AFTER.test(text) && !dues.some((d) => !d.calendar && (d.days ?? 0) > 0);
  const onlyIf = has(CONDITION, text) && !has(EARLIER, text) && !has(MEDICINE, text) && i === list.length - 1;
  const undated = blankSpans(text, list[i]!.start, dues);
  const measurable = list[i - 1]!.mentions.every((m) => m.kind !== 'vaccine' && !SESSIONS.includes(m.key));
  const result = measurable && list[i]!.joinedBy === 'break' && RESULT_AFTER.test(undated); // "ECG - normal"
  const verdict: Verdict | null =
    refused ? 'negated' : done ? 'already_done' : onlyIf ? 'conditional' : result ? 'diagnosis_or_finding' : null;
  if (!verdict) return;
  for (let j = i - 1; j >= 0; j--) {
    overrule(list[j]!, verdict);
    if (list[j]!.joinedBy === 'break' || !list[j - 1] || !isListItem(list[j - 1]!)) break;
  }
}

function shareDates(list: Clause[]): void {
  for (const clause of list) {
    for (const mention of clause.mentions) {
      const own = ownDue(clause, mention);
      if (own) clause.due.set(mention, { match: own, from: clause });
    }
  }
  list.forEach((clause, i) => {
    for (const mention of clause.mentions) {
      if (clause.due.has(mention) || clause.verdicts.get(mention) !== 'task') continue;
      const found = dateAhead(list, i, mention) ?? dateBehind(list, i, mention);
      if (found) clause.due.set(mention, found);
    }
  });
}

/** "HbA1c, lipid and TSH in 3 months": the date at the end covers the list. */
function dateAhead(list: Clause[], i: number, mention: Mention): DateSource | null {
  for (let j = i + 1; j < list.length; j++) {
    const next = list[j]!;
    if (next.mentions.length === 0) {
      const match = next.dues.find((d) => !d.past && !d.duration);
      // "Influenza vaccine - 0.5 ml IM - at home in 1 wk": the dose is part of the vaccine.
      const stops = mention.kind === 'vaccine' ? [ADVICE, FINDING, REPEAT, CONDITION] : [MEDICINE, ADVICE, FINDING, REPEAT, CONDITION];
      if (stops.some((p) => has(p, next.text))) return null;
      if (match) return { match, from: next };
      continue; // "Flu vaccine - at home, within 7 days"
    }
    const last = next.mentions.at(-1)!;
    if (next.joinedBy === 'break' || (last.key === 'follow_up_visit' && mention.key !== 'follow_up_visit')) return null;
    const source = next.due.get(last);
    if (source?.from === next) {
      // "Flu vaccine, HbA1c in 3 months" does not say when the vaccine is due.
      const sameList = next.joinedBy === 'and' || last.kind === mention.kind;
      const isOrder = next.verdicts.get(last) === 'task' && source.match.start >= last.start;
      return sameList && isOrder ? source : null;
    }
    if (!isListItem(next)) return null;
  }
  return null;
}

/** "After 3 months: HbA1c, lipid" and "in 3 months HbA1c and lipid". */
function dateBehind(list: Clause[], i: number, mention: Mention): DateSource | null {
  if (!isListItem(list[i]!)) return null;
  for (let j = i - 1; j >= 0; j--) {
    const previous = list[j]!;
    const match = previous.dues.find((d) => !d.past && !d.duration);
    // "Review in 3 months with HbA1c, KFT and ACR"
    const visitTest = previous.mentions.find((m) => m.key !== 'follow_up_visit' && m.kind === mention.kind && previous.due.has(m));
    if (previous.mentions[0]?.key === 'follow_up_visit' && visitTest && /\bwith\b/iu.test(previous.text)) return previous.due.get(visitTest)!;
    if (previous.mentions.length === 0) {
      const rest = blankSpans(previous.text, previous.start, previous.dues).replace(/[^\p{L}]/gu, '');
      return match && rest.length <= 4 ? { match, from: previous } : null;
    }
    const first = previous.mentions[0]!;
    if (match && match.end <= first.start) {
      return first.key !== 'follow_up_visit' && first.kind === mention.kind ? { match, from: previous } : null;
    }
    if (!isListItem(previous) || list[j + 1]!.joinedBy === 'break') return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Putting it together
// ---------------------------------------------------------------------------

export function extractPlan(note: string, today: IsoDate): Extraction {
  const tasks: ExtractedTask[] = [];
  const unmatched: Unmatched[] = [];
  const warnings = new Set<DraftWarning>();
  const vaccineNote = has(VACCINE_WORD, note);
  let previousMentions: Mention[] = [];
  let lastSentence: ExtractedTask[] = [];

  for (const sentence of sentences(note)) {
    const text = note.slice(sentence.start, sentence.end);
    if (INSTRUCTION_LIKE.test(text)) {
      warnings.add('instruction_like_text_ignored');
      unmatched.push({ text, ...sentence, why: 'not_recognised' });
      continue;
    }
    const mentions = findMentions(note, sentence, vaccineNote);
    const list = splitClauses(note, sentence, mentions, today);
    list.forEach(judgeClause);
    shareVerdicts(list);
    shareDates(list);
    if (mentions.length === 0 && CALL_OFF.test(text) && lastSentence.length > 0) {
      // "Due for flu and pneumonia vaccine. Defer both."
      for (const task of lastSentence) {
        tasks.splice(tasks.indexOf(task), 1);
        unmatched.push({ text: task.quote, start: task.start, end: task.end, why: 'negated' });
      }
      lastSentence = [];
      continue;
    }
    if (mentions.length === 0 && lendDate(note, today, list, tasks, lastSentence)) continue;
    const firstTask = tasks.length;

    const seen: Mention[] = [];
    const usedForDate = new Set(list.flatMap((c) => [...c.due.values()].map((d) => d.from)));
    for (const clause of list) {
      const repeated = clause.mentions.length === 0 ? repeatOf(clause, seen, previousMentions) : [];
      for (const mention of repeated) {
        const match = clause.dues.find((d) => !d.past && !d.duration)!;
        const start = mention.start >= sentence.start ? mention.start : clause.start;
        tasks.push(build(note, today, mention, { start, end: clause.end }, match, repeated.length > 1 ? ['low_confidence'] : [], 0.8));
      }
      for (const mention of clause.mentions) {
        if (clause.verdicts.get(mention) !== 'task') continue;
        const due = clause.due.get(mention);
        tasks.push(build(note, today, mention, taskSpan(note, clause, mention, due?.from), due?.match ?? null, clause.flags.get(mention) ?? []));
      }
      if (repeated.length === 0 && !(clause.mentions.length === 0 && usedForDate.has(clause))) collectUnmatched(note, clause, unmatched);
      seen.push(...clause.mentions);
    }
    if (mentions.length > 0) previousMentions = mentions;
    lastSentence = tasks.slice(firstTask);
  }

  tieToFollowUp(note, tasks);
  const kept = dedupe(tasks);
  if (kept.length === 0) warnings.add('no_tasks_found');
  return { tasks: kept, unmatched: joinNeighbours(note, unmatched), warnings: [...warnings] };
}

/** "Repeat after 3 months" with no test named: what came just before. */
function repeatOf(clause: Clause, seen: Mention[], previous: Mention[]): Mention[] {
  const dated = clause.dues.some((d) => !d.past && !d.duration && (d.days !== null || d.unclear));
  const about = seen.length > 0 ? seen : previous;
  // "Dose 2 due in 2 months" after a vaccine is not a medicine dose.
  const isMedicine = has(MEDICINE, clause.text) && about.at(-1)?.kind !== 'vaccine';
  if (!dated || !has(REPEAT, clause.text) || isMedicine || has(NEG_ANY, clause.text) || has(CONDITION, clause.text)) return [];
  const pool = about.filter((m) => m.key !== 'follow_up_visit');
  const meansAll = /\b(?:both|all|these|them|same|labs?|tests?|reports?|investigations?)\b/iu.test(clause.text);
  return meansAll || seen.length === 0 ? pool : pool.slice(-1);
}

const CALL_OFF = /^\s*(?:defer|hold|postpone|skip|cancel|avoid|withhold|not)\s+(?:off\s+)?(?:both|all|it|this|these|them|for\s+now|now)(?![\p{L}])/iu;
const DO_IT = /^\s*(?:(?:please|pls|kindly|to|both|all|patient)\s+)*(?:do|get|take|give|book|send|come|karwa\w*|kara\w*)(?![\p{L}])/iu;

/** "HbA1c still not done! Pls do in 3 days": the next sentence only gives the date. */
function lendDate(note: string, today: IsoDate, list: Clause[], tasks: ExtractedTask[], last: ExtractedTask[]): boolean {
  const [clause] = list;
  if (list.length !== 1 || !clause || !DO_IT.test(clause.text) || has(MEDICINE, clause.text) || has(CONDITION, clause.text)) return false;
  const due = clause.dues.find((d) => !d.past && !d.duration && d.days !== null);
  const undated = last.filter((t) => !t.dueOn && t.flags.includes('due_not_stated'));
  if (!due || undated.length === 0) return false;
  for (const task of undated) {
    task.end = clause.end;
    task.quote = note.slice(task.start, task.end);
    task.dueInDays = due.calendar ? null : due.days;
    task.dueOn = dueDate(due.days, today);
    task.flags = task.flags.filter((f) => f !== 'due_not_stated');
  }
  return tasks.length > 0;
}

/** The words that ordered this task, without a medicine that shares the clause. */
function taskSpan(note: string, clause: Clause, mention: Mention, dateFrom: Clause | undefined): Span {
  let { start, end } = clause;
  if (mention.kind !== 'vaccine') {
    for (const m of medicinesIn(clause)) {
      const at = clause.start + m.start;
      if (at < mention.start) start = Math.max(start, Math.min(clause.start + m.end, mention.start));
      else end = Math.min(end, at);
    }
  }
  if (dateFrom && dateFrom !== clause) {
    start = Math.min(start, dateFrom.start);
    end = Math.max(end, dateFrom.end);
  }
  return trim(note, start, end) ?? { start: mention.start, end: mention.end };
}

function build(
  note: string, today: IsoDate, mention: Mention, span: Span, due: DueMatch | null, given: SuggestionFlag[], base = 0.95,
): ExtractedTask {
  const flags = new Set(given);
  if (due?.unclear) flags.add('due_unclear');
  else if (!due || due.days === null) flags.add('due_not_stated');
  if (due?.repeats) flags.add('repeats');

  // Confidence is a fixed penalty table, not a probability.
  let confidence = base;
  if (flags.has('due_unclear') || flags.has('due_not_stated')) confidence -= 0.1;
  if (mention.key === 'custom') confidence -= 0.15;
  if (mention.weak) confidence -= 0.1;
  if (flags.has('maybe_negated')) confidence -= 0.35;
  if (flags.has('conditional')) confidence -= 0.2;
  if (flags.has('low_confidence')) confidence -= 0.2;
  if (confidence < 0.6) flags.add('low_confidence');

  const ownWords = note.slice(mention.start, mention.end).replace(/\s+/g, ' ');
  return {
    templateKey: mention.key,
    kind: mention.kind,
    ...(mention.key === 'custom' ? { customTitle: ownWords[0]!.toUpperCase() + ownWords.slice(1) } : {}),
    ...span,
    quote: note.slice(span.start, span.end),
    dueInDays: due && !due.calendar ? due.days : null,
    dueOn: due ? dueDate(due.days, today) : null,
    confidence: Math.round(Math.max(0.2, confidence) * 100) / 100,
    flags: [...flags],
  };
}

/** "Review in 2 weeks with reports": undated tests are needed by that visit. */
function tieToFollowUp(note: string, tasks: ExtractedTask[]): void {
  const visit = tasks.find((t) => t.templateKey === 'follow_up_visit' && t.dueOn);
  if (!visit) return;
  const wantsReports = WITH_REPORTS.test(note.slice(visit.start, visit.end + 60).split(/[\n;.]/)[0]!);
  for (const task of tasks) {
    if (task === visit || task.dueOn || !task.flags.includes('due_not_stated')) continue;
    const saysNextVisit = /(?:at|before|by|on|during|till|until|agl[ie])\s+(?:the\s+)?(?:next|follow[- ]?up|review|visit|baar)/iu.test(task.quote);
    if (saysNextVisit || (wantsReports && task.kind === 'test')) {
      task.dueOn = visit.dueOn;
      task.flags = [...task.flags.filter((f) => f !== 'due_not_stated'), 'due_from_followup'];
    }
  }
}

/** The same task twice: keep both only when the dates differ ("now, and again in 3 months"). */
function dedupe(tasks: ExtractedTask[]): ExtractedTask[] {
  const kept: ExtractedTask[] = [];
  for (const task of tasks) {
    const twin = kept.findIndex(
      (k) =>
        k.templateKey === task.templateKey &&
        k.customTitle?.toLowerCase() === task.customTitle?.toLowerCase() &&
        (!k.dueOn || !task.dueOn || k.dueOn === task.dueOn),
    );
    if (twin < 0) kept.push(task);
    else if (!kept[twin]!.dueOn && task.dueOn) kept[twin] = task;
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** "Cr 1.3", "68 yr F" */
const MEASURED = /^\s*(?:[\p{L}.]+\s+){0,2}[\p{L}.]+\s*[:=]?\s*[<>]?\d+(?:[./]\d+)?\s*(?:%|[\p{L}/]+)?\s*$|^\s*\d{2,3}\s*(?:years?|yrs?|y)?\s*\/?\s*(?:old\s*)?(?:m|f|male|female)\s*$/iu;

function collectUnmatched(note: string, clause: Clause, out: Unmatched[]): void {
  const add = (span: Span | null, why: UnmatchedWhy) => {
    if (!span) return;
    const text = note.slice(span.start, span.end);
    if (!/[\p{L}\p{N}]/u.test(clause.text)) return; // fully understood, for example "never had"
    if (LABEL.test(text) || !/[\p{L}\p{N}]/u.test(text)) return;
    out.push({ text, start: span.start, end: span.end, why });
  };
  const medicineAt = medicinesIn(clause)[0]?.start ?? -1;
  const task = clause.mentions.find((m) => clause.verdicts.get(m) === 'task');
  if (task) {
    // A medicine in the same clause as a task still has to be shown as left out.
    if (medicineAt < 0 || task.kind === 'vaccine') return;
    const at = clause.start + medicineAt;
    add(at < task.start ? trim(note, clause.start, task.start) : trim(note, at, clause.end), 'medicine_left_to_prescription');
    return;
  }
  const verdict = [...clause.verdicts.values()][0];
  if (medicineAt >= 0) add(clause, 'medicine_left_to_prescription');
  else if (verdict && verdict !== 'task') add(clause, verdict);
  else if (has(CONDITION, clause.text)) add(clause, 'conditional');
  else if (has(HISTORY, clause.text)) add(clause, 'diagnosis_or_finding');
  else if (has(ADVICE, clause.text)) add(clause, 'advice_not_tracked');
  else if (has(FINDING, clause.text) || MEASURED.test(clause.text)) add(clause, 'diagnosis_or_finding');
  else add(clause, 'not_recognised');
}

/** Merge neighbours with the same reason, so the doctor reads phrases, not fragments. */
function joinNeighbours(note: string, items: Unmatched[]): Unmatched[] {
  const out: Unmatched[] = [];
  for (const item of items) {
    const last = out.at(-1);
    const joined = last && last.why === item.why && item.start >= last.end;
    if (joined && /^[ ,&+]*(?:(?:and|aur)\s+)?$/iu.test(note.slice(last.end, item.start))) {
      last.end = item.end;
      last.text = note.slice(last.start, last.end);
    } else {
      out.push({ ...item });
    }
  }
  return out;
}

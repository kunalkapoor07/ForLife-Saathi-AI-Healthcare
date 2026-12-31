import { compactPhone, indiaDialCode, patientPhonePattern } from '../../../shared/patientPhone.ts';
import type { Lang, LivesWith, PatientSummary } from '../../../shared/types.ts';

/** Reading a list of patients that a clinic kept in a spreadsheet, saved as CSV. Nothing here talks to the server. */
export interface ListRow { line: number; name: string; age: number | null; language: Lang; livesWith: LivesWith; phone: string; about: string; problem: string | null; already: boolean }
export const MAX_ROWS = 100;
export const COLUMNS = ['name', 'age', 'language', 'lives with', 'phone', 'notes'] as const;
type Column = (typeof COLUMNS)[number];

const ALSO: Record<string, Column> = {
  'patient': 'name', 'patient name': 'name', 'full name': 'name', 'age (years)': 'age', 'lang': 'language', 'lives': 'lives with', 'living with': 'lives with',
  'mobile': 'phone', 'mobile number': 'phone', 'phone number': 'phone', 'note': 'notes', 'about': 'notes',
};
const LANGUAGE: Record<string, Lang> = { en: 'en', english: 'en', hi: 'hi', hindi: 'hi', kn: 'kn', kannada: 'kn' };
const LIVES: Record<string, LivesWith> = { alone: 'alone', spouse: 'spouse', husband: 'spouse', wife: 'spouse', family: 'family', children: 'family' };

/** Cells may hold commas, line breaks and doubled quotes when they stand in quotes. Excel in India may also write semicolons or tabs. */
export function readCsv(text: string): { line: number; cells: string[] }[] {
  const clean = text.replace(/^\uFEFF/, '');
  const head = clean.split(/\r?\n/, 1)[0] ?? '';
  const comma = [',', ';', '\t'].reduce((best, mark) => (head.split(mark).length > head.split(best).length ? mark : best));
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [], cell = '', quoted = false, line = 1, start = 1;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ line: start, cells });
    cells = []; cell = '';
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (ch === '\n') line++;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (clean[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (ch === comma) { cells.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { endRow(); start = line; }
    else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
}

const same = (name: string) => name.trim().toLocaleLowerCase().replace(/\s+/g, ' ');

/** `needsPhone`: a permanent clinic stores phone numbers. The demo never does, so there the column is ignored. */
export function readPatientList(text: string, known: Pick<PatientSummary, 'name' | 'age' | 'phone'>[], needsPhone: boolean): { rows: ListRow[]; error: string | null; ignored: string[] } {
  const [head, ...body] = readCsv(text);
  const none = { rows: [], ignored: [] };
  if (!head) return { ...none, error: 'The file is empty.' };
  const names = head.cells.map((c) => { const plain = c.toLowerCase().replaceAll('_', ' '); return (COLUMNS as readonly string[]).includes(plain) ? (plain as Column) : ALSO[plain] ?? null; });
  const missing = (['name', 'age', ...(needsPhone ? ['phone'] : [])] as Column[]).filter((c) => !names.includes(c));
  if (missing.length) return { ...none, error: `The first row has to name the columns. Missing: ${missing.join(', ')}.` };
  if (body.length === 0) return { ...none, error: 'There are no patients under the first row.' };
  if (body.length > MAX_ROWS) return { ...none, error: `The file has ${body.length} patients. ${MAX_ROWS} is the most a clinic can hold here.` };

  const people = new Set(known.map((p) => `${same(p.name)}|${p.age}`));
  const phones = new Set(needsPhone ? known.map((p) => compactPhone(p.phone)) : []);
  const rows = body.map(({ line, cells }): ListRow => {
    const get = (c: Column) => cells[names.indexOf(c)] ?? '';
    const name = get('name'), about = get('notes');
    const age = /^\d{1,3}$/.test(get('age')) ? Number(get('age')) : null;
    const language = get('language') ? LANGUAGE[get('language').toLowerCase()] : 'hi';
    const livesWith = get('lives with') ? LIVES[get('lives with').toLowerCase()] : 'family';
    const typed = compactPhone(get('phone'));
    const phone = !needsPhone ? '' : /^\d{10}$/.test(typed) ? indiaDialCode + typed : /^91\d{10}$/.test(typed) ? `+${typed}` : typed;
    const problem = !name ? 'No name'
      : name.length > 120 ? 'The name is longer than 120 letters'
      : age === null || age < 18 || age > 120 ? 'Age has to be a number from 18 to 120'
      : !language ? `Language “${get('language')}” is not English, Hindi or Kannada`
      : !livesWith ? `Lives with “${get('lives with')}” is not alone, spouse or family`
      : needsPhone && !patientPhonePattern.test(phone) ? 'The phone number needs 10 digits after +91'
      : about.length > 500 ? 'The notes are longer than 500 letters' : null;
    const person = `${same(name)}|${age}`;
    const already = !problem && (people.has(person) || (needsPhone && phones.has(phone)));
    if (!problem) { people.add(person); if (needsPhone) phones.add(phone); }
    return { line, name, age, language: language ?? 'hi', livesWith: livesWith ?? 'family', phone, about, problem, already };
  });
  return { rows, error: null, ignored: head.cells.filter((c, i) => c && !names[i]) };
}

export const exampleList = (withPhone: boolean) => [
  withPhone ? 'name,age,language,lives with,phone,notes' : 'name,age,language,lives with,notes',
  `Asha Example,72,Hindi,family,${withPhone ? '+919000000001,' : ''}Prefers morning calls`,
  `Gopal Example,68,Kannada,spouse,${withPhone ? '+919000000002,' : ''}`,
].join('\r\n') + '\r\n';

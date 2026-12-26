import type { IsoDate, VaccineDose, VaccineItem, VaccineKey } from '../../shared/types.ts';
import { addMonths, daysBetween } from './dates.ts';

/**
 * Which vaccines a doctor may want to discuss with one patient. Fixed rules on age and
 * past doses only: no condition, medicine or price takes part, and no model.
 *
 * The rules follow one Indian consensus. Other Indian advice differs, for example on the
 * age for the pneumonia vaccine, so a clinician must approve them before real use. The
 * result is a prompt for the doctor, never an instruction to the patient.
 */
export const VACCINE_SOURCE = {
  name: 'IMA consensus on adult immunisation, 2026',
  url: 'https://www.ima-india.org/ima/pdfdata/unified-consensus-on-adult-immunization-2026.pdf',
};

export const VACCINES: VaccineKey[] = ['flu_vaccine', 'pneumococcal_vaccine', 'shingles_vaccine'];
const FROM_AGE = 50;
const SHINGLES_DOSES = 2;
/** A repeat shows this long before it is due, so it can be planned at a visit. */
export const COMING_UP_DAYS = 30;

type Found = Pick<VaccineItem, 'dose' | 'dueOn' | 'reason'>;

function judge(vaccine: VaccineKey, age: number, given: VaccineDose[], today: IsoDate): Found | null {
  const last = given.at(-1);
  if (vaccine === 'flu_vaccine') {
    if (!last) return { dose: 1, dueOn: null, reason: 'Advised every year for adults. No flu vaccine is recorded.' };
    return { dose: given.length + 1, dueOn: addMonths(last.on, 12), reason: 'Advised every year for adults.' };
  }
  // A course that was started is finished whatever the age.
  if (!last) {
    if (age < FROM_AGE) return null;
    return vaccine === 'shingles_vaccine'
      ? { dose: 1, dueOn: null, reason: `Advised from age ${FROM_AGE}, as two doses. No dose is recorded.` }
      : { dose: 1, dueOn: null, reason: `Advised from age ${FROM_AGE}. No pneumonia vaccine is recorded.` };
  }
  if (given.length > 1) return null;
  if (vaccine === 'shingles_vaccine') {
    const late = today > addMonths(last.on, 6);
    return {
      dose: SHINGLES_DOSES, dueOn: addMonths(last.on, 2),
      reason: `Second dose, advised 2 to 6 months after the first.${late ? ' More than 6 months have passed.' : ''}`,
    };
  }
  return {
    dose: 2, dueOn: addMonths(last.on, 12),
    reason: 'Check which vaccine was given. After PCV13, a second one (PPSV23) is advised a year later. After PCV20, nothing more is needed.',
  };
}

/** `given` may be in any order. Two records of the same vaccine on one day are one dose. */
export function vaccineItem(vaccine: VaccineKey, age: number, given: VaccineDose[], today: IsoDate): Omit<VaccineItem, 'title'> | null {
  const doses = [...new Map(given.map((d) => [d.on, d])).values()].sort((a, b) => a.on.localeCompare(b.on));
  const found = judge(vaccine, age, doses, today);
  if (!found) return null;
  const wait = found.dueOn ? daysBetween(today, found.dueOn) : 0;
  if (wait > COMING_UP_DAYS) return null;
  return { vaccine, ...found, status: wait > 0 ? 'coming_up' : 'due', last: doses.at(-1) ?? null, source: VACCINE_SOURCE };
}

/** One rule for who can be booked when. The server enforces it and the booking form shows it. */

export const VISIT_MINUTES = [10, 15, 20, 30, 45, 60, 90] as const;
export const USUAL_MINUTES = 30;

export interface VisitTime { slot: string; minutes: number }
export interface BookedSlot extends VisitTime { patientId: string; doctorId?: string | null }
export type SlotProblem = 'blocked' | 'patient_busy' | 'doctor_busy' | 'unassigned_busy' | 'clinic_full';

export const SLOT_PROBLEM: Record<SlotProblem, string> = {
  blocked: 'This time is blocked by the clinic.',
  patient_busy: 'This patient already has an appointment at that time.',
  doctor_busy: 'This doctor already has an appointment at that time.',
  unassigned_busy: 'The unassigned schedule already has an appointment at that time.',
  clinic_full: 'Every doctor already has an appointment at that time.',
};

/** Minutes after midnight for 'HH:MM'. */
export const minuteOf = (slot: string) => Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5));
const covers = (visit: VisitTime, minute: number) => minuteOf(visit.slot) <= minute && minute < minuteOf(visit.slot) + visit.minutes;
/** A visit counts as over once its booked time has ended, whether or not the clinic has recorded what happened. `now` is 'HH:MM' in India. */
export const visitOver = (visit: { day: string } & VisitTime, today: string, now: string) =>
  visit.day < today || (visit.day === today && minuteOf(visit.slot) + visit.minutes <= minuteOf(now));
/** A visit that starts exactly when another ends does not overlap it. */
const overlaps = (a: VisitTime, b: VisitTime) => covers(a, minuteOf(b.slot)) || covers(b, minuteOf(a.slot));

/**
 * `booked` holds the other booked visits of that day, `blocked` its blocked times.
 * An unassigned visit still needs a doctor, so the visits running at any one moment
 * may not outnumber the clinic's active doctors. A clinic with no doctor yet can hold one.
 */
export function slotProblem(
  wanted: { patientId: string; doctorId: string | null } & VisitTime,
  day: { blocked: string[]; booked: BookedSlot[]; doctors: number },
): SlotProblem | null {
  if (day.blocked.some((time) => covers(wanted, minuteOf(time)))) return 'blocked';
  const same = day.booked.filter((b) => overlaps(wanted, b));
  if (same.some((b) => b.patientId === wanted.patientId)) return 'patient_busy';
  if (same.some((b) => (b.doctorId ?? null) === wanted.doctorId)) return wanted.doctorId ? 'doctor_busy' : 'unassigned_busy';
  // The busiest moment is always the start of the wanted visit or of one that overlaps it.
  const moments = [wanted, ...same].map((v) => minuteOf(v.slot)).filter((m) => covers(wanted, m));
  const busiest = Math.max(...moments.map((m) => same.filter((b) => covers(b, m)).length));
  if (busiest >= Math.max(1, day.doctors)) return 'clinic_full';
  return null;
}

/** Days are 0 (Sunday) to 6 (Saturday), as in `Date.getUTCDay`. */
export interface OpeningHours { days: number[]; opens: string; closes: string }
export interface ClinicSchedule { hours: OpeningHours | null; closedDays: string[] }
export type HoursProblem = 'closed_date' | 'closed_weekday' | 'outside_hours';

/** Only a warning. Staff may still book a visit outside the usual hours. */
export function hoursProblem(schedule: ClinicSchedule, visit: { day: string } & VisitTime): HoursProblem | null {
  if (schedule.closedDays.includes(visit.day)) return 'closed_date';
  if (!schedule.hours) return null;
  if (!schedule.hours.days.includes(new Date(`${visit.day}T00:00:00Z`).getUTCDay())) return 'closed_weekday';
  const start = minuteOf(visit.slot);
  return start < minuteOf(schedule.hours.opens) || start + visit.minutes > minuteOf(schedule.hours.closes) ? 'outside_hours' : null;
}

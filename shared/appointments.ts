/** One rule for who can be booked when. The server enforces it and the booking form shows it. */

export interface BookedSlot { patientId: string; doctorId?: string | null }
export type SlotProblem = 'blocked' | 'patient_busy' | 'doctor_busy' | 'unassigned_busy' | 'clinic_full';

export const SLOT_PROBLEM: Record<SlotProblem, string> = {
  blocked: 'This time is blocked by the clinic.',
  patient_busy: 'This patient already has an appointment at that time.',
  doctor_busy: 'This doctor already has an appointment at that time.',
  unassigned_busy: 'The unassigned schedule already has an appointment at that time.',
  clinic_full: 'Every doctor already has an appointment at that time.',
};

/**
 * `booked` holds the other booked visits at exactly this day and time.
 * An unassigned visit still needs a doctor, so all visits together may not
 * outnumber the clinic's active doctors. A clinic with no doctor yet can hold one.
 */
export function slotProblem(
  wanted: { patientId: string; doctorId: string | null },
  slot: { blocked: boolean; booked: BookedSlot[]; doctors: number },
): SlotProblem | null {
  if (slot.blocked) return 'blocked';
  if (slot.booked.some((b) => b.patientId === wanted.patientId)) return 'patient_busy';
  if (slot.booked.some((b) => (b.doctorId ?? null) === wanted.doctorId)) return wanted.doctorId ? 'doctor_busy' : 'unassigned_busy';
  if (slot.booked.length >= Math.max(1, slot.doctors)) return 'clinic_full';
  return null;
}

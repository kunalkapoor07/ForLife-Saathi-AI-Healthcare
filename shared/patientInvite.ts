export const clinicInvitePattern = /^[0-9A-F]{12}$/i;
export const patientInvitePattern = /^[A-Za-z0-9_\u002D]{43}$/;
export const inviteInputPattern = '[0-9A-Fa-f]{12}|[A-Za-z0-9_\\u002D]{43}';

export function normalizePatientInvite(input: string): string | null {
  const value = input.trim();
  if (clinicInvitePattern.test(value)) return value.toUpperCase();
  return patientInvitePattern.test(value) ? value : null;
}

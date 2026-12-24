export const indiaDialCode = '+91';
export const indianPhoneHint = 'Enter 10 digits after +91.';
export const patientPhonePattern = /^(?:\+91[0-9]{10}|\+(?!91)[1-9][0-9]{7,14}|[0-9]{10})$/;

export function compactPhone(value: string): string {
  return value.replace(/[\s()-]/g, '');
}

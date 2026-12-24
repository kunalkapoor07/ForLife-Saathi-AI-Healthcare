import { useId } from 'react';
import { compactPhone, indiaDialCode, indianPhoneHint, patientPhonePattern } from '../../../shared/patientPhone.ts';

export function PatientPhoneField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();

  return <div>
    <label htmlFor={id}>{label}</label>
    <input
      id={id}
      className="field"
      type="tel"
      autoComplete="tel"
      required
      pattern={patientPhonePattern.source}
      aria-describedby={id + '-hint'}
      value={value}
      onFocus={event => {
        if (value === indiaDialCode) event.currentTarget.setSelectionRange(value.length, value.length);
      }}
      onChange={event => onChange(compactPhone(event.target.value))}
      onPaste={event => {
        const pasted = compactPhone(event.clipboardData.getData('text'));
        if (pasted.startsWith('+')) {
          event.preventDefault();
          onChange(pasted);
        }
      }}
    />
    <span id={id + '-hint'} className="text-sm text-soft">{indianPhoneHint}</span>
  </div>;
}

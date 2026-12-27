import { useId } from 'react';
import { compactPhone, indiaDialCode, indianPhoneHint, patientPhonePattern } from '../../../shared/patientPhone.ts';

export function PatientPhoneField({ label, value, onChange, required = true, hint = indianPhoneHint, className = 'field' }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  className?: string;
}) {
  const id = useId();

  return <div>
    <label htmlFor={id}>{label}</label>
    <input
      id={id}
      className={className}
      type="tel"
      autoComplete={required ? 'tel' : 'off'}
      required={required}
      pattern={patientPhonePattern.source}
      aria-describedby={id + '-hint'}
      value={value}
      onFocus={event => {
        const input=event.currentTarget;
        if (value === indiaDialCode && input.selectionStart === input.selectionEnd) input.setSelectionRange(value.length, value.length);
      }}
      onChange={event => {
        const number=compactPhone(event.target.value);
        // Some browsers append autofilled international numbers to the default prefix.
        onChange(number.startsWith(indiaDialCode+'+')?number.slice(indiaDialCode.length):number);
      }}
      onPaste={event => {
        const pasted = compactPhone(event.clipboardData.getData('text'));
        if (pasted.startsWith('+')) {
          event.preventDefault();
          onChange(pasted);
        }
      }}
    />
    <span id={id + '-hint'} className="text-sm text-soft">{hint}</span>
  </div>;
}

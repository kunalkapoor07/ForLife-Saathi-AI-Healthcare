import { useId, useState, type ReactNode } from 'react';
import type { Lang } from '../../../shared/types.ts';
import { clinicPasswordRules } from '../../../shared/signup.ts';
import { Icon } from '../ui/icons.tsx';
import { ACCOUNT_WORDS } from './accountWords.ts';

export const passwordMeetsRules = (password: string) => clinicPasswordRules.every(rule => rule.met(password));

/** A password box with its own show button. With `rules`, it lists what a new password needs and ticks each one off. */
export function PasswordField({ lang, label, value, onChange, show, onShow, rules = false, error, autoComplete }: {
  lang: Lang; label: ReactNode; value: string; onChange: (value: string) => void; show: boolean;
  /** Leave out on a second box that follows the first one's show button. */
  onShow?: (show: boolean) => void;
  rules?: boolean; error?: string; autoComplete: 'new-password' | 'current-password';
}) {
  const w = ACCOUNT_WORDS[lang], id = useId();
  const [caps, setCaps] = useState(false);
  const described = [rules && id + 'rules', error && id + 'error'].filter(Boolean).join(' ') || undefined;
  return <div>
    <label htmlFor={id}>{label}</label>
    <div className="relative">
      <input id={id} className={`field min-h-12 ${onShow ? 'pr-13' : ''}`} required type={show ? 'text' : 'password'} autoComplete={autoComplete} maxLength={128}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        aria-invalid={!!error || undefined} aria-describedby={described} value={value} onChange={e => onChange(e.target.value)}
        onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} onBlur={() => setCaps(false)} />
      {onShow && <button type="button" role="switch" aria-checked={show} aria-label={w.show} title={w.show} onClick={() => onShow(!show)}
        className="absolute top-0 right-0 inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-pen"><Icon name={show ? 'eyeOff' : 'eye'} /></button>}
    </div>
    {caps && <p role="status" className="m-0 mt-1 text-sm font-semibold">{w.capsLock}</p>}
    {rules && <ul id={id + 'rules'} className="m-0 mt-2 grid list-none gap-1 p-0 text-sm">{clinicPasswordRules.map((rule, i) => {
      const met = rule.met(value);
      return <li key={rule.label} className={met ? 'font-semibold text-leaf' : 'text-soft'}>
        <span aria-hidden="true">{met ? '✓' : '○'} </span><span className="sr-only">{met ? w.met : w.required}: </span>{w.rules[i]}
      </li>;
    })}</ul>}
    {error && <p id={id + 'error'} role="alert" className="m-0 mt-1 text-sm font-semibold">{error}</p>}
  </div>;
}

import { useState } from 'react';
import type { UiKey } from '../../../shared/i18n.ts';
import type { HelpReason, PatientMove, PatientTask } from '../../../shared/types.ts';
import { toFailure } from '../lib/useLoad.ts';
import type { ApiFailure } from '../lib/http.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { PatientError, PatientSheet } from './parts.tsx';
import type { PatientCtx } from './usePatient.ts';

export type Flow = 'done' | 'elsewhere' | 'help' | 'notnow' | 'arranged';
interface Step { to: PatientMove; helpReason?: HelpReason; note?: string; label: string; sent: UiKey }
/** `detail` says who acts next, where `text` does not already. */
export interface Notice { text: string; detail?: string; undoTaskId?: string }

const HELP: Array<{ r: HelpReason; icon: IconName }> = [
  { r: 'transport', icon: 'bus' },
  { r: 'alone', icon: 'people' },
  { r: 'cost', icon: 'rupee' },
  { r: 'not_clear', icon: 'help' },
  { r: 'fear', icon: 'worry' },
  { r: 'other', icon: 'dots' },
];

function Choice({ icon, children, onClick, disabled }: { icon: IconName; children: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="btn btn-xl w-full justify-start text-left" onClick={onClick} disabled={disabled}>
      <Icon name={icon} /> {children}
    </button>
  );
}

const CHANGE = { en: 'Choose something else', hi: 'कुछ और चुनें', kn: 'ಬೇರೆ ಆಯ್ಕೆಮಾಡಿ' };

/** One question at a time, and nothing is sent until the person has said yes to it. */
export function TaskFlow({ flow, task, ctx, preset, onClose, onSent }: {
  flow: Flow; task: PatientTask; ctx: PatientCtx; preset?: HelpReason; onClose: () => void; onSent: (n: Notice) => void;
}) {
  const { t, api, home, lang } = ctx;
  const helpStep = (r: HelpReason): Step => ({ to: 'needs_help', helpReason: r, label: t(`help_${r}`), sent: r === 'feel_fine' ? 'sentFine' : 'sentHelp' });
  const [step, setStep] = useState<Step | null>(() => {
    if (flow === 'help' && preset) return helpStep(preset);
    if (flow === 'arranged') return { to: 'arranged', label: t('careArranged'), sent: 'careSentArranged' };
    if (flow === 'elsewhere') return { to: 'done_elsewhere', label: t('careDoneElsewhere'), sent: 'sentElsewhere' };
    return null;
  });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);

  const told = (s: Step, after: PatientTask): Notice => ({
    text: t(s.sent),
    ...(after.step === 'waiting_for_clinic' ? { detail: t(`state_${after.state}`) } : {}),
    ...(after.allowed.includes('undo') ? { undoTaskId: task.id } : {}),
  });

  async function send(s: Step) {
    setBusy(true);
    setError(null);
    try {
      onSent(told(s, await api.move(task.id, s.to, s.helpReason, s.note ?? (note.trim() || undefined))));
    } catch (e) {
      const f = toFailure(e);
      if (f.status === 409) {
        // The first try may have reached the clinic while its reply was lost. Only the clinic's own record says so.
        const now = await api.home(lang).then((h) => h.tasks.find((x) => x.id === task.id), () => undefined);
        onSent(now?.state === s.to ? told(s, now) : { text: t('alreadyChanged') });
      }
      else { setError(f); setStep(s); setBusy(false); }
    }
  }

  const can = (m: PatientMove) => task.allowed.includes(m);
  const name = <p className="patient-flow-task">{task.title}</p>;

  if (step) {
    const title = step.to === 'arranged' ? 'careConfirmArranged' : step.to === 'declined' ? 'confirmDeclineTitle' : step.to === 'needs_help' ? (step.helpReason === 'feel_fine' ? 'confirmTell' : 'confirmHelpTitle') : 'confirmTell';
    const yes = step.to === 'declined' ? 'confirmDeclineYes' : step.to === 'needs_help' && step.helpReason !== 'feel_fine' ? 'confirmHelpYes' : 'confirmTellYes';
    return (
      <PatientSheet title={t(title)} lang={lang} backLabel={t('goBack')} disabled={busy} onClose={onClose}>
        {name}
        <div className="patient-chosen">
          <p><Icon name="check" size="1.4em" />{step.label}</p>
          {(flow === 'help' || flow === 'notnow') && <button className="btn" disabled={busy} onClick={() => { setStep(null); setError(null); }}>{CHANGE[lang]}</button>}
        </div>
        {step.to === 'declined' && <p>{t('confirmDeclineBody')}</p>}
        {step.to === 'arranged' && <p>{t('careConfirmArrangedBody', { name: home.patient.name })}</p>}
        {step.to === 'needs_help' && !step.note && (
          <label className="mb-4 block">
            <span className="mb-1 block">{t('helpNote')}</span>
            <textarea className="field" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        {error && <div className="mb-3"><PatientError error={error} t={t} /></div>}
        <div className="grid gap-3">
          <button className={`btn btn-xl ${step.to === 'needs_help' ? 'btn-help' : 'btn-pen'}`} disabled={busy} onClick={() => void send(step)}>{busy ? t('askThinking') : t(error ? 'retry' : yes)}</button>
        </div>
      </PatientSheet>
    );
  }

  if (flow === 'done') {
    return (
      <PatientSheet answersAtOnce title={t('whereDoneTitle')} lang={lang} backLabel={t('goBack')} disabled={busy} onClose={onClose}>
        {name}
        <p className="mt-0">{t('whereDoneBody')}</p>
        <div className="grid gap-3">
          <Choice icon="clinic" disabled={busy || !can('done_reported')} onClick={() => void send({ to: 'done_reported', label: t('doneHere'), sent: 'sentDone' })}>{t('doneHere')}</Choice>
          <Choice icon="pin" disabled={busy || !can('done_elsewhere')} onClick={() => void send({ to: 'done_elsewhere', label: t('doneElsewhere'), sent: 'sentElsewhere' })}>{t('doneElsewhere')}</Choice>
        </div>
      </PatientSheet>
    );
  }
  if (flow === 'notnow') {
    return (
      <PatientSheet title={t('notNowTitle')} lang={lang} backLabel={t('goBack')} disabled={busy} onClose={onClose}>
        {name}
        <p className="mt-0">{t('notNowSub')}</p>
        <div className="grid gap-3">
          {can('needs_help') && <Choice icon="fine" onClick={() => setStep(helpStep('feel_fine'))}>{t('help_feel_fine')}</Choice>}
          {can('needs_help') && <Choice icon="later" onClick={() => setStep({ to: 'needs_help', helpReason: 'other', note: 'Wants to do it later', label: t('notNowLater'), sent: 'sentFine' })}>{t('notNowLater')}</Choice>}
          {can('declined') && <Choice icon="close" onClick={() => setStep({ to: 'declined', label: t('dontWant'), sent: 'sentDecline' })}>{t('dontWant')}</Choice>}
        </div>
      </PatientSheet>
    );
  }
  return (
    <PatientSheet title={t('helpTitle')} lang={lang} backLabel={t('goBack')} disabled={busy} onClose={onClose}>
      {name}
      <p className="mt-0">{t('helpSub')}</p>
      <div className="grid gap-3">
        {HELP.map(({ r, icon }) => <Choice key={r} icon={icon} onClick={() => setStep(helpStep(r))}>{t(`help_${r}`)}</Choice>)}
      </div>
    </PatientSheet>
  );
}

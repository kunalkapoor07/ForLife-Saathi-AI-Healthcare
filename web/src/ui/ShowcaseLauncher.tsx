import { useState } from 'react';
import type { UiLang } from '../../../shared/i18n.ts';
import { go } from '../lib/router.tsx';
import { openShowcase, setRole } from '../lib/session.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from './common.tsx';
import { Icon, type IconName } from './icons.tsx';

type Door = 'doctor' | 'coordinator' | 'patient';

const doors: { id: Door; icon: IconName; title: string; detail: string; button: string }[] = [
  { id: 'doctor', icon: 'file', title: 'Doctor', detail: 'Draft a plan from a note, approve it and read reports.', button: 'Open as doctor' },
  { id: 'coordinator', icon: 'list', title: 'Coordinator', detail: 'Work through the list: calls, travel and tasks to confirm.', button: 'Open as coordinator' },
  { id: 'patient', icon: 'people', title: 'Patient', detail: 'See one plan on a phone, in English, Hindi or Kannada.', button: 'Open as patient' },
];

/** Opens the seeded sandbox. Two buttons on the homepage, one door for each role on the demo page. */
export function ShowcaseLauncher({ patientLanguage = 'en', onDemoPage = false }: {
  patientLanguage?: UiLang;
  onDemoPage?: boolean;
}) {
  const action = useAction();
  const [opening, setOpening] = useState<Door>('doctor');

  function open(door: Door) {
    setOpening(door);
    void action.run(async () => {
      const demo = await openShowcase();
      if (door !== 'patient') {
        setRole(door);
        go('/clinic');
        return;
      }
      const patient = demo.demoPatients.find((entry) => entry.language === patientLanguage) ?? demo.demoPatients[0];
      if (!patient) throw new Error('The demo patient could not be loaded.');
      go(`/p?showcase=1#t=${encodeURIComponent(patient.patientToken)}`);
    });
  }
  const label = (door: Door, text: string) => action.busy && opening === door ? 'Opening…' : text;

  return (
    <>
      {onDemoPage ? (
        <ul className="sm-doors">
          {doors.map((door) => (
            <li key={door.id}>
              <h3><Icon name={door.icon} size={22} />{door.title}</h3>
              <p>{door.detail}</p>
              <button type="button" className="btn min-h-12" disabled={action.busy} onClick={() => open(door.id)}>{label(door.id, door.button)}</button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-pen sm-launch" disabled={action.busy} onClick={() => open('doctor')}><Icon name="clinic" />{label('doctor', 'Clinic demo')}</button>
          <button type="button" className="btn sm-launch" disabled={action.busy} onClick={() => open('patient')}><Icon name="people" />{label('patient', 'Patient demo')}</button>
        </div>
      )}
      {action.error && <ErrorNote error={action.error} title="The demo could not start" onRetry={() => open(opening)} />}
    </>
  );
}

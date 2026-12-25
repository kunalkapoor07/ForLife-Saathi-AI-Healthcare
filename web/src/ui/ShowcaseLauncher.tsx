import { useState } from 'react';
import type { UiLang } from '../../../shared/i18n.ts';
import { go } from '../lib/router.tsx';
import { openShowcase } from '../lib/session.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from './common.tsx';
import { Icon } from './icons.tsx';

type DemoView = 'clinic' | 'patient';

export function ShowcaseLauncher({ patientLanguage = 'en', onDemoPage = false }: {
  patientLanguage?: UiLang;
  onDemoPage?: boolean;
}) {
  const action = useAction();
  const [opening, setOpening] = useState<DemoView>('clinic');

  function open(view: DemoView) {
    setOpening(view);
    void action.run(async () => {
      const demo = await openShowcase();
      if (view === 'clinic') {
        go('/clinic');
        return;
      }
      const patient = demo.demoPatients.find((entry) => entry.language === patientLanguage) ?? demo.demoPatients[0];
      if (!patient) throw new Error('The demo patient could not be loaded.');
      go(`/p?showcase=1#t=${encodeURIComponent(patient.patientToken)}`);
    });
  }

  return (
    <>
      <div className="sm-actions">
        <button type="button" className="sm-button sm-button-primary" disabled={action.busy} onClick={() => open('clinic')}>
          <Icon name="clinic" />
          {action.busy && opening === 'clinic' ? 'Opening clinic…' : onDemoPage ? 'Open the clinic view' : 'Clinic demo'}
        </button>
        <button type="button" className="sm-button" disabled={action.busy} onClick={() => open('patient')}>
          <Icon name="people" />
          {action.busy && opening === 'patient' ? 'Opening patient view…' : onDemoPage ? 'Open a patient view' : 'Patient demo'}
        </button>
      </div>
      {action.error && <ErrorNote error={action.error} title="The demo could not start" onRetry={() => open(opening)} />}
    </>
  );
}

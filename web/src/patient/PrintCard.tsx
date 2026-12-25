import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { LANG_NAME, UI_LANGS, type UiLang } from '../../../shared/i18n.ts';
import { longDate, weekday } from '../lib/dates.ts';
import { Mark, PrototypeLabel } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { EmergencyBar, PatientError, PatientTop } from './parts.tsx';
import { isDeadLink, usePatient, useToken } from './usePatient.ts';
import { PATIENT_KEY, PATIENT_LOGIN_KEY } from '../lib/account.ts';
import { PatientAccount } from './PatientAccount.tsx';

/** Drawn in the browser. The link never leaves this page. */
function Qr({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
    let path = '';
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
    return { size: m.size, d: path };
  }, [text]);
  return <svg role="img" aria-label={label} viewBox={`-4 -4 ${size + 8} ${size + 8}`} width={150} height={150} shapeRendering="crispEdges"><rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

export function PrintCard() {
  const token = useToken();
  const login=sessionStorage.getItem(PATIENT_LOGIN_KEY);
  if(login&&!new URLSearchParams(location.hash.slice(1)).has('t')){
    return <PatientAccount login={login} renderClinic={scope=><PrintCardInner key={scope} token={scope} account/>}/>;
  }
  return <PrintCardInner key={token} token={token} account={!!token&&sessionStorage.getItem(PATIENT_KEY)===token}/>;
}

function PrintCardInner({token,account}:{token:string;account:boolean}) {
  const p = usePatient(token);
  const { load, t, lang } = p;
  const [link] = useState(() => account?`${window.location.origin}/login`:`${window.location.origin}/p#t=${token}`);
  useEffect(() => { document.title = `${t('printTitle')} | ForLife Saathi`; }, [t]);

  if (!load.data) {
    return (
      <><PatientTop lang={lang} /><main className="mx-auto max-w-[560px] px-4 py-10">
        <h1 className="text-[1.5rem]">{isDeadLink(load.error) || !token ? t('linkBadTitle') : t('printTitle')}</h1>
        {load.error && !isDeadLink(load.error) && <PatientError error={load.error} t={t} onRetry={() => void load.reload()} />}
        {isDeadLink(load.error) && <p>{t('linkBadSub')}</p>}
      </main></>
    );
  }
  const { patient, clinic, tasks } = load.data;
  // Only what the person still has to do. Tasks waiting for the clinic would confuse on paper.
  const open = tasks.filter((x) => x.step === 'to_do' || x.step === 'arranged' || x.step === 'help_coming').sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'));

  return (
    <>
      <header className="no-print">
        <PrototypeLabel lang={lang} />
        <EmergencyBar lang={lang} />
        <div className="mx-auto flex max-w-[794px] flex-wrap items-center gap-3 px-4 py-4" style={{ fontSize: 18 }}>
          <a className="btn min-h-14" href={account?'/p':`/p#t=${token}`}><Icon name="back" />{t('back')}</a>
          <button className="btn btn-pen min-h-14" onClick={() => window.print()}><Icon name="print" />{t('printButton')}</button>
          <div role="group" aria-label={t('changeLanguage')} className="flex flex-wrap gap-2">
            {UI_LANGS.map((l: UiLang) => <button key={l} lang={l} aria-pressed={l === lang} className={`btn min-h-14 ${l === lang ? 'border-pen bg-wash' : ''}`} onClick={() => p.setLang(l)}>{LANG_NAME[l]}</button>)}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[794px] bg-white p-5 sm:p-8 print:max-w-none print:p-0" style={{ fontSize: 19 }}>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-pen pb-4">
          <div className="min-w-[220px] flex-1">
            <h1 className="mt-0 mb-2 flex items-center gap-3" style={{ fontSize: 32 }}><Mark size={38} />{t('printTitle')}</h1>
            <p className="m-0">{t('printFor')}: <strong>{patient.name}</strong></p>
            <p className="m-0">{t('printFrom')}: {clinic.name}</p>
            <p className="mt-2 mb-0" style={{ fontSize: 26 }}>{t('printPhone')}: <strong className="whitespace-nowrap">{clinic.phone}</strong></p>
            <p className="mt-1 mb-0 font-bold">{t('printEmergency')}</p>
          </div>
          <div className="w-[190px] text-center" style={{ fontSize: 15 }}><Qr text={link} label={t('printScan')} /><p className="m-0">{t('printScan')}</p></div>
        </div>
        {open.length === 0 && <p>{t('nothingNow')}</p>}
        <ul className="m-0 list-none p-0">
          {open.map((x) => (
            <li key={x.id} className="flex break-inside-avoid gap-5 border-b-2 border-line py-3">
              <span aria-hidden="true" className="mt-1 size-[46px] flex-none rounded-lg border-[3px] border-ink" />
              <div className="min-w-0 flex-1">
                <h2 className="m-0" style={{ fontSize: 26 }}>{x.title}</h2>
                {x.dueOn && <p className="m-0 font-bold text-pen" style={{ fontSize: 22 }}>{t('by', { date: `${longDate(x.dueOn, lang)}, ${weekday(x.dueOn, lang)}` })}</p>}
                <p className="mt-1 mb-0">{x.what}</p>
                {x.prepare.length > 0 && <p className="mt-1 mb-0"><strong>{t('prepare')}:</strong> {x.prepare.join(' ')}</p>}
                {x.doctorNote && <p className="mt-1 mb-0"><strong>{t('doctorSays')}:</strong> {x.doctorNote}</p>}
                <p className="mt-1 mb-0">{t('printDoneOn')}: ______________________</p>
              </div>
            </li>
          ))}
        </ul>
        <footer className="break-inside-avoid pt-2">
          <p className="m-0">{t('printKeepSafe')}</p>
          <p className="mt-2 mb-0" style={{ fontSize: 14 }}>{t('label')}</p>
        </footer>
      </main>
    </>
  );
}

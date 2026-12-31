import { Qr } from '../ui/Qr.tsx';
import { useEffect, useState } from 'react';
import { LANG_NAME, UI_LANGS, type UiLang } from '../../../shared/i18n.ts';
import type { ClinicOpenHours } from '../../../shared/types.ts';
import { longDate, weekday } from '../lib/dates.ts';
import { Mark, PrototypeLabel } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { EmergencyBar, LanguageBack, PatientError, PatientTop, slotTime } from './parts.tsx';
import './patient-portal.css';
import { isDeadLink, usePatient, useToken } from './usePatient.ts';
import { PATIENT_KEY, patientLoginToken } from '../lib/account.ts';
import { PatientAccount } from './PatientAccount.tsx';

/** Drawn in the browser. The link never leaves this page. */
export function PrintCard() {
  const token = useToken();
  const login=patientLoginToken();
  if(login&&!new URLSearchParams(location.hash.slice(1)).has('t')){
    return <PatientAccount login={login} renderClinic={scope=><PrintCardInner key={scope} token={scope} account/>}/>;
  }
  return <PrintCardInner key={token} token={token} account={!!token&&sessionStorage.getItem(PATIENT_KEY)===token}/>;
}

/** "Mon–Sat, 9:00 am – 5:00 pm" in the reader's language. Days in a row become one range. */
function hoursLine(hours: ClinicOpenHours, lang: UiLang) {
  const locale = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }[lang];
  // 7 January 2024 was a Sunday, day 0.
  const name = (day: number) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + day)));
  const runs: number[][] = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0].filter((d) => hours.days.includes(d))) {
    const run = runs.at(-1);
    if (run && (run.at(-1)! + 1) % 7 === day) run.push(day); else runs.push([day]);
  }
  const days = runs.map((run) => run.length > 2 ? `${name(run[0]!)}–${name(run.at(-1)!)}` : run.map(name).join(', ')).join(', ');
  return `${days}, ${slotTime(hours.opens, lang)} – ${slotTime(hours.closes, lang)}`;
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
        {p.previousLang && <LanguageBack lang={p.previousLang} label={t('changeLanguage')} onPick={p.setLang} />}
        {!load.error && <p role="status">{t('loading')}…</p>}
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
            {UI_LANGS.map((l: UiLang) => <button key={l} lang={l} aria-pressed={l === lang} className={`btn min-h-14 ${l === lang ? 'border-pen bg-wash font-bold' : ''}`} onClick={() => p.setLang(l)}>{LANG_NAME[l]}</button>)}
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
            {(clinic.hours || clinic.hoursText) && <p className="mt-1 mb-0">{t('printHours')}: <strong>{clinic.hours ? hoursLine(clinic.hours, lang) : clinic.hoursText}</strong></p>}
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

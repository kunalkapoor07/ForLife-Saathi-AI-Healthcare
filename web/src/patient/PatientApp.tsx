import { useEffect, useState } from 'react';
import type { PatientReport } from '../../../shared/types.ts';
import { LANG_NAME } from '../../../shared/i18n.ts';
import { useView } from '../lib/router.tsx';
import { Icon } from '../ui/icons.tsx';
import { PhoneVerification } from '../clinic/PhoneVerification.tsx';
import { call } from '../lib/http.ts';
import { go } from '../lib/router.tsx';
import { PATIENT_KEY } from '../lib/account.ts';
import { ContactPreferences } from './ContactPreferences.tsx';
import { Ask } from './Ask.tsx';
import { Family } from './Family.tsx';
import { Home } from './Home.tsx';
import { LanguageFirst, ListenButton, PatientError, PatientTop, SizeControl } from './parts.tsx';
import type { Notice } from './TaskActions.tsx';
import { isDeadLink, usePatient, useToken, type PatientCtx } from './usePatient.ts';

type View = 'home' | 'ask' | 'family' | 'reports';

export function PatientApp() {
  const token = useToken();
  return <PatientInner key={token} token={token} />;
}

function PatientInner({ token }: { token: string }) {
  const p = usePatient(token);
  const { load, t, lang } = p;
  const [view, setView] = useView<View>('home');
  const [pickLang, setPickLang] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => { document.title = `${t('askSaathi')} | ForLife Saathi`; }, [t]);

  // The clinic may have changed something while the phone was in a pocket.
  const { reload } = load;
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [reload]);

  if (!token || (isDeadLink(load.error) && !load.data)) {
    return (
      <>
        <PatientTop lang={lang} />
        <main className="mx-auto max-w-[560px] px-4 py-10">
          <h1 className="text-[1.6rem]">{t('linkBadTitle')}</h1>
          <p>{t('linkBadSub')}</p>
          <a className="btn btn-xl" href="/login">Sign in / साइन इन / ಸೈನ್ ಇನ್</a>
        </main>
      </>
    );
  }
  if (!p.chosen || pickLang) {
    return <LanguageFirst current={lang} onPick={(l) => { p.setLang(l); setPickLang(false); window.scrollTo(0, 0); }} />;
  }
  if (!load.data) {
    return (
      <>
        <PatientTop lang={lang} />
        <main className="mx-auto max-w-[560px] px-4 py-10" aria-busy={load.loading}>
          <h1 className="sr-only">ForLife Saathi</h1>
          {load.error ? <PatientError error={load.error} t={t} onRetry={() => void reload()} /> : <p role="status" className="text-[1.2rem] font-semibold">{t('loading')}…</p>}
        </main>
      </>
    );
  }

  const home = load.data;
  const account=sessionStorage.getItem(PATIENT_KEY)===token;
  const ctx: PatientCtx = { api: p.api, token, home, lang, size: p.size, t, reload, setLang: p.setLang, setSize: p.setSize };
  const toHome = (n?: Notice) => { setView('home'); void reload().then(() => setNotice(n ?? null)); };
  const next = home.tasks.filter((x) => x.step === 'to_do' || x.step === 'arranged').sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'))[0];

  return (
    <div className="flex min-h-dvh flex-col">
      <PatientTop lang={lang} />
      <main className="mx-auto w-full max-w-[600px] flex-1 px-4 pt-4 pb-10">
        <div className="flex items-stretch justify-between gap-2">
          <button className="btn min-h-14 min-w-0 flex-1 rounded-xl border-2 border-pen px-2 font-bold text-pen" style={{ fontSize: 18 }} onClick={() => setPickLang(true)}>
            <Icon name="globe" size={22} /><span className="sr-only">{t('changeLanguage')}: </span>{LANG_NAME[lang]}
          </button>
          <SizeControl size={p.size} onChange={p.setSize} t={t} />
        </div>
        {load.error && <div className="mt-4"><PatientError error={load.error} t={t} onRetry={() => void reload()} /></div>}
        {view !== 'home' && (
          <button className="btn btn-xl mt-4 px-4" onClick={() => toHome()}><Icon name="back" />{t('back')}</button>
        )}
        {view === 'home' && <><Home ctx={ctx} notice={notice} setNotice={setNotice} open={setView} /><ContactPreferences ctx={ctx} />{account&&<><PhoneVerification token={token}/><button className="btn btn-xl w-full mt-3" onClick={()=>{void call('POST','/api/accounts/logout',token,{}).catch(()=>{});sessionStorage.removeItem(PATIENT_KEY);go('/login');}}>{lang==='hi'?'साइन आउट':lang==='kn'?'ಸೈನ್ ಔಟ್':'Sign out'}</button></>}</>}
        {view === 'ask' && <Ask ctx={ctx} {...(next ? { focusTask: next } : {})} onSent={(n) => toHome(n)} />}
        {view === 'family' && home.role === 'patient' && <Family ctx={ctx} />}
        {view === 'reports' && <Reports reports={home.reports} ctx={ctx} />}
      </main>
      <footer className={`border-t-2 border-pen bg-white px-3 py-2 ${view === 'ask' ? '' : 'sticky bottom-0'}`}>
        <div className={`mx-auto grid max-w-[576px] gap-2 ${view === 'ask' || !home.qaEnabled ? '' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'}`}>
          {view !== 'ask' && home.qaEnabled && (
            <button className="btn btn-xl btn-pen min-w-0 flex-col gap-1 px-1 py-1.5 text-[0.95rem]" onClick={() => { setNotice(null); setView('ask'); }}><span className="flex items-center gap-2"><Icon name="mic" /><span className="rounded bg-marigold px-1.5 text-[0.8rem] text-ink">{t('trial')}</span></span>{t('askSaathi')}</button>
          )}
          <a className="btn btn-xl min-w-0 flex-col gap-1 px-1 py-1.5 text-[0.95rem]" href={`tel:${home.clinic.phone}`}><Icon name="phone" />{t('callClinic')}</a>
        </div>
      </footer>
    </div>
  );
}

function Reports({ reports, ctx }: { reports: PatientReport[]; ctx: PatientCtx }) {
  const { t, lang } = ctx;
  return (
    <>
      <h1 className="mt-5 mb-3 text-[1.5rem]">{t('reports')}</h1>
      {reports.length === 0 && <p>{t('reportNone')}</p>}
      {reports.map((r) => (
        <article key={r.id} className="mb-5 rounded-2xl border-2 border-pen bg-white p-4">
          <p className="mt-0 flex items-start gap-2 text-leaf"><Icon name="check" size="1.4em" />{t('reportFromDoctor')}</p>
          <p className="text-[1.15rem] whitespace-pre-line">{r.explanation}</p>
          {r.note && <><h2 className="mb-0 text-[1rem] text-pen">{t('doctorSays')}</h2><p className="mt-0">{r.note}</p></>}
          <ListenButton key={r.id + lang} text={`${r.explanation} ${r.note ?? ''}`} lang={lang} t={t} />
        </article>
      ))}
    </>
  );
}

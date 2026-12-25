import { useState, type FormEvent } from 'react';
import type { Caregiver } from '../../../shared/types.ts';
import { useAction } from '../lib/useLoad.ts';
import { copyText } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { PatientError, PatientSheet } from './parts.tsx';
import type { PatientCtx } from './usePatient.ts';

const RELATIONS = ['son', 'daughter', 'spouse', 'other'] as const;
const SCHEDULE = {
  en: 'Also share my appointments and reminders',
  hi: 'मेरी अपॉइंटमेंट और रिमाइंडर भी साझा करें',
  kn: 'ನನ್ನ ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳನ್ನೂ ಹಂಚಿಕೊಳ್ಳಿ',
};

/** Links are shown once by the server, so keep the new one only while this screen is open. */
export function Family({ ctx }: { ctx: PatientCtx }) {
  const { api, home, t, reload, lang } = ctx;
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<(typeof RELATIONS)[number]>('daughter');
  const [canAct, setCanAct] = useState(false);
  const [scheduleAccess, setScheduleAccess] = useState(false);
  const [fresh, setFresh] = useState<{ id: string; name: string; url: string } | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [stopping, setStopping] = useState<Caregiver | null>(null);
  const [message, setMessage] = useState('');
  const act = useAction();
  const active = home.caregivers.filter((c) => !c.revokedAt);
  const relName = (r: string) => { const k = RELATIONS.find((x) => x === r.toLowerCase()); return k ? t(`rel_${k}`) : r; };

  const share = (e: FormEvent) => {
    e.preventDefault();
    const who = name.trim();
    if (!who) return;
    void act.run(async () => {
      const r = await api.share(who, relation, canAct, scheduleAccess);
      if (r.caregiver) setFresh({ id: r.caregiver.id, name: who, url: new URL(r.caregiver.link, window.location.origin).href });
      setName('');
      setScheduleAccess(false);
      setMessage('');
      setCopied(null);
      await reload();
    });
  };

  return (
    <>
      <h1 className="mt-5 mb-1 text-[1.5rem]">{t('familyTitle')}</h1>
      <p className="mt-0">{t('familySub')}</p>
      <p>{t('familyWhatSee')}</p>
      {message && <p role="status" className="rounded-xl bg-leaf-wash p-4 font-semibold text-leaf">{message}</p>}
      {act.error && <PatientError error={act.error} t={t} />}

      {active.map((c) => (
        <section key={c.id} className="mt-4 rounded-2xl border-2 border-pen bg-white p-4">
          <h2 className="m-0 text-[1.2rem]">{t('familyShared', { name: c.name })}</h2>
          <p className="mt-1 mb-3">{relName(c.relation)}{c.canAct ? `. ${t('familyCanAct')}` : ''}</p>
          {c.scheduleAccess && <p className="mt-0">{SCHEDULE[lang]}</p>}
          {fresh?.id === c.id && (
            <div className="mb-4 rounded-xl bg-wash p-3">
              <p className="mt-0">{t('familyLinkReady', { name: c.name })}</p>
              <p className="my-3 rounded-lg bg-white p-2 text-[0.8rem] break-all select-all">{fresh.url}</p>
              <div className="grid gap-3">
                <button className="btn btn-xl btn-pen" onClick={() => void copyText(fresh.url).then((ok) => setCopied(ok ? 'yes' : 'no'))}><Icon name="copy" />{t(copied === 'yes' ? 'familyCopied' : 'familyCopy')}</button>
                {copied === 'no' && <p role="status" className="m-0">{t('familyCopyFail')}</p>}
                <a className="btn btn-xl" href={fresh.url} target="_blank" rel="noreferrer">{t('familyOpen')}</a>
              </div>
            </div>
          )}
          <button className="btn btn-xl w-full" onClick={() => setStopping(c)}><Icon name="close" />{t('familyStop')}</button>
        </section>
      ))}

      {active.length === 0 && (
        <form onSubmit={share} className="mt-5 grid gap-5 rounded-2xl border-2 border-line bg-white p-4">
          <label className="block font-bold">
            {t('familyName')}
            <input className="field mt-2 min-h-14 rounded-xl border-2 font-normal" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required />
          </label>
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-2 p-0 font-bold">{t('familyRelation')}</legend>
            {RELATIONS.map((r) => (
              <label key={r} className={`flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 ${relation === r ? 'border-pen bg-wash font-bold' : 'border-edge'}`}>
                <input type="radio" name="relation" className="size-6 accent-pen" checked={relation === r} onChange={() => setRelation(r)} />
                {t(`rel_${r}`)}
              </label>
            ))}
          </fieldset>
          <label className="flex min-h-14 items-center gap-3">
            <input type="checkbox" className="size-7 flex-none accent-pen" checked={canAct} onChange={(e) => setCanAct(e.target.checked)} />
            {t('familyCanAct')}
          </label>
          <label className="flex min-h-14 items-center gap-3">
            <input type="checkbox" className="size-7 flex-none accent-pen" checked={scheduleAccess} onChange={(e) => setScheduleAccess(e.target.checked)} />
            {SCHEDULE[lang]}
          </label>
          <button className="btn btn-xl btn-pen" disabled={act.busy || !name.trim()}>{t('familyShare')}</button>
        </form>
      )}

      {stopping && (
        <PatientSheet title={t('familyStopTitle', { name: stopping.name })} lang={lang} backLabel={t('goBack')} onClose={() => setStopping(null)}>
          <p className="mt-0">{t('familyStopBody')}</p>
          {act.error && <PatientError error={act.error} t={t} />}
          <div className="grid gap-3">
            <button
              className="btn btn-xl btn-pen"
              disabled={act.busy}
              onClick={() => void act.run(async () => { await api.unshare(stopping.id); setStopping(null); setFresh(null); setMessage(t('familyStopped')); await reload(); })}
            >{t('familyStopYes')}</button>
          </div>
        </PatientSheet>
      )}
    </>
  );
}

import { useState, type FormEvent } from 'react';
import { LINK_DAYS, type Caregiver, type LinkDays } from '../../../shared/types.ts';
import { useAction } from '../lib/useLoad.ts';
import { copyText } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { PatientError, PatientSheet } from './parts.tsx';
import type { PatientCtx } from './usePatient.ts';

const RELATIONS = ['son', 'daughter', 'spouse', 'other'] as const;
const WORDS = {
  en: {
    schedule: 'Also share my appointments and reminders',
    phone: 'Their phone number (optional)', phoneAgree: 'The clinic may call this number about my care tasks. They have agreed to this.',
    phoneShared: 'The clinic may call them on {phone}.', phoneSave: 'Save number', phoneRemove: 'Remove their number', phoneAdd: 'Give the clinic their number',
    view: 'View only', act: 'Can help',
    sees: 'They can look at your tasks and dates.', readOnly: 'They cannot change anything.',
    actMeans: 'They can also say a task is arranged or done elsewhere, ask the clinic for help, and ask for a call back.',
    never: 'They can never see your reports, change your settings, or share with anyone else.',
    visitsYes: 'They can see your appointments and reminders.', visitsNo: 'They cannot see your appointments or reminders.',
    allowAct: 'Let them help', stopAct: 'Change to view only', allowVisits: 'Share appointments and reminders', stopVisits: 'Stop sharing appointments and reminders',
    works: 'Their link works until {time}.', ended: 'Their link has ended. Make a new one to let them back in.',
    howLong: 'How long should the link work?', days: '{n} days', anyone: 'Anyone who has the link can open it. You can stop it at any time.',
    newLink: 'Make a new link', newLinkMeans: 'Making a new link stops the old one.', changed: 'Changed. It applies right away.',
  },
  hi: {
    schedule: 'मेरी अपॉइंटमेंट और रिमाइंडर भी साझा करें',
    phone: 'उनका फ़ोन नंबर (ज़रूरी नहीं)', phoneAgree: 'क्लिनिक मेरी देखभाल के कामों के बारे में इस नंबर पर फ़ोन कर सकता है। वे इसके लिए राज़ी हैं।',
    phoneShared: 'क्लिनिक उन्हें {phone} पर फ़ोन कर सकता है।', phoneSave: 'नंबर सेव करें', phoneRemove: 'उनका नंबर हटाएँ', phoneAdd: 'क्लिनिक को उनका नंबर दें',
    view: 'केवल देख सकते हैं', act: 'मदद कर सकते हैं',
    sees: 'वे आपके काम और तारीख देख सकते हैं।', readOnly: 'कुछ बदल नहीं सकते।',
    actMeans: 'वे यह भी बता सकते हैं कि इंतज़ाम हो गया या काम कहीं और हो गया, क्लिनिक से मदद माँग सकते हैं और फ़ोन करने को कह सकते हैं।',
    never: 'वे आपकी रिपोर्ट कभी नहीं देख सकते, आपकी सेटिंग नहीं बदल सकते और किसी और से साझा नहीं कर सकते।',
    visitsYes: 'वे आपकी अपॉइंटमेंट और रिमाइंडर देख सकते हैं।', visitsNo: 'वे आपकी अपॉइंटमेंट या रिमाइंडर नहीं देख सकते।',
    allowAct: 'उन्हें मदद करने दें', stopAct: 'केवल देखने तक सीमित करें', allowVisits: 'अपॉइंटमेंट और रिमाइंडर साझा करें', stopVisits: 'अपॉइंटमेंट और रिमाइंडर साझा करना बंद करें',
    works: 'उनका लिंक {time} तक चलेगा।', ended: 'उनका लिंक बंद हो चुका है। उन्हें फिर दिखाने के लिए नया लिंक बनाएँ।',
    howLong: 'लिंक कितने दिन चले?', days: '{n} दिन', anyone: 'जिसके पास लिंक है, वह इसे खोल सकता है। आप इसे कभी भी बंद कर सकते हैं।',
    newLink: 'नया लिंक बनाएँ', newLinkMeans: 'नया लिंक बनाने पर पुराना लिंक बंद हो जाता है।', changed: 'बदल दिया गया। यह तुरंत लागू है।',
  },
  kn: {
    schedule: 'ನನ್ನ ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳನ್ನೂ ಹಂಚಿಕೊಳ್ಳಿ',
    phone: 'ಅವರ ಫೋನ್ ಸಂಖ್ಯೆ (ಬೇಕಿದ್ದರೆ ಮಾತ್ರ)', phoneAgree: 'ನನ್ನ ಆರೈಕೆ ಕೆಲಸಗಳ ಬಗ್ಗೆ ಕ್ಲಿನಿಕ್ ಈ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಬಹುದು. ಅವರು ಇದಕ್ಕೆ ಒಪ್ಪಿದ್ದಾರೆ.',
    phoneShared: 'ಕ್ಲಿನಿಕ್ ಅವರಿಗೆ {phone} ಗೆ ಕರೆ ಮಾಡಬಹುದು.', phoneSave: 'ಸಂಖ್ಯೆ ಉಳಿಸಿ', phoneRemove: 'ಅವರ ಸಂಖ್ಯೆ ತೆಗೆದುಹಾಕಿ', phoneAdd: 'ಅವರ ಸಂಖ್ಯೆಯನ್ನು ಕ್ಲಿನಿಕ್‌ಗೆ ಕೊಡಿ',
    view: 'ನೋಡಬಹುದು ಮಾತ್ರ', act: 'ಸಹಾಯ ಮಾಡಬಹುದು',
    sees: 'ಅವರು ನಿಮ್ಮ ಕೆಲಸ ಮತ್ತು ದಿನಾಂಕಗಳನ್ನು ನೋಡಬಹುದು.', readOnly: 'ಏನನ್ನೂ ಬದಲಾಯಿಸಲು ಆಗುವುದಿಲ್ಲ.',
    actMeans: 'ವ್ಯವಸ್ಥೆ ಆಗಿದೆ ಅಥವಾ ಬೇರೆ ಕಡೆ ಮಾಡಿಸಲಾಗಿದೆ ಎಂದು ಅವರು ಹೇಳಬಹುದು, ಕ್ಲಿನಿಕ್‌ನಿಂದ ಸಹಾಯ ಕೇಳಬಹುದು, ಕರೆ ಮಾಡಲು ಕೇಳಬಹುದು.',
    never: 'ಅವರು ನಿಮ್ಮ ವರದಿಗಳನ್ನು ಎಂದಿಗೂ ನೋಡಲಾರರು, ನಿಮ್ಮ ಸೆಟ್ಟಿಂಗ್ ಬದಲಾಯಿಸಲಾರರು, ಬೇರೆಯವರೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಲಾರರು.',
    visitsYes: 'ಅವರು ನಿಮ್ಮ ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳನ್ನು ನೋಡಬಹುದು.', visitsNo: 'ಅವರು ನಿಮ್ಮ ಭೇಟಿಗಳು ಅಥವಾ ಜ್ಞಾಪನೆಗಳನ್ನು ನೋಡಲಾರರು.',
    allowAct: 'ಅವರಿಗೆ ಸಹಾಯ ಮಾಡಲು ಬಿಡಿ', stopAct: 'ನೋಡಲು ಮಾತ್ರ ಬಿಡಿ', allowVisits: 'ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ', stopVisits: 'ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳ ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ',
    works: 'ಅವರ ಲಿಂಕ್ {time} ವರೆಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ.', ended: 'ಅವರ ಲಿಂಕ್ ಮುಗಿದಿದೆ. ಮತ್ತೆ ತೋರಿಸಲು ಹೊಸ ಲಿಂಕ್ ಮಾಡಿ.',
    howLong: 'ಲಿಂಕ್ ಎಷ್ಟು ದಿನ ಕೆಲಸ ಮಾಡಬೇಕು?', days: '{n} ದಿನ', anyone: 'ಲಿಂಕ್ ಇರುವ ಯಾರಾದರೂ ಅದನ್ನು ತೆರೆಯಬಹುದು. ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ನಿಲ್ಲಿಸಬಹುದು.',
    newLink: 'ಹೊಸ ಲಿಂಕ್ ಮಾಡಿ', newLinkMeans: 'ಹೊಸ ಲಿಂಕ್ ಮಾಡಿದರೆ ಹಳೆಯ ಲಿಂಕ್ ನಿಲ್ಲುತ್ತದೆ.', changed: 'ಬದಲಾಯಿಸಲಾಗಿದೆ. ಇದು ಈಗಲೇ ಅನ್ವಯಿಸುತ್ತದೆ.',
  },
};
const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' };
const until = (at: string, lang: PatientCtx['lang']) => new Intl.DateTimeFormat(LOCALE[lang],
  { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(at));

/** Links are shown once by the server, so keep the new one only while this screen is open. */
export function Family({ ctx }: { ctx: PatientCtx }) {
  const { api, home, t, reload, lang } = ctx;
  const w = WORDS[lang];
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<(typeof RELATIONS)[number]>('daughter');
  const [canAct, setCanAct] = useState(false);
  const [scheduleAccess, setScheduleAccess] = useState(false);
  const [phone, setPhone] = useState('');
  const [phoneOk, setPhoneOk] = useState(false);
  const [linkDays, setLinkDays] = useState<LinkDays>(7);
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
      const r = await api.share(who, relation, canAct, scheduleAccess, linkDays, phone.trim() || undefined);
      if (r.caregiver) setFresh({ id: r.caregiver.id, name: who, url: new URL(r.caregiver.link, window.location.origin).href });
      setName('');
      setCanAct(false);
      setScheduleAccess(false);
      setPhone('');
      setPhoneOk(false);
      setMessage('');
      setCopied(null);
      await reload();
    });
  };

  const change = (id: string, rights: { canAct?: boolean; scheduleAccess?: boolean; phone?: string | null }) =>
    act.run(async () => { await api.changeCaregiver(id, rights); setMessage(w.changed); await reload(); });
  const renew = (c: Caregiver) => act.run(async () => {
    const { link } = await api.renewCaregiverLink(c.id, linkDays);
    setFresh({ id: c.id, name: c.name, url: new URL(link, window.location.origin).href });
    setMessage('');
    setCopied(null);
    await reload();
  });

  /** The number goes to the clinic only together with the agreement next to it. */
  const phoneField = (
    <div>
      <label className="block font-bold">{w.phone}
        <input className="field mt-2 min-h-14 rounded-xl border-2 font-normal" type="tel" inputMode="tel" autoComplete="off" maxLength={24} value={phone} placeholder="+91" onChange={(e) => setPhone(e.target.value)} />
      </label>
      {phone.trim() !== '' && (
        <label className="mt-2 flex min-h-14 items-center gap-3">
          <input type="checkbox" required className="size-7 flex-none accent-pen" checked={phoneOk} onChange={(e) => setPhoneOk(e.target.checked)} />{w.phoneAgree}
        </label>
      )}
    </div>
  );
  const howLong = (group: string) => (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 p-0 font-bold">{w.howLong}</legend>
      <div className="grid grid-cols-2 gap-2">
        {LINK_DAYS.map((n) => (
          <label key={n} className={`flex min-h-14 items-center gap-3 rounded-xl border-2 bg-white px-4 ${linkDays === n ? 'border-pen font-bold' : 'border-edge'}`}>
            <input type="radio" name={group} className="size-6 flex-none accent-pen" checked={linkDays === n} onChange={() => setLinkDays(n)} />{w.days.replace('{n}', String(n))}
          </label>
        ))}
      </div>
      <p className="mt-2 mb-0">{w.anyone}</p>
    </fieldset>
  );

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
          <p className="mt-1 mb-2">{relName(c.relation)} · <strong>{c.canAct ? w.act : w.view}</strong></p>
          <ul className="mt-0 mb-3 pl-6">
            <li className="list-disc">{w.sees} {c.canAct ? w.actMeans : w.readOnly}</li>
            <li className="list-disc">{c.scheduleAccess ? w.visitsYes : w.visitsNo}</li>
            {c.phone && <li className="list-disc">{w.phoneShared.replace('{phone}', c.phone)}</li>}
            <li className="list-disc">{w.never}</li>
          </ul>
          <p className="mt-0">{c.linkExpiresAt ? w.works.replace('{time}', until(c.linkExpiresAt, lang)) : w.ended}</p>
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
          <div className="grid gap-3">
            <button className="btn btn-xl w-full" disabled={act.busy} onClick={() => void change(c.id, { canAct: !c.canAct })}>{c.canAct ? w.stopAct : w.allowAct}</button>
            <button className="btn btn-xl w-full" disabled={act.busy} onClick={() => void change(c.id, { scheduleAccess: !c.scheduleAccess })}>{c.scheduleAccess ? w.stopVisits : w.allowVisits}</button>
            {c.phone ? (
              <button className="btn btn-xl w-full" disabled={act.busy} onClick={() => void change(c.id, { phone: null })}>{w.phoneRemove}</button>
            ) : (
              <details className="rounded-xl border-2 border-line p-3">
                <summary className="flex min-h-11 cursor-pointer items-center font-bold text-pen">{w.phoneAdd}</summary>
                <form className="mt-2 grid gap-3" onSubmit={(e) => { e.preventDefault(); void change(c.id, { phone: phone.trim() }).then(() => { setPhone(''); setPhoneOk(false); }); }}>
                  {phoneField}
                  <button className="btn btn-xl btn-pen" disabled={act.busy || !phone.trim() || !phoneOk}>{w.phoneSave}</button>
                </form>
              </details>
            )}
            {howLong(`days-${c.id}`)}
            <button className="btn btn-xl w-full" disabled={act.busy} aria-describedby={`new-link-${c.id}`} onClick={() => void renew(c)}>{w.newLink}</button>
            <p id={`new-link-${c.id}`} className="m-0">{w.newLinkMeans}</p>
            <button className="btn btn-xl w-full" onClick={() => setStopping(c)}><Icon name="close" />{t('familyStop')}</button>
          </div>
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
          <p className="m-0"><strong>{w.view}.</strong> {w.sees} {w.readOnly} {w.never}</p>
          <label className="flex min-h-14 items-center gap-3">
            <input type="checkbox" aria-describedby="act-means" className="size-7 flex-none accent-pen" checked={canAct} onChange={(e) => setCanAct(e.target.checked)} />
            {t('familyCanAct')}
          </label>
          <p id="act-means" className="m-0">{w.actMeans}</p>
          <label className="flex min-h-14 items-center gap-3">
            <input type="checkbox" className="size-7 flex-none accent-pen" checked={scheduleAccess} onChange={(e) => setScheduleAccess(e.target.checked)} />
            {w.schedule}
          </label>
          {phoneField}
          {howLong('days-new')}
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

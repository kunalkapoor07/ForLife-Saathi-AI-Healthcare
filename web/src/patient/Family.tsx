import { useState, type FormEvent, type ReactNode } from 'react';
import { LINK_DAYS, type Caregiver, type LinkDays } from '../../../shared/types.ts';
import { longDate } from '../lib/dates.ts';
import { useAction } from '../lib/useLoad.ts';
import { copyText } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { clockTime, PatientError, PatientSheet } from './parts.tsx';
import { demoWords } from './demoWords.ts';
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
const until = (at: string, lang: PatientCtx['lang']) => {
  const day = new Date(Date.parse(at) + 330 * 60_000).toISOString();
  return `${longDate(day, lang)}, ${clockTime(new Date(at), lang)}`;
};

/** What a family member can and cannot do. The mark is a tick or a cross, and the words say it too. */
function Rights({ id, rows }: { id?: string; rows: Array<[can: boolean, words: ReactNode] | false> }) {
  return (
    <ul id={id} className="patient-can">
      {rows.map((row) => row && <li key={String(row[1])} data-can={row[0]}><Icon name={row[0] ? 'check' : 'close'} size="1.2em" /><span>{row[1]}</span></li>)}
    </ul>
  );
}

/** Links are shown once by the server, so keep the new one only while this screen is open. */
export function Family({ ctx }: { ctx: PatientCtx }) {
  const { api, home, t, reload, lang } = ctx;
  const w = WORDS[lang];
  const demo = demoWords(home, lang);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<(typeof RELATIONS)[number] | null>(null);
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
    if (!who || !relation) return;
    void act.run(async () => {
      const r = await api.share(who, relation, canAct, scheduleAccess, linkDays, phone.trim() || undefined);
      if (r.caregiver) setFresh({ id: r.caregiver.id, name: who, url: new URL(r.caregiver.link, window.location.origin).href });
      setName('');
      setRelation(null);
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
        <input className="field mt-1 font-normal" type="tel" inputMode="tel" autoComplete="off" maxLength={24} value={phone} placeholder="+91" onChange={(e) => setPhone(e.target.value)} />
      </label>
      {phone.trim() !== '' && (
        <label className="mt-3 flex min-h-14 items-center gap-3">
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
          <label key={n} className="patient-choice" data-on={linkDays === n || undefined}>
            <input type="radio" name={group} checked={linkDays === n} onChange={() => setLinkDays(n)} />{w.days.replace('{n}', String(n))}
          </label>
        ))}
      </div>
      <p className="mt-2 mb-0 text-soft">{w.anyone}{demo && ` ${demo.link}`}</p>
    </fieldset>
  );

  return (
    <>
      <h1 className="patient-title">{t('familyTitle')}</h1>
      <p className="mt-0">{t('familySub')}</p>
      {message && <p role="status" className="rounded-lg bg-leaf-wash p-4 font-semibold text-leaf">{message}</p>}
      {act.error && <PatientError error={act.error} t={t} />}

      {active.map((c) => (
        <section key={c.id} className="patient-card mt-4">
          <h2 className="m-0 text-[1.2rem]">{t('familyShared', { name: c.name })}</h2>
          <p className="mt-1 mb-3">{relName(c.relation)} · <strong>{c.canAct ? w.act : w.view}</strong></p>
          <div className="patient-cols"><div>
          <Rights rows={[
            [true, w.sees], c.canAct && [true, w.actMeans], c.scheduleAccess && [true, w.visitsYes], !!c.phone && [true, w.phoneShared.replace('{phone}', c.phone)],
            !c.canAct && [false, w.readOnly], !c.scheduleAccess && [false, w.visitsNo], [false, w.never],
          ]} />
          <div className="mt-4 grid gap-3">
            <button className="btn btn-xl w-full" disabled={act.busy} onClick={() => void change(c.id, { canAct: !c.canAct })}>{c.canAct ? w.stopAct : w.allowAct}</button>
            <button className="btn btn-xl w-full" disabled={act.busy} onClick={() => void change(c.id, { scheduleAccess: !c.scheduleAccess })}>{c.scheduleAccess ? w.stopVisits : w.allowVisits}</button>
            <button className="btn btn-xl w-full" onClick={() => setStopping(c)}><Icon name="close" />{t('familyStop')}</button>
          </div>
          </div><div>
          <p className="mt-0 mb-4 flex items-start gap-3 font-semibold"><Icon name="later" size="1.3em" />{c.linkExpiresAt ? w.works.replace('{time}', until(c.linkExpiresAt, lang)) : w.ended}</p>
          {fresh?.id === c.id && (
            <div className="mb-4 rounded-lg bg-wash p-4">
              <p className="mt-0">{t('familyLinkReady', { name: c.name })}</p>
              <p className="my-3 rounded-lg bg-white p-3 text-[0.85rem] break-all select-all">{fresh.url}</p>
              <div className="grid gap-3">
                <button className="btn btn-xl btn-pen" onClick={() => void copyText(fresh.url).then((ok) => setCopied(ok ? 'yes' : 'no'))}><Icon name="copy" />{t(copied === 'yes' ? 'familyCopied' : 'familyCopy')}</button>
                {copied === 'no' && <p role="status" className="m-0">{t('familyCopyFail')}</p>}
                <a className="btn btn-xl" href={fresh.url} target="_blank" rel="noreferrer">{t('familyOpen')}</a>
              </div>
            </div>
          )}
          <div className="grid gap-3">
            {howLong(`days-${c.id}`)}
            <button className="btn btn-xl w-full" disabled={act.busy} aria-describedby={`new-link-${c.id}`} onClick={() => void renew(c)}>{w.newLink}</button>
            <p id={`new-link-${c.id}`} className="m-0 text-soft">{w.newLinkMeans}</p>
          </div>
          <div className="mt-5 border-t border-hair pt-3">
            {c.phone ? (
              <button className="btn btn-xl mt-2 w-full" disabled={act.busy} onClick={() => void change(c.id, { phone: null })}>{w.phoneRemove}</button>
            ) : (
              <details className="patient-fold">
                <summary>{w.phoneAdd}</summary>
                <form className="patient-fold-body grid gap-3" onSubmit={(e) => { e.preventDefault(); void change(c.id, { phone: phone.trim() }).then(() => { setPhone(''); setPhoneOk(false); }); }}>
                  {phoneField}
                  <button className="btn btn-xl" disabled={act.busy || !phone.trim() || !phoneOk}>{w.phoneSave}</button>
                </form>
              </details>
            )}
          </div>
          </div></div>
        </section>
      ))}

      {active.length === 0 && (
        <form onSubmit={share} className="patient-card patient-cols mt-4"><div className="grid content-start gap-6">
          <label className="block font-bold">
            {t('familyName')}
            <input className="field mt-1 font-normal" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required />
          </label>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 font-bold">{t('familyRelation')}</legend>
            <div className="patient-choices">
              {RELATIONS.map((r) => (
                <label key={r} className="patient-choice" data-on={relation === r || undefined}>
                  <input type="radio" name="relation" required checked={relation === r} onChange={() => setRelation(r)} />
                  {t(`rel_${r}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-3 p-0 font-bold">{t('familyWhatSee')}</legend>
            <div className="grid gap-3">
              {([[false, w.view, [[true, w.sees], [false, w.readOnly]]], [true, w.act, [[true, w.sees], [true, w.actMeans]]]] as const).map(([act_, title, rows]) => (
                <div key={title} className="patient-access" data-on={canAct === act_ || undefined}>
                  <label className="text-[1.1rem] font-bold">
                    <input type="radio" name="access" aria-describedby={`access-${act_}`} checked={canAct === act_} onChange={() => setCanAct(act_)} />{title}
                  </label>
                  <Rights id={`access-${act_}`} rows={rows.map(([can, words]) => [can, words])} />
                </div>
              ))}
            </div>
            <p className="mt-3 mb-0 flex items-start gap-3 font-semibold"><Icon name="eyeOff" size="1.3em" />{w.never}</p>
          </fieldset>
          </div><div className="grid content-start gap-6">
          <div className="grid gap-3">
            <label className="flex min-h-14 items-center gap-3">
              <input type="checkbox" className="size-7 flex-none accent-pen" checked={scheduleAccess} onChange={(e) => setScheduleAccess(e.target.checked)} />
              {w.schedule}
            </label>
            {phoneField}
          </div>
          {howLong('days-new')}
          <button className="btn btn-xl btn-pen" disabled={act.busy || !name.trim() || !relation}>{t('familyShare')}</button>
          </div>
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

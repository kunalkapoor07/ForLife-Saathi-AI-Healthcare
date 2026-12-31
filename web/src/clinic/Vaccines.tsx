import { useState } from 'react';
import type { VaccineItem, VaccineReason } from '../../../shared/types.ts';
import { longDate, parts, relDays } from '../lib/dates.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { VACCINE_REASON } from './words.ts';

const day = (iso: string) => `${longDate(iso)} ${parts(iso).y}`;
const OPTIONS: Array<{ reason: VaccineReason; hint: string }> = [
  { reason: 'already_given', hint: 'Records the dose. The next one is worked out from its date.' },
  { reason: 'complete', hint: 'Every dose was given. It does not come back.' },
  { reason: 'not_suitable', hint: 'It does not come back unless you put it back.' },
  { reason: 'patient_declined', hint: 'Comes back in a year.' },
  { reason: 'later', hint: 'Comes back in 3 months.' },
];

/** The panel shows this many until someone opens it. Due ones come first. */
const FOLD = 3;

function lastDose(item: VaccineItem) {
  if (!item.last) return 'No earlier dose recorded.';
  return item.last.from === 'task' ? `Last dose confirmed here on ${day(item.last.on)}.` : `Last dose on ${day(item.last.on)}, recorded by the doctor.`;
}

function When({ item }: { item: VaccineItem }) {
  // Without an earlier dose there is no date, so nothing is "due". It is only a question for the doctor.
  if (!item.dueOn) return <span className="tag">To discuss</span>;
  if (item.status === 'due') return <span className="tag" data-tone="late">Due now</span>;
  return <span className="tag">Due from {longDate(item.dueOn)}</span>;
}

/** On the patient page. `version` changes when the page reloads, so a vaccine confirmed there moves on here too. */
export function VaccinePanel({ id, name, version }: { id: string; name: string; version: unknown }) {
  const { api, role, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.patientVaccines(id), [api, id, version], [api, `vaccines:${id}`]);
  const [deciding, setDeciding] = useState<VaccineItem | null>(null);
  const [all, setAll] = useState(false);
  const act = useAction();
  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="The vaccine list could not load" /> : null;
  const { onPlan, decisions } = data;
  const isDue = (item: VaccineItem) => Number(item.status === 'due' && !!item.dueOn);
  const items = [...data.items].sort((a, b) => isDue(b) - isDue(a));
  if (!items.length && !decisions.length) return null;
  const doctor = role === 'doctor';

  return (
    <section aria-labelledby="vaccines" className="sheet p-4">
      <h2 id="vaccines" className="mt-0 mb-1 text-xl">Vaccines to discuss ({items.length})</h2>
      <p className="mt-0 text-soft">From age and past doses only. Check conditions, allergies and medicines yourself. {name} does not see this list.</p>
      {act.error && <ErrorNote error={act.error} />}
      <ul className="m-0 list-none p-0">
        {(all ? items : items.slice(0, FOLD)).map((item) => (
          <li key={item.vaccine} data-testid="vaccine" className="border-t border-line py-3">
            <p className="m-0 flex flex-wrap items-center gap-2"><strong className="text-lg">{item.title}</strong><When item={item} /></p>
            <p className="mt-1 mb-0">{item.reason}</p>
            <p className="m-0 text-soft">{lastDose(item)}</p>
            {doctor && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn min-h-11" aria-label={`Add to plan: ${item.title}`} disabled={act.busy} onClick={() => void act.run(async () => {
                  const { planId } = await api.planVaccine(id, item.vaccine);
                  go(`/clinic/patients/${id}/plan?draft=${planId}`);
                })}><Icon name="plus" size={16} />Add to plan</button>
                <button className="btn min-h-11" aria-label={`Not now: ${item.title}`} disabled={act.busy} onClick={() => setDeciding(item)}>Not now</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {items.length > FOLD && <button className="btn btn-plain w-full border-t border-line" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer vaccines' : `Show all ${items.length} vaccines`}</button>}
      {items.length > 0 && !doctor && <p className="mb-0 border-t border-line pt-3">The doctor decides on these.</p>}
      {onPlan.length > 0 && <p className="mb-0 border-t border-line pt-3">Already on a plan: {onPlan.map((p) => `${p.title}${p.draft ? ' (draft)' : ''}`).join(', ')}.</p>}
      {decisions.length > 0 && (
        <details className="border-t border-line pt-2">
          <summary className="inline-flex min-h-11 items-center font-semibold text-pen">Doses and decisions recorded ({decisions.length})</summary>
          <ul className="m-0 list-none p-0">
            {decisions.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 flex-1"><strong>{d.title}</strong>: {VACCINE_REASON[d.reason].toLowerCase()}{d.givenOn ? ` on ${day(d.givenOn)}` : ''}.{d.until ? ` Back on ${day(d.until)}.` : ''}{d.note ? ` “${d.note}”` : ''} <span className="text-soft">{d.by}</span></span>
                {doctor && <button className="btn min-h-11" aria-label={`Undo: ${d.title}, ${VACCINE_REASON[d.reason].toLowerCase()}`} disabled={act.busy} onClick={() => void act.run(async () => { await api.undoVaccine(d.id); say('Undone.'); await reload(); })}>Undo</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {items[0] && <p className="mb-0 border-t border-line pt-3 text-sm text-soft">Based on the <a href={items[0].source.url} target="_blank" rel="noreferrer">{items[0].source.name}</a>. Other advice differs, so a clinician must approve these rules before real use.</p>}
      {deciding && <DecideSheet id={id} item={deciding} onClose={() => setDeciding(null)} onDone={(message) => { setDeciding(null); say(message); void reload(); }} />}
    </section>
  );
}

function DecideSheet({ id, item, onClose, onDone }: { id: string; item: VaccineItem; onClose: () => void; onDone: (message: string) => void }) {
  const { api, me } = useClinic();
  const [reason, setReason] = useState<VaccineReason | null>(null);
  const [givenOn, setGivenOn] = useState('');
  const [note, setNote] = useState('');
  const act = useAction();
  // The flu vaccine repeats every year, so its course is never complete.
  const options = OPTIONS.filter((o) => o.reason !== 'complete' || item.vaccine !== 'flu_vaccine');
  return (
    <Sheet title={`${item.title}: why not now?`} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!reason) return;
        void act.run(async () => {
          await api.decideVaccine(id, { vaccine: item.vaccine, reason, ...(reason === 'already_given' ? { givenOn } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
          onDone(`Saved: ${VACCINE_REASON[reason].toLowerCase()}.`);
        });
      }}>
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Reason</legend>
          <div className="grid gap-2">
            {options.map((o) => (
              <label key={o.reason} className={`flex min-h-11 items-center gap-3 rounded-lg border-[1.5px] px-3 py-2 ${reason === o.reason ? 'border-pen bg-wash' : 'border-line'}`}>
                <input type="radio" name="reason" className="size-4 flex-none accent-pen" checked={reason === o.reason} onChange={() => setReason(o.reason)} />
                <span><span className="block font-semibold">{VACCINE_REASON[o.reason]}</span><span className="block text-sm text-soft">{o.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {reason === 'already_given' && <label className="mt-3 block font-semibold">Date of the dose<input className="field mt-1 font-normal" type="date" required max={me.today} value={givenOn} onChange={(e) => setGivenOn(e.target.value)} /></label>}
        <label className="mt-3 block font-semibold">Note for the clinic (optional)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {act.error && <ErrorNote error={act.error} />}
        <div className="mt-4 flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={!reason || act.busy}>Save</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </Sheet>
  );
}

/** Everyone with a vaccine to discuss. Started courses and the next visits come first. */
export function VaccineList() {
  const { api, tick, me } = useClinic();
  const { data, error, reload } = useLoad(() => api.vaccines(), [api, tick], [api, 'vaccines']);
  const [show, setShow] = useState<'all' | 'repeat' | 'visit'>('all');
  const rows = (data?.patients ?? []).filter((p) => show === 'all' || (show === 'visit' ? p.nextVisitOn !== null : p.items.some((i) => i.last)));
  return (
    <>
      <Link to="/clinic/patients" className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />All patients</Link>
      <div className="clinic-page-heading"><div><h1>Vaccines to discuss</h1><p>A prompt for the doctor, from age and past doses only. Patients see nothing until a plan is approved.</p></div></div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2"><label className="flex items-center gap-2 font-semibold">Show<select className="field font-normal" value={show} onChange={(e) => setShow(e.target.value as typeof show)}><option value="all">Everyone</option><option value="visit">With a visit booked</option><option value="repeat">Next dose of a started course</option></select></label>{data && <p role="status" className="m-0 text-soft">{rows.length} {rows.length === 1 ? 'patient' : 'patients'}</p>}</div>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="The vaccine list could not load" />}
      {!data && !error && <Loading label="Loading vaccines…" rows={5} />}
      {data && rows.length > 0 && (
        <ul className="clinic-rows">
          {rows.map((p) => (
            <li key={p.patientId} data-testid="vaccine-row">
              <p className="m-0 flex flex-wrap items-baseline gap-x-3"><Link to={`/clinic/patients/${p.patientId}`} className="text-lg font-bold">{p.patientName}</Link><span className="text-soft">{p.age} years{p.nextVisitOn ? ` · visit ${relDays(p.nextVisitOn, me.today)}` : ''}</span></p>
              <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-8 p-0">{p.items.map((i) => <li key={i.vaccine} className="flex flex-wrap items-center gap-2 py-1"><span>{i.title}{i.last ? ', next dose' : ''}</span><When item={i} /></li>)}</ul>
            </li>
          ))}
        </ul>
      )}
      {data && rows.length === 0 && (
        <Empty icon="check" title="Nobody on this list" action={show !== 'all' && <button className="btn" onClick={() => setShow('all')}>Show everyone</button>}>
          {show === 'visit' ? 'No patient with a visit booked has a vaccine to discuss.' : show === 'repeat' ? 'No started course has a next dose to discuss.' : 'Patients appear here when their age or an earlier dose gives a reason to ask.'}
        </Empty>
      )}
    </>
  );
}

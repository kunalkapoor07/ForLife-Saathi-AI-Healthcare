import { useState } from 'react';
import { MISSED_REASONS, type Acceptance, type MissedReason, type WorklistItem, type WorkOwner } from '../../../shared/types.ts';
import { addDays, longDate } from '../lib/dates.ts';
import { go } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { FormSheet } from './FormSheet.tsx';
import { FamilyLine } from './FamilyLine.tsx';
import { MISSED } from './words.ts';

export interface StepTarget { key: string; title: string; patientName: string; owner?: WorkOwner; accepted?: Acceptance }

/** Names one person for the next step, and the day it is planned for. */
export function StepSheet({ item, onClose, onDone }: { item: StepTarget; onClose: () => void; onDone: (message: string) => void }) {
  const { api, me } = useClinic();
  const staff = useLoad(() => api.staff(), [api]);
  const [start] = useState({
    ownerId: (item.accepted ? item.accepted.offeredTo?.id : item.owner?.id ?? me.user?.id) ?? '',
    nextOn: item.owner && item.owner.nextOn >= me.today ? item.owner.nextOn : addDays(me.today, 1),
  });
  const [ownerId, setOwnerId] = useState(start.ownerId);
  const [nextOn, setNextOn] = useState(start.nextOn);
  const act = useAction();
  // Someone is responsible for this urgent message, so a colleague can only be asked.
  const now = item.accepted?.by;
  const people = (staff.data?.staff ?? []).filter((p) => p.id !== now?.id);
  const chosen = people.find((p) => p.id === ownerId);
  return (
    <FormSheet title={now ? 'Hand this message over' : 'Who takes the next step?'} dirty={ownerId !== start.ownerId || nextOn !== start.nextOn} onClose={onClose}>
      <p className="mt-0"><strong>{item.patientName}</strong>: {item.title}</p>
      {staff.error && <ErrorNote error={staff.error} onRetry={() => void staff.reload()} title="The staff list could not load" />}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (chosen) void act.run(async () => { const { offered } = await api.setStep(item.key, chosen.id, now ? me.today : nextOn);
          onDone(offered ? `${chosen.name} is asked to take over, and has to accept.` : `${chosen.name} takes the next step on ${longDate(nextOn)}.`);
        });
      }}>
        <label className="block font-semibold">{now ? 'Ask' : 'Owner'}<select className="field mt-1 font-normal" required value={chosen ? ownerId : ''} onChange={(e) => setOwnerId(e.target.value)}>
          {!chosen && <option value="">Choose a person</option>}
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role}){p.id === me.user?.id ? ', you' : ''}</option>)}
        </select></label>
        {!now && <label className="mt-3 block font-semibold">Next step on<input className="field mt-1 font-normal" type="date" required min={me.today} value={nextOn} onChange={(e) => setNextOn(e.target.value)} /></label>}
        <p className="mb-0 text-soft">{now ? `${now.id === me.user?.id ? 'You stay' : `${now.name} stays`} responsible until your colleague presses “I’ll handle this”.` : 'The item stays on the list until it is done.'}</p>
        {act.error && <ErrorNote error={act.error} />}
        <div className="mt-4 flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={!chosen || act.busy}>{now ? 'Ask to take over' : 'Save'}</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </FormSheet>
  );
}

/** After a no-show: call, note why, and book again or close. */
export function MissedSheet({ item, onClose, onDone }: { item: WorklistItem; onClose: () => void; onDone: (message: string) => void }) {
  const { api, demo } = useClinic();
  const visit = item.missedVisit!;
  const [reason, setReason] = useState<MissedReason | null>(visit.reason);
  const act = useAction();
  const save = (after: () => void, close = false) => void act.run(async () => { await api.missedVisit(visit.id, reason!, close); after(); });
  return (
    <FormSheet title={`Book ${item.patientName} again`} dirty={reason !== visit.reason} onClose={onClose}>
      <p className="mt-0">{item.reasonText}</p>
      <a className="btn btn-pen min-h-12 w-full text-lg" href={`tel:${item.phone}`}><Icon name="phone" />{item.phone}</a>
      {!demo.persistent && <p className="mt-1 text-sm text-soft">Fictional demo number.</p>}
      <FamilyLine contact={item.familyContact} />
      <fieldset className="m-0 mt-3 border-0 p-0">
        <legend className="mb-1 p-0 font-semibold">Why did they miss it?</legend>
        <div className="grid gap-2">
          {MISSED_REASONS.map((r) => (
            <label key={r} className={`flex min-h-11 items-center gap-2 rounded-lg border-[1.5px] px-3 ${reason === r ? 'border-pen bg-wash font-semibold' : 'border-line'}`}>
              <input type="radio" name="missed" className="size-4 accent-pen" checked={reason === r} onChange={() => setReason(r)} />{MISSED[r]}
            </label>
          ))}
        </div>
      </fieldset>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-done min-h-11 px-5" disabled={!reason || act.busy} onClick={() => save(() => go(`/clinic/appointments?book=1&patient=${item.patientId}`))}>Save and book again</button>
        <button className="btn min-h-11" disabled={!reason || act.busy} onClick={() => save(() => onDone('Reason saved. The visit still needs booking.'))}>Save reason only</button>
        <button className="btn min-h-11" disabled={!reason || act.busy} onClick={() => save(() => onDone('Closed without a new visit.'), true)}>Close, no new visit</button>
      </div>
    </FormSheet>
  );
}

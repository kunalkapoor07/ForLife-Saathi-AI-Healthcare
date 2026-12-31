import { useState } from 'react';
import { TRAVEL_HOW, type TravelHelp, type TravelHow, type WorkOwner } from '../../../shared/types.ts';
import { addDays, longDate } from '../lib/dates.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { FormSheet } from './FormSheet.tsx';
import { TRAVEL } from './words.ts';

export interface TravelTarget { taskId: string; title: string; patientName: string; owner?: WorkOwner; travel?: TravelHelp | null }

/** Travel help as a tracked request: who takes it, by when, and then how the patient gets there. */
export function TravelSheet({ item, onClose, onDone }: { item: TravelTarget; onClose: () => void; onDone: (message: string) => void }) {
  const { api, me } = useClinic();
  const staff = useLoad(() => api.staff(), [api]);
  const [ownerId, setOwnerId] = useState(item.owner?.id ?? me.user?.id ?? '');
  const [arranged, setArranged] = useState(item.travel?.status === 'arranged');
  const [how, setHow] = useState<TravelHow>(item.travel?.how ?? 'family');
  const known = item.travel?.on ?? item.owner?.nextOn;
  const [day, setDay] = useState(known && known >= me.today ? known : addDays(me.today, 1));
  // What the form opened with. Any other choice is something to lose.
  const [start] = useState(JSON.stringify([ownerId, arranged, how, day]));
  const changed = JSON.stringify([ownerId, arranged, how, day]) !== start;
  const act = useAction();
  const people = staff.data?.staff ?? [];
  const owner = people.find((p) => p.id === ownerId);
  return (
    <FormSheet title="Travel help" dirty={changed} onClose={onClose}>
      <p className="mt-0"><strong>{item.patientName}</strong>: {item.title}</p>
      {staff.error && <ErrorNote error={staff.error} onRetry={() => void staff.reload()} title="The staff list could not load" />}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!owner) return;
        void act.run(async () => {
          await api.travel(item.taskId, arranged ? { status: 'arranged', ownerId: owner.id, how, on: day } : { status: 'arranging', ownerId: owner.id, nextOn: day });
          onDone(arranged ? `Travel arranged for ${longDate(day)}. The patient can see it.` : `${owner.name} arranges travel by ${longDate(day)}. The patient can see that someone is on it.`);
        });
      }}>
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 p-0 font-semibold">Where does it stand?</legend>
          <div className="grid gap-2">
            {([[false, 'We are arranging it'], [true, 'Travel is arranged']] as const).map(([value, label]) => (
              <label key={label} className={`flex min-h-11 items-center gap-2 rounded-lg border-[1.5px] px-3 ${arranged === value ? 'border-pen bg-wash font-semibold' : 'border-line'}`}>
                <input type="radio" name="travel-status" className="size-4 accent-pen" checked={arranged === value} onChange={() => setArranged(value)} />{label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 block font-semibold">Who looks after it<select className="field mt-1 font-normal" required value={owner ? ownerId : ''} onChange={(e) => setOwnerId(e.target.value)}>
          {!owner && <option value="">Choose a person</option>}
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role}){p.id === me.user?.id ? ', you' : ''}</option>)}
        </select></label>
        {arranged && (
          <label className="mt-3 block font-semibold">How will they get there?<select className="field mt-1 font-normal" value={how} onChange={(e) => setHow(e.target.value as TravelHow)}>
            {TRAVEL_HOW.map((h) => <option key={h} value={h}>{TRAVEL[h]}</option>)}
          </select></label>
        )}
        <label className="mt-3 block font-semibold">{arranged ? 'Day of travel' : 'Arrange it by'}<input className="field mt-1 font-normal" type="date" required min={me.today} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <p className="mb-0 text-soft">Saathi keeps track. It does not book a vehicle.</p>
        {act.error && <ErrorNote error={act.error} />}
        <div className="mt-4 flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={!owner || act.busy}>Save</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </FormSheet>
  );
}

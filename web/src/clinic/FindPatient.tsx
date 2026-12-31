import { useEffect, useRef, useState } from 'react';
import type { PatientSummary } from '../../../shared/types.ts';
import { go, Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LANG_EN } from './words.ts';

/** Every word has to be in the name, in any order. A part of the phone number or of the ID also finds the patient. */
export function matchesPatient(p: Pick<PatientSummary, 'id' | 'name' | 'phone'>, typed: string) {
  const query = typed.trim().toLocaleLowerCase();
  if (!query) return true;
  const digits = query.replace(/\D/g, '');
  const name = p.name.toLocaleLowerCase();
  return query.split(/\s+/).every((word) => name.includes(word))
    || p.id.toLowerCase().includes(query)
    || (digits.length > 2 && !/\p{L}/u.test(query) && p.phone.replace(/\D/g, '').includes(digits));
}
const SHOWN = 8;

/** Opens any patient from any page. */
export function FindPatient({ onClose }: { onClose: () => void }) {
  const { api, demo } = useClinic();
  const { data, error, reload } = useLoad(() => api.patients(), [api], [api, 'patients']);
  const [typed, setTyped] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const found = (data ?? []).filter((p) => matchesPatient(p, typed));
  const first = typed.trim() ? found[0] : undefined;
  const open = (id: string) => { onClose(); go(`/clinic/patients/${id}`); };
  return (
    <Sheet title="Find a patient" onClose={onClose}>
      <form role="search" onSubmit={(event) => { event.preventDefault(); if (first) open(first.id); }}>
        <label className="clinic-search"><span className="sr-only">Name, phone or ID</span><span className="clinic-search-field"><Icon name="search" size={18} /><input ref={box} type="search" className="field min-h-12 text-lg" autoComplete="off" placeholder="Name, phone or ID" value={typed} onChange={(event) => setTyped(event.target.value)} /></span></label>
      </form>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="The patients could not load" />}
      {!data && !error && <div className="mt-3"><Loading label="Loading patients…" rows={3} /></div>}
      {data && <p role="status" className="mt-3 mb-1 text-soft">{found.length === 0 ? 'No patient matches. Try fewer letters.' : `${found.length} ${found.length === 1 ? 'patient' : 'patients'}${first ? `. Enter opens ${first.name}.` : ''}`}</p>}
      <ul className="clinic-found">
        {found.slice(0, SHOWN).map((p) => (
          <li key={p.id}><Link to={`/clinic/patients/${p.id}`} onClick={onClose}>
            <span className="min-w-0 flex-1"><strong className="block">{p.name}</strong><span className="text-sm text-soft">{p.age} years, {LANG_EN[p.language]}{demo.persistent ? `, ${p.phone}` : ''}</span></span>
            {p.overdueTasks > 0 ? <span className="tag" data-tone="late">{p.overdueTasks} overdue</span> : p.openTasks > 0 && <span className="text-sm text-soft">{p.openTasks} open</span>}
            <Icon name="next" size={18} />
          </Link></li>
        ))}
      </ul>
      {found.length > SHOWN && <p className="mt-2 mb-0 text-soft">{found.length - SHOWN} more. Type a few letters to narrow the list.</p>}
      <div className="mt-4"><button className="btn min-h-11" onClick={onClose}>Close</button></div>
    </Sheet>
  );
}

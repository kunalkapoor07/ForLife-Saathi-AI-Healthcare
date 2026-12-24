import { PatientRegistration } from './PatientRegistration.tsx';
import { useState } from 'react';
import { longDate } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { LANG_EN, LIVES } from './words.ts';

export function Patients() {
  const { api, tick, demo } = useClinic();
  const { data, error, reload } = useLoad(() => api.patients(), [api, tick]);
  const [q, setQ] = useState('');
  const [edit,setEdit]=useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="Patients could not load" /> : <p role="status">Loading patients…</p>;
  const rows = data.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="m-0 text-3xl">Patients</h1><p className="mt-1 mb-0">{demo.persistent?'Manage fictional care records and authorized contact numbers.':'All made up for this demo.'}</p></div>
        <label className="font-semibold">Find by name<input type="search" className="field mt-1 font-normal" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <PatientRegistration onSaved={()=>void reload()} />
      {error && <ErrorNote error={error} onRetry={() => void reload()} />}
      <ul className="m-0 list-none border-t-2 border-pen bg-white p-0">
        {rows.map((p) => (
          <li key={p.id} className="grid items-center gap-x-4 gap-y-1 border-b border-line px-3 py-3 md:grid-cols-[1.4fr_1.6fr_1fr_auto]">
            <div>
              <Link to={`/clinic/patients/${p.id}`} className="text-lg font-bold">{p.name}</Link>
              <p className="m-0 text-[0.95rem] text-soft">{demo.persistent&&<span>{p.phone} · {p.phoneVerified?'Verified':'Unverified'} · </span>}{p.age} years, {LANG_EN[p.language]}, {LIVES[p.livesWith].toLowerCase()}</p>
            </div>
            <p className="m-0">{p.about}</p>
            <p className="m-0">
              {p.overdueTasks > 0 && <><span className="tag" data-tone="late">{p.overdueTasks} late</span> </>}
              {p.openTasks} open, {p.confirmedTasks} confirmed
              {p.nextDueOn && <span className="block text-[0.95rem] text-soft">Next due {longDate(p.nextDueOn)}</span>}
            </p>
            <div><Link to={`/clinic/patients/${p.id}/plan`} className="btn">New plan</Link><button className="btn" onClick={()=>setEdit(edit===p.id?'':p.id)}>Manage</button></div>
            {edit===p.id&&<div className="md:col-span-4"><PatientRegistration key={p.id} patient={p} onSaved={()=>{setEdit('');void reload();}}/></div>}
          </li>
        ))}
        {rows.length === 0 && <li className="p-4">No patient has that name.</li>}
      </ul>
    </>
  );
}

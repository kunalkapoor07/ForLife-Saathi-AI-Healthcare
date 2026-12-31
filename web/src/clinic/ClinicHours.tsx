import { useState } from 'react';
import type { ClinicSchedule } from '../../../shared/appointments.ts';
import { longDate, weekday } from '../lib/dates.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { FormSheet } from './FormSheet.tsx';

/** Monday first, as clinics read a week. */
const DAYS = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']] as const;

export function ClinicHours({ schedule, onClose, onSaved }: { schedule: ClinicSchedule; onClose: () => void; onSaved: () => void }) {
  const { api, me } = useClinic();
  const act = useAction();
  const [days, setDays] = useState(schedule.hours?.days ?? [1, 2, 3, 4, 5, 6]);
  const [opens, setOpens] = useState(schedule.hours?.opens ?? '09:00');
  const [closes, setCloses] = useState(schedule.hours?.closes ?? '18:00');
  const [closed, setClosed] = useState(schedule.closedDays);
  const [date, setDate] = useState('');
  const now = JSON.stringify([[...days].sort(), opens, closes, closed]);
  const [start] = useState(now);
  const save = (next: ClinicSchedule) => void act.run(async () => { await api.saveSchedule(next); onSaved(); });

  return (
    <FormSheet title="Clinic hours and closed days" dirty={now !== start} onClose={onClose}>
      <p className="mt-0">Booking shows a warning outside these hours. It never stops a booking, and visits already booked stay as they are.</p>
      <form onSubmit={(event) => { event.preventDefault(); save({ hours: { days, opens, closes }, closedDays: closed }); }}>
        <fieldset className="m-0 border-0 p-0">
          <legend className="p-0 font-semibold">Open on</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
            {DAYS.map(([value, name]) => (
              <label key={value} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5 accent-pen" checked={days.includes(value)} onChange={(event) => setDays(event.target.checked ? [...days, value] : days.filter((d) => d !== value))} />{name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label>Opens (IST)<input className="field" type="time" required value={opens} onChange={(event) => setOpens(event.target.value)} /></label>
          <label>Closes (IST)<input className="field" type="time" required value={closes} onChange={(event) => setCloses(event.target.value)} /></label>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex-1 basis-40">Add a closed day<input className="field" type="date" min={me.today} value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <button className="btn min-h-11" type="button" disabled={date < me.today || closed.includes(date)} onClick={() => { setClosed([...closed, date].sort()); setDate(''); }}>Add day</button>
        </div>
        {closed.length > 0 && <ul aria-label="Closed days" className="mt-3 grid list-none gap-2 p-0">{closed.map((day) => (
          <li key={day} className="flex items-center justify-between gap-2 rounded-lg border border-line p-2"><span>{weekday(day)}, {longDate(day)}</span><button className="btn min-h-11" type="button" onClick={() => setClosed(closed.filter((d) => d !== day))}>Remove {longDate(day)}</button></li>
        ))}</ul>}
        {closes <= opens && <p role="alert" className="text-alarm">Closing time must be after opening time.</p>}
        {act.error && <ErrorNote error={act.error} />}
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="btn btn-pen min-h-11" disabled={act.busy || !days.length || closes <= opens}>Save hours</button>
          <button className="btn min-h-11" type="button" onClick={onClose}>Close</button>
        </div>
      </form>
    </FormSheet>
  );
}

import { useState } from 'react';
import type { Appointment, AppointmentPurpose } from '../../../shared/types.ts';
import { addDays, longDate, month, parts, weekday } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';

const PURPOSE: Record<AppointmentPurpose, string> = { consultation: 'Consultation', follow_up: 'Follow-up visit', report_review: 'Report review', other: 'Other visit' };
type AppointmentFilter = 'upcoming' | 'today' | 'completed' | 'cancelled' | 'all';

export function Appointments() {
  const { api, tick, me, say } = useClinic();
  const load = useLoad(() => api.appointments(), [api, tick]);
  const patients = useLoad(() => api.patients(), [api, tick]);
  const action = useAction();
  const query = new URLSearchParams(window.location.search);
  const [open, setOpen] = useState(query.get('book') === '1');
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [id, setId] = useState(query.get('patient') ?? '');
  const [day, setDay] = useState(me.today);
  const [slot, setSlot] = useState('10:00');
  const [purpose, setPurpose] = useState<AppointmentPurpose>('follow_up');
  const [filter, setFilter] = useState<AppointmentFilter>('upcoming');
  const [search, setSearch] = useState('');
  const [week, setWeek] = useState(me.today);
  const [selected, setSelected] = useState('');
  const [closing, setClosing] = useState<{ appointment: Appointment; status: 'completed' | 'cancelled' } | null>(null);

  const appointments = load.data?.appointments ?? [];
  const lookup = search.trim().toLocaleLowerCase();
  const rows = appointments.filter((appointment) => {
    if (selected && appointment.day !== selected) return false;
    if (!`${appointment.patientName} ${PURPOSE[appointment.purpose]}`.toLocaleLowerCase().includes(lookup)) return false;
    if (filter === 'today') return appointment.status === 'booked' && appointment.day === me.today;
    if (filter === 'upcoming') return appointment.status === 'booked' && appointment.day >= me.today;
    return filter === 'all' || appointment.status === filter;
  });

  function begin(appointment?: Appointment, date = me.today) {
    action.clear();
    setEditing(appointment ?? null);
    setId(appointment?.patientId ?? '');
    setDay(appointment?.day ?? date);
    setSlot(appointment?.slot ?? '10:00');
    setPurpose(appointment?.purpose ?? 'follow_up');
    setOpen(true);
  }

  function chooseWeek(start: string) {
    setWeek(start);
    setSelected('');
  }

  function confirmStatus(appointment: Appointment, status: 'completed' | 'cancelled') {
    action.clear();
    setClosing({ appointment, status });
  }

  return <>
    <div className="clinic-page-heading"><div><h1>Appointments</h1><p>Manage clinic visits in India Standard Time.</p></div><button className="btn btn-pen" onClick={() => begin()}><Icon name="plus" /> Book appointment</button></div>
    {load.error && <ErrorNote error={load.error} onRetry={() => void load.reload()} />}
    {patients.error && <ErrorNote error={patients.error} onRetry={() => void patients.reload()} />}
    {action.error && !open && !closing && <ErrorNote error={action.error} />}
    {open && <Sheet title={editing ? 'Reschedule appointment' : 'Book appointment'} onClose={() => setOpen(false)}>
      <form onSubmit={(event) => {
        event.preventDefault();
        void action.run(async () => {
          if (editing) await api.updateAppointment(editing.id, { day, slot, purpose });
          else await api.bookAppointment({ patientId: id, day, slot, purpose });
          setOpen(false);
          setSelected('');
          setFilter('upcoming');
          setSearch('');
          setWeek(day);
          say(editing ? 'Appointment rescheduled.' : 'Appointment booked.');
          await load.reload();
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Patient<select aria-label="Patient" className="field" required disabled={!!editing} value={id} onChange={(event) => setId(event.target.value)}><option value="">Choose patient</option>{patients.data?.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}</select></label>
          <label>Visit type<select className="field" value={purpose} onChange={(event) => setPurpose(event.target.value as AppointmentPurpose)}>{Object.entries(PURPOSE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
          <label>Date<input className="field" type="date" required min={me.today} value={day} onChange={(event) => setDay(event.target.value)} /></label>
          <label>Time (IST)<input className="field" type="time" required value={slot} onChange={(event) => setSlot(event.target.value)} /></label>
        </div>
        {action.error && <ErrorNote error={action.error} />}
        <div className="mt-4 flex flex-wrap gap-3"><button className="btn btn-pen" disabled={action.busy || !id}>{editing ? 'Save changes' : 'Confirm booking'}</button><button className="btn" type="button" onClick={() => setOpen(false)}>Close</button></div>
      </form>
    </Sheet>}
    <section className="sheet my-5 p-4" aria-labelledby="schedule-week">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="schedule-week" className="m-0 text-lg">Week of {longDate(week)}</h2><div className="flex gap-2"><button className="btn" aria-label="Previous week" onClick={() => chooseWeek(addDays(week, -7))}><Icon name="back" /></button><button className="btn" onClick={() => chooseWeek(me.today)}>Today</button><button className="btn" aria-label="Next week" onClick={() => chooseWeek(addDays(week, 7))}><Icon name="next" /></button></div></div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-7">{Array.from({ length: 7 }, (_, index) => addDays(week, index)).map((date) => {
        const count = appointments.filter((appointment) => appointment.day === date && appointment.status === 'booked').length;
        return <button key={date} aria-label={`${weekday(date)}, ${longDate(date)}${load.data ? `, ${count} booked` : ''}`} aria-pressed={selected === date} data-today={date === me.today} className={`btn clinic-visit-day ${selected === date ? 'btn-pen' : ''}`} onClick={() => { setSelected(selected === date ? '' : date); setFilter('all'); }}><span className="text-sm">{date === me.today ? 'Today' : weekday(date).slice(0, 3)}</span><strong>{parts(date).d} {month(date).slice(0, 3)}</strong><span className="text-sm">{load.data ? `${count} booked` : '—'}</span></button>;
      })}</div>
      {selected && <div className="mt-3 flex flex-wrap gap-3"><button className="btn" onClick={() => setSelected('')}>Clear date filter</button>{selected >= me.today && <button className="btn btn-pen" onClick={() => begin(undefined, selected)}>Book this date</button>}</div>}
    </section>
    <section className="sheet clinic-queue-tools" aria-labelledby="visit-list">
      <h2 id="visit-list">Visit list{selected && ` · ${longDate(selected)}`}</h2>
      <div className="clinic-filter-form clinic-filter-form-short">
        <label className="clinic-search"><span>Search appointments</span><span className="clinic-search-field"><Icon name="search" size={18} /><input className="field" type="search" value={search} placeholder="Patient or visit type" onChange={(event) => setSearch(event.target.value)} /></span></label>
        <label>Show<select className="field" value={filter} onChange={(event) => setFilter(event.target.value as AppointmentFilter)}><option value="upcoming">Upcoming</option><option value="today">Today</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="all">All appointments</option></select></label>
      </div>
      {load.data && <p className="pt-2" role="status">{rows.length} {rows.length === 1 ? 'appointment' : 'appointments'}</p>}
    </section>
    {load.loading && !load.data && <p role="status">Loading appointments…</p>}
    {load.data && rows.length === 0 && <div className="sheet my-3 p-5"><h2 className="mt-0 text-xl">No matching appointments</h2><p className="mb-0">Book a visit or choose a different filter.</p></div>}
    <ul className="grid list-none gap-3 p-0">{rows.map((appointment) => <li className="sheet flex flex-wrap items-center justify-between gap-3 p-4" key={appointment.id}>
      <div><Link to={`/clinic/patients/${appointment.patientId}`} className="text-lg font-bold">{appointment.patientName}</Link><p className="m-0 text-soft">{PURPOSE[appointment.purpose]} · {longDate(appointment.day)} · {appointment.slot} IST</p><span className="tag clinic-appointment-status" data-tone={appointment.status === 'completed' ? 'done' : appointment.status === 'cancelled' ? 'quiet' : undefined}>{appointment.status}</span></div>
      {appointment.status === 'booked' && <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => begin(appointment)}>Reschedule</button><button className="btn" onClick={() => confirmStatus(appointment, 'completed')}>Complete</button><button className="btn" onClick={() => confirmStatus(appointment, 'cancelled')}>Cancel</button></div>}
    </li>)}</ul>
    {closing && <Sheet title={closing.status === 'completed' ? 'Complete appointment?' : 'Cancel appointment?'} onClose={() => setClosing(null)}>
      <p>{closing.appointment.patientName} · {longDate(closing.appointment.day)} · {closing.appointment.slot} IST</p>
      {action.error && <ErrorNote error={action.error} />}
      <div className="flex flex-wrap gap-3"><button className={closing.status === 'completed' ? 'btn btn-done' : 'btn btn-urgent'} disabled={action.busy} onClick={() => void action.run(async () => {
        await api.updateAppointment(closing.appointment.id, { status: closing.status });
        say(closing.status === 'completed' ? 'Appointment completed.' : 'Appointment cancelled.');
        setClosing(null);
        await load.reload();
      })}>{closing.status === 'completed' ? 'Mark completed' : 'Cancel appointment'}</button><button className="btn" onClick={() => setClosing(null)}>Go back</button></div>
    </Sheet>}
  </>;
}

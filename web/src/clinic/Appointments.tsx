import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { hoursProblem, minuteOf, SLOT_PROBLEM, slotProblem, USUAL_MINUTES, VISIT_MINUTES, type HoursProblem } from '../../../shared/appointments.ts';
import type { Appointment, AppointmentPurpose, AppointmentStatus, VisitReply } from '../../../shared/types.ts';
import { addDays, dayDiff, longDate, month, parts, weekday, weekStart, timeNow } from '../lib/dates.ts';
import { go, Link, useSearch } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { ClinicHours } from './ClinicHours.tsx';
import { useClinic } from './ctx.tsx';
import { FormSheet } from './FormSheet.tsx';
import { keepPlace } from './focus.ts';
import { LoadError } from './LoadError.tsx';

const PURPOSE: Record<AppointmentPurpose, string> = { consultation: 'Consultation', follow_up: 'Follow-up visit', report_review: 'Report review', other: 'Other visit' };
type View = 'agenda' | 'week' | 'month';
const VIEW: Record<View, string> = { agenda: 'Agenda', week: 'Week', month: 'Month' };
type AppointmentFilter = 'unrecorded' | 'change' | 'upcoming' | 'today' | 'completed' | 'cancelled' | 'no_show' | 'all';
type ClosedStatus = Exclude<AppointmentStatus, 'booked'>;
const STATUS: Record<AppointmentStatus,string> = { booked:'Booked', completed:'Completed', cancelled:'Cancelled', no_show:'No-show' };
const REPLY: Record<VisitReply, string> = { coming: 'Patient will come', change: 'Asked to change' };
const HOURS: Record<HoursProblem, string> = {
  closed_date: 'The clinic is marked closed on this date.',
  closed_weekday: 'The clinic is usually closed on this day of the week.',
  outside_hours: 'This visit falls outside the clinic’s usual hours.',
};
const CONFIRM: Record<ClosedStatus,{title:string;action:string;notice:string}> = {
  completed:{title:'Complete appointment?',action:'Mark completed',notice:'Appointment completed.'},
  cancelled:{title:'Cancel appointment?',action:'Cancel appointment',notice:'Appointment cancelled.'},
  no_show:{title:'Record a no-show?',action:'Mark no-show',notice:'No-show recorded.'},
};

function monthStart(day: string, change = 0): string {
  const { y, m } = parts(day);
  return new Date(Date.UTC(y, m - 1 + change, 1)).toISOString().slice(0, 10);
}

/** Every half hour of the day. Any other time can still be typed. */
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export function Appointments() {
  const { api, tick, me, say } = useClinic();
  const load = useLoad(() => api.appointments(), [api, tick], [api, 'appointments']);
  const patients = useLoad(() => api.patients(), [api, tick], [api, 'patients']);
  const doctors = useLoad(() => api.doctors(), [api, tick], [api, 'doctors']);
  const blocks = useLoad(() => api.appointmentBlocks(), [api, tick], [api, 'blocks']);
  const schedule = useLoad(() => api.schedule(), [api, tick], [api, 'schedule']);
  const vaccines = useLoad(() => api.vaccines(), [api, tick], [api, 'vaccines']);
  /** Shown on the patient's next visit only, so the doctor sees it before that visit. */
  const toDiscuss = (appointment: Appointment) => (appointment.status !== 'booked' ? 0
    : vaccines.data?.patients.find((row) => row.patientId === appointment.patientId && row.nextVisitOn === appointment.day)?.items.length ?? 0);
  const action = useAction();
  const query = new URLSearchParams(useSearch());
  const patientScope = query.get('patient');
  const [open, setOpen] = useState(query.get('book') === '1');
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [id, setId] = useState(query.get('patient') ?? '');
  const [day, setDay] = useState(me.today);
  const [slot, setSlot] = useState('10:00');
  const [minutes, setMinutes] = useState(USUAL_MINUTES);
  const [editHours, setEditHours] = useState(false);
  const [doctor, setDoctor] = useState('');
  const [purpose, setPurpose] = useState<AppointmentPurpose>('follow_up');
  // The number of today's visits on the Overview opens exactly those visits.
  const [filter, setFilter] = useState<AppointmentFilter>(query.get('show') === 'today' ? 'today' : 'upcoming');
  const [search, setSearch] = useState('');
  const [week, setWeek] = useState(me.today);
  const [mode, setMode] = useState<View>(() => window.matchMedia('(max-width: 767px)').matches ? 'agenda' : 'week');
  const [selected, setSelected] = useState('');
  const [blocking, setBlocking] = useState(false);
  const [blockTime, setBlockTime] = useState('10:00');
  const [closing, setClosing] = useState<{ appointment: Appointment; status: ClosedStatus } | null>(null);

  const appointments = load.data?.appointments ?? [];
  const blocked = blocks.data?.blocks ?? [];
  const first = mode === 'week' ? weekStart(week) : monthStart(week);
  const length = mode === 'week' ? 7 : dayDiff(monthStart(week, 1), first);
  /** What the booking form opened with. Anything else is something to lose. */
  const typed = JSON.stringify([id, day, slot, minutes, doctor, purpose]);
  const [opened, setOpened] = useState(typed);
  const problemAt = (time: string) => slotProblem({ patientId: id, doctorId: doctor || null, slot: time, minutes }, {
    blocked: blocked.filter((b) => b.day === day).map((b) => b.slot),
    booked: appointments.filter((a) => a.id !== editing?.id && a.status === 'booked' && a.day === day),
    doctors: doctors.data?.doctors.length ?? 0,
  });
  // One notice for the whole page, also when the connection takes all of them down.
  const failed = [load, patients, doctors, blocks, schedule].filter((part) => part.error);
  const ready = load.data && blocks.data && doctors.data;
  // The server lets the time of a visit stay as it is, even when the clinic blocked it later.
  const unchanged = editing && editing.day === day && editing.slot === slot && editing.minutes === minutes && (editing.doctorId ?? '') === doctor;
  const problem = unchanged ? null : problemAt(slot);
  const passed = (time: string) => day === me.today && time <= timeNow();
  const hours = schedule.data?.hours;
  const inHours = (time: string) => minuteOf(time) >= minuteOf(hours?.opens ?? '09:00') && minuteOf(time) + minutes <= minuteOf(hours?.closes ?? '19:00');
  const suggestions = ready && id && day >= me.today ? HALF_HOURS.filter((time) => inHours(time) && !passed(time) && !problemAt(time)).slice(0, 6) : [];
  const closedOrLate = schedule.data && slot && !unchanged ? hoursProblem(schedule.data, { day, slot, minutes }) : null;
  const sameDay = id ? appointments.find((a) => a.id !== editing?.id && a.status === 'booked' && a.patientId === id && a.day === day && problem !== 'patient_busy') : undefined;
  const unrecorded = appointments.filter((a) => a.status === 'booked' && a.day < me.today && (!patientScope || a.patientId === patientScope));
  const lookup = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const rows = appointments.filter((appointment) => {
    if (patientScope && appointment.patientId !== patientScope) return false;
    if (selected && appointment.day !== selected) return false;
    const searchable = `${appointment.patientName} ${appointment.doctorName ?? ''} ${PURPOSE[appointment.purpose]}`.toLocaleLowerCase();
    if (!lookup.every((word) => searchable.includes(word))) return false;
    if (filter === 'unrecorded') return appointment.status === 'booked' && appointment.day < me.today;
    if (filter === 'change') return appointment.status === 'booked' && appointment.patientReply === 'change' && appointment.day >= me.today;
    if (filter === 'today') return appointment.status === 'booked' && appointment.day === me.today;
    if (filter === 'upcoming') return appointment.status === 'booked' && appointment.day >= me.today;
    return filter === 'all' || appointment.status === filter;
  });

  const days = [...new Set(rows.map((a) => a.day))];
  const scopedName = patients.data?.find((p) => p.id === patientScope)?.name;

  function begin(appointment?: Appointment, date = me.today, time = freeOn(date)[0] ?? '10:00') {
    const next = {
      id: appointment?.patientId ?? patientScope ?? '', day: appointment?.day ?? date, slot: appointment?.slot ?? time,
      minutes: appointment?.minutes ?? USUAL_MINUTES, doctor: appointment?.doctorId ?? '', purpose: appointment?.purpose ?? 'follow_up',
    };
    action.clear();
    setEditing(appointment ?? null);
    setId(next.id);
    setDay(next.day);
    setSlot(next.slot);
    setMinutes(next.minutes);
    setDoctor(next.doctor);
    setPurpose(next.purpose);
    setOpened(JSON.stringify([next.id, next.day, next.slot, next.minutes, next.doctor, next.purpose]));
    setOpen(true);
  }

  /** Free half hours of one day for a visit of the usual length, without looking at one patient or doctor. */
  const freeOn = (date: string) => {
    if (!ready || !schedule.data || date < me.today) return [];
    const taken = { blocked: blocked.filter((b) => b.day === date).map((b) => b.slot), booked: appointments.filter((a) => a.status === 'booked' && a.day === date), doctors: doctors.data?.doctors.length ?? 0 };
    return HALF_HOURS.filter((time) => {
      const visit = { slot: time, minutes: USUAL_MINUTES };
      return !hoursProblem(schedule.data!, { day: date, ...visit }) && (hours || (minuteOf(time) >= 9 * 60 && minuteOf(time) + USUAL_MINUTES <= 19 * 60))
        && (date > me.today || time > timeNow()) && !slotProblem({ patientId: '', doctorId: null, ...visit }, taken);
    });
  };

  // A link opens the form before the visits have loaded. Untouched, it then moves on from a time that is over.
  const placed = useRef(false);
  useEffect(() => {
    if (!open || editing || placed.current || !ready || !schedule.data) return;
    placed.current = true;
    const free = freeOn(day)[0];
    if (typed !== opened || !passed(slot) || !free) return;
    setSlot(free);
    setOpened(JSON.stringify([id, day, free, minutes, doctor, purpose]));
  });

  // One stop for the Tab key in the whole calendar. The arrow keys go from day to day, also into the next week or month.
  const grid = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(me.today);
  const goTo = useRef('');
  const inView = (date: string) => date >= first && date < addDays(first, length);
  const tabStop = [stop, selected, me.today].find((date) => date && inView(date)) ?? first;
  useEffect(() => {
    if (!goTo.current) return;
    grid.current?.querySelector<HTMLElement>(`[data-day="${goTo.current}"]`)?.focus();
    goTo.current = '';
  });
  function arrows(event: KeyboardEvent, date: string) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const to = step ? addDays(date, step) : event.key === 'Home' ? weekStart(date) : event.key === 'End' ? addDays(weekStart(date), 6) : null;
    if (!to || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    goTo.current = to;
    setStop(to);
    if (!inView(to)) chooseWeek(to);
  }

  function chooseWeek(start: string) {
    setWeek(start);
    setSelected('');
  }

  function confirmStatus(appointment: Appointment, status: ClosedStatus) {
    action.clear();
    setClosing({ appointment, status });
  }

  return <>
    <div className="clinic-page-heading"><div><h1>Appointments</h1><p>Manage clinic visits in India Standard Time.</p></div><div className="flex flex-wrap gap-2"><button className="btn" disabled={!schedule.data} onClick={() => setEditHours(true)}>Clinic hours</button><button className="btn btn-pen" onClick={() => begin()}><Icon name="plus" /> Book appointment</button></div></div>
    {failed.length > 0 && <LoadError error={failed[0]!.error!} what={failed.includes(load) ? 'load the appointments' : 'load everything needed for booking'} old={!!load.data} onRetry={async () => { await Promise.all(failed.map((part) => part.reload())); }} />}
    {editHours && schedule.data && <ClinicHours schedule={schedule.data} onClose={() => setEditHours(false)} onSaved={() => { setEditHours(false); say('Clinic hours saved.'); void schedule.reload(); }} />}
    {action.error && !open && !closing && <ErrorNote error={action.error} />}
    {open && <FormSheet title={editing ? 'Reschedule appointment' : 'Book appointment'} dirty={typed !== opened} onClose={() => setOpen(false)}>
      <form onSubmit={(event) => {
        event.preventDefault();
        void action.run(async () => {
          if (editing) await api.updateAppointment(editing.id, { day, slot, minutes, purpose, doctorId:doctor||null, ...(editing.revision ? { revision: editing.revision } : {}) });
          else await api.bookAppointment({ patientId: id, day, slot, minutes, purpose, doctorId:doctor||null });
          setOpen(false);
          setSelected('');
          setFilter('upcoming');
          setSearch('');
          setWeek(day);
          say(`${editing ? 'Appointment rescheduled.' : 'Appointment booked.'} ${longDate(day)}, ${slot} IST.`);
          await load.reload();
          keepPlace('visit-list');
        }).then((ok) => { if (!ok) { void load.reload(); void blocks.reload(); } });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Patient<select aria-label="Patient" className="field" required disabled={!!editing} value={id} onChange={(event) => setId(event.target.value)}><option value="">Choose patient</option>{patients.data?.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}</select></label>
          <label>Visit type<select className="field" value={purpose} onChange={(event) => setPurpose(event.target.value as AppointmentPurpose)}>{Object.entries(PURPOSE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
          <label>Date<input className="field" type="date" required min={me.today} value={day} onChange={(event) => setDay(event.target.value)} /></label>
          <label>Time (IST)<input className="field" type="time" required value={slot} onChange={(event) => setSlot(event.target.value)} /></label>
          <label>Length<select className="field" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>{VISIT_MINUTES.map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
          <label>Doctor<select className="field" value={doctor} onChange={event => setDoctor(event.target.value)}><option value="">Unassigned clinic slot</option>
            {editing?.doctorId && !doctors.data?.doctors.some(item => item.id === editing.doctorId) && <option value={editing.doctorId}>{editing.doctorName ?? 'Assigned doctor'}</option>}
            {doctors.data?.doctors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <p className="m-0 self-end" role="status">{!ready || !slot ? 'Checking the time…' : problem ? `${SLOT_PROBLEM[problem]} Choose another time.` : passed(slot) ? 'This time has already passed today. You can still book it, for example for someone who walked in.' : 'This time is free.'}</p>
        </div>
        <div aria-live="polite">{(closedOrLate || sameDay) && <div className="mt-3 rounded-lg bg-marigold-wash p-3 text-marigold-ink">
          {closedOrLate && <p className="m-0">{HOURS[closedOrLate]} You can still book it.</p>}
          {sameDay && <p className="m-0">This patient already has a visit on this day at {sameDay.slot}. Book another only if both are needed.</p>}
        </div>}</div>
        {suggestions.length > 0 && <fieldset className="m-0 mt-3 border-0 p-0"><legend className="p-0 font-semibold">Free times on {longDate(day)}</legend><div className="mt-1 flex flex-wrap gap-2">{suggestions.map((time) => <button key={time} type="button" className={`btn min-h-11 ${time === slot ? 'btn-pen' : ''}`} aria-pressed={time === slot} onClick={() => { setSlot(time); action.clear(); }}>{time}</button>)}</div></fieldset>}
        {action.error && <ErrorNote error={action.error} />}
        <div className="mt-4 flex flex-wrap gap-3"><button className="btn btn-pen" disabled={action.busy || !id}>{action.busy ? 'Saving…' : editing ? 'Save changes' : 'Confirm booking'}</button><button className="btn" type="button" onClick={() => setOpen(false)}>Close</button></div>
      </form>
    </FormSheet>}
    {scopedName && <div className="banner mb-3"><div><p>Showing visits for <strong>{scopedName}</strong>.</p></div><button className="btn" onClick={() => go('/clinic/appointments', true)}>Show all patients</button></div>}
    {unrecorded.length > 0 && filter !== 'unrecorded' && <section className="banner mb-3" data-tone="late"><Icon name="calendar" size={23} /><div><h2>{unrecorded.length} past {unrecorded.length === 1 ? 'visit has' : 'visits have'} no outcome</h2><p>Mark each one completed, no-show or cancelled. Nothing is recorded automatically.</p></div><button className="btn" onClick={() => { setSelected(''); setSearch(''); setFilter('unrecorded'); }}>Review past visits</button></section>}
    <div className="segmented mb-3" role="group" aria-label="Calendar view">{(Object.keys(VIEW) as View[]).map((view) => <button key={view} aria-pressed={mode === view} onClick={() => { setMode(view); setSelected(''); }}>{VIEW[view]}</button>)}</div>
    {mode !== 'agenda' && <section className="sheet mb-5 p-4" aria-labelledby="schedule-week">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="schedule-week" className="m-0 text-lg">{mode === 'week' ? `Week of ${longDate(first)}` : `${month(week)} ${parts(week).y}`}</h2><div className="flex flex-wrap gap-2">
        <button className="btn" aria-label={`Previous ${mode}`} onClick={() => chooseWeek(mode === 'week' ? addDays(week, -7) : monthStart(week, -1))}><Icon name="back" /></button><button className="btn" onClick={() => chooseWeek(me.today)}>Today</button><button className="btn" aria-label={`Next ${mode}`} onClick={() => chooseWeek(mode === 'week' ? addDays(week, 7) : monthStart(week, 1))}><Icon name="next" /></button></div></div>
      {mode === 'month' && <div aria-hidden="true" className="clinic-month-heads">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => <span key={name}>{name}</span>)}</div>}
      <div ref={grid} role="group" aria-label="Days. The arrow keys move from day to day." className={mode === 'week' ? 'mt-3 grid grid-cols-2 gap-2 md:grid-cols-7' : 'clinic-month'}>{mode === 'month' && Array.from({ length: dayDiff(first, weekStart(first)) }, (_, index) => <span key={index} />)}{Array.from({ length }, (_, index) => addDays(first, index)).map((date) => {
        const visits = appointments.filter((appointment) => appointment.day === date && appointment.status === 'booked').sort((a, b) => a.slot.localeCompare(b.slot));
        const count = visits.length;
        const closed = schedule.data && (schedule.data.closedDays.includes(date) || (hours && !hours.days.includes(parts(date).week)));
        return <button key={date} data-closed={closed || undefined} aria-pressed={selected === date} data-today={date === me.today} data-day={date} aria-current={date === me.today ? 'date' : undefined} tabIndex={date === tabStop ? 0 : -1} onFocus={() => setStop(date)} onKeyDown={(event) => arrows(event, date)} className={`btn clinic-visit-day ${selected === date ? 'btn-pen' : ''}`} onClick={() => { setSelected(selected === date ? '' : date); setFilter('all'); }}>{mode === 'week' ? <span className="text-sm">{date === me.today ? 'Today' : weekday(date).slice(0, 3)}<span className="sr-only">{date === me.today ? `, ${weekday(date)}` : weekday(date).slice(3)}, </span></span> : <span className="sr-only">{weekday(date)}, </span>}<strong>{parts(date).d} {mode==='week' ? month(date).slice(0, 3) : <span className="sr-only">{month(date)}</span>}</strong><span className="sr-only">, </span>{mode === 'month' && <span aria-hidden="true" className="clinic-month-dots">{Array.from({ length: Math.min(3, count) }, (_, index) => <i key={index} />)}</span>}<span className={`text-sm ${mode === 'month' ? 'hidden md:block' : ''}`}>{!load.data ? '—' : count || !closed ? `${count} booked` : 'Closed'}</span>{mode === 'week' && count > 0 && <span aria-hidden="true" className="clinic-visit-peek">{visits.slice(0, 2).map((visit) => <span key={visit.id}>{visit.slot} {visit.patientName}</span>)}{count > 2 && <span>{count - 2} more</span>}</span>}</button>;
      })}</div>
      {selected && <section aria-labelledby="day-title" className="clinic-day">
        <h3 id="day-title">{weekday(selected)}, {longDate(selected)}</h3>
        {selected >= me.today && <FreeTimes times={freeOn(selected)} known={!!ready && !!schedule.data} closed={!!schedule.data && ['closed_date', 'closed_weekday'].includes(hoursProblem(schedule.data, { day: selected, slot: '12:00', minutes: 10 }) ?? '')} onChoose={(time) => begin(undefined, selected, time)} />}
      </section>}
      {selected && <div className="mt-3 flex flex-wrap gap-3">{selected >= me.today && <>
        <button className="btn" onClick={() => begin(undefined, selected)}>Book this date</button>
        <button className="btn" onClick={() => {action.clear();setBlocking(true);}}>Block a time</button>
      </>}<button className="btn btn-plain" onClick={() => setSelected('')}>Clear date filter</button></div>}
      {selected && blocked.some(block => block.day===selected) && <ul className="mt-4 grid list-none gap-2 p-0" aria-label="Blocked times">{blocked.filter(block => block.day===selected).map(block =>
        <li key={block.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2"><p className="m-0">{block.slot} IST · Blocked</p><button className="btn" disabled={action.busy} onClick={() => void action.run(async () => {await api.unblockAppointmentSlot(block.id);await blocks.reload();say('Time available again.');})}>Unblock {block.slot}</button></li>
      )}</ul>}
    </section>}
    {blocking && <Sheet title="Block a clinic appointment time" onClose={() => setBlocking(false)}>
      <form onSubmit={event => {event.preventDefault();void action.run(async () => {await api.blockAppointmentSlot(selected,blockTime);setBlocking(false);await blocks.reload();say('Time blocked for the clinic.');});}}>
        <label>Time on {longDate(selected)} (IST)<input className="field" type="time" required value={blockTime} onChange={event => setBlockTime(event.target.value)}/></label>
        {action.error && <ErrorNote error={action.error} />}
        <button className="btn btn-pen mt-3" disabled={action.busy}>Block time</button>
      </form>
    </Sheet>}
    <section className="clinic-tools" aria-labelledby="visit-list">
      <div className="clinic-tools-title"><h2 id="visit-list" tabIndex={-1}>Visit list{selected && ` · ${longDate(selected)}`}</h2>{load.data && <p role="status">{rows.length} {rows.length === 1 ? 'appointment' : 'appointments'}</p>}</div>
      <div className="clinic-tools-form clinic-tools-short">
        <label className="clinic-search"><span className="sr-only">Search appointments</span><span className="clinic-search-field"><Icon name="search" size={18} /><input className="field" type="search" value={search} placeholder="Patient or visit type" onChange={(event) => setSearch(event.target.value)} /></span></label>
        <label><span>Show</span><select className="field" value={filter} onChange={(event) => setFilter(event.target.value as AppointmentFilter)}><option value="upcoming">Upcoming</option><option value="today">Today</option><option value="change">Asked to change</option><option value="unrecorded">Outcome not recorded</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No-shows</option><option value="all">All appointments</option></select></label>
      </div>
    </section>
    {load.loading && !load.data && <Loading label="Loading appointments…" />}
    {load.data && rows.length === 0 && (search || selected || filter !== 'upcoming'
      ? <Empty icon="search" title="No matching appointments" action={<button className="btn" onClick={() => { setSearch(''); setSelected(''); setFilter('upcoming'); }}>Show upcoming visits</button>}>Nothing fits this search, date or filter.</Empty>
      : <Empty icon="calendar" title="No visits booked">Visits appear here once you book them. The patient sees the visit on their own page too.</Empty>)}
    {days.map((date) => <section key={date} aria-labelledby={`visits-${date}`}>
    <h3 id={`visits-${date}`} className="mt-5 mb-2 text-lg">{date === me.today ? 'Today, ' : ''}{weekday(date)}, {longDate(date)}</h3>
    <ul className="clinic-rows">{rows.filter((appointment) => appointment.day === date).map((appointment) => <li className="clinic-visit" key={appointment.id}>
      <p className="clinic-visit-time"><strong>{appointment.slot}</strong> IST</p>
      <div><Link to={`/clinic/patients/${appointment.patientId}`} className="text-lg font-bold">{appointment.patientName}</Link><p className="m-0 text-soft">{appointment.minutes} min · {PURPOSE[appointment.purpose]}{appointment.doctorName && ` · ${appointment.doctorName}`}</p><span className="tag" data-tone={appointment.status === 'completed' ? 'done' : appointment.status === 'cancelled' ? 'quiet' : undefined}>{STATUS[appointment.status]}</span>{appointment.status === 'booked' && appointment.patientReply && <span className="tag ml-2" data-tone={appointment.patientReply === 'coming' ? 'done' : undefined}>{REPLY[appointment.patientReply]}</span>}{toDiscuss(appointment) > 0 && <p className="m-0 mt-1"><Link to={`/clinic/patients/${appointment.patientId}`} className="inline-flex min-h-10 items-center">{toDiscuss(appointment)} {toDiscuss(appointment) === 1 ? 'vaccine' : 'vaccines'} to discuss<span className="sr-only"> with {appointment.patientName}</span></Link></p>}</div>
      {appointment.status === 'booked' && <div className="clinic-visit-actions"><button className="btn min-h-11" aria-label={`Reschedule: ${appointment.patientName}, ${appointment.slot}`} onClick={() => begin(appointment)}>Reschedule</button>{appointment.day <= me.today && <button className="btn min-h-11" aria-label={`Complete: ${appointment.patientName}, ${appointment.slot}`} onClick={() => confirmStatus(appointment, 'completed')}>Complete</button>}{(appointment.day < me.today || (appointment.day === me.today && appointment.slot <= timeNow())) && <button className="btn min-h-11" aria-label={`No-show: ${appointment.patientName}, ${appointment.slot}`} onClick={() => confirmStatus(appointment, 'no_show')}>No-show</button>}<button className="btn min-h-11" aria-label={`Cancel: ${appointment.patientName}, ${appointment.slot}`} onClick={() => confirmStatus(appointment, 'cancelled')}>Cancel</button></div>}
    </li>)}</ul></section>)}
    {closing && <Sheet title={CONFIRM[closing.status].title} onClose={() => setClosing(null)}>
      <p>{closing.appointment.patientName} · {longDate(closing.appointment.day)} · {closing.appointment.slot} IST</p>
      {action.error && <ErrorNote error={action.error} />}
      <div className="flex flex-wrap gap-3"><button className={closing.status === 'completed' ? 'btn btn-done' : 'btn btn-urgent'} disabled={action.busy} onClick={() => void action.run(async () => {
        await api.updateAppointment(closing.appointment.id, { status: closing.status, ...(closing.appointment.revision ? { revision: closing.appointment.revision } : {}) });
        say(CONFIRM[closing.status].notice);
        setClosing(null);
        await load.reload();
        keepPlace('visit-list');
      }).then((ok) => { if (!ok) void load.reload(); })}>{CONFIRM[closing.status].action}</button><button className="btn" onClick={() => setClosing(null)}>Go back</button></div>
    </Sheet>}
  </>;
}

/** The empty half hours of a day. Each one opens the booking form with that time filled in. */
function FreeTimes({ times, known, closed, onChoose }: { times: string[]; known: boolean; closed: boolean; onChoose: (time: string) => void }) {
  const [all, setAll] = useState(false);
  if (!known) return <p className="text-soft">Looking for free times…</p>;
  if (!times.length) return <p>{closed ? 'The clinic is closed on this day.' : 'No free half hour is left on this day.'} You can still book another time.</p>;
  const shown = all ? times : times.slice(0, 8);
  return <div role="group" aria-label="Free times" className="clinic-free">
    <p>{times.length} free {times.length === 1 ? 'half hour' : 'half hours'}. Choose one to book it.</p>
    {shown.map((time) => <button key={time} className="btn" aria-label={`Book at ${time}`} onClick={() => onChoose(time)}>{time}</button>)}
    {times.length > shown.length && <button className="btn btn-plain" onClick={() => setAll(true)}>{times.length - shown.length} more times</button>}
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import type { AlertSettings, OpenAlert, OpenAlerts, WorklistItem } from '../../../shared/types.ts';
import { ApiFailure } from '../lib/http.ts';
import { stamp } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';

const WAITS = [5, 10, 15, 20, 30, 45, 60];

/** Stays on every page until someone accepts the message. Looking at it is not enough. */
export function AlertBar({ alerts, offers }: { alerts: OpenAlert[]; offers: OpenAlerts['offers'] }) {
  const first = alerts[0];
  return <>
    {first && (
      <section role="alert" className="banner mb-3" data-tone="urgent">
        <Icon name="alert" size={23} />
        <div>
          <h2>{alerts.length === 1 ? 'Nobody is handling an urgent message' : `Nobody is handling ${alerts.length} urgent messages`}</h2>
          <p>{alerts.length === 1 ? 'It arrived' : 'The first arrived'} {stamp(first.at)}.{first.openedBy && ` ${first.openedBy} looked at it.`}{first.late && ' It has waited too long.'}</p>
        </div>
        <Link className="btn btn-urgent" to={`/clinic?item=message:${first.messageId}`}>Open it</Link>
      </section>
    )}
    {offers.map((offer) => (
      <section key={offer.messageId} role="status" className="banner mb-3" data-tone="urgent">
        <Icon name="people" size={23} />
        <div><h2>{offer.from} asks you to take over an urgent message</h2><p>{offer.from} stays responsible until you accept.</p></div>
        <Link className="btn btn-urgent" to={`/clinic?item=message:${offer.messageId}`}>Open it</Link>
      </section>
    ))}
  </>;
}

/** On the overview while no browser of the clinic can be rung. */
export function NoReceivers() {
  const { receivers } = useClinic();
  if (receivers !== 0) return null;
  return (
    <section className="banner clinic-reminder mb-3" aria-labelledby="no-receivers">
      <span><Icon name="bell" size={20} /></span>
      <div><h2 id="no-receivers">Urgent messages ring nobody</h2><p>Alerts are off in every browser.</p></div>
      <Link className="btn" to="/clinic/settings#alerts">Set up alerts</Link>
    </section>
  );
}

/** Who has an urgent message, and the button to accept it. `about` tells screen readers which message the button is for. */
export function Responsible({ item, about, onChanged }: { item: WorklistItem; about: string; onChanged: () => Promise<void> }) {
  const { api, me, say, reloadAlerts } = useClinic();
  const act = useAction();
  const state = useRef<HTMLParagraphElement>(null);
  const { accepted } = item;
  const mine = accepted?.by.id === me.user?.id;
  const offered = accepted?.offeredTo?.id === me.user?.id;
  const accept = () => void act.run(async () => {
    try {
      await api.acceptAlert(item.messageId!);
      say('You are handling this message.');
    } finally {
      // Also after a refusal: the list then shows who was faster.
      await Promise.all([onChanged(), reloadAlerts()]);
    }
    // The button is gone, so the keyboard goes to what replaced it.
    state.current?.focus();
  });
  return (
    <div className="clinic-responsible">
      <p ref={state} tabIndex={-1} className="m-0 flex items-start gap-2 font-semibold"><Icon name={accepted ? 'check' : 'alert'} size={20} /><span>
        {!accepted ? <>Nobody is handling this yet.{item.owner && ` ${item.owner.name} is named, but has not accepted.`}</>
          : <>{mine ? 'You are handling this' : `${accepted.by.name} is handling this`}, since {stamp(accepted.at)}.</>}
      </span></p>
      {accepted?.offeredTo && <p className="m-0">{offered ? `${accepted.by.name} asks you to take over.` : `Waiting for ${accepted.offeredTo.name} to take over.`}</p>}
      {act.error && <p role="alert" className="m-0 font-semibold text-alarm">{act.error.offline ? 'No internet right now, so this was not saved. Press the button again.' : act.error.message}</p>}
      {(!accepted || offered) && <button className="btn btn-urgent min-h-11" aria-label={`I’ll handle this: ${about}`} disabled={act.busy} onClick={accept}><Icon name="check" size={18} />I’ll handle this</button>}
    </div>
  );
}

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIphone = () => /iPhone|iPad/.test(navigator.userAgent);

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => Boolean(a) && new Uint8Array(a!).every((value, i) => value === b[i]);
const currentSubscription = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

const PROBLEM = {
  blocked: 'This browser blocks notifications from Saathi. Allow them in the browser’s site settings, then try again.',
  failed: 'This browser could not turn alerts on. Check the internet connection, or try another browser.',
};

/** Asks the browser for permission and an address to ring. The address goes to our server only. */
async function subscribe(publicKey: string): Promise<string> {
  if (await Notification.requestPermission() !== 'granted') throw new ApiFailure('blocked', PROBLEM.blocked, 0);
  try {
    const key = keyBytes(publicKey);
    await navigator.serviceWorker.register('/alerts-sw.js');
    const { pushManager } = await navigator.serviceWorker.ready;
    let subscription = await pushManager.getSubscription();
    if (subscription && !sameKey(subscription.options.applicationServerKey, key)) { await subscription.unsubscribe(); subscription = null; }
    subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    return subscription.endpoint;
  } catch {
    throw new ApiFailure('failed', PROBLEM.failed, 0);
  }
}

export function AlertsCard() {
  const { api, me, reloadAlerts } = useClinic();
  const settings = useLoad(() => api.alertSettings(), [api]);
  const title = useRef<HTMLHeadingElement>(null);
  const loaded = settings.data !== null;
  // The warning on the overview links straight to this card.
  useEffect(() => { if (loaded && location.hash === '#alerts') title.current?.focus(); }, [loaded]);
  return (
    <section className="sheet my-5 p-5" aria-labelledby="alerts-title">
      <h2 id="alerts-title" ref={title} tabIndex={-1} className="mt-0">Alerts for urgent messages</h2>
      <p className="max-w-[70ch]">When a patient sends an urgent message, Saathi rings the browsers where staff turned alerts on. The alert only says “Urgent item in Saathi”. It shows no name and no symptom. If nobody presses “I’ll handle this” in time, a second person is rung.</p>
      {settings.error && <ErrorNote error={settings.error} onRetry={() => void settings.reload()} />}
      {settings.data && <>
        <ThisBrowser publicKey={settings.data.publicKey} onChange={() => { void settings.reload(); void reloadAlerts(); }} />
        <People key={me.clinic.id} settings={settings.data} onSaved={settings.setData} />
      </>}
    </section>
  );
}

function ThisBrowser({ publicKey, onChange }: { publicKey: string; onChange: () => void }) {
  const { api, me, say } = useClinic();
  const act = useAction();
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const userId = me.user?.id;
  useEffect(() => {
    let here = true;
    setEndpoint(null);
    if (supported() && Notification.permission === 'granted') void (async () => {
      const found = await currentSubscription();
      if (found && (await api.checkAlertDevice(found.endpoint)).on && here) setEndpoint(found.endpoint);
    })().catch(() => undefined);
    return () => { here = false; };
  }, [api, userId]);

  if (!supported()) return (
    <p className="rounded-lg bg-wash px-4 py-3">{isIphone()
      ? 'On an iPhone or iPad, first add Saathi to the Home Screen: tap Share, then “Add to Home Screen”. Open it from there and come back to this page.'
      : 'This browser cannot show alerts. Use a current version of Chrome, Edge, Firefox or Safari.'}</p>
  );
  const on = () => act.run(async () => {
    const address = await subscribe(publicKey);
    await api.addAlertDevice(address);
    setEndpoint(address);
    say('Alerts are on in this browser.');
    onChange();
  });
  const off = () => act.run(async () => { await api.removeAlertDevice(endpoint!); setEndpoint(null); say('Alerts are off in this browser.'); onChange(); });
  const test = () => act.run(async () => {
    if (!(await api.testAlertDevice(endpoint!)).sent) throw new ApiFailure('failed', 'The test alert could not be sent. Turn alerts off and on again in this browser.', 0);
    say('Test alert sent. It looks the same as a real one.');
  });
  return (
    <div className="rounded-lg bg-wash px-4 py-3">
      <p className="mt-0"><strong>{endpoint ? `Alerts are on for ${me.user?.name ?? 'you'} in this browser.` : 'Alerts are off for you in this browser.'}</strong> {endpoint ? 'They also arrive after you sign out.' : 'Turn them on at each computer or phone that should ring.'}</p>
      {act.error && <ErrorNote error={act.error} title="Alerts did not change" />}
      <div className="flex flex-wrap gap-3">
        {endpoint
          ? <><button className="btn min-h-11" disabled={act.busy} onClick={() => void test()}>Send a test alert</button><button className="btn btn-plain min-h-11" disabled={act.busy} onClick={() => void off()}>Turn off</button></>
          : <button className="btn btn-pen min-h-11" disabled={act.busy} onClick={() => void on()}><Icon name="bell" />{act.busy ? 'Turning on…' : 'Turn on alerts here'}</button>}
      </div>
    </div>
  );
}

function People({ settings, onSaved }: { settings: AlertSettings; onSaved: (s: AlertSettings) => void }) {
  const { api, say } = useClinic();
  const act = useAction();
  const [afterHours, setAfterHours] = useState(settings.afterHoursId ?? '');
  const [second, setSecond] = useState(settings.secondId ?? '');
  const [wait, setWait] = useState(settings.waitMinutes);
  const same = afterHours !== '' && afterHours === second;
  const notReady = [settings.afterHoursId, settings.secondId].flatMap((id) => settings.staff.filter((s) => s.id === id && !s.ready));
  const anyone = settings.staff.some((s) => s.ready);
  const options = settings.staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.ready ? '' : ' (alerts are off)'}</option>);
  return (
    <form className="mt-4" onSubmit={(event) => {
      event.preventDefault();
      void act.run(async () => { onSaved(await api.saveAlertSettings({ afterHoursId: afterHours || null, secondId: second || null, waitMinutes: wait })); say('Alert settings saved.'); });
    }}>
      {!anyone && <p className="rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink"><strong>No one gets alerts yet.</strong> Urgent messages are only on the list.</p>}
      {notReady.length > 0 && anyone && <p className="rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{notReady.map((s) => s.name).join(' and ')} {notReady.length === 1 ? 'has' : 'have'} not turned alerts on. Until then, everyone with alerts on is rung instead.</p>}
      {!settings.hoursSet && <p>The clinic has no opening hours yet, so it always counts as open. <Link to="/clinic/appointments">Set them under Appointments</Link>.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        <label className="font-semibold">After clinic hours, ring<select className="field mt-1 font-normal" value={afterHours} onChange={(event) => setAfterHours(event.target.value)}><option value="">Everyone with alerts on</option>{options}</select></label>
        <label className="font-semibold">If nobody accepts it, ring<select className="field mt-1 font-normal" value={second} onChange={(event) => setSecond(event.target.value)}><option value="">Everyone with alerts on</option>{options}</select></label>
        <label className="font-semibold">Wait before that<select className="field mt-1 font-normal" value={wait} onChange={(event) => setWait(Number(event.target.value))}>{WAITS.map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
      </div>
      <p className="text-soft">During clinic hours, everyone with alerts on is rung first.</p>
      {same && <p role="alert" className="text-alarm">Choose two different people.</p>}
      {act.error && <ErrorNote error={act.error} />}
      <button className="btn min-h-11" disabled={act.busy || same}>Save</button>
    </form>
  );
}

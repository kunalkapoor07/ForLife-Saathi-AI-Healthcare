import { useEffect, useState } from 'react';
import type { AlertSettings, OpenAlert } from '../../../shared/types.ts';
import { ApiFailure } from '../lib/http.ts';
import { stamp } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';

const WAITS = [5, 10, 15, 20, 30, 45, 60];

/** Stays on every page until someone opens the message. */
export function AlertBar({ alerts }: { alerts: OpenAlert[] }) {
  const first = alerts[0];
  if (!first) return null;
  return (
    <section role="alert" className="clinic-banner clinic-urgent">
      <Icon name="alert" size={23} />
      <div>
        <h2>{alerts.length === 1 ? 'Nobody has opened an urgent message' : `Nobody has opened ${alerts.length} urgent messages`}</h2>
        <p>{alerts.length === 1 ? 'It arrived' : 'The first arrived'} {stamp(first.at)}.{first.late && ' It has waited too long.'}</p>
      </div>
      <Link className="btn btn-urgent" to={`/clinic?item=message:${first.messageId}`}>Open it</Link>
    </section>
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
  const { api, me } = useClinic();
  const settings = useLoad(() => api.alertSettings(), [api]);
  return (
    <section className="sheet my-5 p-5" aria-labelledby="alerts-title">
      <h2 id="alerts-title" className="mt-0">Alerts for urgent messages</h2>
      <p className="max-w-[70ch]">When a patient sends an urgent message, Saathi rings the browsers where staff turned alerts on. The alert only says “Urgent item in Saathi”. It shows no name and no symptom.</p>
      {settings.error && <ErrorNote error={settings.error} onRetry={() => void settings.reload()} />}
      {settings.data && <>
        <ThisBrowser publicKey={settings.data.publicKey} onChange={() => void settings.reload()} />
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
        <label className="font-semibold">If nobody opens it, ring<select className="field mt-1 font-normal" value={second} onChange={(event) => setSecond(event.target.value)}><option value="">Everyone with alerts on</option>{options}</select></label>
        <label className="font-semibold">Wait before that<select className="field mt-1 font-normal" value={wait} onChange={(event) => setWait(Number(event.target.value))}>{WAITS.map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
      </div>
      <p className="text-soft">During clinic hours, everyone with alerts on is rung first.</p>
      {same && <p role="alert" className="text-alarm">Choose two different people.</p>}
      {act.error && <ErrorNote error={act.error} />}
      <button className="btn btn-pen min-h-11" disabled={act.busy || same}>Save</button>
    </form>
  );
}

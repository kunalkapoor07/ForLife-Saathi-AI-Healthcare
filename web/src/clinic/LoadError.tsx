import { useEffect, useRef, useState } from 'react';
import type { ApiFailure } from '../lib/http.ts';
import { Icon } from '../ui/icons.tsx';

/**
 * Something could not be loaded. Says whether the connection or Saathi is the problem, because staff can only repair one of them.
 * `what` finishes the sentence "Saathi could not …", for example "load the appointments".
 */
export function LoadError({ error, what, onRetry, old = false }: { error: ApiFailure; what: string; onRetry: () => Promise<void>; /** Still on the screen: true, or what it is, such as a period. */ old?: boolean | string }) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const latest = useRef(onRetry);
  latest.current = onRetry;
  const retry = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await latest.current(); } finally { running.current = false; setBusy(false); }
  };
  // Back on the internet, nobody has to press the button.
  useEffect(() => {
    if (!error.offline) return;
    const online = () => void retry();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [error]);
  const [title, words] = error.offline
    ? ['No connection to Saathi', `Saathi could not ${what}. ${navigator.onLine ? 'Check the internet on this device. If other pages open, wait a minute.' : 'This device has no internet.'}`]
    : error.status >= 500
      ? [`Saathi could not ${what}`, 'Your internet works. The problem is in Saathi. Wait a minute, then try again.']
      : [`Saathi could not ${what}`, error.message];
  return (
    <section role="alert" className="banner my-3" data-tone="late" data-kind={error.offline ? 'connection' : 'server'}>
      <Icon name={error.offline ? 'offline' : 'alert'} size={23} />
      <div><p className="font-semibold">{title}</p><p>{words}{old && (old === true ? ' You are looking at the last version that loaded.' : ` You are still looking at ${old}.`)}</p></div>
      <button className="btn" disabled={busy} onClick={() => void retry()}>{busy ? 'Trying…' : 'Try again'}</button>
    </section>
  );
}

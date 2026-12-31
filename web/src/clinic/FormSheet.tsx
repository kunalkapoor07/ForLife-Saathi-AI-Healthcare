import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { keepUnsent, staffKey } from '../lib/unsent.ts';
import { Sheet } from '../ui/common.tsx';

/** A dialog that someone writes in. A stray tap beside it, or Escape, asks first once something was changed. Closing the tab does too. */
export function FormSheet({ dirty, onClose, ...sheet }: Omit<ComponentProps<typeof Sheet>, 'footer'> & { dirty: boolean }) {
  const [asking, setAsking] = useState(false);
  const stay = useRef<HTMLButtonElement>(null);
  const writing = useRef<Element | null>(null);
  const key = staffKey('form', useId());
  useEffect(() => { keepUnsent(key, dirty || null); return () => keepUnsent(key, null); }, [key, dirty]);
  useEffect(() => { if (asking) stay.current?.focus(); }, [asking]);
  const back = () => { setAsking(false); if (writing.current instanceof HTMLElement) writing.current.focus(); };
  const close = () => {
    if (asking) return back();
    if (!dirty) return onClose();
    writing.current = document.activeElement;
    setAsking(true);
  };
  return (
    <Sheet {...sheet} onClose={close} footer={asking && (
      <div role="group" aria-label="Not saved yet" className="flex flex-wrap items-center gap-3">
        <p role="alert" className="m-0 flex-1 basis-48 font-semibold">Not saved yet. Close without saving?</p>
        <button ref={stay} type="button" className="btn" onClick={back}>Keep editing</button>
        <button type="button" className="btn" onClick={onClose}>Discard</button>
      </div>
    )} />
  );
}

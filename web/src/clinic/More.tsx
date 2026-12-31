import { useEffect, useRef, type ReactNode } from 'react';

/** The quieter actions of a task. Escape, a press anywhere else or opening another one closes it. It stays open under a dialog that it opened, so the keyboard comes back to the same button. */
export function More({ about, children }: { about: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  // On the finished click, not on the press: closing moves the rows below, away from under the pointer.
  useEffect(() => {
    const away = (event: Event) => {
      const to = event.target as Element;
      if (box.current?.open && !box.current.contains(to) && !to.closest('dialog')) box.current.open = false;
    };
    document.addEventListener('click', away);
    document.addEventListener('keyup', away);
    return () => { document.removeEventListener('click', away); document.removeEventListener('keyup', away); };
  }, []);
  const close = () => { if (box.current) box.current.open = false; };
  return (
    <details ref={box} className="clinic-more" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !box.current?.open) return;
      close();
      box.current.querySelector('summary')?.focus();
    }}>
      <summary className="btn btn-plain" aria-label={`More for ${about}`}>More</summary>
      <div>{children}</div>
    </details>
  );
}

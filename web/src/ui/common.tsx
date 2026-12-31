import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ui, type UiLang } from '../../../shared/i18n.ts';
import { month, parts, weekday } from '../lib/dates.ts';
import type { ApiFailure } from '../lib/http.ts';
import { Link } from '../lib/router.tsx';
import { Icon, type IconName } from './icons.tsx';

/** Patient pages pass a size that grows with their text setting. */
export function PrototypeLabel({ lang = 'en', fontSize = 13 }: { lang?: UiLang; fontSize?: number | string }) {
  return (
    <aside aria-label="Prototype" lang={lang} className="border-b border-line bg-white px-4 py-1.5 text-center text-ink" style={{ fontSize, lineHeight: 1.5 }}>
      {ui(lang, 'label')}
    </aside>
  );
}

export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" style={{ flex: 'none' }}>
      <rect x="4" y="5" width="24" height="24" rx="4" fill="#fff" stroke="#1d3b82" strokeWidth="2" />
      <path d="M4 9a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v4H4z" fill="#1d3b82" />
      <rect x="10" y="2" width="3" height="6" rx="1.5" fill="#ffc53d" />
      <rect x="19" y="2" width="3" height="6" rx="1.5" fill="#ffc53d" />
      <path d="m10 21 4.5 4L22 17" fill="none" stroke="#14603a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-ink no-underline hover:underline">
      <Mark />
      <span className="text-lg leading-none font-semibold whitespace-nowrap">ForLife Saathi</span>
    </Link>
  );
}

export type LeafTone = 'plain' | 'late' | 'done';
export function Leaf({ date, tone = 'plain' }: { date: string | null; tone?: LeafTone }) {
  if (!date) {
    return (
      <span className="leaf" data-tone={tone}>
        <span className="leaf-month">Date</span>
        <span className="py-2.5 text-xs leading-tight text-soft">not set</span>
      </span>
    );
  }
  return (
    <span className="leaf" data-tone={tone}>
      <span className="leaf-month">{month(date).slice(0, 3)}</span>
      <span className="leaf-day">{parts(date).d}</span>
      <span className="leaf-week">{weekday(date).slice(0, 3)}</span>
    </span>
  );
}

const lastTap = { x: -1000, y: -1000 };
document.addEventListener('click', (e) => { lastTap.x = e.clientX; lastTap.y = e.clientY; }, true);

/** Native dialog: focus stays inside, Escape closes, focus returns to the button that opened it. */
export function Sheet({ title, onClose, children, wide, top, footer, answersAtOnce }: { title: string; answersAtOnce?: boolean; onClose: () => void; children: ReactNode; wide?: boolean; top?: ReactNode; footer?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  // Where one tap sends an answer, the second tap of a double tap could send one that nobody chose.
  const opened = useRef({ at: 0, x: 0, y: 0 });
  const isSecondTap = (e: { detail: number; clientX: number; clientY: number }) =>
    answersAtOnce && e.detail > 0 && performance.now() - opened.current.at < 500 && Math.hypot(e.clientX - opened.current.x, e.clientY - opened.current.y) < 24;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    opened.current = { at: performance.now(), ...lastTap };
    const opener = document.activeElement;
    d.showModal();
    heading.current?.focus();
    return () => {
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); close.current(); }}
      onClickCapture={(e) => { if (isSecondTap(e)) { e.preventDefault(); e.stopPropagation(); } }}
      onClick={(e) => { if (e.target === ref.current) close.current(); }}
      className={`m-auto open:flex max-h-[calc(100dvh/var(--scale)-16px)] w-[calc(100vw/var(--scale)-24px)] flex-col overflow-hidden rounded-3xl border-0 bg-white p-0 shadow-float ${wide ? 'max-w-[720px]' : 'max-w-[520px]'}`}
    >
      {top}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <h2 ref={heading} id={id} tabIndex={-1} className="mt-0 mb-3 text-[1.35rem] outline-none">{title}</h2>
        {children}
      </div>
      {footer && <div className="border-t-2 border-line bg-white px-5 py-3">{footer}</div>}
    </dialog>
  );
}

export function ErrorNote({ error, onRetry, title = 'This did not work' }: { error: ApiFailure; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="my-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-marigold-ink bg-marigold-wash px-4 py-3">
      <Icon name="alert" size={24} />
      <div className="min-w-[200px] flex-1">
        <p className="m-0 font-semibold">{error.offline ? 'No internet right now' : title}</p>
        <p className="m-0">{error.offline ? 'What you typed is still here.' : error.message}</p>
      </div>
      {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

/** A list with nothing in it. Says why, and offers the way on where there is one. */
export function Empty({ icon, title, children, action, level = 2 }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div className="empty">
      {icon && <Icon name={icon} size={28} />}
      <Heading className="text-lg">{title}</Heading>
      {children && <p>{children}</p>}
      {action && <div className="mt-2 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

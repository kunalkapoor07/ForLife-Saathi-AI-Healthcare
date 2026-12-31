import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** How this page was opened. Back brings a list as it was left; a link starts it fresh. */
let back = false;
let before: string | null = null;
let here = window.location.pathname;
export const cameBack = () => back;
/** The path of the page this one was opened from by a link in the app, or null. */
export const openedFrom = () => before;
window.addEventListener('popstate', () => { back = true; before = null; here = window.location.pathname; emit(); });

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname.replace(/\/+$/, '') || '/');
}

/** The query string, for pages that a link can open on one filter or item. */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search);
}

export function go(to: string, replace = false) {
  window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
  back = false;
  if (!replace) before = here;
  here = window.location.pathname;
  window.scrollTo(0, 0);
  emit();
}

/** In-page views (patient side). They live in history state so the phone's Back button works and the link stays the same. */
export function useView<T extends string>(fallback: T): [T, (v: T) => void] {
  const view = useSyncExternalStore(subscribe, () => (window.history.state?.view as T | undefined) ?? fallback);
  return [
    view,
    (v: T) => {
      window.history.pushState({ view: v }, '', window.location.href);
      window.scrollTo(0, 0);
      emit();
    },
  ];
}

export function Link({ to, onClick, ...rest }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a
      href={to}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || rest.target) return;
        e.preventDefault();
        go(to);
      }}
      {...rest}
    />
  );
}

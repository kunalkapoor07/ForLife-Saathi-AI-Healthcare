import type { ReactNode } from 'react';

const P = {
  overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
  calendar: <><rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7 3v5M17 3v5M3.5 10h17M8 14h2M14 14h2"/></>,
  bell: <><path d="M5 17h14l-2-4v-3a5 5 0 0 0-10 0v3zM10 20h4"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></>,
  search: <><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  chart: <path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" />,
  review: <><rect x="4.5" y="4.5" width="15" height="16" rx="2" /><path d="M9 3v3M15 3v3M8.5 13.5l2.5 2.5 4.5-5" /></>,
  offline: <><path d="M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-5-2.7M8.5 16a5 5 0 0 1 7 0M12 19.5h.1M4 4l16 16" /></>,
  shield: <><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6Z" /><path d="m9 12 2.2 2.2L15.2 10" /></>,
  phone: <path d="M5 4h4l1.8 4.6-2.3 1.6a12 12 0 0 0 5.3 5.3l1.6-2.3L20 15v4a1.5 1.5 0 0 1-1.6 1.5A15.5 15.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  speaker: <><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4Z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" />,
  check: <path d="m4.5 12.5 5 5L19.5 7" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /><path d="m4 4 16 16" /></>,
  help: <><path d="M8.5 9a3.6 3.6 0 1 1 5.2 3.2c-1.1.6-1.7 1.2-1.7 2.6" /><path d="M12 18.6v.2" /></>,
  bus: <><rect x="4" y="4.5" width="16" height="12.5" rx="2" /><path d="M4 11.5h16M12 4.5v7M7.5 17v2.5M16.5 17v2.5M7.5 14.2h.1M16.5 14.2h.1" /></>,
  rupee: <path d="M7 4.5h10M7 9h10M7 4.5h3.5a4.5 4.5 0 0 1 0 9H7l7.5 6.5" />,
  worry: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 16.2a4.3 4.3 0 0 1 7 0M9 9.8h.1M15 9.8h.1" /></>,
  fine: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14.2a4.3 4.3 0 0 0 7 0M9 9.8h.1M15 9.8h.1" /></>,
  later: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5.2l3.5 2" /></>,
  people: <><circle cx="8.5" cy="8" r="3" /><circle cx="16.5" cy="9" r="2.5" /><path d="M3 19.5a5.5 5.5 0 0 1 11 0M15 14.2a4.7 4.7 0 0 1 6 4.5" /></>,
  dots: <path d="M6 12h.1M12 12h.1M18 12h.1" strokeWidth={3.5} />,
  back: <path d="m14.5 5-7 7 7 7" />,
  next: <path d="m9.5 5 7 7-7 7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  print: <><path d="M7 9V4h10v5M7 17H4.5v-6.5A1.5 1.5 0 0 1 6 9h12a1.5 1.5 0 0 1 1.5 1.5V17H17" /><path d="M7 14h10v6H7z" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="1.5" /><path d="M15.5 8.5v-3A1.5 1.5 0 0 0 14 4H6a1.5 1.5 0 0 0-1.5 1.5V14A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  file: <><path d="M6 3.5h8L18.5 8v12.5H6Z" /><path d="M9 12h6M9 16h6" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c3.5 4 3.5 13 0 17M12 3.5c-3.5 4-3.5 13 0 17" /></>,
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.1M4.5 12h.1M4.5 17.5h.1" />,
  alert: <><path d="M12 4 3 19.5h18Z" /><path d="M12 10v4.5M12 17v.1" /></>,
  clinic: <><path d="M4.5 20V8L12 4l7.5 4v12Z" /><path d="M12 10v6M9 13h6" /></>,
  pin: <><path d="M12 21c4-4.5 6.5-7.8 6.5-11a6.5 6.5 0 0 0-13 0c0 3.2 2.5 6.5 6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof P;

/** Always decorative: every icon in Saathi sits beside words. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number | string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      {P[name]}
    </svg>
  );
}

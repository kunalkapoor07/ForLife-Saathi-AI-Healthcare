import { expect, it } from 'vitest';
import { visitOver } from '../shared/appointments.ts';

const visit = { day: '2026-12-27', slot: '10:00', minutes: 30 };
it('a visit is over when its booked time ends, not when it starts', () => {
  expect(visitOver(visit, '2026-12-27', '09:59')).toBe(false);
  expect(visitOver(visit, '2026-12-27', '10:29')).toBe(false);
  expect(visitOver(visit, '2026-12-27', '10:30')).toBe(true);
  expect(visitOver(visit, '2026-12-26', '23:59')).toBe(false);
  expect(visitOver(visit, '2026-12-28', '00:01')).toBe(true);
});

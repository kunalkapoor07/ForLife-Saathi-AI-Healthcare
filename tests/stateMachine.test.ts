import { describe, expect, it } from 'vitest';
import type { Role, TaskState } from '../shared/types.ts';
import { canMove, homeOptions, noteRequired, phoneOptions, staffOptions } from '../server/domain/stateMachine.ts';

const STATES: TaskState[] = ['suggested', 'approved', 'understood', 'arranged', 'needs_help', 'done_reported', 'done_elsewhere', 'report_received', 'reviewed', 'confirmed', 'declined', 'cancelled'];
const ROLES: Role[] = ['doctor', 'coordinator', 'patient', 'caregiver'];
const at = (state: TaskState, kind: 'test' | 'visit' | 'vaccine' = 'visit', previousState: TaskState | null = null) => ({ state, kind, previousState });

describe('state machine', () => {
  it('lets only clinic staff confirm', () => {
    for (const from of STATES) for (const kind of ['test', 'visit'] as const) {
      expect(canMove(at(from, kind), 'confirmed', 'patient')).toBe(false);
      expect(canMove(at(from, kind), 'confirmed', 'caregiver')).toBe(false);
    }
    expect(canMove(at('done_reported'), 'confirmed', 'coordinator')).toBe(true);
  });

  it('never confirms a test before the doctor has reviewed it', () => {
    expect(canMove(at('done_reported', 'test'), 'confirmed', 'doctor')).toBe(false);
    expect(canMove(at('report_received', 'test'), 'confirmed', 'doctor')).toBe(false);
    expect(canMove(at('report_received', 'test'), 'reviewed', 'coordinator')).toBe(false);
    expect(canMove(at('report_received', 'test'), 'reviewed', 'doctor')).toBe(true);
    expect(canMove(at('reviewed', 'test'), 'confirmed', 'coordinator')).toBe(true);
  });

  it('lets only the doctor confirm a test done elsewhere, with a note', () => {
    const task = at('done_elsewhere', 'test');
    expect(canMove(task, 'confirmed', 'coordinator')).toBe(false);
    expect(canMove(task, 'confirmed', 'doctor')).toBe(true);
    expect(noteRequired(task, 'confirmed', 'doctor')).toBe(true);
    expect(canMove(at('done_elsewhere', 'vaccine'), 'confirmed', 'coordinator')).toBe(true);
  });

  it('keeps approval with the doctor', () => {
    expect(canMove(at('suggested'), 'approved', 'doctor')).toBe(true);
    for (const role of ROLES.filter((r) => r !== 'doctor')) expect(canMove(at('suggested'), 'approved', role)).toBe(false);
  });

  it('has no way out of confirmed and cancelled', () => {
    for (const from of ['confirmed', 'cancelled'] as const) for (const to of STATES) for (const role of ROLES) {
      expect(canMove(at(from), to, role)).toBe(false);
    }
  });

  it('returns a help request to where the task was', () => {
    const task = at('needs_help', 'visit', 'understood');
    expect(canMove(task, 'understood', 'coordinator')).toBe(true);
    expect(canMove(task, 'approved', 'coordinator')).toBe(false);
  });

  it('gives a caregiver only the allowed moves, and none with view-only access', () => {
    const moves = homeOptions(at('approved'), { role: 'caregiver', canAct: true, canUndo: false });
    expect(moves).toEqual(['arranged', 'done_elsewhere', 'needs_help']);
    expect(homeOptions(at('approved'), { role: 'caregiver', canAct: false, canUndo: true })).toEqual([]);
  });

  it('offers only moves that the rules accept', () => {
    for (const state of STATES) for (const role of ['doctor', 'coordinator'] as const) {
      for (const { to } of staffOptions(at(state, 'test'), role)) expect(canMove(at(state, 'test'), to, role)).toBe(true);
    }
    expect(phoneOptions(at('approved'))).toContain('understood');
    expect(phoneOptions(at('confirmed'))).toEqual([]);
  });
});

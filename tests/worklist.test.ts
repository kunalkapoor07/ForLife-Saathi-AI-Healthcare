import { describe, expect, it } from 'vitest';
import { compareItems, judgeMessage, judgeTask, type TaskFacts } from '../server/domain/worklist.ts';

const TODAY = '2026-12-24';
const facts = (over: Partial<TaskFacts> = {}): TaskFacts => ({
  kind: 'visit', state: 'understood', dueOn: '2027-01-30', approvedAt: '2026-12-20T06:00:00Z', helpReason: null, livesWith: 'family', contacts: [], familyContact: null, ...over,
});
const contact = (outcome: 'reached' | 'no_answer' | 'unreachable', at = '2026-12-22T06:00:00Z') => ({ outcome, at });

describe('worklist rules', () => {
  it.each([
    ['help asked', facts({ state: 'needs_help', helpReason: 'transport' }), 2, 'help_requested'],
    ['report to review', facts({ state: 'report_received', kind: 'test' }), 2, 'report_to_review'],
    ['eight days late', facts({ dueOn: '2026-12-16' }), 2, 'overdue_long'],
    ['one day late', facts({ dueOn: '2026-12-23' }), 3, 'overdue'],
    ['one day late and alone', facts({ dueOn: '2026-12-23', livesWith: 'alone' }), 2, 'overdue_long'],
    ['said no', facts({ state: 'declined' }), 3, 'declined'],
    ['reported done', facts({ state: 'done_reported' }), 3, 'confirm_done'],
    ['due in three days', facts({ dueOn: '2026-12-27' }), 4, 'due_soon'],
    ['not marked clear', facts({ state: 'approved' }), 4, 'not_opened'],
    ['no date', facts({ dueOn: null }), 5, 'no_date'],
  ])('%s', (_name, task, priority, reason) => {
    expect(judgeTask(task, TODAY)).toMatchObject({ priority, reason });
  });

  it('leaves quiet tasks off the list', () => {
    expect(judgeTask(facts(), TODAY)).toBeNull();
    expect(judgeTask(facts({ dueOn: '2026-12-26', state: 'arranged' }), TODAY)).toBeNull();
    expect(judgeTask(facts({ state: 'confirmed' }), TODAY)).toBeNull();
  });

  it('clears "not marked clear" once someone has spoken to the patient', () => {
    expect(judgeTask(facts({ state: 'approved', contacts: [contact('reached')] }), TODAY)).toBeNull();
  });

  it('marks unreachable after two missed calls, and names family only with consent', () => {
    const late = facts({ dueOn: '2026-12-20', contacts: [contact('no_answer'), contact('no_answer')] });
    const alone = judgeTask(late, TODAY)!;
    expect(alone.reason).toBe('unreachable');
    expect(alone.reasonText).not.toMatch(/family|shares/);
    expect(judgeTask({ ...late, familyContact: { name: 'Meena', relation: 'Daughter' } }, TODAY)!.reasonText).toContain('Meena');
    expect(judgeTask(facts({ dueOn: '2026-12-20', contacts: [contact('no_answer')] }), TODAY)!.reason).toBe('overdue');
  });

  it('puts emergencies first', () => {
    expect(judgeMessage({ urgent: true, intent: 'red_flag' }).priority).toBe(1);
    expect(judgeMessage({ urgent: true, intent: 'self_harm' }).reasonText).toContain('14416');
    expect(judgeMessage({ urgent: false, intent: 'medicine_question' }).priority).toBe(2);
    const items = [{ priority: 3, dueOn: '2026-01-01', age: 60, key: 'a' }, { priority: 1, dueOn: null, age: 60, key: 'b' }, { priority: 3, dueOn: '2026-01-01', age: 80, key: 'c' }];
    expect(items.sort(compareItems).map((i) => i.key)).toEqual(['b', 'c', 'a']);
  });
});

import { describe, expect, it } from 'vitest';
import type { ClinicReport, ReportValue } from '../shared/types.ts';
import { resultRows } from '../web/src/lib/results.ts';
import { calendarFile } from '../web/src/lib/calendar.ts';
import { addMonths } from '../web/src/lib/dates.ts';
import { exampleList, readCsv, readPatientList } from '../web/src/lib/patientList.ts';

describe('a list of patients from a spreadsheet', () => {
  it('reads quotes, commas, line breaks, semicolons and the mark Excel puts first', () => {
    expect(readCsv('\uFEFFname,notes\r\n"Rao, Uma","says ""later""\nand rests"\r\n\r\nB,\r\n')).toEqual([
      { line: 1, cells: ['name', 'notes'] }, { line: 2, cells: ['Rao, Uma', 'says "later"\nand rests'] }, { line: 5, cells: ['B', ''] },
    ]);
    expect(readCsv('name;age\nUma;70')[1]!.cells).toEqual(['Uma', '70']);
  });
  it('takes its own example, with and without phone numbers', () => {
    for (const withPhone of [true, false]) {
      const { rows, error } = readPatientList(exampleList(withPhone), [], withPhone);
      expect(error).toBeNull();
      expect(rows.map((r) => [r.problem, r.already, r.language])).toEqual([[null, false, 'hi'], [null, false, 'kn']]);
    }
  });
  it('says what is wrong with a row and never guesses', () => {
    const { rows, ignored } = readPatientList('Name,Age,Language,Lives with,Phone,City\nA,17,hindi,alone,9000000001,X\nB,seventy,,,9000000001\n,70,,,9000000001\nC,70,Tamil,,9000000001\nD,70,,,9.0E+09\nE,70,English,Wife,90000 00002', [], true);
    expect(rows.map((r) => r.problem)).toEqual([
      expect.stringContaining('18 to 120'), expect.stringContaining('18 to 120'), 'No name', expect.stringContaining('Tamil'), expect.stringContaining('10 digits'), null,
    ]);
    expect(rows[5]).toMatchObject({ phone: '+919000000002', livesWith: 'spouse', language: 'en', line: 7 });
    expect(ignored).toEqual(['City']);
  });
  it('finds people who are already here, also twice in one file', () => {
    const known = [{ name: 'Uma  Rao', age: 70, phone: '+919000000001' }];
    const text = 'name,age,phone\numa rao,70,9000000009\nOther,60,9000000001\nNew,61,9000000003\nNEW,61,9000000004';
    expect(readPatientList(text, known, true).rows.map((r) => r.already)).toEqual([true, true, false, true]);
    // The demo has no phone numbers, so only name and age count there, and none is kept.
    const demo = readPatientList(text, known, false).rows;
    expect(demo.map((r) => r.already)).toEqual([true, false, false, true]);
    expect(demo.every((r) => r.phone === '')).toBe(true);
  });
  it('refuses a file without the needed columns, without rows, or with too many', () => {
    expect(readPatientList('', [], false).error).toContain('empty');
    expect(readPatientList('name,age\nA,70', [], true).error).toContain('phone');
    expect(readPatientList('name,age', [], false).error).toContain('no patients');
    expect(readPatientList(`name,age\n${'A,70\n'.repeat(101)}`, [], false).error).toContain('101');
  });
});

describe('results over time', () => {
  const value = (key: string, value: number, unit: string | null = '%') => ({ key, name: key, value, unit }) as ReportValue;
  const report = (id: string, createdAt: string, values: ReportValue[], status = 'released') => ({ id, createdAt, values, status }) as ClinicReport;
  it('puts tests that were repeated beside each other, oldest first', () => {
    const { days, rows } = resultRows([
      report('b', '2026-06-01T20:00:00Z', [value('hba1c', 7.1), value('tsh', 3, 'mIU/L')]),
      report('a', '2026-01-01T10:00:00Z', [value('hba1c', 8)]),
    ]);
    expect(days).toEqual([{ id: 'a', on: '2026-01-01' }, { id: 'b', on: '2026-06-02' }]);
    expect(rows.map((r) => [r.key, r.values.map((v) => v?.value)])).toEqual([['hba1c|%', [8, 7.1]]]);
  });
  it('leaves out drafts and never mixes units', () => {
    expect(resultRows([
      report('a', '2026-01-01T10:00:00Z', [value('glucose', 110, 'mg/dL'), value('hba1c', 8)]),
      report('b', '2026-02-01T10:00:00Z', [value('glucose', 6.1, 'mmol/L')]),
      report('c', '2026-03-01T10:00:00Z', [value('hba1c', 7)], 'draft'),
    ]).rows).toEqual([]);
  });
});

it('adds months to the end of a shorter month', () => {
  expect([addMonths('2026-08-31', 6), addMonths('2026-12-31', 3), addMonths('2027-02-28', 12)]).toEqual(['2027-02-28', '2027-03-31', '2028-02-28']);
});

it('writes a calendar entry that calendars can read', () => {
  const file = calendarFile({ id: 'visit-1', title: 'क्लिनिक विज़िट, सुबह', description: 'ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ; '.repeat(5), start: new Date('2027-01-03T11:00:00+05:30'), minutes: 20, alarms: ['-P1D', '-PT2H'] });
  expect(file).toContain('DTSTART:20270103T053000Z\r\nDTEND:20270103T055000Z\r\n');
  expect(file).toContain('UID:visit-1@saathi.demo');
  expect(file.replaceAll('\r\n ', '')).toContain('SUMMARY:क्लिनिक विज़िट\\, सुबह');
  expect(file.match(/BEGIN:VALARM/g)).toHaveLength(2);
  expect(file.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
});

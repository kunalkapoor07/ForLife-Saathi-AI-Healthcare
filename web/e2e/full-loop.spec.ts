import { expect, test } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import type { Metrics } from '../../shared/types.ts';
import { DEMO } from '../src/patient/demoWords.ts';
import { startDemo } from './helpers.ts';

/**
 * golden.spec.ts follows the task itself. This one follows what the clinic sees around it: the patient changes language
 * half way, the doctor (not the coordinator) confirms, and the Overview and Analytics must count every step.
 * Only roles, labels and the shared words are used, so that it survives a new layout.
 */
test('the whole loop, with a change of language, moves the Overview and Analytics', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const title = TEMPLATES.eye_check.title;
  const metrics = async () => {
    const res = await page.request.get('/api/clinic/metrics', { headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
    expect(res.ok()).toBeTruthy();
    return (await res.json()) as Metrics;
  };
  const stage = (m: Metrics, name: Metrics['funnel'][number]['stage']) => m.funnel.find((f) => f.stage === name)!.count;
  /** A figure at the top of the Overview, once it has loaded. */
  const figure = async (words: RegExp) => {
    const button = page.getByRole('group', { name: 'Today in numbers' }).getByRole('button', { name: words });
    await expect(button).toHaveText(/\d/);
    return Number(/\d+/.exec((await button.textContent())!)![0]);
  };
  const needHelp = /need help/;
  const asRole = (name: 'Doctor' | 'Coordinator') => page.getByRole('group', { name: 'Demo: who are you?' }).getByRole('button', { name, exact: true }).click();
  const row = page.getByTestId('work-row').filter({ hasText: patient.name });
  const find = () => page.getByLabel('Search follow-ups').fill(`${patient.name} ${title.en}`);

  await page.goto('/clinic');
  const helpBefore = await figure(needHelp);
  const before = await metrics();

  // The doctor writes a plan. The patient sees nothing of it until it is approved.
  await page.goto(`/clinic/patients/${patient.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Eye check within 1 week. Continue Metformin 500 mg twice daily.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await expect(page.getByTestId('suggestion')).toHaveCount(1);
  await expect(page.getByTestId('suggestion')).toContainText(title.en);
  const homeBefore = await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${patient.patientToken}` } });
  expect(JSON.stringify(await homeBefore.json())).not.toContain(title.en);
  await page.getByRole('button', { name: 'Approve 1 task' }).click();
  const link = await page.getByRole('link', { name: 'Open patient view' }).getAttribute('href');

  // The patient opens the plan in English, then changes to Kannada. The page and a reload both keep it.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: test.info().project.use.baseURL });
  const p = await phone.newPage();
  await p.goto(link!);
  await p.getByRole('button', { name: 'English' }).click();
  const heading = (lang: 'en' | 'kn') => p.getByRole('heading', { name: title[lang], exact: true });
  const openTask = async (lang: 'en' | 'kn') => {
    await expect(p.getByRole('button', { name: ui(lang, 'iNeedHelp') })).toBeVisible();
    if (!(await heading(lang).isVisible())) await p.getByRole('button', { name: new RegExp(title[lang]) }).first().click();
    await expect(heading(lang)).toBeVisible();
  };
  await openTask('en');
  await p.getByRole('button', { name: ui('en', 'changeLanguage') }).click();
  await p.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await openTask('kn');
  await expect(p.locator('html')).toHaveAttribute('lang', 'kn');
  await p.reload();
  await openTask('kn');
  const t = (k: Parameters<typeof ui>[1]) => ui('kn', k);

  // Help with travel is sent only after the patient says yes to it.
  await p.getByRole('button', { name: t('iNeedHelp') }).click();
  await p.getByRole('button', { name: t('help_transport') }).click();
  await p.getByRole('button', { name: t('confirmHelpYes') }).click();
  await expect(p.getByText(DEMO.kn.sentHelp)).toBeVisible();

  // The coordinator receives it: one more person needs help. Recording the travel settles that.
  await page.goto('/clinic');
  await asRole('Coordinator');
  await expect.poll(() => figure(needHelp)).toBe(helpBefore + 1);
  await find();
  await expect(row).toContainText('Needs help to travel.');
  await row.getByRole('button', { name: 'Arrange travel' }).click();
  await page.getByLabel('Travel is arranged').check();
  await page.getByLabel('How will they get there?').selectOption('family');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => figure(needHelp)).toBe(helpBefore);

  // The patient reads that travel is arranged, in Kannada, and says the check is done.
  await p.reload();
  await openTask('kn');
  await expect(p.getByText(t('state_arranged'), { exact: true }).first()).toBeVisible();
  await p.getByRole('button', { name: t('iHaveDone') }).click();
  await p.getByRole('button', { name: t('doneHere') }).click();
  await expect(p.getByText(t('sentDone'))).toBeVisible();

  // A patient saying "done" is not yet a confirmed task.
  const reported = await metrics();
  expect(stage(reported, 'done_reported')).toBe(stage(before, 'done_reported') + 1);
  expect(stage(reported, 'confirmed')).toBe(stage(before, 'confirmed'));

  // The doctor verifies it, and it leaves the list.
  await asRole('Doctor');
  await find();
  await expect(row).toContainText('The patient says this is done');
  await row.getByRole('button', { name: 'Confirm it was done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm done' }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No matching follow-ups' })).toBeVisible();
  await p.reload();
  await expect(p.getByText(t('state_confirmed'), { exact: true }).first()).toBeVisible();

  // Analytics counts every step once. The due-date numbers follow when that date has passed.
  const after = await metrics();
  expect(stage(after, 'approved')).toBe(stage(before, 'approved') + 1);
  expect(stage(after, 'confirmed')).toBe(stage(before, 'confirmed') + 1);
  expect(after.helpResolved.num).toBe(before.helpResolved.num + 1);
  expect(after.draft.approvedUnchanged).toBe(before.draft.approvedUnchanged + 1);
  expect(after.northStar.den).toBe(before.northStar.den);
  const moved = await page.request.post('/api/clinic/demo/advance', { data: { days: 8 }, headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
  expect(moved.ok()).toBeTruthy();
  const passed = await metrics();
  await page.goto('/clinic/numbers');
  await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
  const outcomes = page.getByRole('region', { name: 'Do we know what happened?' });
  await expect(outcomes).toContainText(`${passed.northStar.num} of ${passed.northStar.den}`);
  await expect(outcomes).toContainText(`Confirmed: ${passed.northStar.num}`);
  await phone.close();
});

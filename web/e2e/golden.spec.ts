import { expect, test } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { DEMO } from '../src/patient/demoWords.ts';
import { startDemo } from './helpers.ts';

/** Note, approve, patient understands, asks for help, coordinator arranges, patient reports done, clinic confirms. */
test('one task goes from the doctor’s note to confirmed', async ({ page, browser }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'hi')!;
  const title = TEMPLATES.foot_check.title;
  const t = (k: Parameters<typeof ui>[1]) => ui('hi', k);

  // Doctor: draft from a note and approve.
  await page.goto(`/clinic/patients/${patient.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Reviewed today. Continue Metformin 500 mg twice daily. Foot check within 1 week.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  const card = page.getByTestId('suggestion').filter({ hasText: title.en });
  await expect(card).toContainText('Foot check within 1 week');
  await expect(page.getByTestId('suggestion')).toHaveCount(1);
  await expect(page.getByText('Medicine or dose. Stays on your prescription only.')).toBeVisible();
  await page.getByRole('button', { name: 'Approve 1 task' }).click();
  const link = await page.getByRole('link', { name: 'Open patient view' }).getAttribute('href');
  expect(link).toMatch(/^\/p#t=/);

  // Patient, on a phone: language first, then understood, then help with travel.
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, baseURL: test.info().project.use.baseURL });
  const p = await phone.newPage();
  await p.goto(link!);
  await p.getByRole('button', { name: 'हिन्दी' }).click();
  const leaf = p.locator('.patient-plan-card');
  await leaf.waitFor();
  const pick = async () => {
    if (!(await leaf.textContent())?.includes(title.hi)) await p.getByRole('button', { name: new RegExp(title.hi) }).click();
    await expect(leaf).toContainText(title.hi);
  };
  await pick();
  await p.getByRole('button', { name: t('yesClear') }).click();
  await expect(p.getByText(t('understoodThanks'))).toBeVisible();
  await pick();
  await p.getByRole('button', { name: t('iNeedHelp') }).click();
  await p.getByRole('button', { name: t('help_transport') }).click();
  await p.getByRole('button', { name: t('confirmHelpYes') }).click();
  await expect(p.getByText(DEMO.hi.sentHelp)).toBeVisible();

  // Coordinator: the request is on the list with its reason, and gets arranged.
  await page.goto('/clinic');
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  // Long groups show three items at first. Staff who want one patient search for them.
  const findPatient = () => page.getByLabel('Search follow-ups').fill(patient.name);
  await findPatient();
  // One card per patient, with one line for each task.
  const row = page.getByTestId('work-row').filter({ hasText: patient.name }).locator('.clinic-work-item').filter({ hasText: title.en });
  await expect(row).toContainText('Needs help to travel.');
  await row.getByRole('button', { name: 'Arrange travel' }).click();
  await page.getByLabel('Travel is arranged').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(row.filter({ hasText: 'Needs help to travel.' })).toHaveCount(0);

  // Patient: sees it is arranged and says it is done.
  await p.reload();
  await leaf.waitFor();
  await pick();
  await expect(leaf).toContainText(t('state_arranged'));
  await p.getByRole('button', { name: t('iHaveDone') }).click();
  await p.getByRole('button', { name: t('doneHere') }).click();
  await expect(p.getByText(t('sentDone'))).toBeVisible();
  await expect(p.getByText(t('state_done_reported'))).not.toHaveCount(0);

  // Clinic: only now can it be confirmed, and only confirming finishes it.
  await page.reload();
  await findPatient();
  await expect(row).toContainText('The patient says this is done');
  await row.getByRole('button', { name: 'Confirm it was done' }).click();
  await page.getByRole('button', { name: 'Confirm done' }).click();
  await expect(row).toHaveCount(0);
  await p.reload();
  await expect(p.locator('li').filter({ hasText: title.hi }).filter({ hasText: t('state_confirmed') })).toBeVisible();
  await phone.close();
});

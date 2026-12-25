import { expect, test } from '@playwright/test';
import { TEMPLATES } from '../../shared/templates.ts';
import { patientDetail, startDemo } from './helpers.ts';

const ANSWERABLE = ['approved', 'understood', 'arranged'];

test('phone call mode records the patient’s answer without a smartphone', async ({ page, request }) => {
  const demo = await startDemo(page);
  for (const p of demo.demoPatients) {
    const task = (await patientDetail(request, demo, p.id)).tasks.find((t) => ANSWERABLE.includes(t.state));
    if (!task) continue;
    await page.goto(`/clinic/patients/${p.id}/call?task=${task.id}`);
    await expect(page.getByRole('heading', { name: 'Say this' })).toBeVisible();
    await page.getByRole('button', { name: 'Needs help' }).click();
    await page.getByRole('button', { name: 'Needs someone to come along' }).click();
    await expect(page.getByText('Saved: needs someone to come along.')).toBeVisible();
    const after = (await patientDetail(request, demo, p.id)).tasks.find((t) => t.id === task.id)!;
    expect(after.state).toBe('needs_help');
    expect(after.helpReason).toBe('alone');
    return;
  }
  throw new Error('the sandbox has no open task');
});

test('with AI off the doctor can still make a plan by hand', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic/switches');
  await page.getByRole('switch', { name: 'Plan drafter' }).click();
  await expect(page.getByRole('switch', { name: 'Plan drafter' })).toHaveAttribute('aria-checked', 'false');
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await expect(page.getByText('Plan drafting is switched off.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft tasks from this note' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add tasks by hand' }).click();
  await page.getByRole('combobox', { name: /^What/ }).selectOption('eye_check');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await expect(page.getByTestId('suggestion')).toContainText(TEMPLATES.eye_check.title.en);
  await page.getByRole('button', { name: 'Approve 1 task' }).click();
  await expect(page.getByRole('heading', { name: /plan is live/ })).toBeVisible();
  await page.goto('/clinic/switches');
  await page.getByRole('switch', { name: 'Plan drafter' }).click();
  await expect(page.getByRole('switch', { name: 'Plan drafter' })).toHaveAttribute('aria-checked', 'true');
});

test('unclear suggestions block approval until the doctor decides', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Eye check within 1 month. Consider ECG if any discomfort.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await expect(page.getByTestId('suggestion').first()).toBeVisible();
  const ecg = page.getByTestId('suggestion').filter({ hasText: TEMPLATES.ecg_test.title.en });
  if (await ecg.count()) {
    await expect(page.getByRole('button', { name: /^Approve/ })).toBeDisabled();
    await ecg.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: 'Approve 1 task, remove 1' })).toBeEnabled();
  } else {
    await expect(page.getByText(/Only if something happens/)).toBeVisible();
  }
});

test('a report is hidden until the doctor releases it', async ({ page }) => {
  const demo = await startDemo(page);
  const p = demo.demoPatients.find((x) => x.language === 'en') ?? demo.demoPatients[0]!;
  await page.goto('/clinic/switches');
  const sw = page.getByRole('switch', { name: 'Report explainer' });
  if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.goto(`/clinic/patients/${p.id}/report`);
  await page.getByText('Use a sample report',{exact:true}).click();
  await page.getByRole('button', { name: 'Kidney function' }).click();
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByRole('row', { name: /Urea/ })).toContainText('Above range');
  const count = async () => {
    const res = await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${p.patientToken}` } });
    return ((await res.json()) as { reports: unknown[] }).reports.length;
  };
  const before = await count();
  const release = page.getByRole('button', { name: 'Release to patient' });
  await expect(release).toBeDisabled();
  await page.getByLabel('I have checked the values and the words against the report.').check();
  await release.click();
  await expect(page.getByText('Released. The patient can read it now.')).toBeVisible();
  expect(await count()).toBe(before + 1);
});

test('moving the demo clock makes tasks late and fills the numbers', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic');
  await page.getByText('Demo controls', {exact:true}).click();
  await page.getByRole('button', { name: '+7 days' }).click();
  await expect(page.getByText(/Demo clock is now/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Late \(/ })).toBeVisible();
  await page.getByRole('link', { name: 'Analytics', exact:true }).click();
  await expect(page.getByText('Known outcome', { exact: true })).toBeVisible();
});

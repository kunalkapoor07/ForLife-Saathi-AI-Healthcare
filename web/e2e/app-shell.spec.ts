import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, expectNoOverflow, startDemo } from './helpers.ts';

test('the overview shows a new request without a reload, but never under an open form', async ({ page }) => {
  await page.clock.install();
  const demo = await startDemo(page);
  const [first, second] = demo.demoPatients;
  const ask = async (token: string) => expect((await page.request.post('/api/p/operations/callback', { headers: { Authorization: `Bearer ${token}` }, data: {} })).ok()).toBeTruthy();
  await page.goto('/clinic');
  const callbacks = page.getByRole('group', { name: 'Today in numbers' }).getByRole('button', { name: 'callback' });
  await expect(callbacks).toHaveText('0 callbacks');

  await ask(first!.patientToken);
  await page.clock.runFor(31_000);
  await expect(callbacks).toHaveText('1 callback');

  const card = page.getByTestId('work-row').filter({ has: page.locator('button', { hasText: 'WhatsApp' }) }).first();
  await card.getByText('More', { exact: true }).first().click();
  await card.getByRole('button', { name: 'WhatsApp' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await ask(second!.patientToken);
  let asked = 0;
  page.on('request', (request) => { if (request.url().endsWith('/api/clinic/worklist')) asked++; });
  await page.clock.runFor(31_000);
  expect(asked).toBe(0);
  await page.keyboard.press('Escape');
  await page.clock.runFor(31_000);
  await expect(callbacks).toHaveText('2 callbacks');
});

test('phones keep the demo controls in the menu, and desktops keep the menu in view', async ({ page }) => {
  await startDemo(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/clinic');
  const heading = page.getByRole('heading', { name: 'Overview' });
  await expect(heading).toBeVisible();
  expect((await heading.boundingBox())!.y).toBeLessThan(320);
  await expect(page.getByRole('button', { name: '+1 day' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: '+1 day' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Coordinator', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name: 'Overview' })).toBeInViewport();
});

test('the app can be added to a phone’s home screen', async ({ page }) => {
  await page.goto('/login');
  const manifest = await (await page.request.get((await page.locator('link[rel=manifest]').getAttribute('href'))!)).json();
  expect(manifest).toMatchObject({ short_name: 'ForLife Saathi', display: 'standalone' });
  for (const src of [...manifest.icons.map((icon: { src: string }) => icon.src), '/apple-touch-icon.png']) {
    const icon = await page.request.get(src);
    expect(icon.headers()['content-type']).toBe('image/png');
  }
  await page.goto(manifest.start_url);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // Someone who chose to stay signed in does not see the sign-in form again.
  await page.evaluate(() => localStorage.setItem('saathi.patient.login', 'kept-on-this-phone'));
  const opened = page.waitForURL(/\/p$/);
  await page.goto(manifest.start_url);
  await opened;
});

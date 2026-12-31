import { expect, test } from '@playwright/test';
import { rememberLang, startDemo } from './helpers.ts';

test('a double tap on "I have done this" sends nothing', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  const sent: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/transition')) sent.push(r.url()); });
  for (const size of [{ width: 360, height: 740 }, { width: 390, height: 844 }, { width: 412, height: 915 }]) {
    await page.setViewportSize(size);
    await page.goto('/about');
    await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
    await page.getByRole('button', { name: 'I have done this' }).first().dblclick({ delay: 60 });
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(sent).toEqual([]);
  }
});

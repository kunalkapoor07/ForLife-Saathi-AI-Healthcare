import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations, expectNoOverflow, startDemo } from './helpers.ts';

const labLine = 'HbA1c 7.2 % Reference range 4.0 - 5.6';
const UNREADABLE = labLine.replace('HbA1c', 'H8Aic');

/** The reader may take the 1 for an l. The text stays as it was read; the value must still come out as HbA1c. */
const SCANNED = /HbA[1lI]{1,2}c\s+7\.2/;

async function reportImage(page: Page) {
  const base64 = await page.evaluate((line) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1050;
    canvas.height = 180;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    context.font = '42px Arial';
    context.fillText(line, 42, 100);
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!;
  }, labLine);
  return Buffer.from(base64, 'base64');
}

function pdfFixture(jpeg?: Buffer) {
  const content = jpeg ? 'q 525 0 0 90 24 24 cm /Im Do Q' : `BT /F1 14 Tf 28 96 Td (${labLine}) Tj ET`;
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Count 1 /Kids [3 0 R] >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 576 144] /Resources << ${jpeg ? '/XObject << /Im 4 0 R >>' : '/Font << /F1 4 0 R >>'} >> /Contents 5 0 R >>`),
    jpeg ? Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width 1050 /Height 180 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      Buffer.from('\nendstream'),
    ]) : Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
  ];
  const parts = [Buffer.from('%PDF-1.4\n')];
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.concat(parts).length);
    parts.push(Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n'));
  }
  const xref = Buffer.concat(parts).length;
  parts.push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(parts);
}

test('clinic imports an image and two PDF variants locally before doctor release', async ({ page }) => {
  test.setTimeout(100_000);
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((item) => item.language === 'en')!;
  const doctor = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const auth = { Authorization: `Bearer ${patient.patientToken}` };
  const feature = await page.request.patch('/api/clinic/features', { headers: doctor, data: { report_explainer: true } });
  expect(feature.ok()).toBeTruthy();
  const reportCount = async () => {
    const home = await page.request.get('/api/p/home', { headers: auth });
    expect(home.ok()).toBeTruthy();
    return (await home.json()).reports.length;
  };

  await page.setViewportSize({ width: 360, height: 800 });
  const document = await page.goto(`/clinic/patients/${patient.id}/report`);
  expect(document?.headers()['content-security-policy']).not.toContain('wasm-unsafe-eval');
  await expect(page.getByRole('heading', { name: 'Import a report file' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);

  const before = await reportCount();
  const network = new Set<string>();
  const posted: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    network.add(url.origin);
    if (request.method() !== 'GET') posted.push(url.pathname);
  });
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  const file = page.getByLabel('Choose a report file');
  const text = page.getByRole('textbox', { name: 'Text of the report' });
  const read = page.getByRole('button', { name: 'Read file on this device' });
  const importStatus = page.getByRole('status').filter({ hasText: /Text (copied|recognized)/ });

  await file.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('This file is not a PDF, JPEG, or PNG.');
  await expect(text).toBeEmpty();
  await file.setInputFiles({ name: 'text.pdf', mimeType: 'application/pdf', buffer: pdfFixture() });
  await read.click();
  await expect(importStatus).toContainText('Text copied from the PDF');
  await expect(text).toHaveValue(labLine);

  const jpeg = await reportImage(page);
  await file.setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  const ocrWorker = page.waitForResponse((response) => /\/assets\/worker\.min-[\w-]+\.js$/u.test(response.url()));
  await read.click();
  expect((await ocrWorker).headers()['content-security-policy']).toContain('wasm-unsafe-eval');
  await expect(importStatus).toContainText('Text recognized', { timeout: 30_000 });
  await expect(text).toHaveValue(SCANNED);

  await file.setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdfFixture(jpeg) });
  await read.click();
  await expect(importStatus).toContainText('Text recognized', { timeout: 30_000 });
  await expect(text).toHaveValue(SCANNED);
  expect([...network]).toEqual([new URL(page.url()).origin]);
  expect(posted).toEqual([]);
  expect(errors).toEqual([]);
  expect(await reportCount()).toBe(before);

  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByRole('list', { name: 'Values read from the report' }).getByRole('listitem').filter({ hasText: 'HbA1c' })).toContainText('7.2');
  // The patient's own language is open. The other two are drafted, so they stay folded.
  await expect(page.getByLabel(/patient’s language/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'ಕನ್ನಡ', exact: true })).toBeHidden();
  expect(await reportCount()).toBe(before);
  const release = page.getByRole('button', { name: 'Release to patient' });
  await expect(release).toBeDisabled();
  await page.getByLabel('I have checked the values and the words against the report.').check();
  await release.click();
  await expect(page.getByText('Released. The patient can read it now.')).toBeVisible();
  expect(await reportCount()).toBe(before + 1);
});

test('staff correct a misread report in the same draft, then discard it', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((item) => item.language === 'en')!;
  const doctor = { Authorization: `Bearer ${demo.sessions.doctor}` };
  expect((await page.request.patch('/api/clinic/features', { headers: doctor, data: { report_explainer: true } })).ok()).toBeTruthy();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/clinic/patients/${patient.id}/report`);
  const text = page.getByRole('textbox', { name: 'Text of the report' });
  await text.fill(labLine.replace('A1c', 'Alc'));
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByRole('list', { name: 'Values read from the report' }).getByRole('listitem').filter({ hasText: 'HbA1c' })).toContainText('7.2');
  await expect(page.getByText('At least one value looks unusual.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit report text' }).click();
  await text.fill(UNREADABLE);
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByText('No values could be read.')).toBeVisible();

  await page.getByRole('button', { name: 'Edit report text' }).click();
  await expect(text).toHaveValue(UNREADABLE);
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await text.fill(labLine);
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByRole('list', { name: 'Values read from the report' }).getByRole('listitem').filter({ hasText: 'HbA1c' })).toContainText('7.2');

  await page.getByRole('button', { name: 'Discard draft' }).click();
  await expect(page.getByText('You cannot undo it.')).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Yes, discard it' }).click();
  await expect(page.getByText('Draft discarded.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open draft' })).toHaveCount(0);
});

test('a scan warning is still there when the doctor opens the draft later', async ({ page }) => {
  test.setTimeout(100_000);
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((item) => item.language === 'en')!;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/clinic/patients/${patient.id}/report`);
  await page.getByLabel('Choose a report file').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await reportImage(page) });
  await page.getByRole('button', { name: 'Read file on this device' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Text recognized' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Write the explanation by hand' }).click();
  const warning = page.getByText(/with the original report\./);
  await expect(warning).toBeVisible();
  await page.goto(`/clinic/patients/${patient.id}`);
  await page.getByRole('link', { name: 'Open draft' }).first().click();
  await expect(warning).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
});

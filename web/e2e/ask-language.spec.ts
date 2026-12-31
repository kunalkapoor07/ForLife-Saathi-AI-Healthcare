import { expect, test, type Page, type Route } from '@playwright/test';
import { LANG_NAME, ui, type UiKey } from '../../shared/i18n.ts';
import type { Lang } from '../../shared/types.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const en = (key: UiKey) => ui('en', key);
const langOf = (route: Route) => new URL(route.request().url()).searchParams.get('lang');

async function openPortal(page: Page, lang: Lang) {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'hi')!;
  await page.goto('/');
  // Set once, not on every load: these tests change it and then reload.
  await page.evaluate(([token, l]) => localStorage.setItem(`saathi.lang.${token!.slice(0, 10)}`, l!), [patient.patientToken, lang] as const);
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await expect(page.locator('#next-task')).toBeVisible();
  return { patient, headers: { Authorization: `Bearer ${patient.patientToken}` } };
}
async function choose(page: Page, lang: Lang) {
  await page.locator('.patient-language').click();
  await page.getByRole('button', { name: LANG_NAME[lang], exact: true }).click();
}

/** From now on, keep every script seen on the page. The two places that name a language in its own script do not count. */
const watchScripts = (page: Page) => page.evaluate(() => {
  const seen = { hi: new Set<string>(), kn: new Set<string>(), mixed: new Set<string>() };
  const look = () => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const now = { hi: '', kn: '' };
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent ?? '';
      const el = walk.currentNode.parentElement!;
      if (el.closest('script, style') || text === 'ಕನ್ನಡ' || text === 'हिन्दी') continue;
      if (/[\u0904-\u0939]/.test(text)) { now.hi = text; seen.hi.add(text); }
      if (/[\u0c80-\u0cff]/.test(text)) { now.kn = text; seen.kn.add(text); }
    }
    if (now.hi && now.kn) seen.mixed.add(`${now.hi} | ${now.kn}`);
  };
  Object.assign(window, { scripts: seen });
  look();
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
});
const scripts = (page: Page) => page.evaluate(() => {
  const seen = (window as unknown as { scripts: Record<'hi' | 'kn' | 'mixed', Set<string>> }).scripts;
  return { hi: [...seen.hi], kn: [...seen.kn], mixed: [...seen.mixed] };
});

test('a slow answer never leaves Hindi and Kannada on one page, and the page changes as a whole', async ({ page }) => {
  await openPortal(page, 'hi');
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/p/home*', async (route) => {
    if (langOf(route) === 'kn') await hold;
    await route.continue();
  });
  await page.locator('.patient-language').click();
  await page.getByRole('button', { name: LANG_NAME.kn, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'kn');
  await expect(page.getByText(ui('kn', 'loading')).first()).toBeAttached();
  await expect(page.locator('a[href="tel:112"]')).toHaveText(ui('kn', 'emergencyBar'));
  await watchScripts(page);
  await expectNoAxeViolations(page, true);
  release();
  await expect(page.getByRole('button', { name: ui('kn', 'iHaveDone') })).toBeVisible();
  const seen = await scripts(page);
  expect(seen.hi).toEqual([]);
  expect(seen.mixed).toEqual([]);
  expect(seen.kn.length).toBeGreaterThan(5);
});

test('answers that arrive in the wrong order end in the language chosen last', async ({ page }) => {
  const { headers } = await openPortal(page, 'en');
  let release!: () => void, late!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const lateDone = new Promise<void>((resolve) => { late = resolve; });
  await page.route('**/api/p/home*', async (route) => {
    if (langOf(route) !== 'hi') return route.continue();
    const response = await route.fetch();
    await hold;
    await route.fulfill({ response });
    late();
  });
  // The first choice is also saved late. It must not win over the second.
  await page.route('**/api/p/prefs', async (route) => {
    if (route.request().postDataJSON().language === 'hi') await hold;
    await route.continue();
  });
  await choose(page, 'hi');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  // While the page waits, the one language that is already here can be chosen again at once.
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/p/prefs') && r.request().postDataJSON().language === 'kn');
  await page.getByRole('button', { name: LANG_NAME.en }).click();
  await expect(page.getByRole('button', { name: ui('en', 'iHaveDone') })).toBeVisible();
  await choose(page, 'kn');
  await expect(page.getByRole('button', { name: ui('kn', 'iHaveDone') })).toBeVisible();
  await watchScripts(page);
  release();
  await lateDone;
  await saved;
  await expect(page.getByRole('button', { name: ui('kn', 'iHaveDone') })).toBeVisible();
  expect((await scripts(page)).hi).toEqual([]);
  expect((await (await page.request.get('/api/p/home', { headers })).json()).lang).toBe('kn');
});

test('a failed change of language stays in one language and can be repeated or taken back', async ({ page }) => {
  await openPortal(page, 'hi');
  await page.locator('.patient-language').click();
  await page.route('**/api/p/home*', (route) => route.abort());
  await page.getByRole('button', { name: LANG_NAME.kn, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(ui('kn', 'offlineSub'));
  await watchScripts(page);
  expect((await scripts(page)).hi).toEqual([]);
  await expectNoAxeViolations(page, true);
  await page.getByRole('button', { name: LANG_NAME.hi }).click();
  await expect(page.getByRole('button', { name: ui('hi', 'iHaveDone') })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await choose(page, 'kn');
  await expect(page.getByRole('alert')).toContainText(ui('kn', 'offlineSub'));
  await page.unroute('**/api/p/home*');
  await page.getByRole('button', { name: ui('kn', 'retry') }).click();
  await expect(page.getByRole('button', { name: ui('kn', 'iHaveDone') })).toBeVisible();
});

test('language and text size are still there after a reload, also without a connection to save them', async ({ page }) => {
  await openPortal(page, 'hi');
  await page.route('**/api/p/prefs', (route) => route.abort());
  await choose(page, 'kn');
  await page.getByRole('button', { name: ui('kn', 'textSizeLargest') }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: ui('kn', 'iHaveDone') })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-size', 'xlarge');
});

/** A microphone that does what the test says. */
async function openAsk(page: Page, lang: Lang = 'en') {
  await page.addInitScript(() => {
    const mic = { said: '', error: '', stops: 0, aborts: 0 };
    class Fake {
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() { if (mic.error) setTimeout(() => { this.onerror?.({ error: mic.error }); this.onend?.(); }, 20); }
      stop() { mic.stops++; setTimeout(() => { if (mic.said) this.onresult?.({ results: [[{ transcript: mic.said }]] }); this.onend?.(); }, 200); }
      abort() { mic.aborts++; }
    }
    const spoken = { langs: [] as string[], cancels: 0 };
    class Utterance { voice: unknown; lang = ''; rate = 1; onend: unknown; onerror: unknown; text: string; constructor(text: string) { this.text = text; } }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake, mic, spoken, SpeechSynthesisUtterance: Utterance });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'en-IN', localService: true }, { lang: 'kn-IN', localService: true }],
      speak: (u: { lang: string }) => { spoken.langs.push(u.lang); }, cancel: () => { spoken.cancels++; }, addEventListener() {}, removeEventListener() {},
    } });
  });
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const headers = { Authorization: `Bearer ${patient.patientToken}` };
  await page.request.post('/api/p/consent', { headers, data: { purpose: 'voice', granted: true } });
  await rememberLang(page, patient.patientToken, lang);
  await page.goto(`/p#t=${patient.patientToken}`);
  await page.getByRole('button', { name: ui(lang, 'askSaathi') }).click();
}
const setMic = (page: Page, change: { said?: string; error?: string }) => page.evaluate((c) => Object.assign((window as unknown as { mic: object }).mic, c), change);
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { spoken: { langs: string[]; cancels: number } }).spoken);

test('what was heard can be corrected or thrown away before anything is sent', async ({ page }) => {
  await openAsk(page);
  let asked: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/p/ask')) asked.push(r.postDataJSON().text); });
  await setMic(page, { said: 'when is my text' });
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await expect(page.getByText(en('askListening'))).toBeVisible();
  await page.getByRole('button', { name: en('askStopMic'), exact: true }).click();
  await expect(page.getByText(en('askWorking'))).toBeVisible();
  await expect(page.getByRole('region', { name: en('askHeard') })).toBeFocused();
  await expectNoAxeViolations(page, true);
  await page.getByRole('button', { name: en('cancel') }).click();
  await expect(page.locator('#ask-text')).toHaveValue('');
  expect(asked).toEqual([]);

  await page.getByRole('button', { name: en('askTapMic') }).click();
  await page.getByRole('button', { name: en('askStopMic'), exact: true }).click();
  await page.getByRole('button', { name: 'Edit what I said' }).click();
  await page.locator('#ask-text').fill('When is my test?');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  await expect(page.getByText('“When is my test?”')).toBeVisible();
  expect(asked).toEqual(['When is my test?']);

  // Cancel while it listens: nothing is heard and nothing is sent.
  asked = [];
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await page.getByRole('button', { name: en('cancel') }).click();
  await expect(page.getByRole('button', { name: en('askTapMic') })).toBeFocused();
  await expect(page.getByRole('region', { name: en('askHeard') })).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('a blocked microphone is explained and typing still works', async ({ page }) => {
  await openAsk(page);
  await setMic(page, { error: 'not-allowed' });
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await expect(page.getByText(en('askMicBlocked'))).toBeVisible();
  await expect(page.getByText(en('askMicAllow'))).toBeVisible();
  await page.locator('#ask-text').fill('What do I have to do?');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  await expect(page.getByText(en('askOwn'), { exact: true })).toBeVisible();
});

test('waiting can be stopped, and an emergency still gets through', async ({ page }) => {
  await openAsk(page);
  let release!: () => void;
  let hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/p/ask', async (route) => { const response = await route.fetch(); await hold; await route.fulfill({ response }); });
  const send = async (text: string) => {
    await page.locator('#ask-text').fill(text);
    await page.getByRole('button', { name: en('askSend'), exact: true }).click();
    await expect(page.getByText(en('askThinking'))).toBeVisible();
    await page.getByRole('button', { name: en('askStopMic'), exact: true }).click();
    await expect(page.getByText(en('askStopped'))).toBeVisible();
    await expect(page.locator('#ask-text')).toHaveValue(text);
  };
  await send('When is my test?');
  const answered = page.waitForResponse('**/api/p/ask');
  release();
  await answered;
  await expect(page.getByText('“When is my test?”')).toHaveCount(0);

  hold = new Promise<void>((resolve) => { release = resolve; });
  await send('I have severe chest pain and cannot breathe');
  release();
  await expect(page.getByRole('alertdialog').locator('a[href="tel:112"]')).toBeVisible();
});

test('reading aloud follows the language, can be stopped, and ends with a change of language or page', async ({ page }) => {
  await openAsk(page, 'kn');
  const listen = page.getByRole('button', { name: ui('kn', 'listen'), exact: true });
  await page.getByRole('button', { name: ui('kn', 'q_task_list') }).click();
  await listen.click();
  const stop = page.getByRole('button', { name: ui('kn', 'stopListening'), exact: true });
  await expect(stop).toBeVisible();
  expect(new Set((await spoken(page)).langs)).toEqual(new Set(['kn-IN']));
  let before = (await spoken(page)).cancels;
  await stop.click();
  await expect(stop).toHaveCount(0);
  expect((await spoken(page)).cancels).toBeGreaterThan(before);

  await listen.click();
  await expect(stop).toBeVisible();
  before = (await spoken(page)).cancels;
  await choose(page, 'hi');
  await expect(page.locator('#ask-text')).toBeVisible();
  expect((await spoken(page)).cancels).toBeGreaterThan(before);
  // The Kannada answer waits in the history. The page itself is in Hindi, and with no Hindi voice the words are shown large.
  await expect(page.locator('.ask-turn')).toHaveCount(0);
  await page.getByRole('button', { name: ui('hi', 'q_task_list') }).click();
  await page.locator('.ask-turn').getByRole('button', { name: ui('hi', 'listen'), exact: true }).click();
  await expect(page.getByRole('dialog').getByText(ui('hi', 'noVoice'))).toBeVisible();
});

test('Ask Saathi fits every width, size and language', async ({ page }) => {
  await openAsk(page);
  for (const lang of ['en', 'hi', 'kn'] as const) {
    if (lang !== 'en') await choose(page, lang);
    await page.getByRole('button', { name: ui(lang, 'q_task_list') }).click();
    for (const size of ['normal', 'large', 'xlarge']) {
      await page.evaluate((s) => { document.documentElement.dataset.size = s; }, size);
      for (const width of [320, 390, 1366, 1920]) {
        await page.setViewportSize({ width, height: 844 });
        await expectNoOverflow(page);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-${lang}-${size}-${width}.png`, fullPage: true });
      }
    }
    await expectNoAxeViolations(page, true);
  }
});

test('on a phone with the largest text, a long second answer shows its beginning', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsk(page);
  await page.evaluate(() => { document.documentElement.dataset.size = 'xlarge'; });
  for (const question of ['What do I have to do?', 'What is HbA1c?', 'My knee hurts when I climb the stairs']) {
    await page.locator('#ask-text').fill(question);
    await page.getByRole('button', { name: en('askSend'), exact: true }).click();
    // The same words stand there while it waits. The answer takes the focus.
    const asked = page.locator('.ask-turn:focus .ask-question').filter({ hasText: question });
    await expect(asked).toBeVisible();
    await expect(asked).toBeInViewport({ ratio: 1 });
    const bar = (await page.locator('.patient-emergency').boundingBox())!;
    await expect.poll(async () => (await asked.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  }
});

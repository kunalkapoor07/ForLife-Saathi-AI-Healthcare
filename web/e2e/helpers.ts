import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { DemoStart, Lang, PatientDetail } from '../../shared/types.ts';

const demos = new Map<string, DemoStart>();

/** One sandbox per test file: the server allows only ten an hour from one address. */
export async function startDemo(page: Page): Promise<DemoStart> {
  const file = test.info().file;
  let demo = demos.get(file);
  if (!demo) {
    const res = await page.request.post('/api/demo/start', { data: {} });
    expect(res.ok(), await res.text()).toBeTruthy();
    demo = (await res.json()) as DemoStart;
    demos.set(file, demo);
    // Off or on by default, these tests cover patient questions.
    await page.request.patch('/api/clinic/features', { data: { patient_qa: true }, headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
    // Patients read other words while the clinic is closed. Without opening hours, the tests pass at any time of day.
    await page.request.put('/api/clinic/operations/schedule', { data: { hours: null, closedDays: [] }, headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
  }
  await page.addInitScript((d) => {
    if (!localStorage.getItem('saathi.demo')) localStorage.setItem('saathi.demo', JSON.stringify({ ...d, role: 'doctor' }));
  }, demo);
  return demo;
}

export function rememberLang(page: Page, token: string, lang: Lang) {
  return page.addInitScript(([t, l]) => localStorage.setItem(`saathi.lang.${t!.slice(0, 10)}`, l!), [token, lang] as const);
}

export async function patientDetail(request: APIRequestContext, demo: DemoStart, id: string): Promise<PatientDetail> {
  const res = await request.get(`/api/clinic/patients/${id}`, { headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
  return (await res.json()) as PatientDetail;
}

/** WCAG 2.2 A and AA, plus the stricter 7:1 contrast rule on patient screens. */
export async function expectNoAxeViolations(page: Page, strictContrast = false) {
  // Sticky bars hide whatever is half scrolled under them, and a scroll clears it. Let them flow with the page while
  // axe measures, so the size check judges the layout and not the scroll position.
  const stick = (value: string) => page.evaluate((v) => document.querySelectorAll<HTMLElement>('.sticky').forEach((el) => { el.style.position = v; }), value);
  await stick('static');
  // A button that is still fading from grey to its colour would be measured half way.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)));
  const axe = new AxeBuilder({ page }).options({
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    rules: { 'color-contrast-enhanced': { enabled: strictContrast }, 'target-size': { enabled: true } },
  });
  const { violations } = await axe.analyze();
  await stick('');
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')} ${v.nodes[0]?.any[0]?.message ?? ''}`)).toEqual([]);
}

/** Nothing may stick out past the right edge of the screen. */
export async function expectNoOverflow(page: Page) {
  const wide = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const out = document.documentElement.scrollWidth > w ? [`page is ${document.documentElement.scrollWidth}px on a ${w}px screen`] : [];
    for (const el of document.querySelectorAll('main *, header *, nav *, footer *, dialog *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.right > w + 1 && !el.closest('.overflow-x-auto')) out.push(`${el.tagName} "${(el.textContent ?? '').slice(0, 30)}"`);
    }
    return out.slice(0, 5);
  });
  expect(wide).toEqual([]);
}

export async function createDoctor(request:APIRequestContext,admin:string,clinicId:string){
 const username='doctor'+randomUUID().slice(0,8),password='SaathiDoctor1!';
 const staff=await request.post('/api/workspace/clinics/'+clinicId+'/staff',{headers:{Authorization:'Bearer '+admin},data:{name:'Fictional doctor',role:'doctor'}});
 expect(staff.status()).toBe(201);
 const added=await request.post('/api/accounts/register-invite',{data:{invite:(await staff.json()).code,audience:'clinic',
  identity:{username,password,name:'Fictional doctor',phone:'+910000000006',email:'',contactPermission:true}}});
 expect(added.status()).toBe(201);
 return {username,password,headers:{Authorization:'Bearer '+(await added.json()).token}};
}

export async function approveRequest(request:APIRequestContext,headers:{Authorization:string},patientId:string){
 const listing=await request.get('/api/clinic/access/requests',{headers});
 expect(listing.ok()).toBeTruthy();
 const pending=(await listing.json()).requests[0];
 const approval=await request.post('/api/clinic/access/requests/'+pending.id+'/review',{headers,data:{decision:'approve',patientId}});
 expect(approval.ok()).toBeTruthy();
}

/** The contact details that sign-up asks for, in English. All made up. */
export async function fillSignupDetails(page: Page, clinicName?: string) {
  await page.getByLabel('Full name').fill('Fictional person');
  await page.getByLabel('Mobile number', { exact: true }).fill('+910000000008');
  if (clinicName) await page.getByLabel('Clinic name').fill(clinicName);
  await page.getByLabel(/I authorize storing/).check();
}

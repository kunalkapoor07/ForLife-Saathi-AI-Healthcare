import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { ClinicTask, DemoStart, PatientDetail, PatientHome, TemplateKey } from '../shared/types.ts';
import { createApp } from '../server/app.ts';
import type { AlertHost } from '../server/context.ts';
import type { LlmConfig } from '../server/config.ts';
import { createPool } from '../server/db.ts';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://saathi@127.0.0.1:5544/saathi_test';

export interface Reply<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** One app with its own pool. Requests go through `fetch`, as they do in production. */
export function startApp(llm: LlmConfig | null = null, alerts?: AlertHost) {
  const pool: pg.Pool = createPool(TEST_DATABASE_URL);
  const app = createApp({ pool, config: { databaseUrl: TEST_DATABASE_URL, secret: 'test', llm }, ...(alerts ? { alerts } : {}) });

  async function call<T = any>(token: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<T>> {
    const response = await app.fetch(new Request(`http://test${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }));
    const text = await response.text();
    return { status: response.status, body: text.startsWith('{') ? JSON.parse(text) : text, headers: response.headers } as Reply<T>;
  }
  /** A fresh sandbox. Every call comes from another address, so the hourly limit is not in the way. */
  async function demo(): Promise<Sandbox> {
    const { status, body } = await call<DemoStart>(null, 'POST', '/api/demo/start', {}, { 'x-forwarded-for': randomUUID() });
    if (status !== 201) throw new Error(`demo/start gave ${status}`);
    return new Sandbox(call, body);
  }
  return { pool, call, demo, stop: () => pool.end() };
}

type Call = ReturnType<typeof startApp>['call'];

export class Sandbox {
  readonly doctor: string;
  readonly coordinator: string;
  private readonly call: Call;
  readonly start: DemoStart;
  constructor(call: Call, start: DemoStart) {
    this.call = call;
    this.start = start;
    this.doctor = start.sessions.doctor;
    this.coordinator = start.sessions.coordinator;
  }
  patient(name: string) {
    const found = this.start.demoPatients.find((p) => p.name.startsWith(name));
    if (!found) throw new Error(`No demo patient called ${name}`);
    return found;
  }
  async detail(name: string): Promise<PatientDetail> {
    return (await this.call<PatientDetail>(this.doctor, 'GET', `/api/clinic/patients/${this.patient(name).id}`)).body;
  }
  async home(token: string): Promise<PatientHome> {
    return (await this.call<PatientHome>(token, 'GET', '/api/p/home')).body;
  }
  /** One of a patient's tasks, by type. */
  async task(name: string, key: TemplateKey): Promise<ClinicTask> {
    const task = (await this.detail(name)).tasks.find((t) => t.templateKey === key);
    if (!task) throw new Error(`${name} has no ${key}`);
    return task;
  }
  /** Approves a new one-task plan. Returns the task id and the new patient token. */
  async newTask(name: string, key: TemplateKey, dueOn: string | null = null): Promise<{ id: string; token: string }> {
    const plan = await this.call(this.doctor, 'POST', `/api/clinic/patients/${this.patient(name).id}/plans`, {});
    const task = await this.call(this.doctor, 'POST', `/api/clinic/plans/${plan.body.planId}/tasks`, { templateKey: key, dueOn });
    const approved = await this.call(this.doctor, 'POST', `/api/clinic/plans/${plan.body.planId}/approve`, { taskIds: [task.body.taskId], removedTaskIds: [] });
    return { id: task.body.taskId, token: approved.body.patientLink.split('#t=')[1] };
  }
}

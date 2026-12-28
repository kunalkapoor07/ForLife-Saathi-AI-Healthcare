import { createHash } from 'node:crypto';

/** All environment variables are read here and nowhere else. */
export type LlmProvider = 'openai' | 'anthropic' | 'gemini' | 'groq';
const PROVIDERS: readonly LlmProvider[] = ['openai', 'anthropic', 'gemini', 'groq'];

export interface LlmConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  dailyCap: number;
  timeoutMs: number;
  /** Off unless set: lets demos send typed questions and doctors' notes to the provider. */
  freeText?: boolean;
  /** Off unless set: lets demos send general questions that name no person, and shows the model's checked answer. */
  generalAnswers?: boolean;
  /** Demo workspaces may send messages about symptoms, without the patient's name. */
  symptomAnswers?: boolean;
  /** Off unless set, and needs freeText: a second reader looks for emergencies the rules missed. */
  safetyCheck?: boolean;
  /** Override for tests or a gateway. */
  baseUrl?: string;
}

export interface Config {
  databaseUrl: string;
  /** Keys the hash of IP addresses. */
  secret: string;
  llm: LlmConfig | null;
  /** False on preview deployments: they must not change a database that production may share. */
  upgradeDatabase?: boolean;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Vercel's Prisma Postgres integration injects prefixed secrets. Prefer
  // the pooled connection for serverless traffic. Keep DATABASE_URL for
  // local development and other hosts.
  const databaseUrl = env.SAATHI_DB_DATABASE_URL_POOLED || env.SAATHI_DB_DATABASE_URL || env.DATABASE_URL;
  if (!databaseUrl) throw new Error('No PostgreSQL connection URL is set');
  return {
    databaseUrl,
    // Without APP_SECRET we derive one from DATABASE_URL, which is itself secret
    // and the same for every instance.
    secret: env.APP_SECRET || createHash('sha256').update(`saathi:${databaseUrl}`).digest('hex'),
    llm: readLlm(env),
    upgradeDatabase: env.VERCEL_ENV !== 'preview' || env.PREVIEW_DATABASE_IS_SEPARATE === 'true',
  };
}

function readLlm(env: NodeJS.ProcessEnv): LlmConfig | null {
  const provider = PROVIDERS.find((p) => p === env.LLM_PROVIDER);
  // No default model: a wrong guess would fail or cost money.
  const model = env.LLM_MODEL;
  const apiKey = env.LLM_API_KEY || (provider === 'anthropic' ? env.ANTHROPIC_API_KEY : undefined);
  if (!provider || !apiKey || !model) return null;
  const cap = Number(env.LLM_DAILY_CAP);
  return {
    provider,
    model,
    apiKey,
    dailyCap: env.LLM_DAILY_CAP && Number.isInteger(cap) && cap >= 0 ? cap : 200,
    timeoutMs: 8000,
    freeText: env.LLM_FREE_TEXT === 'true',
    generalAnswers: env.LLM_GENERAL_ANSWERS === 'true',
      symptomAnswers: env.LLM_SYMPTOM_ANSWERS === 'true',
    safetyCheck: env.LLM_SAFETY_CHECK === 'true',
    ...(env.LLM_BASE_URL ? { baseUrl: env.LLM_BASE_URL } : {}),
  };
}

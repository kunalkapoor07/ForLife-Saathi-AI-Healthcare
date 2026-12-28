import type { Services } from '../../context.ts';
import type { LlmConfig } from '../../config.ts';
import { one, withTx } from '../../db.ts';
import { log } from '../../log.ts';

/**
 * One small client for four providers. It sends a prompt and gets JSON back.
 *
 * It never throws for a provider problem: it returns null and the caller uses
 * the rules engine. Limits: 8 seconds per try, one retry, a daily cap counted
 * in Postgres. Prompts and answers are never logged; only sizes and cost are.
 */
export interface LlmRequest {
  purpose: 'plan' | 'intent';
  system: string;
  user: string;
  /** JSON Schema for the answer. */
  schema: Record<string, unknown>;
  maxTokens: number;
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  read: (json: any) => { text: string; input: number; output: number };
}

const BASE = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
} as const;

/** Masking is not de-identification. External processing is limited to synthetic demos. */
export async function demoLlm(services: Services, clinicId: string): Promise<LlmConfig | null> {
  if (!services.config.llm) return null;
  const workspace = await one<{ demo: boolean }>(services.pool,
    'select not s.persistent as demo from clinics c join sandboxes s on s.id = c.sandbox_id where c.id = $1', [clinicId]);
  return workspace?.demo ? services.config.llm : null;
}

/**
 * People can type private details into a public demo, and masking misses most
 * of them. So typed questions and notes stay here unless this is switched on.
 */
export async function freeTextLlm(services: Services, clinicId: string): Promise<LlmConfig | null> {
  return services.config.llm?.freeText ? demoLlm(services, clinicId) : null;
}

/**
 * Lets a public demo send a general question that names no person, such as "what is a cell?".
 * LLM_FREE_TEXT covers it too, because that already allows any typed question.
 */
export async function generalLlm(services: Services, clinicId: string): Promise<LlmConfig | null> {
  return services.config.llm?.generalAnswers || services.config.llm?.freeText ? demoLlm(services, clinicId) : null;
}

/** For a message about how someone feels. It is personal, so it has its own switch. Demo workspaces only. */
export async function symptomLlm(services: Services, clinicId: string) {
  return services.config.llm?.symptomAnswers ? demoLlm(services, clinicId) : null;
}

/** Current Claude models think before they answer, and that counts as output. */
const THINKING_ROOM = 2000;

/** The request each provider expects. Pure, so tests can check it. */
export function buildCall(config: LlmConfig, request: LlmRequest): Call {
  const base = config.baseUrl ?? BASE[config.provider];
  switch (config.provider) {
    case 'openai':
    case 'groq':
      return {
        url: `${base}/chat/completions`,
        headers: { authorization: `Bearer ${config.apiKey}` },
        body: {
          model: config.model,
          max_completion_tokens: request.maxTokens,
          messages: [{ role: 'system', content: request.system }, { role: 'user', content: request.user }],
          response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: request.schema } },
        },
        read: (j) => ({ text: j.choices[0].message.content, input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0 }),
      };
    case 'anthropic':
      // Structured output, not a forced tool call: current Claude models refuse those.
      return {
        url: `${base}/messages`,
        headers: { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' },
        body: {
          model: config.model,
          max_tokens: request.maxTokens + THINKING_ROOM,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
          output_config: {
            format: { type: 'json_schema', schema: request.schema },
            // Short questions with a person waiting. The 4.5 models and older ones refuse this setting.
            ...(/-(?:3|4-[0-5]|4-20\d+)(?:-|$)/.test(config.model) ? {} : { effort: 'low' }),
          },
        },
        read: (j) => {
          // Any other stop reason means a refusal or an answer that was cut short.
          const text = j?.stop_reason === 'end_turn' && Array.isArray(j.content)
            ? j.content.filter((c: { type?: string } | null) => c?.type === 'text').at(-1)?.text : undefined;
          if (typeof text !== 'string') throw new Error('Invalid Anthropic result');
          return { text, input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0 };
        },
      };
    case 'gemini':
      return {
        url: `${base}/models/${encodeURIComponent(config.model)}:generateContent`,
        headers: { 'x-goog-api-key': config.apiKey },
        body: {
          systemInstruction: { parts: [{ text: request.system }] },
          contents: [{ role: 'user', parts: [{ text: request.user }] }],
          generationConfig: { maxOutputTokens: request.maxTokens, responseMimeType: 'application/json', responseJsonSchema: request.schema },
        },
        read: (j) => ({
          text: j.candidates[0].content.parts.map((p: { text?: string }) => p.text ?? '').join(''),
          input: j.usageMetadata?.promptTokenCount ?? 0,
          output: j.usageMetadata?.candidatesTokenCount ?? 0,
        }),
      };
  }
}

/** USD per million tokens, from LLM_PRICE_IN and LLM_PRICE_OUT. Prices change, so none are built in. */
function cost(input: number, output: number): number | null {
  const inPrice = Number(process.env.LLM_PRICE_IN);
  const outPrice = Number(process.env.LLM_PRICE_OUT);
  if (!process.env.LLM_PRICE_IN || !process.env.LLM_PRICE_OUT || !Number.isFinite(inPrice + outPrice) || inPrice < 0 || outPrice < 0) return null;
  return (input * inPrice + output * outPrice) / 1_000_000;
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504, 529]);

function retryDelay(response: Response): number | null {
  if (!RETRYABLE.has(response.status)) return null;
  const header = response.headers.get('retry-after');
  if (header === null) return response.status === 429 ? null : 250;
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  // Fall back when the provider asks us to wait longer than the UI retry budget.
  return Number.isFinite(delay) && delay <= 1000 ? Math.max(250, delay) : null;
}

export async function askLlm(services: Services, request: LlmRequest): Promise<unknown | null> {
  const { pool, config } = services;
  if (!config.llm) return null;
  const llm = config.llm;

  // Serialize reservations across workers; a count + insert alone races.
  // The cap counts logical requests, including failed ones, not retry attempts.
  const slot = await withTx(pool, async (tx) => {
    await one(tx, 'select pg_advisory_xact_lock(734109, 1)', []);
    return one<{ id: string }>(
    tx,
    `insert into llm_calls (provider, model, purpose, ok, error_code)
     select $1, $2, $3, false, 'started'
     where (select count(*) from llm_calls where at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') < $4
     returning id`,
    [llm.provider, llm.model, request.purpose, llm.dailyCap],
    );
  });
  if (!slot) {
    log('llm_daily_cap_reached');
    return null;
  }

  const call = buildCall(llm, request);
  const started = Date.now();
  let error = 'unknown';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(call.url, {
        method: 'POST',
        redirect: 'error', // never forward provider credentials to a redirect target
        headers: { 'content-type': 'application/json', ...call.headers },
        body: JSON.stringify(call.body),
        signal: AbortSignal.timeout(llm.timeoutMs),
      });
      if (!response.ok) {
        error = `http_${response.status}`;
        await response.body?.cancel();
        const delay = attempt === 0 ? retryDelay(response) : null;
        if (delay !== null) {
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        break;
      }
      const { text, input, output } = call.read(await response.json());
      const answer: unknown = JSON.parse(text);
      const usd = cost(input, output);
      const ms = Date.now() - started;
      await one(
        pool,
        'update llm_calls set ok = true, error_code = null, input_tokens = $2, output_tokens = $3, cost_usd = $4, ms = $5 where id = $1',
        [slot.id, input, output, usd, ms],
      );
      log('llm_call', { provider: llm.provider, purpose: request.purpose, ok: true, input, output, usd, ms, attempt });
      return answer;
    } catch (e) {
      // Timeout, broken connection, or an answer that is not JSON.
      error = e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'bad_answer';
    }
  }
  const ms = Date.now() - started;
  await one(pool, 'update llm_calls set error_code = $2, ms = $3 where id = $1', [slot.id, error, ms]);
  log('llm_call', { provider: llm.provider, purpose: request.purpose, ok: false, error, ms });
  return null;
}

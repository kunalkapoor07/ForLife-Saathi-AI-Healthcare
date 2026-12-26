import type { Context } from 'hono';
import * as z from 'zod';
import { AppError } from './errors.ts';
import { isRealDate } from './domain/dates.ts';
import { TEMPLATE_KEYS } from '../shared/templates.ts';
import { inspectJson } from './jsonInput.ts';

export const MAX_BODY_BYTES = 64 * 1024;

export const zUuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'is not a valid id');
export const zDate = z.string().refine(isRealDate, 'must be a real date, YYYY-MM-DD');
export const zLang = z.enum(['en', 'hi', 'kn']);
export const zTemplateKey = z.enum(TEMPLATE_KEYS);
export const zNote = z.string().trim().max(500, 'can be at most 500 characters');
export const zTitle = z.string().trim().min(1, 'cannot be empty').max(120, 'can be at most 120 characters');
export const zHelpReason = z.enum(['feel_fine', 'transport', 'cost', 'fear', 'not_clear', 'alone', 'other']);

/** Reads and checks a JSON body. Unknown fields are an error, so typos show up early. */
export async function readBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  const text = await c.req.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new AppError('bad_request', 'The request is not valid JSON.');
    }
    const problem = inspectJson(json);
    if (problem === 'too_deep') throw new AppError('bad_request', 'The request is nested too deeply.');
    if (problem === 'unstorable_text') throw new AppError('bad_request', 'The text has characters that cannot be stored.');
  }
  return check(schema, json);
}

export function check<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  // Strict-object errors contain caller-supplied property names. Return a
  // generic message rather than reflecting arbitrary text or accidental data.
  if (issue.code === 'unrecognized_keys') throw new AppError('bad_request', 'The request contains an unknown field.');
  const field = issue.path.join('.');
  // Name the field and the rule. Never echo the value back.
  throw new AppError('bad_request', field ? `${field}: ${issue.message}` : issue.message);
}

/** An id from the URL. A malformed id is simply "not found". */
export function idParam(c: Context, name = 'id'): string {
  const result = zUuid.safeParse(c.req.param(name));
  if (!result.success) throw new AppError('not_found', 'This item was not found.');
  return result.data.toLowerCase();
}

import type { ErrorCode } from '../shared/types.ts';

const STATUS = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  feature_off: 403,
  consent_required: 403,
  not_found: 404,
  invalid_transition: 409,
  conflict: 409,
  too_large: 413,
  rate_limited: 429,
  internal: 500,
} as const satisfies Record<ErrorCode, number>;

/** An error we expect and can explain to the user in one plain sentence. */
export class AppError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
  get status() {
    return STATUS[this.code];
  }
  toJSON() {
    return { error: { code: this.code, message: this.message } };
  }
}

/** Same answer for "does not exist" and "belongs to someone else". */
export const notFound = (what = 'This item') => new AppError('not_found', `${what} was not found.`);

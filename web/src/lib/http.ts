export class ApiFailure extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
  get offline() { return this.code === 'offline'; }
}

export async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let res: Response;
  let data: { error?: { code?: string; message?: string } } | null;
  try {
    res = await fetch(path, {
      method,
      signal: ctl.signal,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    data = await res.json().catch(() => null);
  } catch {
    throw new ApiFailure('offline', 'No connection.', 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || data === null) throw new ApiFailure(data?.error?.code ?? 'internal', data?.error?.message ?? 'The server did not answer properly. Please try again.', res.status);
  return data as T;
}

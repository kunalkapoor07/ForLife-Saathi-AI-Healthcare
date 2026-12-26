import { generateKeyPairSync, createPrivateKey, sign, type JsonWebKey } from 'node:crypto';
import { one, type Db } from './db.ts';

/**
 * Browser notifications, sent without any content. The browser's own push service only
 * learns that something happened; the words are fixed in web/public/alerts-sw.js.
 */
export interface PushKey { publicKey: string; privateJwk: JsonWebKey }

/** The push services of Chrome, Firefox, Edge and Safari. We never call any other address. */
const HOSTS = /^(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*notify\.windows\.com|(?:[\w-]+\.)*push\.apple\.com)$/;

export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && HOSTS.test(url.hostname);
}

/** One key pair for the whole site, made on first use. It can only ring devices that asked for it. */
export async function pushKey(db: Db): Promise<PushKey> {
  const read = () => one<{ public_key: string; private_jwk: JsonWebKey }>(db, 'select public_key, private_jwk from push_keys');
  let row = await read();
  if (!row) {
    const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
    await one(db, 'insert into push_keys (public_key, private_jwk) values ($1, $2) on conflict do nothing', [point.toString('base64url'), JSON.stringify(jwk)]);
    row = await read();
  }
  return { publicKey: row!.public_key, privateJwk: row!.private_jwk };
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Proof for the push service that the message comes from this site (RFC 8292). */
export function vapidHeader(key: PushKey, endpoint: string, site: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 3600, sub: site })}`;
  const signature = sign('sha256', Buffer.from(body), { key: createPrivateKey({ key: key.privateJwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${body}.${signature.toString('base64url')}, k=${key.publicKey}`;
}

export type PushResult = 'sent' | 'gone' | 'failed';
export type SendPush = (key: PushKey, endpoint: string) => Promise<PushResult>;

export const sendPush = (site: string): SendPush => async (key, endpoint) => {
  if (!isPushEndpoint(endpoint)) return 'gone';
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      // Four hours: an older alert would only confuse whoever turns the phone on.
      headers: { authorization: vapidHeader(key, endpoint, site), ttl: '14400', urgency: 'high', 'content-length': '0' },
    });
    if (response.ok) return 'sent';
    return response.status === 404 || response.status === 410 ? 'gone' : 'failed';
  } catch {
    return 'failed';
  }
};

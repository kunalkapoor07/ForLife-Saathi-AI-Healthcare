import { waitUntil } from '@vercel/functions';
import { handleCallback, send } from '@vercel/queue';
import * as z from 'zod';
import type { AlertHost } from './context.ts';
import { log } from './log.ts';
import { sendPush } from './push.ts';

/** Also in vercel.json, where it starts api/alert-check.mjs. */
const TOPIC = 'alert-check';

/** How alerts leave this server, and how the second one is started later. */
export function alertHost(check: (messageId: string) => Promise<void>, env: NodeJS.ProcessEnv = process.env): AlertHost {
  const site = `https://${env.VERCEL_PROJECT_PRODUCTION_URL || 'localhost'}`;
  const quietly = (work: Promise<void>) => work.catch(() => log('alert_failed'));
  if (env.VERCEL) {
    return {
      push: sendPush(site),
      // The function would otherwise stop as soon as the patient has the reply.
      background: (work) => waitUntil(quietly(work)),
      checkLater: async (messageId, seconds) => { await send(TOPIC, { messageId }, { delaySeconds: seconds }); },
    };
  }
  // A plain Node server stays up, so a timer is enough. After a restart, the staff screens do the check.
  return {
    push: sendPush(site),
    background: (work) => void quietly(work),
    checkLater: async (messageId, seconds) => { setTimeout(() => void quietly(check(messageId)), seconds * 1000).unref(); },
  };
}

const zCheck = z.strictObject({ messageId: z.uuid() });

/** Vercel calls this when a delayed check is due. The function has no public address. */
export const queueHandler = (check: (messageId: string) => Promise<void>) =>
  handleCallback(async (message: unknown) => check(zCheck.parse(message).messageId), {
    retry: (_error, { deliveryCount }) => (deliveryCount > 8 ? { acknowledge: true } : { afterSeconds: 30 }),
  });

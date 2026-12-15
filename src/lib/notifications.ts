import { createHash } from 'node:crypto';
import { sendNotification, type PushSubscription } from 'web-push';
import type { AlertMessage } from './harvest-alerts';
import { decryptJson } from './harvest-crypto';
import { deleteDevice, listDevices } from './harvest-store';

export type ChannelResult = 'sent' | 'failed' | 'off';

const APP_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'proyecto-skandia.vercel.app'}`;
const TIMEOUT_MS = 10_000;
const PUSH_TTL_SECONDS = 2 * 24 * 60 * 60;
const BASE64URL_REGEX = /^[\w-]{1,200}={0,2}$/;

// Chrome, Edge and Android use FCM; then Firefox, Safari (Mac and iPhone) and Windows.
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const PUSH_HOST_SUFFIXES = ['.push.apple.com', '.notify.windows.com'];

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
export const getDeviceId = digest;

// 🛡️ SENTINEL: The server sends a request to this address, so only known push services are accepted (SSRF).
function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2000 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return url.protocol === 'https:' && !url.port && !url.username && !url.password
    && (PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some(suffix => url.hostname.endsWith(suffix)));
}

export function parseSubscription(value: unknown): PushSubscription | null {
  const { endpoint, keys } = (value ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { p256dh, auth } = keys ?? {};
  if (!isPushEndpoint(endpoint)) return null;
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  if (!BASE64URL_REGEX.test(p256dh) || !BASE64URL_REGEX.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export async function sendPush(owner: string, message: AlertMessage): Promise<ChannelResult> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return 'off';
  const devices = await listDevices(owner);
  if (devices.length === 0) return 'off';

  const results = await Promise.all(devices.map(async ({ id, payload }) => {
    try {
      const subscription = parseSubscription(decryptJson(payload, owner));
      if (!subscription) throw new Error('invalid subscription');
      await sendNotification(subscription, JSON.stringify(message), {
        vapidDetails: { subject: APP_URL, publicKey, privateKey },
        TTL: PUSH_TTL_SECONDS,
        urgency: 'high',
        timeout: TIMEOUT_MS,
      });
      return true;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      // The endpoint is never logged: anyone who has it can identify the device.
      console.error(`[Notifications] Push failed with status ${statusCode ?? 'n/a'}`);
      if (statusCode === 404 || statusCode === 410) await deleteDevice(owner, id);
      return false;
    }
  }));
  return results.includes(true) ? 'sent' : 'failed';
}

export async function sendEmail(to: string, message: AlertMessage): Promise<ChannelResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return 'off';
  // 🛡️ SENTINEL: Plain text only, so an external fund name cannot inject HTML.
  const text = `${message.body}\n\n${APP_URL}\n\nEs una regla automática, no asesoría financiera.`;
  // The same message on the same day is delivered once, even if the cron runs twice.
  const idempotencyKey = digest([new Date().toISOString().slice(0, 10), to, message.title, text].join('\n'));
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ from: 'Skandia Intelligence <onboarding@resend.dev>', to: [to], subject: message.title, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return 'sent';
    console.error(`[Notifications] Email failed with status ${response.status}`);
  } catch (error) {
    console.error('[Notifications] Email failed:', error instanceof Error ? error.name : 'unknown');
  }
  return 'failed';
}

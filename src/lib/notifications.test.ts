// @spec src/specs/lib/notifications.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('web-push', () => ({ sendNotification: vi.fn() }));
vi.mock('./harvest-store', () => ({ listDevices: vi.fn(), deleteDevice: vi.fn() }));

import { sendNotification } from 'web-push';
import { encryptJson } from './harvest-crypto';
import { deleteDevice, listDevices } from './harvest-store';
import { parseSubscription, sendEmail, sendPush } from './notifications';

const OWNER = 'owner@example.com';
const message = { title: 'Título', body: 'Fondo <b>Uno</b> subió' };
const subscription = (endpoint: string) => ({ endpoint, keys: { p256dh: 'abc_-1', auth: 'def_-2' } });
const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
  vi.stubEnv('VAPID_PUBLIC_KEY', 'public');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private');
  vi.stubEnv('RESEND_API_KEY', 'key');
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => { });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const mockDevices = (...ids: string[]) => vi.mocked(listDevices).mockResolvedValue(ids.map(id => ({
  id, payload: encryptJson(subscription(`https://web.push.apple.com/${id}`), OWNER),
})));

describe('parseSubscription', () => {
  it('should accept only known push services', () => {
    for (const host of ['fcm.googleapis.com', 'web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2.notify.windows.com']) {
      const valid = subscription(`https://${host}/x`);
      expect(parseSubscription({ ...valid, expirationTime: null })).toEqual(valid);
    }
    const invalid = [
      null, 'x', {},
      subscription('http://fcm.googleapis.com/x'),
      subscription('https://localhost/x'),
      subscription('https://169.254.169.254/x'),
      subscription('https://fcm.googleapis.com.evil.com/x'),
      subscription('https://evilpush.apple.com/x'),
      subscription('https://user:pass@fcm.googleapis.com/x'),
      subscription('https://fcm.googleapis.com:8080/x'),
      { ...subscription('https://fcm.googleapis.com/x'), keys: { p256dh: 'abc' } },
    ];
    for (const value of invalid) expect(parseSubscription(value)).toBeNull();
  });
});

describe('sendPush', () => {
  it('should remove expired devices and keep sending', async () => {
    mockDevices('a', 'b', 'c');
    vi.mocked(sendNotification)
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }))
      .mockRejectedValueOnce(Object.assign(new Error('busy'), { statusCode: 500 }))
      .mockResolvedValueOnce({ statusCode: 201, body: '', headers: {} });
    expect(await sendPush(OWNER, message)).toBe('sent');
    expect(sendNotification).toHaveBeenCalledTimes(3);
    expect(vi.mocked(deleteDevice).mock.calls).toEqual([[OWNER, 'a']]);
  });

  it('should report push as off or failed', async () => {
    mockDevices();
    expect(await sendPush(OWNER, message)).toBe('off');
    mockDevices('a');
    vi.mocked(sendNotification).mockRejectedValue(new Error('down'));
    expect(await sendPush(OWNER, message)).toBe('failed');
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    expect(await sendPush(OWNER, message)).toBe('off');
  });
});

describe('sendEmail', () => {
  it('should send a plain text email', async () => {
    fetchMock.mockResolvedValue(Response.json({ id: '1' }));
    expect(await sendEmail(OWNER, message)).toBe('sent');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ to: [OWNER], subject: 'Título' });
    expect(body.text).toContain(message.body);
    expect(body.html).toBeUndefined();
    expect(init.headers['Idempotency-Key']).toBeTruthy();
  });

  it('should report email as off or failed', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }));
    expect(await sendEmail(OWNER, message)).toBe('failed');
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect(await sendEmail(OWNER, message)).toBe('failed');
    vi.stubEnv('RESEND_API_KEY', '');
    expect(await sendEmail(OWNER, message)).toBe('off');
  });
});

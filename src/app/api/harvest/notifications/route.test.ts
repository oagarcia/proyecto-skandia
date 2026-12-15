// @spec src/specs/api/harvest-notifications-route.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/auth', () => ({ getAuthorizedEmail: vi.fn() }));
vi.mock('@/lib/harvest-store', () => ({
    listDevices: vi.fn(), saveDevice: vi.fn(), deleteDevice: vi.fn(), loadNotice: vi.fn(),
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(() => true), getClientIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/lib/notifications', async original => ({
    ...await original<typeof import('@/lib/notifications')>(), sendPush: vi.fn(), sendEmail: vi.fn(),
}));

import { DELETE, GET, POST, PUT } from './route';
import { getAuthorizedEmail } from '@/lib/auth';
import { encryptJson } from '@/lib/harvest-crypto';
import { deleteDevice, listDevices, loadNotice, saveDevice } from '@/lib/harvest-store';
import { getDeviceId, sendEmail, sendPush } from '@/lib/notifications';

const OWNER = 'owner@example.com';
const endpoint = 'https://fcm.googleapis.com/fcm/send/secreto';
const subscription = { endpoint, keys: { p256dh: 'abc', auth: 'def' } };
const request = (method: string, body?: unknown) =>
    new Request('http://localhost/api/harvest/notifications', { method, body: body === undefined ? undefined : JSON.stringify(body) });

beforeEach(() => {
    vi.clearAllMocks();
    for (const name of ['DATABASE_URL', 'NEXTAUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'HARVEST_ALLOWED_EMAIL', 'VAPID_PRIVATE_KEY']) {
        vi.stubEnv(name, 'test');
    }
    vi.stubEnv('VAPID_PUBLIC_KEY', 'public');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    vi.mocked(getAuthorizedEmail).mockResolvedValue(OWNER);
    vi.mocked(listDevices).mockResolvedValue([]);
    vi.mocked(loadNotice).mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe('/api/harvest/notifications', () => {
    it('should require a session', async () => {
        vi.mocked(getAuthorizedEmail).mockResolvedValue(null);
        for (const res of [
            await GET(request('GET')), await PUT(request('PUT', subscription)),
            await DELETE(request('DELETE', { endpoint })), await POST(request('POST')),
        ]) expect(res.status).toBe(401);
        for (const fn of [listDevices, saveDevice, deleteDevice, sendPush, sendEmail]) expect(fn).not.toHaveBeenCalled();
    });

    it('should store an encrypted subscription', async () => {
        expect((await PUT(request('PUT', subscription))).status).toBe(200);
        const [owner, id, payload] = vi.mocked(saveDevice).mock.calls[0];
        expect([owner, id]).toEqual([OWNER, getDeviceId(endpoint)]);
        expect(payload).not.toContain('secreto');
        expect((await DELETE(request('DELETE', { endpoint }))).status).toBe(200);
        expect(deleteDevice).toHaveBeenCalledWith(OWNER, id);
    });

    it('should reject invalid subscriptions', async () => {
        for (const body of [null, {}, { ...subscription, endpoint: 'https://localhost/x' }]) {
            expect((await PUT(request('PUT', body))).status).toBe(400);
        }
        expect((await PUT(request('PUT', 'x'.repeat(5001)))).status).toBe(413);
        expect((await DELETE(request('DELETE', {}))).status).toBe(400);
        expect(saveDevice).not.toHaveBeenCalled();
    });

    it('should report the status without exposing subscriptions', async () => {
        vi.mocked(listDevices).mockResolvedValue([{ id: 'abc', payload: 'cifrado' }]);
        vi.mocked(loadNotice).mockResolvedValue(encryptJson({ checkedAt: '2026-03-01T13:00:00.000Z', notified: {} }, OWNER));
        expect(await (await GET(request('GET'))).json()).toEqual({
            success: true, pushPublicKey: 'public', emailEnabled: false, deviceIds: ['abc'], checkedAt: '2026-03-01T13:00:00.000Z',
        });
    });

    it('should send a test to both channels', async () => {
        vi.mocked(sendPush).mockResolvedValue('sent');
        vi.mocked(sendEmail).mockResolvedValue('off');
        expect(await (await POST(request('POST'))).json()).toEqual({ success: true, push: 'sent', email: 'off' });
        expect(sendEmail).toHaveBeenCalledWith(OWNER, expect.anything());
    });
});

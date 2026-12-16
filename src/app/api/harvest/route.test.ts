// @spec src/specs/api/harvest-route.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/auth', () => ({ getAuthorizedEmail: vi.fn() }));
vi.mock('@/lib/harvest-store', () => ({ loadState: vi.fn(), saveState: vi.fn(), deleteState: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), getClientIp: vi.fn(() => '127.0.0.1') }));

vi.mock('@/lib/history-storage', () => ({ recordChange: vi.fn() }));
vi.mock('@/lib/skandia-funds', () => ({ fetchFunds: vi.fn() }));

import { DELETE, GET, PUT } from './route';
import { defaultHarvestSettings } from '@/config/harvest-settings';
import { getAuthorizedEmail } from '@/lib/auth';
import { MAX_BODY_LENGTH } from '@/lib/harvest-api';
import { deleteState, loadState, saveState } from '@/lib/harvest-store';
import { encryptJson } from '@/lib/harvest-crypto';
import { recordChange } from '@/lib/history-storage';
import { checkRateLimit } from '@/lib/rate-limit';
import { fetchFunds } from '@/lib/skandia-funds';

const OWNER = 'owner@example.com';
const URL_ = 'http://localhost/api/harvest';
const contracts = [{ id: 'c1', alias: 'Contrato 1', holdings: [{ fundId: 'TEST01', units: 98765.4321 }] }];
const valid = { contracts, settings: { ...defaultHarvestSettings, minGainPct: 7 }, revision: null as string | null };

const funds = [{ id: 'TEST01', name: 'Fondo Uno', type: 'RV', unitValue: 100 }];

const get = () => GET(new Request(URL_));
const del = () => DELETE(new Request(URL_, { method: 'DELETE' }));
const put = (body: unknown) =>
    PUT(new Request(URL_, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) }));

beforeEach(() => {
    vi.clearAllMocks();
    for (const name of ['DATABASE_URL', 'NEXTAUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'HARVEST_ALLOWED_EMAIL']) {
        vi.stubEnv(name, 'test');
    }
    vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    vi.mocked(checkRateLimit).mockReturnValue(true);
    vi.mocked(getAuthorizedEmail).mockResolvedValue(OWNER);
    vi.mocked(saveState).mockResolvedValue('rev-1');
    vi.mocked(loadState).mockResolvedValue(null);
    vi.mocked(recordChange).mockResolvedValue();
    vi.mocked(fetchFunds).mockResolvedValue(funds);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('/api/harvest', () => {
    it('should return 429 when rate limited', async () => {
        vi.mocked(checkRateLimit).mockReturnValue(false);
        expect((await get()).status).toBe(429);
    });

    it('should return 503 when not configured', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
        vi.stubEnv('DATABASE_URL', '');
        const res = await get();
        expect(res.status).toBe(503);
        const body = await res.text();
        expect(JSON.parse(body).code).toBe('not-configured');
        expect(body).not.toContain('DATABASE_URL');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('DATABASE_URL'));
        vi.stubEnv('DATABASE_URL', 'test');
        vi.stubEnv('HARVEST_ENCRYPTION_KEY', 'corta');
        expect((await get()).status).toBe(503);
    });

    it('should return 401 without touching the database', async () => {
        vi.mocked(getAuthorizedEmail).mockResolvedValue(null);
        for (const res of [await get(), await put(valid), await del()]) {
            expect(res.status).toBe(401);
            expect((await res.json()).code).toBe('signed-out');
        }
        for (const fn of [loadState, saveState, deleteState]) expect(fn).not.toHaveBeenCalled();
    });

    it('should store encrypted data and read it back', async () => {
        const empty = await get();
        expect(await empty.json()).toEqual({ success: true, data: null, revision: null });

        // An owner in the body must be ignored
        const res = await put({ ...valid, owner: 'other@example.com' });
        expect(await res.json()).toEqual({ success: true, revision: 'rev-1', history: 'updated' });
        const [owner, payload, revision] = vi.mocked(saveState).mock.calls[0];
        expect(owner).toBe(OWNER);
        expect(revision).toBeNull();
        expect(payload).not.toContain('98765');

        vi.mocked(loadState).mockResolvedValue({ payload, revision: 'rev-1' });
        const read = await get();
        expect(read.headers.get('cache-control')).toBe('private, no-store');
        expect(await read.json()).toEqual({
            success: true, revision: 'rev-1', data: { contracts, settings: valid.settings },
        });
    });

    it('should update the history only when units change', async () => {
        const stored = [{ ...contracts[0], holdings: [{ fundId: 'TEST01', units: 5 }] }];
        vi.mocked(loadState).mockResolvedValue({ payload: encryptJson({ contracts: stored }, OWNER), revision: 'rev-0' });
        await put(valid);
        expect(recordChange).toHaveBeenCalledWith(OWNER, stored, contracts, funds);

        vi.mocked(loadState).mockResolvedValue({ payload: encryptJson({ contracts }, OWNER), revision: 'rev-0' });
        const snoozed = [{ ...contracts[0], holdings: [{ ...contracts[0].holdings[0], snoozedUntil: '2026-03-10' }] }];
        expect((await (await put({ ...valid, contracts: snoozed })).json()).history).toBe('unchanged');
        vi.mocked(saveState).mockResolvedValue(null);
        await put({ ...valid, contracts: stored });
        expect(recordChange).toHaveBeenCalledTimes(1);
    });

    it('should save even if the history cannot be updated', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.mocked(fetchFunds).mockRejectedValueOnce(new Error('portal caído'));
        const res = await put(valid);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ success: true, revision: 'rev-1', history: 'failed' });
        vi.mocked(loadState).mockResolvedValue({ payload: 'v1.x.y', revision: 'rev-0' });
        expect((await (await put(valid)).json()).history).toBe('failed');
        expect(recordChange).not.toHaveBeenCalled();
    });

    it('should reject invalid or oversized bodies', async () => {
        const invalid = [
            'no es json',
            'null',
            {},
            { ...valid, contracts: 'x' },
            { ...valid, revision: 5 },
            { ...valid, contracts: [...contracts, { id: 'c2' }] },
            { ...valid, contracts: [{ ...contracts[0], holdings: [{ fundId: '../x', units: 1 }, contracts[0].holdings[0]] }] },
        ];
        for (const body of invalid) expect((await put(body)).status).toBe(400);
        expect((await put('x'.repeat(MAX_BODY_LENGTH + 1))).status).toBe(413);
        expect(saveState).not.toHaveBeenCalled();
    });

    it('should return 409 on a stale revision', async () => {
        vi.mocked(saveState).mockResolvedValue(null);
        const res = await put({ ...valid, revision: 'vieja' });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe('conflict');
    });

    it('should report unreadable data', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.mocked(loadState).mockResolvedValue({ payload: 'v1.x.y', revision: 'rev-1' });
        const res = await get();
        expect(res.status).toBe(500);
        expect((await res.json()).code).toBe('unreadable');
    });

    it('should delete the data of the session owner', async () => {
        expect(await (await del()).json()).toEqual({ success: true });
        expect(deleteState).toHaveBeenCalledWith(OWNER);
    });

    it('should hide internal errors', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.mocked(saveState).mockRejectedValue(new Error('secreto interno'));
        const res = await put(valid);
        expect(res.status).toBe(500);
        expect(await res.text()).not.toContain('secreto');
        expect(JSON.stringify(log.mock.calls)).not.toContain('98765');
    });
});

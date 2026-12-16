// @spec src/specs/api/harvest-alerts-cron.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/harvest-store', () => ({ loadState: vi.fn(), loadNotice: vi.fn(), saveNotice: vi.fn() }));
vi.mock('@/lib/history-storage', () => ({ recordMorning: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ sendPush: vi.fn(), sendEmail: vi.fn() }));
vi.mock('@/lib/skandia-funds', () => ({ fetchFunds: vi.fn(), fetchSeries: vi.fn() }));

import { GET } from './route';
import { defaultHarvestSettings } from '@/config/harvest-settings';
import { addDays } from '@/lib/harvest';
import { getColombiaDate } from '@/lib/harvest-alerts';
import { decryptJson, encryptJson } from '@/lib/harvest-crypto';
import { loadNotice, loadState, saveNotice } from '@/lib/harvest-store';
import { recordMorning } from '@/lib/history-storage';
import { sendEmail, sendPush } from '@/lib/notifications';
import { fetchFunds, fetchSeries } from '@/lib/skandia-funds';

const OWNER = 'owner@example.com';
const run = (authorization = 'Bearer secreto') =>
    GET(new Request('http://localhost/api/cron/harvest-alerts', { headers: { authorization } }));

let notice: string | null;

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('CRON_SECRET', 'secreto');
    vi.stubEnv('HARVEST_ALLOWED_EMAIL', ' Owner@Example.com ');
    vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    vi.spyOn(console, 'error').mockImplementation(() => { });
    vi.spyOn(console, 'log').mockImplementation(() => { });

    notice = null;
    vi.mocked(loadNotice).mockImplementation(async () => notice);
    vi.mocked(saveNotice).mockImplementation(async (_owner, payload) => { notice = payload; });
    const contracts = [{ id: 'c1', alias: 'Contrato 1', holdings: [{ fundId: 'TEST01', units: 10 }] }];
    vi.mocked(loadState).mockResolvedValue({
        payload: encryptJson({ contracts, settings: defaultHarvestSettings }, OWNER), revision: 'rev-1',
    });
    vi.mocked(fetchFunds).mockResolvedValue([{ id: 'TEST01', name: 'Fondo Uno', type: 'RV', unitValue: 100 }]);
    const today = getColombiaDate();
    vi.mocked(fetchSeries).mockResolvedValue(Array.from({ length: 60 }, (_, index) => ({
        date: addDays(today, index - 59), value: index === 59 ? 1060 : 1000,
    })));
    vi.mocked(recordMorning).mockResolvedValue();
    vi.mocked(sendPush).mockResolvedValue('sent');
    vi.mocked(sendEmail).mockResolvedValue('sent');
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('/api/cron/harvest-alerts', () => {
    it('should reject requests without the secret', async () => {
        expect((await run('')).status).toBe(401);
        expect((await run('Bearer otro')).status).toBe(401);
        vi.stubEnv('CRON_SECRET', '');
        expect((await run('Bearer ')).status).toBe(401);
        expect(loadState).not.toHaveBeenCalled();
    });

    it('should do nothing without a portfolio', async () => {
        vi.mocked(loadState).mockResolvedValue(null);
        expect((await run()).status).toBe(200);
        expect(fetchFunds).not.toHaveBeenCalled();
        expect(sendPush).not.toHaveBeenCalled();
    });

    it('should notify an alert only once', async () => {
        const res = await run();
        expect(res.status).toBe(200);
        expect(await res.text()).not.toContain('Fondo');
        expect(sendEmail).toHaveBeenCalledWith(OWNER, expect.objectContaining({ body: expect.stringContaining('Fondo Uno') }));
        expect((decryptJson(notice!, OWNER) as { checkedAt: string }).checkedAt).toBeTruthy();

        await run();
        expect(sendPush).toHaveBeenCalledTimes(1);
        expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it('should retry only the channel that failed', async () => {
        vi.mocked(sendEmail).mockResolvedValueOnce('failed');
        expect((await run()).status).toBe(500);
        expect((await run()).status).toBe(200);
        expect(sendPush).toHaveBeenCalledTimes(1);
        expect(sendEmail).toHaveBeenCalledTimes(2);
    });

    it('should save the record of the day even if the alerts fail', async () => {
        vi.mocked(fetchSeries).mockResolvedValueOnce([]);
        expect((await run()).status).toBe(500);
        expect(recordMorning).toHaveBeenCalledWith(
            OWNER, [expect.objectContaining({ id: 'c1' })], [expect.objectContaining({ id: 'TEST01' })],
        );
    });

    it('should send the alerts even if the record fails', async () => {
        vi.mocked(recordMorning).mockRejectedValueOnce(new Error('sin base'));
        const res = await run();
        expect(res.status).toBe(500);
        expect((await res.json()).history).toBe('failed');
        expect(sendPush).toHaveBeenCalledTimes(1);
    });

    it('should fail when there is no data to evaluate', async () => {
        vi.mocked(fetchSeries).mockResolvedValueOnce([]);
        expect((await run()).status).toBe(500);
        vi.mocked(fetchFunds).mockRejectedValueOnce(new Error('portal caído'));
        expect((await run()).status).toBe(500);
        expect(saveNotice).not.toHaveBeenCalled();
    });
});

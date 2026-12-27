// @spec src/specs/api/skandia-series-route.spec.md
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/skandia-funds', async () => ({
    ...(await vi.importActual<typeof import('@/lib/skandia-funds')>('@/lib/skandia-funds')),
    fetchUnitSeries: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
    checkRateLimit: vi.fn(),
    getClientIp: vi.fn(() => '127.0.0.1'),
}));

import { GET } from './route';
import { fetchUnitSeries } from '@/lib/skandia-funds';
import { checkRateLimit } from '@/lib/rate-limit';

const SERIES = [
    { Date: '2026-03-01T00:00:00', Value: 1000 },
    { Date: '2026-03-15T00:00:00', Value: 990 },
    { Date: '2026-04-02T00:00:00', Value: 1015.5 },
];

const request = (params: Record<string, string>) =>
    new Request(`http://localhost/api/skandia/series?${new URLSearchParams(params)}`);

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockReturnValue(true);
    vi.mocked(fetchUnitSeries).mockResolvedValue({ var: 1.55, series: SERIES });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // La ruta solo puede salir a la red por fetchUnitSeries.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unexpected network call')));
});

describe('GET /api/skandia/series', () => {
    it('should return the series with its variation and date label', async () => {
        const res = await GET(request({ id: 'TEST_01', period: 'P2' }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            success: true,
            data: { var: 1.55, label: '01/03/2026 - 02/04/2026', series: SERIES },
        });
        expect(fetchUnitSeries).toHaveBeenCalledWith('TEST_01', 'P2');
    });

    it('should accept a custom date range', async () => {
        const res = await GET(request({ id: 'TEST01', period: 'P0_05-01-2026_28-02-2026' }));
        expect(res.status).toBe(200);
        expect(fetchUnitSeries).toHaveBeenCalledWith('TEST01', 'P0_05-01-2026_28-02-2026');
    });

    it('should default to one year', async () => {
        const res = await GET(request({ id: 'TEST01' }));
        expect(res.status).toBe(200);
        expect(fetchUnitSeries).toHaveBeenCalledWith('TEST01', 'P4');
    });

    it('should return an empty label for an empty series', async () => {
        vi.mocked(fetchUnitSeries).mockResolvedValue({ var: 0, series: [] });
        const res = await GET(request({ id: 'TEST01', period: 'P1' }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ success: true, data: { var: 0, label: '', series: [] } });
    });

    it('should return 400 for a missing or invalid id', async () => {
        const ids = ['', '../admin', 'A/B', 'A?x=1', 'test01', 'TEST-01', 'TEST01\n', 'A'.repeat(51)];
        for (const params of [{}, ...ids.map(id => ({ id }))]) {
            const res = await GET(request(params));
            expect(res.status, JSON.stringify(params)).toBe(400);
            expect(await res.json()).toEqual({ success: false, error: expect.any(String) });
        }
        expect(fetchUnitSeries).not.toHaveBeenCalled();
    });

    it('should return 400 for an invalid period', async () => {
        for (const period of ['P5', 'p1', 'P0', 'P0_05/01/2026_28/02/2026', 'P1&base=1', '../P1']) {
            const res = await GET(request({ id: 'TEST01', period }));
            expect(res.status, period).toBe(400);
            expect(await res.json()).toEqual({ success: false, error: expect.any(String) });
        }
        expect(fetchUnitSeries).not.toHaveBeenCalled();
    });

    it.each([
        ['impossible start date', 'P0_31-11-2026_05-12-2026'],
        ['impossible end date', 'P0_01-02-2026_29-02-2026'],
        ['inverted range', 'P0_01-03-2026_28-02-2026'],
    ])('should return 400 for an impossible date or an inverted range: %s', async (_, period) => {
        const res = await GET(request({ id: 'TEST01', period }));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ success: false, error: expect.any(String) });
        expect(fetchUnitSeries).not.toHaveBeenCalled();
    });

    it('should return a generic 502 when Skandia fails', async () => {
        vi.mocked(fetchUnitSeries).mockRejectedValue(new Error('boom: internal detail'));
        const res = await GET(request({ id: 'TEST01', period: 'P4' }));
        expect(res.status).toBe(502);
        const body = await res.json();
        expect(body).toEqual({ success: false, error: expect.any(String) });
        expect(body.error).not.toMatch(/boom|internal detail/);
    });

    it('should return 429 when rate limited', async () => {
        vi.mocked(checkRateLimit).mockReturnValue(false);
        const res = await GET(request({ id: 'TEST01', period: 'P4' }));
        expect(res.status).toBe(429);
        expect(await res.json()).toEqual({ success: false, error: expect.stringContaining('Too many requests') });
        expect(checkRateLimit).toHaveBeenCalledWith('127.0.0.1', 60, 60000);
        expect(fetchUnitSeries).not.toHaveBeenCalled();
    });
});

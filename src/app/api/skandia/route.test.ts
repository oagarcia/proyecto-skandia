// @spec src/specs/api/skandia-route.spec.md
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/skandia-funds', () => ({
    fetchPortfolios: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
    checkRateLimit: vi.fn(),
    getClientIp: vi.fn(() => '127.0.0.1'),
}));

import { GET } from './route';
import { fetchPortfolios, type SkandiaPortfolio } from '@/lib/skandia-funds';
import { checkRateLimit } from '@/lib/rate-limit';

const PORTFOLIOS: SkandiaPortfolio[] = [{
    id: 'TEST01',
    category: 'Portafolios Abiertos',
    name: 'Fondo TEST01',
    type: 'RV',
    value: '101.678',
    unitValue: 123.45,
    risk: 'Agresivo',
    returns: { daily: '0.12%', monthly: '-1.23%', sixMonths: '5.26%', yearly: '12.00%' },
}];

const request = () => new Request('http://localhost/api/skandia');

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockReturnValue(true);
    vi.mocked(fetchPortfolios).mockResolvedValue(PORTFOLIOS);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/skandia', () => {
    it('should return the portfolios', async () => {
        const res = await GET(request());
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ success: true, data: PORTFOLIOS });
    });

    it('should return a generic 502 without data when Skandia fails', async () => {
        vi.mocked(fetchPortfolios).mockRejectedValue(new Error('boom: internal detail'));
        const res = await GET(request());
        expect(res.status).toBe(502);
        const body = await res.json();
        expect(body).toEqual({ success: false, error: expect.any(String) });
        expect(body.error).not.toMatch(/boom|internal detail/);
    });

    it('should return 429 when rate limited', async () => {
        vi.mocked(checkRateLimit).mockReturnValue(false);
        const res = await GET(request());
        expect(res.status).toBe(429);
        expect(await res.json()).toEqual({ success: false, error: expect.stringContaining('Too many requests') });
        expect(checkRateLimit).toHaveBeenCalledWith('127.0.0.1', 20, 60000);
        expect(fetchPortfolios).not.toHaveBeenCalled();
    });
});

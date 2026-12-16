// @spec src/specs/api/harvest-history-route.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/auth', () => ({ getAuthorizedEmail: vi.fn() }));
vi.mock('@/lib/history-storage', () => ({ readHistory: vi.fn() }));

import { GET } from './route';
import { getAuthorizedEmail } from '@/lib/auth';
import { readHistory } from '@/lib/history-storage';

const OWNER = 'owner@example.com';
const get = (query: string) => GET(new Request(`http://localhost/api/harvest/history?${query}`));
const VALID = 'from=2026-03-01&to=2026-03-31';

beforeEach(() => {
    vi.resetAllMocks();
    for (const name of ['DATABASE_URL', 'NEXTAUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'HARVEST_ALLOWED_EMAIL']) {
        vi.stubEnv(name, 'test');
    }
    vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    vi.mocked(getAuthorizedEmail).mockResolvedValue(OWNER);
    vi.mocked(readHistory).mockResolvedValue([]);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('/api/harvest/history', () => {
    it('should return 401 without reading the history', async () => {
        vi.mocked(getAuthorizedEmail).mockResolvedValue(null);
        expect((await get(VALID)).status).toBe(401);
        expect(readHistory).not.toHaveBeenCalled();
    });

    it('should return the days of the session owner', async () => {
        const days = [{ date: '2026-03-10', before: { takenAt: '2026-03-10T13:00:00Z', contracts: [] } }];
        vi.mocked(readHistory).mockResolvedValue(days);
        const res = await get(`${VALID}&owner=other@example.com`);
        expect(readHistory).toHaveBeenCalledWith(OWNER, '2026-03-01', '2026-03-31');
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(await res.json()).toEqual({ success: true, days });
        expect((await get('from=2024-01-01&to=2024-12-31')).status).toBe(200);
    });

    it('should reject invalid or long ranges', async () => {
        for (const query of ['', 'from=2026-03-01', 'from=2026-02-30&to=2026-03-01', 'from=2026-03-02&to=2026-03-01', 'from=2025-01-01&to=2026-03-01']) {
            expect((await get(query)).status).toBe(400);
        }
        expect(readHistory).not.toHaveBeenCalled();
    });

    it('should report unreadable data', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.mocked(readHistory).mockRejectedValue(new Error('detalle interno'));
        const res = await get(VALID);
        expect(res.status).toBe(500);
        expect(await res.text()).not.toContain('interno');
    });
});

// @spec src/specs/lib/history-storage.spec.md
import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./harvest-store', () => ({ insertDay: vi.fn(), loadDay: vi.fn(), loadHistory: vi.fn(), saveDay: vi.fn() }));

import { insertDay, loadDay, loadHistory, saveDay } from './harvest-store';
import { readHistory, recordChange, recordMorning } from './history-storage';
import type { Contract } from './holdings';

const OWNER = 'owner@example.com';
const funds = [{ id: 'EQ', name: 'Acciones', type: 'RV', unitValue: 100 }];
const contracts = (units: number): Contract[] => [{ id: 'c1', alias: 'Contrato 1', holdings: [{ fundId: 'EQ', units }] }];

let rows: Map<string, string>;

beforeEach(() => {
  vi.stubEnv('HARVEST_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
  // 8 p.m. in Colombia, already the next day in UTC
  vi.useFakeTimers({ now: new Date('2026-03-11T01:00:00Z') });
  rows = new Map();
  vi.mocked(insertDay).mockImplementation(async (_owner, date, payload) => { if (!rows.has(date)) rows.set(date, payload); });
  vi.mocked(saveDay).mockImplementation(async (_owner, date, payload) => { rows.set(date, payload); });
  vi.mocked(loadDay).mockImplementation(async (_owner, date) => rows.get(date) ?? null);
  vi.mocked(loadHistory).mockImplementation(async () => [...rows].map(([date, payload]) => ({ date, payload })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const read = () => readHistory(OWNER, '2026-03-01', '2026-03-31');

describe('history-storage', () => {
  it('should store the morning record without replacing one', async () => {
    await recordMorning(OWNER, contracts(98765), funds);
    await recordMorning(OWNER, contracts(5), funds);
    expect([...rows.keys()]).toEqual(['2026-03-10']);
    expect(rows.get('2026-03-10')).not.toContain('98765');
    expect((await read())[0].before.contracts[0].holdings[0].units).toBe(98765);
  });

  it('should add the change to the record of the day', async () => {
    await recordMorning(OWNER, contracts(10), funds);
    await recordChange(OWNER, contracts(10), contracts(8), funds);
    const [day] = await read();
    expect(day.before.contracts[0].holdings[0].units).toBe(10);
    expect(day.after?.contracts[0].holdings[0].units).toBe(8);

    await recordChange(OWNER, contracts(8), contracts(10), funds);
    expect((await read())[0].after).toBeUndefined();
  });

  it('should read days back and reject a row moved to another date', async () => {
    await recordMorning(OWNER, contracts(10), funds);
    vi.setSystemTime(new Date('2026-03-11T13:00:00Z'));
    await recordMorning(OWNER, contracts(10), funds);
    expect((await read()).map(day => day.date)).toEqual(['2026-03-10', '2026-03-11']);

    rows.set('2026-03-11', rows.get('2026-03-10')!);
    await expect(read()).rejects.toThrow();
  });
});

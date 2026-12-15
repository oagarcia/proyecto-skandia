// @spec src/specs/lib/harvest-alerts.spec.md
import { describe, it, expect } from 'vitest';
import { defaultHarvestSettings as settings } from '@/config/harvest-settings';
import { addDays, type SeriesPoint } from './harvest';
import { buildMessage, findAlerts, selectPending } from './harvest-alerts';
import type { Contract, Holding } from './holdings';

const TODAY = '2026-03-01';
const funds = [
  { id: 'TEST01', name: 'Fondo Uno', type: 'RV', unitValue: 100 },
  { id: 'TEST02', name: 'Fondo Dos', type: 'RV', unitValue: 100 },
  { id: 'TEST03', name: 'Renta Fija', type: 'RF', unitValue: 100 },
];
/** Flat series that ends with the given gain */
const series = (gainPct: number): SeriesPoint[] => Array.from({ length: 60 }, (_, index) => ({
  date: addDays(TODAY, index - 59),
  value: index === 59 ? 1000 * (1 + gainPct / 100) : 1000,
}));
const contract = (holdings: Holding[], id = 'c1'): Contract => ({ id, alias: 'Contrato Privado', holdings });
const find = (contracts: Contract[], seriesById: Record<string, SeriesPoint[]>) =>
  findAlerts({ contracts, settings }, funds, seriesById, TODAY);

describe('findAlerts', () => {
  it('should find active alerts and skip snoozed ones', () => {
    const { alerts, hasData } = find([
      contract([{ fundId: 'TEST01', units: 10 }, { fundId: 'TEST02', units: 10 }, { fundId: 'TEST03', units: 10 }]),
      contract([{ fundId: 'TEST01', units: 10, snoozedUntil: '2026-03-05' }], 'c2'),
    ], { TEST01: series(6), TEST02: series(2) });
    expect(hasData).toBe(true);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ fundId: 'TEST01', fundName: 'Fondo Uno', isSinceHarvest: false });
    expect(alerts[0].gainPct).toBeCloseTo(6);
  });

  it('should report when no equity fund could be evaluated', () => {
    const contracts = [contract([{ fundId: 'TEST01', units: 10 }, { fundId: 'TEST03', units: 10 }])];
    expect(find(contracts, { TEST01: [] })).toEqual({ alerts: [], hasData: false });
    // Without equity funds there is nothing to evaluate, which is not a failure
    expect(find([contract([{ fundId: 'TEST03', units: 10 }])], {})).toEqual({ alerts: [], hasData: true });
  });
});

describe('selectPending', () => {
  const alerts = find([contract([{ fundId: 'TEST01', units: 10 }])], { TEST01: series(6) }).alerts;

  it('should notify once every seven days', () => {
    const first = selectPending(alerts, {}, TODAY);
    expect(first.pending).toEqual(alerts);
    expect(selectPending(alerts, first.notified, addDays(TODAY, 6)).pending).toEqual([]);
    expect(selectPending(alerts, first.notified, addDays(TODAY, 7)).pending).toEqual(alerts);
    expect(selectPending([], first.notified, addDays(TODAY, 6)).notified).toEqual(first.notified);
    expect(selectPending([], first.notified, addDays(TODAY, 7)).notified).toEqual({});
  });

  it('should notify again after a new harvest', () => {
    const { notified } = selectPending(alerts, {}, TODAY);
    const harvested = find(
      [contract([{ fundId: 'TEST01', units: 10, harvestedAt: addDays(TODAY, -2) }])],
      { TEST01: series(6) },
    ).alerts;
    expect(harvested[0].isSinceHarvest).toBe(true);
    expect(selectPending(harvested, notified, TODAY).pending).toEqual(harvested);
  });
});

describe('buildMessage', () => {
  it('should describe each fund once without private data', () => {
    const { alerts } = find([
      contract([{ fundId: 'TEST01', units: 1234 }, { fundId: 'TEST02', units: 10, harvestedAt: addDays(TODAY, -2) }]),
      contract([{ fundId: 'TEST01', units: 5678 }], 'c2'),
    ], { TEST01: series(6.2), TEST02: series(7) });
    expect(alerts).toHaveLength(3);
    const { title, body } = buildMessage(alerts, settings);
    expect(title).toBe('2 fondos con ganancias para asegurar');
    expect(body.match(/Fondo Uno/g)).toHaveLength(1);
    expect(body).toContain('Fondo Uno subió 6,2% en 30 días y está a 0,0% de su pico.');
    expect(body).toContain('Fondo Dos subió 7,0% desde tu último traslado');
    expect(body).toContain('márcalo en la app con «Ya lo hice»');
    expect(title + body).not.toMatch(/\$|Privado|1234|5678/);
  });
});

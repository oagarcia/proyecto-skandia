// @spec src/specs/lib/harvest.spec.md
import { describe, it, expect } from 'vitest';
import { defaultHarvestSettings, harvestSettingsLimits, type HarvestSettings } from '@/config/harvest-settings';
import { evaluateHarvest, applyHarvest, parseHarvestSettings, parseSeries, addDays, type HarvestInput } from './harvest';
import type { Contract } from './holdings';

// All balances in this file are made up.
const TODAY = '2026-12-15';
const LAST = '2026-12-14';

/** Daily series of `days` points ending on LAST, with the value given by days before the last point. */
const series = (days: number, value: (daysAgo: number) => number) =>
    Array.from({ length: days }, (_, i) => ({ date: addDays(LAST, i - days + 1), value: value(days - 1 - i) }));

const evaluate = (overrides: Partial<HarvestInput> = {}) => evaluateHarvest({
    holding: { fundId: 'TEST01', units: 10 },
    fund: { type: 'RV', unitValue: 1050 },
    // Flat at 1000, then 1050 on the last day: exactly +5%, at the peak.
    series: series(366, ago => (ago === 0 ? 1050 : 1000)),
    settings: defaultHarvestSettings,
    today: TODAY,
    ...overrides,
});

describe('evaluateHarvest', () => {
    it('should alert when the gain is exactly at the threshold', () => {
        const result = evaluate();
        expect(result.status).toBe('alert');
        expect(result.gainPct).toBeCloseTo(5);
        expect(result.drawdownPct).toBeCloseTo(0);
        expect(result.lastDate).toBe(LAST);
        // Drawdown exactly at its limit: peak 100, now 97
        const atLimit = evaluate({ series: series(366, ago => (ago === 0 ? 97 : ago === 5 ? 100 : 90)) });
        expect(atLimit.status).toBe('alert');
    });

    it('should recommend moving only the gain', () => {
        const result = evaluate();
        expect(result.balance).toBe(10500);
        expect(result.amount).toBeCloseTo(500);
        const half = evaluate({ settings: { ...defaultHarvestSettings, harvestPct: 50 } });
        expect(half.amount).toBeCloseTo(250);
    });

    it('should not alert on a rebound far from the peak', () => {
        const result = evaluate({ series: series(366, ago => (ago === 0 ? 1100 : ago > 100 ? 1500 : 1000)) });
        expect(result.status).toBe('watching');
        expect(result.gainPct).toBeCloseTo(10);
    });

    it('should not alert below the minimum gain', () => {
        expect(evaluate({ series: series(366, ago => (ago === 0 ? 1049 : 1000)) }).status).toBe('watching');
    });

    it('should not apply to funds that are not RV', () => {
        expect(evaluate({ fund: { type: 'RF', unitValue: 1050 } }).status).toBe('not-applicable');
    });

    it('should return no-data for missing, short or stale data', () => {
        expect(evaluate({ series: [] }).status).toBe('no-data');
        expect(evaluate({ series: series(30, () => 1000) }).status).toBe('no-data');
        expect(evaluate({ fund: undefined }).status).toBe('no-data');
        expect(evaluate({ fund: { type: 'RV', unitValue: 0 } }).status).toBe('no-data');
        expect(evaluate({ today: addDays(LAST, 11) }).status).toBe('no-data');
    });

    it('should measure the gain from the last harvest', () => {
        const rising = series(366, ago => (ago > 10 ? 1000 : 1100));
        expect(evaluate({ series: rising }).status).toBe('alert');
        const harvested = evaluate({ series: rising, holding: { fundId: 'TEST01', units: 10, harvestedAt: addDays(LAST, -5) } });
        expect(harvested.status).toBe('watching');
        expect(harvested.gainPct).toBeCloseTo(0);
        // Harvest registered after the last published data
        expect(evaluate({ series: rising, holding: { fundId: 'TEST01', units: 10, harvestedAt: TODAY } }).gainPct).toBeCloseTo(0);
        // An old harvest does not extend the window
        expect(evaluate({ series: rising, holding: { fundId: 'TEST01', units: 10, harvestedAt: addDays(LAST, -90) } }).status).toBe('alert');
    });

    it('should respect snoozedUntil', () => {
        const holding = (snoozedUntil: string) => ({ fundId: 'TEST01', units: 10, snoozedUntil });
        expect(evaluate({ holding: holding(addDays(TODAY, 1)) }).status).toBe('snoozed');
        expect(evaluate({ holding: holding(TODAY) }).status).toBe('alert');
    });
});

describe('applyHarvest', () => {
    const contract: Contract = { id: 'c1', alias: 'Contrato 1', holdings: [{ fundId: 'TEST01', units: 10, snoozedUntil: '2026-12-20' }] };
    const unitValues = { TEST01: 1000, SKTEMP: 500 };

    it('should move units to the target fund without mutating', () => {
        const before = structuredClone(contract);
        const once = applyHarvest(contract, 'TEST01', 2000, unitValues, 'SKTEMP', TODAY);
        expect(once.holdings).toEqual([
            { fundId: 'TEST01', units: 8, harvestedAt: TODAY },
            { fundId: 'SKTEMP', units: 4 },
        ]);
        expect(contract).toEqual(before);
        const twice = applyHarvest(once, 'TEST01', 1000, unitValues, 'SKTEMP', TODAY);
        expect(twice.holdings.map(h => h.units)).toEqual([7, 6]);
    });

    it('should cap the amount at the fund balance', () => {
        const result = applyHarvest(contract, 'TEST01', 999999, unitValues, 'SKTEMP', TODAY);
        expect(result.holdings).toEqual([{ fundId: 'SKTEMP', units: 20 }]);
    });

    it('should leave the contract unchanged when data is missing', () => {
        expect(applyHarvest(contract, 'TEST01', 100, { TEST01: 1000 }, 'SKTEMP', TODAY)).toBe(contract);
        expect(applyHarvest(contract, 'OTHER1', 100, unitValues, 'SKTEMP', TODAY)).toBe(contract);
        expect(applyHarvest(contract, 'TEST01', 0, unitValues, 'SKTEMP', TODAY)).toBe(contract);
    });
});

describe('harvest settings', () => {
    it('defaults must be within limits', () => {
        for (const key of Object.keys(defaultHarvestSettings) as (keyof HarvestSettings)[]) {
            expect(defaultHarvestSettings[key]).toBeGreaterThanOrEqual(harvestSettingsLimits[key].min);
            expect(defaultHarvestSettings[key]).toBeLessThanOrEqual(harvestSettingsLimits[key].max);
        }
    });

    it('should replace invalid settings with defaults', () => {
        expect(parseHarvestSettings(null)).toEqual(defaultHarvestSettings);
        expect(parseHarvestSettings({ minGainPct: 8, windowDays: 9999, harvestPct: '50', maxDrawdownPct: NaN }))
            .toEqual({ ...defaultHarvestSettings, minGainPct: 8 });
    });
});

describe('parseSeries', () => {
    it('should drop invalid points and sort the series', () => {
        expect(parseSeries(null)).toEqual([]);
        expect(parseSeries([
            { Date: '2026-12-02T00:00:00', Value: 1001 },
            { Date: '2026-12-01T00:00:00', Value: '1000.5' },
            { Date: 'nope', Value: 1 },
            { Date: '2026-12-03T00:00:00', Value: 0 },
            null,
        ])).toEqual([{ date: '2026-12-01', value: 1000.5 }, { date: '2026-12-02', value: 1001 }]);
    });
});

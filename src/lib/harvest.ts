import {
  defaultHarvestSettings, harvestSettingsLimits, type HarvestSettings,
} from '@/config/harvest-settings';
import type { Contract, Holding } from './holdings';

/** Older data than this is not used to recommend anything (allows for long weekends). */
export const MAX_DATA_AGE_DAYS = 10;

const EPSILON = 1e-9;

export interface SeriesPoint {
  /** YYYY-MM-DD */
  date: string;
  value: number;
}

export interface HarvestInput {
  holding: Holding;
  /** Undefined when the fund is no longer published */
  fund?: { type: string; unitValue: number };
  series: SeriesPoint[];
  settings: HarvestSettings;
  /** YYYY-MM-DD */
  today: string;
}

export type HarvestStatus = 'not-applicable' | 'no-data' | 'watching' | 'snoozed' | 'alert';

export interface HarvestEvaluation {
  status: HarvestStatus;
  balance: number;
  gainPct: number;
  drawdownPct: number;
  /** COP to move to the target fund; 0 unless the gain is positive */
  amount: number;
  lastDate?: string;
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function parseSeries(raw: unknown): SeriesPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: { Date?: unknown; Value?: unknown } | null) => ({
      date: String(item?.Date ?? '').slice(0, 10),
      value: Number(item?.Value),
    }))
    .filter(({ date, value }) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(value) && value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function evaluateHarvest({ holding, fund, series, settings, today }: HarvestInput): HarvestEvaluation {
  const balance = fund ? holding.units * fund.unitValue : 0;
  const empty = { balance, gainPct: 0, drawdownPct: 0, amount: 0 };
  if (fund && fund.type !== 'RV') return { ...empty, status: 'not-applicable' };

  const last = series.at(-1);
  if (!fund || !(fund.unitValue > 0) || !last) return { ...empty, status: 'no-data' };

  const windowStart = addDays(last.date, -settings.windowDays);
  const coversWindow = series[0].date <= windowStart;
  const isStale = last.date < addDays(today, -MAX_DATA_AGE_DAYS);
  if (!coversWindow || isStale) return { ...empty, status: 'no-data', lastDate: last.date };

  // Gains already harvested must not be recommended again.
  const baseDate = holding.harvestedAt && holding.harvestedAt > windowStart ? holding.harvestedAt : windowStart;
  const base = series.findLast(point => point.date <= baseDate) ?? series[0];
  const peak = Math.max(...series.map(point => point.value));

  const gain = last.value / base.value - 1;
  const gainPct = gain * 100;
  const drawdownPct = (1 - last.value / peak) * 100;
  const amount = gain > 0 ? balance * (gain / (1 + gain)) * (settings.harvestPct / 100) : 0;

  const triggered = gainPct >= settings.minGainPct - EPSILON && drawdownPct <= settings.maxDrawdownPct + EPSILON;
  const isSnoozed = !!holding.snoozedUntil && today < holding.snoozedUntil;
  const status = !triggered ? 'watching' : isSnoozed ? 'snoozed' : 'alert';

  return { status, balance, gainPct, drawdownPct, amount, lastDate: last.date };
}

/** The gain is measured from the last harvest when it is more recent than the window */
export function isSinceHarvest(holding: Holding, lastDate: string | undefined, settings: HarvestSettings): boolean {
  return !!holding.harvestedAt && !!lastDate && holding.harvestedAt > addDays(lastDate, -settings.windowDays);
}

export function applyHarvest(
  contract: Contract,
  fundId: string,
  amount: number,
  unitValues: Record<string, number>,
  targetId: string,
  date: string,
): Contract {
  const source = contract.holdings.find(holding => holding.fundId === fundId);
  const sourceValue = unitValues[fundId];
  const targetValue = unitValues[targetId];
  if (!source || fundId === targetId || !(sourceValue > 0) || !(targetValue > 0) || !(amount > 0)) return contract;

  const moved = Math.min(amount, source.units * sourceValue);
  const targetUnits = moved / targetValue;

  const holdings = contract.holdings
    .map((holding): Holding => {
      if (holding.fundId === fundId) return { fundId, units: holding.units - moved / sourceValue, harvestedAt: date };
      if (holding.fundId === targetId) return { ...holding, units: holding.units + targetUnits };
      return holding;
    })
    .filter(holding => holding.units > EPSILON);
  if (!holdings.some(holding => holding.fundId === targetId)) {
    holdings.push({ fundId: targetId, units: targetUnits });
  }
  return { ...contract, holdings };
}

export function parseHarvestSettings(value: unknown): HarvestSettings {
  const stored = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const settings = { ...defaultHarvestSettings };
  for (const key of Object.keys(settings) as (keyof HarvestSettings)[]) {
    const candidate = stored[key];
    const { min, max } = harvestSettingsLimits[key];
    if (typeof candidate === 'number' && candidate >= min && candidate <= max) settings[key] = candidate;
  }
  return settings;
}

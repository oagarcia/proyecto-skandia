import { isValidDate } from './validation';

export const MAX_HOLDINGS_TEXT_LENGTH = 20_000;
export const MAX_ALIAS_LENGTH = 40;

const FUND_ID_REGEX = /^[A-Z0-9_]{1,50}$/;

export interface Holding {
  fundId: string;
  units: number;
  /** YYYY-MM-DD of the last harvest: gains before it are not counted again */
  harvestedAt?: string;
  /** YYYY-MM-DD until which alerts are hidden */
  snoozedUntil?: string;
}

export interface Contract {
  id: string;
  alias: string;
  holdings: Holding[];
}

export interface CatalogFund {
  id: string;
  name: string;
  type: string;
  unitValue: number;
}

export interface ParsedRow {
  name: string;
  participation: number;
  units: number;
  unitValue: number;
  balance: number;
}

export interface ParseResult {
  rows: ParsedRow[];
  /** Rows whose units × unit value do not match the balance */
  rejected: ParsedRow[];
  /** Sum of "Participación" over every row read; far from 100 means rows are missing */
  participationTotal: number;
  error?: string;
}

// name | participation% | units (dot decimal) | $unit value | $balance (es-CO), separated by any whitespace.
// 🛡️ SENTINEL: Every repetition is bounded so pasted text cannot trigger catastrophic backtracking (ReDoS).
const ROW_REGEX = /([^\t\r\n]{1,100}?)\s{1,20}(\d{1,3}(?:\.\d{1,4})?)\s{0,5}%\s{1,20}(\d{1,15}(?:\.\d{1,10})?)\s{1,20}\$\s{0,5}([\d.]{1,20}(?:,\d{1,4})?)\s{1,20}\$\s{0,5}([\d.]{1,20}(?:,\d{1,4})?)/g;

const parsePesos = (value: string) => Number(value.replace(/\./g, '').replace(',', '.'));

export function parseHoldingsText(text: string): ParseResult {
  const result: ParseResult = { rows: [], rejected: [], participationTotal: 0 };
  // 🛡️ SENTINEL: Bound the input so a huge paste cannot freeze the browser.
  if (text.length > MAX_HOLDINGS_TEXT_LENGTH) {
    return { ...result, error: 'El texto es demasiado largo. Copia solo la tabla de Composición.' };
  }

  for (const match of text.matchAll(ROW_REGEX)) {
    const row: ParsedRow = {
      name: match[1].trim(),
      participation: Number(match[2]),
      units: Number(match[3]),
      unitValue: parsePesos(match[4]),
      balance: parsePesos(match[5]),
    };
    const tolerance = Math.max(2, row.balance * 0.001);
    const addsUp = row.units > 0 && Math.abs(row.units * row.unitValue - row.balance) <= tolerance;
    (addsUp ? result.rows : result.rejected).push(row);
    result.participationTotal += row.participation;
  }

  if (result.rows.length === 0 && result.rejected.length === 0) {
    return { ...result, error: 'No encontré fondos en el texto. Copia la tabla completa, con unidades y saldos.' };
  }
  return result;
}

const normalizeName = (name: string) => name
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toUpperCase()
  .replace(/[_\s]+/g, ' ')
  .trim()
  .replace(/^(?:FPV|FVP) /, '');

export function matchFund(row: ParsedRow, catalog: CatalogFund[]): string | null {
  const target = normalizeName(row.name);
  const byName = catalog.filter(fund => normalizeName(fund.name) === target);
  if (byName.length === 1) return byName[0].id;

  // The client portal rounds the unit value to 2 decimals.
  const byValue = (byName.length > 1 ? byName : catalog)
    .filter(fund => fund.unitValue > 0 && Math.abs(fund.unitValue - row.unitValue) <= 0.0051);
  return byValue.length === 1 ? byValue[0].id : null;
}

interface HoldingEntry {
  fundId: string;
  units: number;
}

/** Smaller drops are rounding or estimate differences, not transfers */
const MIN_UNITS_DROP = 0.005;

function sumUnits(entries: HoldingEntry[]): Map<string, number> {
  const unitsByFund = new Map<string, number>();
  for (const { fundId, units } of entries) {
    unitsByFund.set(fundId, (unitsByFund.get(fundId) ?? 0) + units);
  }
  return unitsByFund;
}

/** Equity funds that seem to have moved gains to the target since the last import. The user confirms them. */
export function detectHarvested(
  previous: Holding[], next: HoldingEntry[], equityIds: ReadonlySet<string>, targetId: string,
): string[] {
  const before = sumUnits(previous);
  const after = sumUnits(next);
  if ((after.get(targetId) ?? 0) <= (before.get(targetId) ?? 0)) return [];
  return [...after]
    .filter(([fundId, units]) => equityIds.has(fundId) && units <= (before.get(fundId) ?? 0) * (1 - MIN_UNITS_DROP))
    .map(([fundId]) => fundId);
}

export function buildHoldings(
  entries: HoldingEntry[], previous: Holding[] = [], harvested?: { fundIds: string[]; date: string },
): Holding[] {
  return Array.from(sumUnits(entries), ([fundId, units]): Holding => {
    if (harvested?.fundIds.includes(fundId)) return { fundId, units, harvestedAt: harvested.date };
    return { ...previous.find(holding => holding.fundId === fundId), fundId, units };
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function parseStoredHolding(value: unknown): Holding | null {
  if (!isRecord(value)) return null;
  const { fundId, units, harvestedAt, snoozedUntil } = value;
  // 🛡️ SENTINEL: Stored IDs end up in the /api/skandia/series URL, so they are validated like any other input.
  if (typeof fundId !== 'string' || !FUND_ID_REGEX.test(fundId)) return null;
  if (typeof units !== 'number' || !Number.isFinite(units) || units <= 0) return null;

  const holding: Holding = { fundId, units };
  if (typeof harvestedAt === 'string' && isValidDate(harvestedAt)) holding.harvestedAt = harvestedAt;
  if (typeof snoozedUntil === 'string' && isValidDate(snoozedUntil)) holding.snoozedUntil = snoozedUntil;
  return holding;
}

export function parseStoredContracts(value: unknown): Contract[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.alias !== 'string' || !Array.isArray(item.holdings)) {
      return [];
    }
    const holdings = item.holdings.map(parseStoredHolding).filter(holding => holding !== null);
    return [{ id: item.id, alias: item.alias.slice(0, MAX_ALIAS_LENGTH), holdings }];
  });
}

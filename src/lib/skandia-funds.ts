import { parseSeries, type SeriesPoint } from './harvest';
import type { CatalogFund } from './holdings';
import { isValidDate } from './validation';

// The API behind https://www.skandia.co/rentabilidades (undocumented). If it stops answering,
// look for the new host in that page's iframe.
export const SKANDIA_ORIGIN = 'https://rentabilidades-agatefbyfyd2bhfv.a02.azurefd.net';
const FUND_ID_REGEX = /^[A-Z0-9_]{1,50}$/;
const CUSTOM_PERIOD_REGEX = /^P0_(\d{2}-\d{2}-\d{4})_(\d{2}-\d{2}-\d{4})$/;
const PERIOD_DAYS = new Map([['P1', '1'], ['P2', '30'], ['P3', '180'], ['P4', '365']]);
const RISK_NAMES = new Map([['1', 'Conservador'], ['2', 'Moderado'], ['3', 'Agresivo']]);

type Numeric = string | number | null;

// Only the fields this app reads. The API is external: all but the names and IDs may be missing.
export interface SkandiaCatalogPortfolio {
  id: string;
  longName: string;
  clasification?: string | null;
  profileRisk?: Numeric;
  lastClose?: Numeric;
  /** Millions of COP */
  fundValue?: Numeric;
  /** Unit value change in %. Not the same as day1, day30…, which are annualized rates */
  unitValueDay1?: Numeric;
  unitValueDay30?: Numeric;
  unitValueDay180?: Numeric;
  unitValueDay365?: Numeric;
}

export interface SkandiaCatalogProduct {
  id: string;
  origen?: string | null;
  productName: string;
  portfolios?: SkandiaCatalogPortfolio[] | null;
}

export type SkandiaCatalog = { categoryName: string; products?: SkandiaCatalogProduct[] | null }[];

export interface SkandiaPortfolio {
  id: string;
  category: string;
  name: string;
  type: string;
  value: string;
  unitValue: number;
  risk: string;
  returns: { daily: string; monthly: string; sixMonths: string; yearly: string };
}

export interface SeriesQuery {
  periodo: string;
  fechaIni: string;
  fechaFin: string;
}

export interface UnitSeries {
  var: number;
  series: { Date: string; Value: number }[];
}

export function requestSkandia(path: string, timeoutMs = 15_000): Promise<Response> {
  return fetch(`${SKANDIA_ORIGIN}${path}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
    // 🛡️ SENTINEL: Redirects are refused so the API cannot send this server to another host (SSRF).
    redirect: 'error',
    cache: 'no-store',
    // 🛡️ SENTINEL: Timeout prevents hanging requests (DoS).
    signal: AbortSignal.timeout(timeoutMs),
  });
}

// Only the first category (Skandia Pensiones y Cesantías S.A.) is used across the app.
const listFunds = (catalog: SkandiaCatalog) => (catalog[0]?.products ?? [])
  .flatMap(product => (product.portfolios ?? []).map(fund => ({ product, fund })));

const toNumber = (value: Numeric | undefined) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

// Exact on purpose: the UI sorts and colours with this value, and rounds only to display it.
const formatReturn = (value: Numeric | undefined) => `${toNumber(value)}%`;

const formatMillions = (value: Numeric | undefined) =>
  new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(toNumber(value));

export async function fetchCatalog(timeoutMs?: number): Promise<SkandiaCatalog> {
  const response = await requestSkandia('/api', timeoutMs);
  if (!response.ok) throw new Error(`Skandia catalog failed with status ${response.status}`);
  const catalog: unknown = await response.json();
  if (!Array.isArray(catalog) || listFunds(catalog).length === 0) throw new Error('Skandia catalog has no funds');
  return catalog;
}

export async function fetchPortfolios(): Promise<SkandiaPortfolio[]> {
  return listFunds(await fetchCatalog()).map(({ product, fund }) => ({
    id: fund.id,
    category: product.productName,
    name: fund.longName,
    type: fund.clasification || 'Unknown',
    value: formatMillions(fund.fundValue),
    unitValue: toNumber(fund.lastClose),
    risk: RISK_NAMES.get(String(fund.profileRisk)) ?? 'Unknown',
    returns: {
      daily: formatReturn(fund.unitValueDay1),
      monthly: formatReturn(fund.unitValueDay30),
      sixMonths: formatReturn(fund.unitValueDay180),
      yearly: formatReturn(fund.unitValueDay365),
    },
  }));
}

export async function fetchFunds(timeoutMs?: number): Promise<CatalogFund[]> {
  return listFunds(await fetchCatalog(timeoutMs)).map(({ fund }) => ({
    id: fund.id,
    name: fund.longName,
    type: fund.clasification ?? '',
    unitValue: toNumber(fund.lastClose),
  }));
}

// DD-MM-YYYY → YYYY-MM-DD
const toIsoDate = (date: string) => date.split('-').reverse().join('-');

export function parseSeriesPeriod(period: string): SeriesQuery | null {
  const periodo = PERIOD_DAYS.get(period);
  if (periodo) return { periodo, fechaIni: '', fechaFin: '' };

  const range = CUSTOM_PERIOD_REGEX.exec(period);
  if (!range) return null;
  const [, fechaIni, fechaFin] = range;
  const [from, to] = [fechaIni, fechaFin].map(toIsoDate);
  // The API answers an impossible date with the last days instead of an error.
  if (!isValidDate(from) || !isValidDate(to) || from > to) return null;
  return { periodo: '0', fechaIni, fechaFin };
}

export async function fetchUnitSeries(fundId: string, period: string): Promise<UnitSeries> {
  const query = parseSeriesPeriod(period);
  // 🛡️ SENTINEL: The ID becomes part of the URL path (path traversal / SSRF).
  if (!FUND_ID_REGEX.test(fundId) || !query) throw new Error('Invalid fund ID or period');
  const response = await requestSkandia(`/api/unit/${fundId}?${new URLSearchParams({ ...query, base: '1000' })}`);
  if (!response.ok) throw new Error(`Skandia series failed with status ${response.status}`);
  const data = await response.json();
  return { var: toNumber(data?.var), series: Array.isArray(data?.series) ? data.series : [] };
}

export async function fetchSeries(fundId: string): Promise<SeriesPoint[]> {
  try {
    return parseSeries((await fetchUnitSeries(fundId, 'P4')).series);
  } catch {
    return [];
  }
}

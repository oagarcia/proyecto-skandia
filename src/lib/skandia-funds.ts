import { parseSeries, type SeriesPoint } from './harvest';
import type { CatalogFund } from './holdings';
import { parsePortfolioCatalog } from './pdf-scraper';

const PORTAL = 'https://portal.skandia.com.co';
const FUND_ID_REGEX = /^[A-Z0-9_]{1,50}$/;

// 🛡️ SENTINEL: Timeout prevents hanging requests (DoS); redirects are refused so the portal
// cannot send this server to another host (SSRF).
const request = (path: string, timeoutMs = 15_000) => fetch(`${PORTAL}${path}`, {
  headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
  redirect: 'error',
  cache: 'no-store',
  signal: AbortSignal.timeout(timeoutMs),
});

export async function fetchFunds(timeoutMs?: number): Promise<CatalogFund[]> {
  const response = await request('/om.rentabilidades.pl/oldmutual', timeoutMs);
  if (!response.ok) throw new Error(`Skandia catalog failed with status ${response.status}`);

  // Only the first category, same scope as /api/skandia
  const products = parsePortfolioCatalog(await response.text())?.[0]?.Products ?? [];
  const funds = products.flatMap(product => product.Portfolios ?? []).map(fund => ({
    id: fund.Id,
    name: fund.LongName,
    type: String(fund.Clasification ?? ''),
    unitValue: Number(fund.LastClose) || 0,
  }));
  if (funds.length === 0) throw new Error('Skandia catalog has no funds');
  return funds;
}

export async function fetchSeries(fundId: string): Promise<SeriesPoint[]> {
  // 🛡️ SENTINEL: The ID becomes part of the URL path.
  if (!FUND_ID_REGEX.test(fundId)) return [];
  try {
    const response = await request(`/OM.Rentabilidades.PL/Skandia/GetSeries/${fundId}/P4/0`);
    return response.ok ? parseSeries((await response.json())?.Series) : [];
  } catch {
    return [];
  }
}

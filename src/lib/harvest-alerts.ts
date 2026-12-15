import type { HarvestSettings } from '@/config/harvest-settings';
import { addDays, evaluateHarvest, isSinceHarvest, type SeriesPoint } from './harvest';
import type { HarvestState } from './harvest-api';
import type { CatalogFund } from './holdings';

export const REPEAT_AFTER_DAYS = 7;

export interface FundAlert {
  /** Identifies contract, fund and last harvest */
  key: string;
  fundId: string;
  fundName: string;
  gainPct: number;
  drawdownPct: number;
  isSinceHarvest: boolean;
}

export interface AlertMessage {
  title: string;
  body: string;
}

const decimal = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** YYYY-MM-DD in Colombia; the server runs in UTC */
export const getColombiaDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

export function findAlerts(
  { contracts, settings }: HarvestState,
  funds: CatalogFund[],
  seriesById: Record<string, SeriesPoint[]>,
  today: string,
): { alerts: FundAlert[]; hasData: boolean } {
  const fundById = new Map(funds.map(fund => [fund.id, fund]));
  const evaluated = contracts.flatMap(contract => contract.holdings.map(holding => {
    const fund = fundById.get(holding.fundId);
    const series = seriesById[holding.fundId] ?? [];
    return { contract, holding, fund, evaluation: evaluateHarvest({ holding, fund, series, settings, today }) };
  })).filter(({ evaluation }) => evaluation.status !== 'not-applicable');

  const alerts = evaluated
    .filter(({ evaluation }) => evaluation.status === 'alert')
    .map(({ contract, holding, fund, evaluation }): FundAlert => ({
      key: [contract.id, holding.fundId, holding.harvestedAt ?? ''].join('|'),
      fundId: holding.fundId,
      fundName: fund?.name ?? holding.fundId,
      gainPct: evaluation.gainPct,
      drawdownPct: evaluation.drawdownPct,
      isSinceHarvest: isSinceHarvest(holding, evaluation.lastDate, settings),
    }));
  const hasData = evaluated.length === 0 || evaluated.some(({ evaluation }) => evaluation.status !== 'no-data');
  return { alerts, hasData };
}

/** `notified` maps each alert key to the date it was last sent */
export function selectPending(alerts: FundAlert[], notified: Record<string, string>, today: string) {
  const recent = Object.fromEntries(
    Object.entries(notified).filter(([, date]) => addDays(date, REPEAT_AFTER_DAYS) > today),
  );
  const pending = alerts.filter(alert => !(alert.key in recent));
  return { pending, notified: { ...recent, ...Object.fromEntries(pending.map(alert => [alert.key, today])) } };
}

// 🛡️ SENTINEL: No amounts, balances or contract names. The message goes through third parties
// (email and push services) and is visible on the lock screen.
export function buildMessage(alerts: FundAlert[], settings: HarvestSettings): AlertMessage {
  const funds = [...new Map(alerts.map(alert => [alert.fundId, alert])).values()];
  const lines = funds.map(fund => {
    const period = fund.isSinceHarvest ? 'desde tu último traslado' : `en ${settings.windowDays} días`;
    return `${fund.fundName} subió ${decimal.format(fund.gainPct)}% ${period} y está a ${decimal.format(fund.drawdownPct)}% de su pico.`;
  });
  return {
    title: funds.length === 1 ? 'Un fondo con ganancias para asegurar' : `${funds.length} fondos con ganancias para asegurar`,
    body: [
      ...lines,
      'Abre la app para ver cuánto mover a Liquidez Col. Cuando hagas el traslado, márcalo en la app con «Ya lo hice».',
    ].join('\n'),
  };
}

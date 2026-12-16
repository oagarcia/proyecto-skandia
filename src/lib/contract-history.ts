import type { CatalogFund, Contract } from './holdings';

export interface CapturedHolding {
  fundId: string;
  name: string;
  units: number;
  /** Null when Skandia does not publish the fund */
  unitValue: number | null;
}

export interface CapturedContract {
  id: string;
  alias: string;
  holdings: CapturedHolding[];
}

export interface Capture {
  /** ISO date and time */
  takenAt: string;
  contracts: CapturedContract[];
}

export interface HistoryDay {
  /** YYYY-MM-DD in Colombia */
  date: string;
  /** First state of the day */
  before: Capture;
  /** Latest state, only when the units changed during the day */
  after?: Capture;
}

export type MovementKind =
  | 'transfer' | 'contribution' | 'withdrawal' | 'adjustment' | 'contract-added' | 'contract-removed';

export const movementLabels: Record<MovementKind, string> = {
  transfer: 'Traslado',
  contribution: 'Aporte',
  withdrawal: 'Retiro',
  adjustment: 'Saldos ajustados',
  'contract-added': 'Contrato agregado',
  'contract-removed': 'Contrato quitado',
};

export interface Movement {
  contractId: string;
  alias: string;
  kind: MovementKind;
  /** Funds affected. The amount is signed, and null when the unit value is unknown */
  funds: { fundId: string; name: string; isIncrease: boolean; amount: number | null }[];
}

/** Smaller unit changes are rounding or estimate differences */
const MIN_UNITS_CHANGE = 0.005;
/** A fund is also affected when it moved this share of the largest amount */
const MIN_AMOUNT_SHARE = 0.05;

export const getLatest = (day: HistoryDay): Capture => day.after ?? day.before;

export function buildCapture(contracts: Contract[], funds: CatalogFund[], takenAt: string): Capture {
  const fundById = new Map(funds.map(fund => [fund.id, fund]));
  return {
    takenAt,
    contracts: contracts.map(({ id, alias, holdings }) => ({
      id,
      alias,
      holdings: holdings.map(({ fundId, units }) => {
        const fund = fundById.get(fundId);
        return { fundId, name: fund?.name ?? fundId, units, unitValue: fund && fund.unitValue > 0 ? fund.unitValue : null };
      }),
    })),
  };
}

type WithUnits = { id: string; holdings: { fundId: string; units: number }[] }[];

export function hasSameUnits(a: WithUnits, b: WithUnits): boolean {
  const serialize = (contracts: WithUnits) => JSON.stringify(
    contracts
      .map(({ id, holdings }) => [id, ...holdings.map(({ fundId, units }) => `${fundId}:${units.toPrecision(12)}`).sort()])
      .sort((x, y) => x[0].localeCompare(y[0])),
  );
  return serialize(a) === serialize(b);
}

export function updateDay(day: HistoryDay | null, date: string, previous: Capture | null, next: Capture): HistoryDay {
  const before = day?.before ?? previous ?? next;
  return hasSameUnits(before.contracts, next.contracts) ? { date, before } : { date, before, after: next };
}

function compareContract(before: CapturedContract, after: CapturedContract): Movement | null {
  const beforeById = new Map(before.holdings.map(holding => [holding.fundId, holding]));
  const afterById = new Map(after.holdings.map(holding => [holding.fundId, holding]));
  const changes = [...new Set([...beforeById.keys(), ...afterById.keys()])].flatMap(fundId => {
    const old = beforeById.get(fundId);
    const current = afterById.get(fundId);
    const delta = (current?.units ?? 0) - (old?.units ?? 0);
    if (delta === 0) return [];
    const unitValue = current?.unitValue ?? old?.unitValue ?? null;
    return [{
      fundId,
      name: (current ?? old)!.name,
      isIncrease: delta > 0,
      amount: unitValue === null ? null : delta * unitValue,
      isLarge: Math.abs(delta) >= MIN_UNITS_CHANGE * Math.max(current?.units ?? 0, old?.units ?? 0),
    }];
  });
  if (changes.length === 0) return null;

  const largest = Math.max(0, ...changes.filter(change => change.isLarge).map(change => Math.abs(change.amount ?? 0)));
  const funds = changes
    // Both sides of a transfer move the same money, even if it is a tiny part of a large fund
    .filter(change => change.isLarge || (largest > 0 && Math.abs(change.amount ?? 0) >= largest * MIN_AMOUNT_SHARE))
    .map(({ fundId, name, isIncrease, amount }) => ({ fundId, name, isIncrease, amount }));
  const hasIncrease = funds.some(fund => fund.isIncrease);
  const hasDecrease = funds.some(fund => !fund.isIncrease);
  const kind = hasIncrease && hasDecrease ? 'transfer'
    : hasIncrease ? 'contribution'
      : hasDecrease ? 'withdrawal' : 'adjustment';
  return { contractId: after.id, alias: after.alias, kind, funds };
}

export function describeChanges({ before, after }: HistoryDay): Movement[] {
  if (!after) return [];
  const whole = (contract: CapturedContract, kind: MovementKind): Movement =>
    ({ contractId: contract.id, alias: contract.alias, kind, funds: [] });
  const removed = before.contracts
    .filter(contract => !after.contracts.some(other => other.id === contract.id))
    .map(contract => whole(contract, 'contract-removed'));
  const others = after.contracts.map(contract => {
    const old = before.contracts.find(other => other.id === contract.id);
    return old ? compareContract(old, contract) : whole(contract, 'contract-added');
  }).filter(movement => movement !== null);
  return [...others, ...removed];
}

export function summarizeCapture(capture: Capture) {
  const contracts = capture.contracts.map(({ id, alias, holdings }) => {
    const total = holdings.reduce((sum, { units, unitValue }) => sum + units * (unitValue ?? 0), 0);
    return {
      id,
      alias,
      total,
      isComplete: holdings.every(holding => holding.unitValue !== null),
      holdings: holdings.map(holding => {
        const balance = holding.unitValue === null ? null : holding.units * holding.unitValue;
        return { ...holding, balance, share: balance === null || total === 0 ? null : (balance / total) * 100 };
      }).sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0)),
    };
  });
  return {
    contracts,
    total: contracts.reduce((sum, contract) => sum + contract.total, 0),
    isComplete: contracts.every(contract => contract.isComplete),
  };
}

export type CaptureSummary = ReturnType<typeof summarizeCapture>;

// @spec src/specs/lib/contract-history.spec.md
import { describe, it, expect } from 'vitest';
import { buildCapture, describeChanges, summarizeCapture, updateDay } from './contract-history';
import type { Contract } from './holdings';

const DATE = '2026-03-10';
const funds = [
  { id: 'EQ', name: 'Acciones', type: 'RV', unitValue: 100 },
  { id: 'CASH', name: 'Liquidez', type: 'RF', unitValue: 10 },
];
const contract = (units: Record<string, number>, id = 'c1'): Contract =>
  ({ id, alias: `Alias ${id}`, holdings: Object.entries(units).map(([fundId, value]) => ({ fundId, units: value })) });
const capture = (...contracts: Contract[]) => buildCapture(contracts, funds, '2026-03-10T13:00:00Z');
const changes = (before: Record<string, number>, after: Record<string, number>) =>
  describeChanges({ date: DATE, before: capture(contract(before)), after: capture(contract(after)) });

describe('captures', () => {
  it('should add up balances, shares and totals', () => {
    const summary = summarizeCapture(capture(contract({ CASH: 25, EQ: 7.5 }), contract({ EQ: 2 }, 'c2')));
    expect(summary).toMatchObject({ total: 1200, isComplete: true });
    expect(summary.contracts.map(item => item.total)).toEqual([1000, 200]);
    expect(summary.contracts[0].holdings).toMatchObject([
      { fundId: 'EQ', name: 'Acciones', units: 7.5, unitValue: 100, balance: 750, share: 75 },
      { fundId: 'CASH', balance: 250, share: 25 },
    ]);
  });

  it('should keep unpublished funds without a value', () => {
    const summary = summarizeCapture(capture(contract({ EQ: 1, OLD: 5 })));
    expect(summary).toMatchObject({ total: 100, isComplete: false });
    expect(summary.contracts[0].holdings[1]).toMatchObject({ name: 'OLD', unitValue: null, balance: null, share: null });
  });
});

describe('updateDay', () => {
  const [a, b, c] = [10, 9, 8].map(EQ => capture(contract({ EQ, CASH: 100 })));

  it('should keep the first and the latest state of the day', () => {
    const first = updateDay({ date: DATE, before: a }, DATE, a, b);
    expect(first).toEqual({ date: DATE, before: a, after: b });
    expect(updateDay(first, DATE, b, c)).toEqual({ date: DATE, before: a, after: c });
  });

  it('should use the previous portfolio when the day has no record', () => {
    expect(updateDay(null, DATE, a, b)).toEqual({ date: DATE, before: a, after: b });
    expect(updateDay(null, DATE, null, b)).toEqual({ date: DATE, before: b });
  });

  it('should drop the after state when the change is undone', () => {
    expect(updateDay({ date: DATE, before: a, after: b }, DATE, b, a)).toEqual({ date: DATE, before: a });
  });
});

describe('describeChanges', () => {
  it('should tell transfers, contributions and withdrawals apart', () => {
    expect(changes({ EQ: 10, CASH: 100 }, { EQ: 9, CASH: 110 })).toEqual([{
      contractId: 'c1', alias: 'Alias c1', kind: 'transfer', funds: [
        { fundId: 'EQ', name: 'Acciones', isIncrease: false, amount: -100 },
        { fundId: 'CASH', name: 'Liquidez', isIncrease: true, amount: 100 },
      ],
    }]);
    expect(changes({ EQ: 10 }, { EQ: 11 })[0].kind).toBe('contribution');
    expect(changes({ EQ: 10 }, { EQ: 9 })[0].kind).toBe('withdrawal');
    // The whole fund was moved, so it is no longer in the contract
    expect(changes({ EQ: 1, CASH: 1 }, { CASH: 11 })[0]).toMatchObject({ kind: 'transfer', funds: [{ fundId: 'EQ', amount: -100 }, {}] });
    expect(describeChanges({ date: DATE, before: capture(contract({ EQ: 1 })) })).toEqual([]);
  });

  it('should include the large fund of a small transfer', () => {
    const [movement] = changes({ EQ: 10, CASH: 100_000 }, { EQ: 9, CASH: 100_010 });
    expect(movement.kind).toBe('transfer');
    expect(movement.funds.map(fund => fund.fundId)).toEqual(['EQ', 'CASH']);
  });

  it('should report tiny differences as an adjustment', () => {
    expect(changes({ EQ: 10, CASH: 100 }, { EQ: 10.001, CASH: 99.99 })).toMatchObject([{ kind: 'adjustment', funds: [] }]);
  });

  it('should report added and removed contracts', () => {
    const day = { date: DATE, before: capture(contract({ EQ: 1 })), after: capture(contract({ EQ: 1 }, 'c2')) };
    expect(describeChanges(day).map(({ contractId, kind }) => [contractId, kind]))
      .toEqual([['c2', 'contract-added'], ['c1', 'contract-removed']]);
  });
});

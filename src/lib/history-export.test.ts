// @spec src/specs/lib/history-export.spec.md
import { describe, it, expect } from 'vitest';
import type { Capture, HistoryDay } from './contract-history';
import { addDays } from './harvest';
import { getExportRanges, HISTORY_START, toCsv } from './history-export';

const capture = (units: Record<string, number>, alias = 'Contrato 1', unitValue: number | null = 100.5): Capture => ({
  takenAt: '2026-12-20T13:05:00Z',
  contracts: [{
    id: 'c1', alias, holdings: Object.entries(units).map(([fundId, value]) => ({ fundId, name: `Fondo ${fundId}`, units: value, unitValue })),
  }],
});
const rows = (...days: HistoryDay[]) => toCsv(days).slice(1).trim().split('\r\n').map(line => line.slice(1, -1).split('";"'));

describe('getExportRanges', () => {
  it('should cover every day in bounded ranges', () => {
    expect(getExportRanges(HISTORY_START)).toEqual([{ from: HISTORY_START, to: HISTORY_START }]);
    const today = addDays(HISTORY_START, 900);
    const ranges = getExportRanges(today);
    expect(ranges).toHaveLength(3);
    expect(ranges[0].from).toBe(HISTORY_START);
    expect(ranges[2].to).toBe(today);
    ranges.forEach(({ from, to }, index) => {
      expect(to <= addDays(from, 365)).toBe(true);
      if (index > 0) expect(from).toBe(addDays(ranges[index - 1].to, 1));
    });
  });
});

describe('toCsv', () => {
  it('should write one row per fund', () => {
    expect(toCsv([]).startsWith('﻿"Fecha";')).toBe(true);
    const [header, first, second] = rows({ date: '2026-12-20', before: capture({ A: 7.5, B: 2.5 }) });
    expect(header).toHaveLength(first.length);
    expect(first).toEqual([
      '2026-12-20', 'Registro', '08:05', 'Contrato 1', 'A', 'Fondo A', '7,5', '100,5', '753,75', '75', '1005', '1005', 'Sí', '',
    ]);
    expect(second.slice(4, 10)).toEqual(['B', 'Fondo B', '2,5', '100,5', '251,25', '25']);
  });

  it('should include both states of a day with movements', () => {
    const [, ...lines] = rows({ date: '2026-12-20', before: capture({ A: 10, B: 5 }), after: capture({ A: 9, B: 6 }) });
    expect(lines.map(line => [line[1], line[4], line[6]])).toEqual([
      ['Antes', 'A', '10'], ['Antes', 'B', '5'], ['Después', 'A', '9'], ['Después', 'B', '6'],
    ]);
    expect(lines[0].at(-1)).toBe('Traslado en Contrato 1: baja Fondo A, sube Fondo B');
  });

  it('should leave unknown values empty', () => {
    const [, line] = rows({ date: '2026-12-20', before: capture({ A: 1 }, 'Contrato 1', null) });
    expect(line.slice(6, 10)).toEqual(['1', '', '', '']);
    expect(line[12]).toBe('No');
  });

  it('should neutralize formulas and escape quotes', () => {
    const csv = toCsv([{ date: '2026-12-20', before: capture({ A: 1 }, '=HYPERLINK("x")') }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

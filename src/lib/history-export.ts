import { describeChanges, movementLabels, summarizeCapture, type HistoryDay, type Movement } from './contract-history';
import { addDays } from './harvest';

/** No record can be older than the feature */
export const HISTORY_START = '2026-12-01';
/** Limit of /api/harvest/history */
const MAX_RANGE_DAYS = 366;

export function getExportRanges(today: string): { from: string; to: string }[] {
  const ranges = [];
  for (let from = HISTORY_START; from <= today; from = addDays(from, MAX_RANGE_DAYS)) {
    const end = addDays(from, MAX_RANGE_DAYS - 1);
    ranges.push({ from, to: end < today ? end : today });
  }
  return ranges;
}

const header = [
  'Fecha', 'Momento', 'Hora', 'Contrato', 'Código', 'Fondo', 'Unidades', 'Valor unidad', 'Saldo',
  '% del contrato', 'Total contrato', 'Gran total', 'Total completo', 'Movimientos',
];

const formatNumber = (value: number | null, decimals: number) =>
  (value === null ? '' : String(Number(value.toFixed(decimals))).replace('.', ','));
// 🛡️ SENTINEL: A leading apostrophe stops spreadsheets from running names as formulas (CSV injection).
const formatText = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);
const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

function describeMovement({ kind, alias, funds }: Movement): string {
  const changes = funds.map(fund => `${fund.isIncrease ? 'sube' : 'baja'} ${fund.name}`).join(', ');
  return changes ? `${movementLabels[kind]} en ${alias}: ${changes}` : `${movementLabels[kind]}: ${alias}`;
}

export function toCsv(days: HistoryDay[]): string {
  const lines = days.flatMap(day => {
    const movements = describeChanges(day).map(describeMovement).join(' | ');
    const states = day.after
      ? [{ name: 'Antes', capture: day.before }, { name: 'Después', capture: day.after }]
      : [{ name: 'Registro', capture: day.before }];
    return states.flatMap(({ name, capture }) => {
      const summary = summarizeCapture(capture);
      return summary.contracts.flatMap(contract => contract.holdings.map(holding => [
        day.date, name, formatTime(capture.takenAt), formatText(contract.alias), holding.fundId, formatText(holding.name),
        formatNumber(holding.units, 8), formatNumber(holding.unitValue, 8), formatNumber(holding.balance, 2), formatNumber(holding.share, 4),
        formatNumber(contract.total, 2), formatNumber(summary.total, 2), summary.isComplete ? 'Sí' : 'No', movements,
      ]));
    });
  });
  const csv = [header, ...lines].map(cells => cells.map(cell => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\r\n');
  // The byte order mark makes Excel read the accents correctly
  return `﻿${csv}\r\n`;
}

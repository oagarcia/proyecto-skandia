'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronRight, Download, History, RefreshCw } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  describeChanges, getLatest, movementLabels, summarizeCapture,
  type Capture, type CaptureSummary, type HistoryDay, type Movement,
} from '@/lib/contract-history';
import { addDays } from '@/lib/harvest';
import { getColombiaDate } from '@/lib/harvest-alerts';
import { getExportRanges, toCsv } from '@/lib/history-export';
import AccessNotice, { SignOutButton } from './AccessNotice';
import { formatDate, percent, pesos, TOTAL_TITLE } from './format';
import { useSharedHarvestStore } from './HarvestStoreProvider';

const ranges = [
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
  { days: 365, label: '1 año' },
];
const DAYS_PER_PAGE = 30;

// Checked for contrast and color blindness on the app background
const TOTAL_COLOR = '#10b981';
const CONTRACT_COLORS = ['#3987e5', '#c98500', '#9887ef', '#e24d8b'];

const units = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });
const unitPrice = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactPesos = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 });
// The invisible joiner keeps the sign and the amount on the same line
const signedPesos = (value: number) => `${value > 0 ? '+\u2060' : value < 0 ? '−\u2060' : ''}${pesos.format(Math.abs(value))}`;
const shortDate = (time: number) => new Date(time).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

interface DayRow {
  day: HistoryDay;
  summary: CaptureSummary;
  movements: Movement[];
  /** Difference with the previous record, null when it cannot be compared */
  change: number | null;
}

function buildRows(days: HistoryDay[]): DayRow[] {
  const summaries = days.map(day => summarizeCapture(getLatest(day)));
  return days.map((day, index) => {
    const summary = summaries[index];
    const previous = summaries[index - 1];
    return {
      day,
      summary,
      movements: describeChanges(day),
      change: previous?.isComplete && summary.isComplete ? summary.total - previous.total : null,
    };
  });
}

const Change = ({ value, base }: { value: number | null; base?: number }) => {
  if (value === null) return <span className="text-slate-500">—</span>;
  const color = Math.round(value) === 0 ? 'text-slate-400' : value > 0 ? 'text-emerald-400' : 'text-red-400';
  return (
    <span className={`tabular-nums ${color}`}>
      {signedPesos(value)}{!!base && ` (${percent((value / base) * 100)})`}
    </span>
  );
};

// --- Summary ---------------------------------------------------------------
const SummaryTiles = ({ rows }: { rows: DayRow[] }) => {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const compare = (current: { total: number; isComplete: boolean }, initial?: { total: number; isComplete: boolean }) =>
    (rows.length > 1 && initial?.isComplete && current.isComplete ? current.total - initial.total : null);
  const tiles = [
    { id: 'total', label: TOTAL_TITLE, current: last.summary, initial: first.summary },
    ...last.summary.contracts.map(contract => ({
      id: contract.id, label: contract.alias, current: contract, initial: first.summary.contracts.find(other => other.id === contract.id),
    })),
  ];
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {tiles.map(({ id, label, current, initial }) => (
        <div key={id} className="bg-slate-900/50 border border-white/10 rounded-xl p-4">
          <dt className="text-sm text-slate-400">{label}</dt>
          <dd className="text-2xl font-bold mt-1">{pesos.format(current.total)}</dd>
          <dd className="text-xs text-slate-400 mt-1">
            {rows.length > 1
              ? <><Change value={compare(current, initial)} base={initial?.total} /> desde el {formatDate(first.day.date)}</>
              : `Registrado el ${formatDate(last.day.date)}`}
          </dd>
          {!current.isComplete && <dd className="text-xs text-yellow-400 mt-1">Total incompleto</dd>}
        </div>
      ))}
    </dl>
  );
};

// --- Chart -----------------------------------------------------------------
interface ChartPoint {
  time: number;
  movement: string;
  [series: string]: number | string | null;
}

const HistoryChart = ({ rows, contracts }: { rows: DayRow[]; contracts: { id: string; alias: string }[] }) => {
  const data = rows.map(({ day, summary, movements }): ChartPoint => ({
    time: Date.parse(day.date),
    movement: [...new Set(movements.map(({ kind }) => movementLabels[kind]))].join(', '),
    // An incomplete total would look like a loss
    total: summary.isComplete ? summary.total : null,
    ...Object.fromEntries(contracts.map(({ id }) => {
      const contract = summary.contracts.find(other => other.id === id);
      return [id, contract?.isComplete ? contract.total : null];
    })),
  }));
  const series = [
    { key: 'total', name: 'Gran total', color: TOTAL_COLOR },
    ...contracts.map(({ id, alias }, index) => ({ key: id, name: alias, color: CONTRACT_COLORS[index % CONTRACT_COLORS.length] })),
  ];

  return (
    <figure className="bg-slate-900 border border-white/10 rounded-xl p-4">
      <figcaption className="text-sm text-slate-400 mb-3">
        Total por día. Los puntos marcan días con traslados, aportes u otros cambios. Cada valor está en la lista de abajo.
      </figcaption>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#ffffff14" />
            <XAxis
              dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={shortDate}
              ticks={data.length <= 6 ? data.map(point => point.time) : undefined}
              minTickGap={24} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false}
            />
            <YAxis
              width={64} domain={['auto', 'auto']} tickFormatter={value => compactPesos.format(value)}
              stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false}
            />
            <Tooltip
              cursor={{ stroke: '#94a3b8', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as ChartPoint | undefined;
                if (!active || !point) return null;
                return (
                  <div className="bg-slate-950 border border-white/10 p-3 rounded-lg shadow-xl text-xs space-y-1">
                    <p className="text-slate-400">{shortDate(point.time)}{point.movement && ` · ${point.movement}`}</p>
                    {series.map(({ key, name, color }) => typeof point[key] === 'number' && (
                      <p key={key} className="flex items-center gap-2">
                        <span className="w-3 h-0.5" style={{ background: color }} />
                        <span className="text-slate-300">{name}</span>
                        <span className="ml-auto pl-4 font-semibold tabular-nums">{pesos.format(point[key])}</span>
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Legend itemSorter={null} iconType="plainline" formatter={name => <span className="text-xs text-slate-300">{name}</span>} />
            {series.map(({ key, name, color }) => (
              <Line
                key={key} dataKey={key} name={name} stroke={color} strokeWidth={2} type="linear" isAnimationActive={false}
                activeDot={{ r: 4, stroke: '#0f172a', strokeWidth: 2 }}
                dot={({ cx, cy, payload }) => (key === 'total' && payload.movement && typeof cy === 'number'
                  ? <circle key={payload.time} cx={cx} cy={cy} r={5} fill={color} stroke="#0f172a" strokeWidth={2} />
                  : <g key={payload.time} />)}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
};

// --- Day detail --------------------------------------------------------------
const CaptureTables = ({ capture, title, movements }: { capture: Capture; title?: string; movements: Movement[] }) => {
  const summary = summarizeCapture(capture);
  const getDirection = (contractId: string, fundId: string) =>
    movements.find(movement => movement.contractId === contractId)?.funds.find(fund => fund.fundId === fundId)?.isIncrease;

  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm">
        {title && <span className="font-semibold">{title} · </span>}
        <span className="text-slate-400">{formatTime(capture.takenAt)} · Gran total </span>
        <span className="font-semibold tabular-nums">{pesos.format(summary.total)}</span>
      </p>
      {summary.contracts.map(contract => (
        <div key={contract.id} className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <caption className="text-left text-sm font-semibold pb-1">{contract.alias}</caption>
            <thead className="text-left text-slate-400">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-medium">Fondo</th>
                <th scope="col" className="py-1.5 pr-3 font-medium text-right">Saldo</th>
                <th scope="col" className="py-1.5 pr-3 font-medium text-right">%</th>
                <th scope="col" className="py-1.5 pr-3 font-medium text-right">Unidades</th>
                <th scope="col" className="py-1.5 font-medium text-right">Valor unidad</th>
              </tr>
            </thead>
            <tbody>
              {contract.holdings.map(holding => {
                const isIncrease = getDirection(contract.id, holding.fundId);
                const isAffected = isIncrease !== undefined;
                return (
                  <tr key={holding.fundId} className={`border-t border-white/5 ${isAffected ? 'bg-sky-500/10' : ''}`}>
                    <td className="py-1.5 pr-3">
                      {isAffected && (
                        <span className="text-sky-300"><span aria-hidden="true">{isIncrease ? '↑' : '↓'} </span>
                          <span className="sr-only">{isIncrease ? 'Subió: ' : 'Bajó: '}</span></span>
                      )}
                      {holding.name}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{holding.balance === null ? '—' : pesos.format(holding.balance)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{holding.share === null ? '—' : percent(holding.share)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{units.format(holding.units)}</td>
                    <td className="py-1.5 text-right tabular-nums">{holding.unitValue === null ? '—' : unitPrice.format(holding.unitValue)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/10 font-semibold">
                <th scope="row" className="py-1.5 pr-3 text-left">Total</th>
                <td className="py-1.5 pr-3 text-right tabular-nums">{pesos.format(contract.total)}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
      ))}
    </div>
  );
};

const MovementText = ({ movement }: { movement: Movement }) => {
  const list = (isIncrease: boolean) => movement.funds
    .filter(fund => fund.isIncrease === isIncrease)
    .map(fund => (fund.amount === null ? fund.name : `${fund.name} (${signedPesos(fund.amount)})`))
    .join(', ');
  const funds = [list(false), list(true)].filter(Boolean).join(' → ');
  return (
    <li>
      <span className="font-semibold text-sky-300">{movementLabels[movement.kind]}</span>{funds ? ` en ${movement.alias}: ${funds}` : `: ${movement.alias}`}
    </li>
  );
};

const DayItem = ({ row: { day, summary, movements, change } }: { row: DayRow }) => {
  const [isOpen, setIsOpen] = useState(false);
  const labels = [...new Set(movements.map(({ kind }) => movementLabels[kind]))];
  return (
    <details onToggle={event => setIsOpen(event.currentTarget.open)} className="group border-t border-white/5 first:border-t-0">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden p-4 hover:bg-white/5 flex gap-3">
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 mt-0.5 text-slate-400 transition-transform group-open:rotate-90" />
        <div className="grow min-w-0 grid gap-x-6 gap-y-1 sm:grid-cols-[1fr_auto] text-sm">
          <p className="font-semibold flex flex-wrap items-center gap-2">
            {formatDate(day.date)}
            {labels.map(label => (
              <span key={label} className="inline-flex items-center gap-1 bg-sky-500/10 border border-sky-500/30 text-sky-300 rounded-full px-2 py-0.5 text-xs font-medium">
                <ArrowLeftRight size={12} aria-hidden="true" /> {label}
              </span>
            ))}
            {!summary.isComplete && <span className="text-xs font-medium text-yellow-400">Total incompleto</span>}
          </p>
          <p className="sm:text-right font-semibold tabular-nums">
            <span className="text-slate-400 font-normal">Gran total </span>{pesos.format(summary.total)}
          </p>
          <p className="text-xs text-slate-400">
            {summary.contracts.map(contract => (
              <span key={contract.id} className="inline-block mr-4">{contract.alias}: <span className="text-slate-300 tabular-nums">{pesos.format(contract.total)}</span></span>
            ))}
          </p>
          {change !== null && <p className="text-xs sm:text-right"><Change value={change} /> <span className="text-slate-400">vs. registro anterior</span></p>}
        </div>
      </summary>
      {isOpen && (
        <div className="px-4 pb-5 space-y-4">
          {movements.length > 0 && (
            <ul className="bg-sky-500/10 border border-sky-500/30 rounded-xl p-3 text-sm space-y-1">
              {movements.map(movement => <MovementText key={movement.contractId} movement={movement} />)}
            </ul>
          )}
          <div className={`grid gap-6 ${day.after ? 'lg:grid-cols-2' : ''}`}>
            <CaptureTables capture={day.before} title={day.after && 'Antes'} movements={movements} />
            {day.after && <CaptureTables capture={day.after} title="Después" movements={movements} />}
          </div>
        </div>
      )}
    </details>
  );
};

// --- Section -----------------------------------------------------------------
async function fetchHistory(from: string, to: string): Promise<HistoryDay[] | null> {
  try {
    const response = await fetch(`/api/harvest/history?from=${from}&to=${to}`, { cache: 'no-store' });
    const reply = await response.json();
    return reply.success ? reply.days : null;
  } catch {
    return null;
  }
}

/** Saves the whole history as a file. Returns false if any part cannot be read: never a partial copy. */
async function downloadHistory(): Promise<boolean> {
  const today = getColombiaDate();
  const parts = await Promise.all(getExportRanges(today).map(({ from, to }) => fetchHistory(from, to)));
  if (parts.some(part => part === null)) return false;

  const url = URL.createObjectURL(new Blob([toCsv(parts.flatMap(part => part ?? []))], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `historial-contratos-${today}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

const DownloadHistory = () => {
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  const handleClick = async () => {
    setStatus('working');
    setStatus(await downloadHistory().catch(() => false) ? 'done' : 'failed');
  };
  return (
    <div className="bg-slate-900/50 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
      <div>
        <p className="text-slate-300">Descarga una copia cada mes: el historial no se puede volver a crear si se pierde.</p>
        <p className="text-xs text-slate-400 mt-1">Incluye todos los días. El archivo no va cifrado y muestra tus saldos: guárdalo en un lugar privado.</p>
        <p role="status" className={status === 'failed' ? 'text-red-400 mt-1' : 'text-emerald-400 mt-1'}>
          {status === 'done' && 'Archivo listo.'}
          {status === 'failed' && 'No se pudo descargar. Intenta de nuevo.'}
        </p>
      </div>
      <button
        type="button" onClick={handleClick} disabled={status === 'working'}
        className="shrink-0 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold px-4 py-2 rounded-lg border border-white/10 transition-colors flex items-center justify-center gap-2"
      >
        <Download size={16} aria-hidden="true" /> Descargar historial
      </button>
    </div>
  );
};

const HistoryHeader = ({ children }: { children?: React.ReactNode }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
    <div>
      <div className="flex items-center gap-2">
        <History className="text-emerald-400" />
        <h2 id="history-title" className="text-2xl font-semibold">Historial de contratos</h2>
      </div>
      <p className="text-sm text-slate-400 mt-1">Un registro cada mañana, excepto los lunes, con el último valor de unidad publicado por Skandia</p>
    </div>
    {children}
  </div>
);

export default function ContractHistory() {
  const store = useSharedHarvestStore();
  // The history is only requested once the account data can be read
  if (store.status === 'ready') return <HistoryRecords revision={store.revision} updateFailed={store.historyFailed} />;
  return (
    <section aria-labelledby="history-title">
      <HistoryHeader />
      <AccessNotice status={store.status} onRetry={store.reload} />
      {store.status === 'unreadable' && <div className="mt-4 flex justify-end text-xs text-slate-400"><SignOutButton /></div>}
    </section>
  );
}

function HistoryRecords({ revision, updateFailed }: {
  /** Changes on every save, so the section reads the history again */
  revision: string | null;
  /** The last change was saved, but not added to the history */
  updateFailed: boolean;
}) {
  const [rangeDays, setRangeDays] = useState(ranges[0].days);
  const [result, setResult] = useState<{ days: HistoryDay[] | null; rangeDays: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [visibleDays, setVisibleDays] = useState(DAYS_PER_PAGE);

  useEffect(() => {
    let isCurrent = true;
    const today = getColombiaDate();
    fetchHistory(addDays(today, 1 - rangeDays), today).then(days => {
      if (isCurrent) setResult({ days, rangeDays });
    });
    return () => {
      isCurrent = false;
    };
  }, [rangeDays, revision, attempt]);

  useEffect(() => {
    // The app may stay open overnight, when a new day is recorded
    const onVisible = () => {
      if (document.visibilityState === 'visible') setAttempt(prev => prev + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const rows = useMemo(() => buildRows(result?.days ?? []), [result]);
  // Every contract in the range, in order of appearance, so each one keeps its color
  const contracts = useMemo(() => {
    const aliasById = new Map(rows.flatMap(row => row.summary.contracts.map(({ id, alias }) => [id, alias] as const)));
    return Array.from(aliasById, ([id, alias]) => ({ id, alias }));
  }, [rows]);
  const isLoading = result?.rangeDays !== rangeDays;

  return (
    <section aria-labelledby="history-title" aria-busy={isLoading}>
      <HistoryHeader>
        <div role="group" aria-label="Período" className="flex gap-1 bg-slate-900/50 p-1 rounded-xl border border-white/5 self-start">
          {ranges.map(({ days, label }) => (
            <button
              key={days}
              type="button"
              aria-pressed={days === rangeDays}
              onClick={() => {
                setRangeDays(days);
                setVisibleDays(DAYS_PER_PAGE);
              }}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${days === rangeDays ? 'bg-emerald-500 text-black' : 'text-slate-400 hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </HistoryHeader>

      <div className="space-y-4">
        {updateFailed && (
          <p role="status" className="bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 rounded-xl p-4 text-sm">
            Tu cambio quedó guardado, pero no se pudo agregar al historial de hoy. El próximo registro ya tendrá los saldos nuevos.
          </p>
        )}
        {result === null ? (
          <p className="text-sm text-slate-400 flex items-center gap-2"><RefreshCw size={16} className="animate-spin" /> Cargando historial…</p>
        ) : result.days === null ? (
          <div className="bg-slate-900/50 border border-white/10 rounded-xl p-6 text-center text-sm text-slate-300 space-y-3">
            <p>No se pudo cargar el historial.</p>
            <button type="button" onClick={() => setAttempt(prev => prev + 1)} className="text-emerald-400 hover:underline font-semibold">Reintentar</button>
          </div>
        ) : rows.length === 0 ? (
          <p className="bg-slate-900/50 border border-white/10 rounded-xl p-6 text-center text-sm text-slate-300">
            Todavía no hay registros en este período. El primero se guarda en la próxima revisión, entre 8 y 9 a. m., o en cuanto cambies tus saldos.
          </p>
        ) : (
          <>
            <SummaryTiles rows={rows} />
            {rows.length > 1 && <HistoryChart rows={rows} contracts={contracts} />}
            <div className="bg-slate-900/50 border border-white/10 rounded-xl overflow-hidden">
              {rows.toReversed().slice(0, visibleDays).map(row => <DayItem key={row.day.date} row={row} />)}
            </div>
            {rows.length > visibleDays && (
              <button type="button" onClick={() => setVisibleDays(prev => prev + DAYS_PER_PAGE)} className="text-sm text-emerald-400 hover:underline font-semibold">
                Ver más días
              </button>
            )}
            <DownloadHistory />
            <p className="text-xs text-slate-400">
              Un aumento puede ser un aporte, no una ganancia. Los traslados aparecen el día en que los registras aquí, no cuando Skandia los procesa.
              Si Skandia no responde una mañana, ese día no queda registrado.
            </p>
          </>
        )}
        <div className="flex justify-end text-xs text-slate-400"><SignOutButton /></div>
      </div>
    </section>
  );
}

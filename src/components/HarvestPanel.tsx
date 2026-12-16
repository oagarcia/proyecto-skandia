'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { signIn, signOut } from 'next-auth/react';
import { AlertTriangle, CheckCircle, ClipboardPaste, LogIn, LogOut, Plus, RefreshCw, Settings2, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  harvestSettingsLimits, harvestTargetId, type HarvestSettings,
} from '@/config/harvest-settings';
import {
  addDays, applyHarvest, evaluateHarvest, isSinceHarvest, parseSeries,
  type HarvestEvaluation, type SeriesPoint,
} from '@/lib/harvest';
import type { HarvestState } from '@/lib/harvest-api';
import {
  buildHoldings, detectHarvested, matchFund, MAX_ALIAS_LENGTH, MAX_HOLDINGS_TEXT_LENGTH, parseHoldingsText,
  type CatalogFund, type Contract, type Holding, type ParseResult,
} from '@/lib/holdings';
import ContractHistory from './ContractHistory';
import { decimal, formatDate, percent, pesos, TOTAL_TITLE } from './format';
import NotificationSettings from './NotificationSettings';
import { useHarvestStore } from './useHarvestStore';

const createContractId = () => `contract-${Date.now()}`;
/** Local date as YYYY-MM-DD */
const getToday = () => new Date().toLocaleDateString('en-CA');

const inputClass = 'bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none transition-colors';
const primaryButton = 'bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-bold px-4 py-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2';
const secondaryButton = 'bg-slate-800 hover:bg-slate-700 text-white font-semibold px-4 py-2 rounded-lg text-sm border border-white/10 transition-colors flex items-center justify-center gap-2';

// --- Import ---------------------------------------------------------------
const SKIP = 'skip';

const ImportForm = ({ catalog, contract, defaultAlias, onSave, onCancel }: {
  catalog: CatalogFund[];
  contract?: Contract;
  defaultAlias: string;
  onSave: (alias: string, entries: { fundId: string; units: number }[], harvestedIds: string[]) => void;
  onCancel: () => void;
}) => {
  const id = useId();
  const [alias, setAlias] = useState(contract?.alias ?? defaultAlias);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [fundIds, setFundIds] = useState<string[]>([]);
  // Drops in units that the user says were not a transfer to the target fund
  const [notHarvested, setNotHarvested] = useState<string[]>([]);

  const handleText = (value: string) => {
    setText(value);
    setNotHarvested([]);
    if (!value.trim()) {
      setResult(null);
      return;
    }
    const parsed = parseHoldingsText(value);
    setResult(parsed);
    setFundIds(parsed.rows.map(row => matchFund(row, catalog) ?? ''));
  };

  const isIncomplete = !!result && !result.error && Math.abs(result.participationTotal - 100) > 0.5;
  const total = result?.rows.reduce((sum, row) => sum + row.balance, 0) ?? 0;
  const canSave = !!result && result.rows.length > 0 && fundIds.every(Boolean) && fundIds.some(fundId => fundId !== SKIP);

  const entries = (result?.rows ?? [])
    .map((row, index) => ({ fundId: fundIds[index], units: row.units }))
    .filter(entry => entry.fundId !== SKIP);
  const equityIds = new Set(catalog.filter(fund => fund.type === 'RV').map(fund => fund.id));
  const detectedIds = contract ? detectHarvested(contract.holdings, entries, equityIds, harvestTargetId) : [];

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    onSave(alias.trim() || defaultAlias, entries, detectedIds.filter(fundId => !notHarvested.includes(fundId)));
  };

  return (
    <form onSubmit={handleSubmit} className="bg-slate-900/50 border border-emerald-500/30 rounded-xl p-5 space-y-4">
      <div className="flex justify-between items-start gap-4">
        <h3 className="font-semibold">{contract ? `Actualizar ${contract.alias}` : 'Agregar contrato'}</h3>
        <button type="button" onClick={onCancel} aria-label="Cerrar" className="text-slate-400 hover:text-white p-1">
          <X size={18} />
        </button>
      </div>

      <div>
        <label htmlFor={`${id}-alias`} className="block text-sm text-slate-400 mb-1">Nombre para identificarlo</label>
        <input
          id={`${id}-alias`}
          value={alias}
          maxLength={MAX_ALIAS_LENGTH}
          onChange={event => setAlias(event.target.value)}
          className={`${inputClass} w-full sm:w-72`}
        />
      </div>

      <div>
        <label htmlFor={`${id}-text`} className="block text-sm text-slate-400 mb-1">Tabla de Composición</label>
        <p id={`${id}-help`} className="text-xs text-slate-500 mb-2">
          En el portal de Skandia abre el contrato, entra a Desempeño → Composición, selecciona la tabla
          «Tus portafolios actuales», cópiala y pégala aquí.
        </p>
        <textarea
          id={`${id}-text`}
          aria-describedby={`${id}-help`}
          value={text}
          onChange={event => handleText(event.target.value)}
          rows={5}
          maxLength={MAX_HOLDINGS_TEXT_LENGTH + 1}
          spellCheck={false}
          autoComplete="off"
          className={`${inputClass} w-full font-mono text-xs`}
        />
      </div>

      <div role="status" className="space-y-2 text-sm">
        {result?.error && <p className="text-red-400">{result.error}</p>}
        {isIncomplete && (
          <p className="text-yellow-400">
            Las filas leídas suman {percent(result.participationTotal)} de participación, no 100%. Revisa que hayas copiado la tabla completa.
          </p>
        )}
        {!!result?.rejected.length && (
          <p className="text-yellow-400">
            No se guardarán, porque unidades × valor no coincide con el saldo: {result.rejected.map(row => row.name).join(', ')}.
          </p>
        )}
      </div>

      {!!result?.rows.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">En tu contrato</th>
                <th className="py-2 pr-4 font-medium">Fondo en la app</th>
                <th className="py-2 font-medium text-right">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, index) => (
                <tr key={index} className="border-t border-white/5">
                  <td className="py-2 pr-4">{row.name}</td>
                  <td className="py-2 pr-4">
                    <select
                      aria-label={`Fondo para ${row.name}`}
                      aria-invalid={!fundIds[index]}
                      value={fundIds[index]}
                      onChange={event => setFundIds(prev => prev.map((fundId, i) => (i === index ? event.target.value : fundId)))}
                      className={`${inputClass} max-w-64 ${fundIds[index] ? '' : 'border-yellow-500'}`}
                    >
                      <option value="" disabled>Elige el fondo…</option>
                      <option value={SKIP}>No incluir</option>
                      {catalog.map(fund => <option key={fund.id} value={fund.id}>{fund.name}</option>)}
                    </select>
                  </td>
                  <td className="py-2 text-right tabular-nums">{pesos.format(row.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/10 font-semibold">
                <td className="py-2" colSpan={2}>Total (compáralo con el portal)</td>
                <td className="py-2 text-right tabular-nums">{pesos.format(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {detectedIds.length > 0 && (
        <fieldset className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 space-y-2 text-sm">
          <legend className="sr-only">Traslados detectados</legend>
          <p className="text-slate-300">
            Bajaron las unidades de estos fondos y subió Liquidez Col. Si moviste ganancias, su conteo empieza de nuevo y no se repite la alerta.
            Desmarca los que bajaron por otra razón.
          </p>
          {detectedIds.map(fundId => (
            <label key={fundId} className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!notHarvested.includes(fundId)}
                onChange={event => setNotHarvested(prev => (event.target.checked ? prev.filter(id => id !== fundId) : [...prev, fundId]))}
                className="mt-1 accent-emerald-500"
              />
              Moví ganancias de {catalog.find(fund => fund.id === fundId)?.name} a Liquidez Col
            </label>
          ))}
        </fieldset>
      )}

      <button type="submit" disabled={!canSave} className={primaryButton}>Guardar contrato</button>
    </form>
  );
};

// --- Settings -------------------------------------------------------------
const settingFields: { key: keyof HarvestSettings; label: string; step: number }[] = [
  { key: 'minGainPct', label: 'Ganancia mínima (%)', step: 0.5 },
  { key: 'windowDays', label: 'Medida en (días)', step: 1 },
  { key: 'maxDrawdownPct', label: 'Máximo por debajo del pico (%)', step: 0.5 },
  { key: 'harvestPct', label: 'Parte de la ganancia a mover (%)', step: 1 },
];

const SettingsForm = ({ settings, onSave }: { settings: HarvestSettings; onSave: (settings: HarvestSettings) => void }) => {
  const id = useId();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = { ...settings };
    for (const { key } of settingFields) next[key] = Number(data.get(key));
    onSave(next);
  };

  return (
    <details className="bg-slate-900/50 border border-white/10 rounded-xl p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        <Settings2 size={16} className="inline mr-2 text-emerald-400" />
        Alerta si sube {percent(settings.minGainPct)} o más en {settings.windowDays} días y está a {percent(settings.maxDrawdownPct)} o menos de su pico
      </summary>
      {/* The key refreshes the fields when the settings change on another device */}
      <form key={JSON.stringify(settings)} onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {settingFields.map(({ key, label, step }) => (
            <div key={key}>
              <label htmlFor={`${id}-${key}`} className="block text-xs text-slate-400 mb-1">{label}</label>
              <input
                id={`${id}-${key}`}
                name={key}
                type="number"
                required
                step={step}
                min={harvestSettingsLimits[key].min}
                max={harvestSettingsLimits[key].max}
                defaultValue={settings[key]}
                className={`${inputClass} w-full user-invalid:border-red-500`}
              />
            </div>
          ))}
        </div>
        <button type="submit" className={secondaryButton}>Guardar ajustes</button>
      </form>
    </details>
  );
};

// --- Contract -------------------------------------------------------------
interface EvaluatedHolding {
  holding: Holding;
  fund?: CatalogFund;
  evaluation: HarvestEvaluation;
  isLoading: boolean;
}

const statusText = ({ evaluation, isLoading, holding }: EvaluatedHolding, settings: HarvestSettings) => {
  if (holding.fundId === harvestTargetId) return 'Fondo de destino';
  if (isLoading && evaluation.status === 'no-data') return 'Cargando…';
  switch (evaluation.status) {
    case 'alert': return 'Recomendado mover';
    case 'snoozed': return `Pospuesta hasta el ${formatDate(holding.snoozedUntil!)}`;
    case 'no-data': return 'Datos no disponibles';
    case 'not-applicable': return 'Sin alertas (no es RV)';
    case 'watching': {
      // An alert needs both conditions, so every unmet one is listed
      const missingGain = settings.minGainPct - evaluation.gainPct;
      const unmet = [
        missingGain > 0 && `subir ${decimal.format(missingGain)} puntos`,
        evaluation.drawdownPct > settings.maxDrawdownPct
          && `acercarse al pico (está a ${percent(evaluation.drawdownPct)}, máximo ${percent(settings.maxDrawdownPct)})`,
      ].filter(Boolean);
      return `Falta: ${unmet.join(' y ')}`;
    }
  }
};

const ContractCard = ({ contract, items, settings, onUpdate, onRemove, onHarvest, onSnooze }: {
  contract: Contract;
  items: EvaluatedHolding[];
  settings: HarvestSettings;
  onUpdate: () => void;
  onRemove: () => void;
  onHarvest: (item: EvaluatedHolding) => void;
  onSnooze: (item: EvaluatedHolding) => void;
}) => {
  const total = items.reduce((sum, item) => sum + item.evaluation.balance, 0);
  const share = (filter: (item: EvaluatedHolding) => boolean) =>
    total > 0 ? (items.filter(filter).reduce((sum, item) => sum + item.evaluation.balance, 0) / total) * 100 : 0;
  const equityShare = share(item => item.fund?.type === 'RV');
  const targetShare = share(item => item.holding.fundId === harvestTargetId);
  const alerts = items.filter(item => item.evaluation.status === 'alert');
  const missing = items.filter(item => !item.fund);

  return (
    <article className="bg-slate-900/50 border border-white/10 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between gap-3">
        <div>
          <h3 className="font-semibold">{contract.alias}</h3>
          <p className="text-2xl font-bold tabular-nums">{pesos.format(total)}</p>
          <p className="text-xs text-slate-400 mt-1">
            {percent(equityShare)} en renta variable • {percent(targetShare)} en Liquidez Col
          </p>
        </div>
        <div className="flex gap-2 items-start">
          <button type="button" onClick={onUpdate} className={secondaryButton}>
            <ClipboardPaste size={16} /> Actualizar saldos
          </button>
          <button type="button" onClick={onRemove} aria-label={`Quitar ${contract.alias}`} className={`${secondaryButton} px-3`}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {missing.length > 0 && (
        <p className="text-sm text-yellow-400">
          El total no incluye fondos que Skandia ya no publica: {missing.map(item => item.holding.fundId).join(', ')}. Actualiza tus saldos.
        </p>
      )}

      {alerts.map(item => (
        <div key={item.holding.fundId} className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-emerald-300">
              Mueve {pesos.format(item.evaluation.amount)} a Liquidez Col
            </p>
            <p className="text-sm text-slate-300 mt-1">
              {item.fund?.name} subió {percent(item.evaluation.gainPct)}
              {isSinceHarvest(item.holding, item.evaluation.lastDate, settings)
                ? ' desde tu último traslado'
                : ` en ${settings.windowDays} días`}
              {' '}y está a {percent(item.evaluation.drawdownPct)} de su pico de 12 meses.
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={() => onHarvest(item)} className={primaryButton}>
              <CheckCircle size={16} /> Ya lo hice
            </button>
            <button type="button" onClick={() => onSnooze(item)} className={secondaryButton}>Posponer 7 días</button>
          </div>
        </div>
      ))}

      <div className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Fondo</th>
              <th className="py-2 pr-4 font-medium text-right">Saldo</th>
              <th className="py-2 pr-4 font-medium text-right">%</th>
              <th className="py-2 pr-4 font-medium text-right">Ganancia {settings.windowDays} días</th>
              <th className="py-2 pr-4 font-medium text-right">Bajo el pico</th>
              <th className="py-2 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => {
              const { evaluation, fund, holding } = item;
              const hasSignal = ['watching', 'alert', 'snoozed'].includes(evaluation.status);
              return (
                <tr key={holding.fundId} className="border-t border-white/5">
                  <td className="py-2 pr-4">{fund?.name ?? holding.fundId}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fund ? pesos.format(evaluation.balance) : '—'}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{total > 0 ? percent((evaluation.balance / total) * 100) : '—'}</td>
                  <td className={`py-2 pr-4 text-right tabular-nums ${!hasSignal ? 'text-slate-500' : evaluation.gainPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {hasSignal ? percent(evaluation.gainPct) : '—'}
                    {hasSignal && isSinceHarvest(item.holding, item.evaluation.lastDate, settings) && <span className="block text-[10px] text-slate-500">desde tu traslado</span>}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{hasSignal ? percent(evaluation.drawdownPct) : '—'}</td>
                  <td className={`py-2 ${evaluation.status === 'alert' ? 'text-emerald-400 font-semibold' : 'text-slate-400'}`}>
                    {statusText(item, settings)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
};

// --- Access ---------------------------------------------------------------
const boxClass = 'bg-slate-900/50 border border-white/10 rounded-xl p-6 text-center space-y-4 text-sm text-slate-300';

const signInErrors: Record<string, string> = {
  AccessDenied: 'Esa cuenta de Google no tiene acceso.',
};

/** Shown while the portfolio cannot be displayed */
const AccessNotice = ({ status, onRetry }: { status: 'loading' | 'signed-out' | 'not-configured' | 'error'; onRetry: () => void }) => {
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-400 flex items-center gap-2">
        <RefreshCw size={16} className="animate-spin" /> Cargando tus datos…
      </p>
    );
  }
  if (status === 'not-configured') {
    return <p className={boxClass}>Esta sección todavía no está configurada en el servidor. Los pasos están en el README.</p>;
  }
  if (status === 'error') {
    return (
      <div className={boxClass}>
        <p>No se pudieron cargar tus datos. Siguen guardados en tu cuenta.</p>
        <button type="button" onClick={onRetry} className={`${secondaryButton} mx-auto`}><RefreshCw size={16} /> Reintentar</button>
      </div>
    );
  }
  // Only rendered after a request from the browser, so `window` exists
  const errorCode = new URLSearchParams(window.location.search).get('error');
  return (
    <div className={boxClass}>
      <p>Inicia sesión para ver tus contratos y alertas desde cualquier dispositivo.</p>
      {errorCode && <p role="alert" className="text-red-400">{signInErrors[errorCode] ?? 'No se pudo iniciar sesión. Intenta de nuevo.'}</p>}
      <button type="button" onClick={() => signIn('google', { callbackUrl: '/' })} className={`${primaryButton} mx-auto`}>
        <LogIn size={16} /> Entrar con Google
      </button>
    </div>
  );
};

// --- Panel ----------------------------------------------------------------
export default function HarvestPanel({ funds, isLoading, isMock }: {
  funds: CatalogFund[];
  isLoading: boolean;
  /** The portal failed and `funds` is made-up data: never recommend with it */
  isMock: boolean;
}) {
  const store = useHarvestStore();
  const { contracts, settings } = store.state;
  const [seriesById, setSeriesById] = useState<Record<string, SeriesPoint[]>>({});
  const [importing, setImporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: HarvestState } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const isReady = !isLoading && !isMock && funds.length > 0;
  const fundById = useMemo(() => new Map(funds.map(fund => [fund.id, fund])), [funds]);

  // Each equity fund is fetched once, even when several contracts hold it.
  const equityIds = isReady
    ? [...new Set(contracts.flatMap(contract => contract.holdings.map(holding => holding.fundId)))]
      .filter(fundId => fundById.get(fundId)?.type === 'RV').sort().join(',')
    : '';

  useEffect(() => {
    if (!equityIds) return;
    const controller = new AbortController();
    for (const fundId of equityIds.split(',')) {
      fetch(`/api/skandia/series?id=${encodeURIComponent(fundId)}&period=P4`, { signal: controller.signal })
        .then(response => response.json())
        .then(json => parseSeries(json?.data?.series))
        .catch(() => [])
        .then(points => {
          if (!controller.signal.aborted) setSeriesById(prev => ({ ...prev, [fundId]: points }));
        });
    }
    return () => controller.abort();
    // `funds` changes on every refresh, which must also refresh the series.
  }, [equityIds, funds]);

  const today = getToday();
  const evaluated = contracts.map(contract => ({
    contract,
    items: contract.holdings.map((holding): EvaluatedHolding => {
      const fund = fundById.get(holding.fundId);
      const series = seriesById[holding.fundId];
      return {
        holding,
        fund,
        isLoading: !series,
        evaluation: evaluateHarvest({ holding, fund, series: series ?? [], settings, today }),
      };
    }).sort((a, b) => b.evaluation.balance - a.evaluation.balance),
  }));
  const allItems = evaluated.flatMap(({ items }) => items);
  const grandTotal = allItems.reduce((sum, item) => sum + item.evaluation.balance, 0);
  const alertCount = allItems.filter(item => item.evaluation.status === 'alert').length;
  const isEvaluating = allItems.some(item => item.fund?.type === 'RV' && item.isLoading);
  const hasMissingData = allItems.some(item => !item.isLoading && item.evaluation.status === 'no-data');
  // Oldest date, so the panel never claims to be more current than its data
  const dataDate = allItems.flatMap(item => item.evaluation.lastDate ?? []).sort()[0];

  const isSignedIn = store.status === 'ready' || store.status === 'unreadable';

  const save = async (next: HarvestState, text: string | null, undo?: HarvestState) => {
    const error = await store.save(next);
    setNotice(error ? { text: error } : text ? { text, undo } : null);
    return !error;
  };
  const saveContract = (updated: Contract, text: string) => save(
    { settings, contracts: contracts.map(contract => (contract.id === updated.id ? updated : contract)) },
    text,
    { settings, contracts },
  );

  const handleImport = async (alias: string, entries: { fundId: string; units: number }[], harvestedIds: string[]) => {
    const existing = contracts.find(contract => contract.id === importing);
    const updated: Contract = {
      id: existing?.id ?? createContractId(),
      alias,
      holdings: buildHoldings(entries, existing?.holdings, { fundIds: harvestedIds, date: today }),
    };
    const saved = await save({
      settings,
      contracts: existing ? contracts.map(contract => (contract === existing ? updated : contract)) : [...contracts, updated],
    }, `${alias} guardado en tu cuenta.`, { settings, contracts });
    if (saved) setImporting(null);
  };

  const handleClear = async () => {
    const error = await store.clear();
    if (!error) store.clearLegacy();
    setNotice({ text: error ?? 'Tus datos se borraron de tu cuenta y de este navegador.' });
    setConfirmingClear(false);
    setImporting(null);
  };

  const handleHarvest = (contract: Contract, item: EvaluatedHolding) => {
    const unitValues = Object.fromEntries(funds.map(fund => [fund.id, fund.unitValue]));
    const updated = applyHarvest(contract, item.holding.fundId, item.evaluation.amount, unitValues, harvestTargetId, today);
    if (updated === contract) {
      setNotice({ text: 'No se pudo registrar: falta el valor de unidad de Liquidez Col.' });
      return;
    }
    saveContract(updated, `Traslado de ${pesos.format(item.evaluation.amount)} registrado. Cuando Skandia lo procese, actualiza tus saldos para que queden exactos.`);
  };

  const handleSnooze = (contract: Contract, item: EvaluatedHolding) => saveContract({
    ...contract,
    holdings: contract.holdings.map(holding => (holding === item.holding ? { ...holding, snoozedUntil: addDays(today, 7) } : holding)),
  }, `Alerta de ${item.fund?.name} pospuesta 7 días.`);

  return (
    <div className="mb-16">
      <section aria-labelledby="harvest-title">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="text-emerald-400" />
              <h2 id="harvest-title" className="text-2xl font-semibold">Asegurar ganancias</h2>
            </div>
            <p className="text-sm text-slate-400 mt-1">Cuándo pasar ganancias de renta variable a FPV Strategist Liquidez Col</p>
          </div>
          {store.status === 'ready' && isReady && contracts.length > 0 && importing === null && (
            <button type="button" onClick={() => setImporting('new')} className={secondaryButton}>
              <Plus size={16} /> Agregar contrato
            </button>
          )}
        </div>

        {/* Disables every control while saving, so two changes cannot overlap */}
        <fieldset disabled={store.isSaving} aria-busy={store.isSaving} className="space-y-4 min-w-0">
          <div role="status">
            {notice && (
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3 text-sm flex items-center justify-between gap-4">
                <span>{notice.text}</span>
                <span className="flex items-center gap-3 shrink-0">
                  {notice.undo && (
                    <button type="button" onClick={() => save(notice.undo!, null)} className="text-emerald-400 hover:underline font-semibold">Deshacer</button>
                  )}
                  <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso" className="text-slate-400 hover:text-white"><X size={16} /></button>
                </span>
              </div>
            )}
          </div>

          {store.status === 'unreadable' ? (
            <div className={boxClass}>
              <p className="font-semibold text-yellow-400">Tus datos no se pueden leer, pero siguen guardados. No los borres todavía.</p>
              <p>
                Seguramente cambió la clave de cifrado del servidor. Busca la anterior en tu gestor de contraseñas o en el archivo{' '}
                <code>.env.local</code>, ponla en <code>HARVEST_ENCRYPTION_KEY</code> en Vercel y vuelve a desplegar: todo vuelve a aparecer.
              </p>
              <p>
                Borra tus datos solo si la clave se perdió para siempre. Podrás pegar de nuevo las tablas de tus contratos, pero el historial no se recupera.
              </p>
            </div>
          ) : store.status !== 'ready' ? (
            <AccessNotice status={store.status} onRetry={store.reload} />
          ) : isLoading ? (
            <p className="text-sm text-slate-400 flex items-center gap-2">
              <RefreshCw size={16} className="animate-spin" /> Cargando valores de unidad…
            </p>
          ) : !isReady ? (
            <p className="bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 rounded-xl p-4 text-sm flex items-start gap-2">
              <AlertTriangle size={18} className="shrink-0" />
              El portal de Skandia no respondió, así que no hay datos reales para calcular alertas. Tus saldos siguen guardados. Usa «Actualizar» para reintentar.
            </p>
          ) : (
            <>
              {store.legacy && (
                <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-4 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p>Hay contratos guardados solo en este navegador, de la versión anterior.</p>
                  <div className="flex gap-2 shrink-0">
                    {contracts.length === 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await save(store.legacy!, 'Tus contratos ya están en tu cuenta.')) store.clearLegacy();
                        }}
                        className={primaryButton}
                      >
                        Pasarlos a mi cuenta
                      </button>
                    )}
                    <button type="button" onClick={store.clearLegacy} className={secondaryButton}>Borrarlos de aquí</button>
                  </div>
                </div>
              )}

              {importing === null && contracts.length === 0 && (
                <div className="bg-slate-900/50 border border-white/10 rounded-xl p-6 text-center space-y-4">
                  <p className="text-sm text-slate-300 max-w-xl mx-auto">
                    Pega una vez la tabla de Composición de cada contrato. Los saldos se actualizan solos con el valor de unidad de Skandia
                    y quedan cifrados en tu cuenta.
                  </p>
                  <button type="button" onClick={() => setImporting('new')} className={`${primaryButton} mx-auto`}>
                    <ClipboardPaste size={16} /> Agregar contrato
                  </button>
                </div>
              )}

              {importing !== null && (
                <ImportForm
                  key={importing}
                  catalog={funds}
                  contract={contracts.find(contract => contract.id === importing)}
                  defaultAlias={`Contrato ${contracts.length + 1}`}
                  onSave={handleImport}
                  onCancel={() => setImporting(null)}
                />
              )}

              {contracts.length > 0 && (
                <>
                  <SettingsForm settings={settings} onSave={next => save({ contracts, settings: next }, 'Ajustes guardados.', { contracts, settings })} />
                  <NotificationSettings />
                  <p className="text-sm text-slate-300">
                    {isEvaluating
                      ? 'Revisando tus fondos de renta variable…'
                      : alertCount > 0
                        ? `${alertCount} ${alertCount === 1 ? 'alerta' : 'alertas'} para mover ganancias.`
                        : 'Hoy no hay ganancias que recomiende mover.'}
                    {!isEvaluating && hasMissingData && ' Algunos fondos no tienen datos suficientes y no se evaluaron.'}
                    {dataDate && <span className="text-slate-500"> Rentabilidades al {formatDate(dataDate)}.</span>}
                  </p>
                  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-5">
                    <h3 className="text-sm text-slate-300">{TOTAL_TITLE}</h3>
                    <p className="text-3xl sm:text-4xl font-bold mt-1">{pesos.format(grandTotal)}</p>
                    {allItems.some(item => !item.fund) && (
                      <p className="text-xs text-yellow-400 mt-1">Total incompleto: falta el valor de algún fondo.</p>
                    )}
                  </div>
                  {evaluated.map(({ contract, items }) => (
                    <ContractCard
                      key={contract.id}
                      contract={contract}
                      items={items}
                      settings={settings}
                      onUpdate={() => setImporting(contract.id)}
                      onRemove={() => save(
                        { settings, contracts: contracts.filter(other => other.id !== contract.id) },
                        `${contract.alias} quitado.`,
                        { settings, contracts },
                      )}
                      onHarvest={item => handleHarvest(contract, item)}
                      onSnooze={item => handleSnooze(contract, item)}
                    />
                  ))}
                </>
              )}
            </>
          )}

          {isSignedIn && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
              <p>
                Es una regla automática, no asesoría financiera. La ganancia es la del fondo: si aportaste hace poco, la tuya puede ser menor.
                La app no hace traslados.
              </p>
              <span className="flex flex-wrap gap-x-4 gap-y-2 sm:shrink-0">
                {confirmingClear ? (
                  <>
                    <span role="alert" className="text-slate-300">También se borra el historial, y no se puede recuperar.</span>
                    <button type="button" onClick={handleClear} className="text-red-400 hover:underline font-semibold">Sí, borrar todo</button>
                    <button type="button" onClick={() => setConfirmingClear(false)} className="hover:underline">Cancelar</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmingClear(true)} className="hover:text-white hover:underline">Borrar mis datos</button>
                )}
                <button type="button" onClick={() => signOut({ callbackUrl: '/' })} className="hover:text-white hover:underline flex items-center gap-1">
                  <LogOut size={12} /> Cerrar sesión
                </button>
              </span>
            </div>
          )}
        </fieldset>
      </section>
      {store.status === 'ready' && <ContractHistory revision={store.revision} updateFailed={store.historyFailed} />}
    </div>
  );
}

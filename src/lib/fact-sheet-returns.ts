const PERIODS = ['Mes', 'Trimestre', 'Año corrido', '1 año', '5 años'] as const;
type Period = (typeof PERIODS)[number];

/** Percents. `actual` is the real change of a period shorter than a year; the fact sheet only has the annualized one. */
export interface PeriodReturn {
    period: Period;
    annualized: number;
    actual: number | null;
    benchmarkAnnualized: number | null;
    benchmarkActual: number | null;
}

/** Periods of a year or more. `ratio` is the annual return divided by the volatility. */
export interface PeriodRisk {
    period: '1 año' | '5 años';
    volatility: number;
    ratio: number;
    benchmarkVolatility: number;
    benchmarkRatio: number;
}

/** `cutoff` is YYYY-MM-DD. */
export interface FactSheetReturns { cutoff: string; periods: PeriodReturn[] }

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CUTOFF = new RegExp(`^\\s*(${MONTHS.join('|')})\\s+(\\d{1,2})\\s+de\\s+(\\d{4})\\s*$`, 'im');
const RETURNS_TABLE = /Rentabilidad histórica del portafolio([\s\S]*?)(?:Volatilidad histórica|$)/;
const VOLATILITY_TABLE = /Volatilidad histórica del portafolio([\s\S]*?)(?:Inversiones del portafolio|$)/;
// "-" is a missing value and "< 0.01%" a residual one
const CELL = '(-?\\d+\\.\\d+%|<\\s*\\d+\\.\\d+%|-)';
const DAY_MS = 86_400_000;
// Some benchmarks behave like cash, and their ratio (40 or more) says nothing about a fund with real risk
const MAX_VOLATILITY_GAP = 3;

const round = (value: number) => Math.round(value * 100) / 100;

export function parseFactSheetReturns(text: string): FactSheetReturns | null {
    const cutoff = parseCutoff(text);
    const table = text.match(RETURNS_TABLE)?.[1];
    if (!cutoff || !table) return null;

    const periods = PERIODS.flatMap((period): PeriodReturn[] => {
        const [annualized, benchmarkAnnualized] = readRow(table, period);
        if (annualized === null) return [];
        const days = getDays(period, cutoff);
        return [{
            period,
            annualized,
            actual: getActual(annualized, days),
            benchmarkAnnualized,
            benchmarkActual: getActual(benchmarkAnnualized, days),
        }];
    });
    return periods.length > 0 ? { cutoff: cutoff.toISOString().slice(0, 10), periods } : null;
}

/** The columns come glued: "Mes-10.47%2.81%" is the portfolio and its benchmark. */
function readRow(table: string, period: Period): (number | null)[] {
    const row = table.match(new RegExp(`^\\s*${period}\\s*${CELL}\\s*${CELL}\\s*$`, 'm'));
    return [row?.[1], row?.[2]].map(parsePercent);
}

/** Compares return and volatility with the benchmark. Not the Sharpe ratio: the fact sheet has no risk-free rate. */
export function parseFactSheetRisk(text: string): PeriodRisk[] {
    const returns = text.match(RETURNS_TABLE)?.[1];
    const volatilities = text.match(VOLATILITY_TABLE)?.[1];
    if (!returns || !volatilities) return [];

    return (['1 año', '5 años'] as const).flatMap(period => {
        const [annualized, benchmarkAnnualized] = readRow(returns, period);
        const [volatility, benchmarkVolatility] = readRow(volatilities, period);
        // With a negative return, more volatility would improve the ratio
        if (!isPositive(annualized) || !isPositive(benchmarkAnnualized) || !isPositive(volatility) || !isPositive(benchmarkVolatility)) return [];
        if (!isComparable(volatility, benchmarkVolatility)) return [];
        return [{
            period,
            volatility,
            ratio: round(annualized / volatility),
            benchmarkVolatility,
            benchmarkRatio: round(benchmarkAnnualized / benchmarkVolatility),
        }];
    });
}

function isPositive(value: number | null): value is number {
    return value !== null && value > 0;
}

function isComparable(a: number, b: number): boolean {
    return round(Math.max(a, b) - Math.min(a, b) * MAX_VOLATILITY_GAP) <= 0;
}

function parseCutoff(text: string): Date | null {
    const match = text.match(CUTOFF);
    if (!match) return null;
    const [month, day, year] = [MONTHS.indexOf(match[1].toLowerCase()), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCMonth() === month && date.getUTCDate() === day ? date : null;
}

function parsePercent(value: string | undefined): number | null {
    return value && value !== '-' && !value.startsWith('<') ? parseFloat(value) : null;
}

/** Days since the previous close, or null for periods of a year or more. */
function getDays(period: Period, cutoff: Date): number | null {
    const [year, month] = [cutoff.getUTCFullYear(), cutoff.getUTCMonth()];
    // Day 0 is the last day of the previous month
    const starts: Partial<Record<Period, number>> = {
        'Mes': Date.UTC(year, month, 0),
        'Trimestre': Date.UTC(year, month - 2, 0),
        'Año corrido': Date.UTC(year, 0, 0),
    };
    const start = starts[period];
    return start === undefined ? null : (cutoff.getTime() - start) / DAY_MS;
}

function getActual(annualized: number | null, days: number | null): number | null {
    if (annualized === null || days === null) return null;
    return round(((1 + annualized / 100) ** (days / 365) - 1) * 100);
}

/** Markdown list, because the app does not render tables. */
export function formatFactSheetReturns({ cutoff, periods }: FactSheetReturns): string {
    const lines = periods.map(({ period, annualized, actual, benchmarkAnnualized, benchmarkActual }) => {
        const own = actual ?? annualized;
        const benchmark = actual === null ? benchmarkAnnualized : benchmarkActual;
        const value = actual === null
            ? `${format(annualized)}% efectivo anual`
            : `${format(actual)}% real (la ficha lo muestra anualizado: ${format(annualized)}%)`;
        return `- **${period}:** ${value}${benchmark === null ? '' : `. Benchmark: ${format(benchmark)}%. **${compare(own, benchmark)}**`}`;
    });
    if (periods.every(({ benchmarkAnnualized }) => benchmarkAnnualized === null)) lines.push('- Sin benchmark en la ficha.');
    return `**Rentabilidades de la ficha al ${cutoff}** (calculadas a partir de la ficha técnica):\n\n${lines.join('\n')}`;
}

/** Returns '' when there is nothing to compare. */
export function formatFactSheetRisk(risk: PeriodRisk[]): string {
    if (risk.length === 0) return '';
    const lines = risk.map(({ period, volatility, ratio, benchmarkVolatility, benchmarkRatio }) => {
        const verdict = ratio === benchmarkRatio ? 'Igual al' : `${ratio > benchmarkRatio ? 'Mejor' : 'Peor'} que el`;
        return `- **${period}:** relación ${format(ratio)}, con volatilidad de ${format(volatility)}%. `
            + `Benchmark: ${format(benchmarkRatio)}, con volatilidad de ${format(benchmarkVolatility)}%. **${verdict} benchmark**`;
    });
    return `**Riesgo frente al benchmark** (rentabilidad efectiva anual dividida por volatilidad, según la ficha; más alto es mejor):\n\n${lines.join('\n')}`;
}

function format(value: number): string {
    return value.toFixed(2).replace('.', ',');
}

function compare(own: number, benchmark: number): string {
    const difference = round(own - benchmark);
    if (difference === 0) return 'Igual al benchmark';
    return `Por ${difference > 0 ? 'encima' : 'debajo'} por ${format(Math.abs(difference))} puntos`;
}

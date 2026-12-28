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

/** `cutoff` is YYYY-MM-DD. */
export interface FactSheetReturns { cutoff: string; periods: PeriodReturn[] }

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CUTOFF = new RegExp(`^\\s*(${MONTHS.join('|')})\\s+(\\d{1,2})\\s+de\\s+(\\d{4})\\s*$`, 'im');
const TABLE = /Rentabilidad histórica del portafolio([\s\S]*?)(?:Volatilidad histórica|$)/;
const DAY_MS = 86_400_000;

const round = (value: number) => Math.round(value * 100) / 100;

/** Reads the returns table, whose columns come glued: "Mes-10.47%2.81%" (portfolio, benchmark; "-" is missing). */
export function parseFactSheetReturns(text: string): FactSheetReturns | null {
    const cutoff = parseCutoff(text);
    const table = text.match(TABLE)?.[1];
    if (!cutoff || !table) return null;

    const periods = PERIODS.flatMap((period): PeriodReturn[] => {
        const row = table.match(new RegExp(`^\\s*${period}\\s*(-?\\d+\\.\\d+%|-)\\s*(-?\\d+\\.\\d+%|-)\\s*$`, 'm'));
        const [annualized, benchmarkAnnualized] = [row?.[1], row?.[2]].map(parsePercent);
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

function parseCutoff(text: string): Date | null {
    const match = text.match(CUTOFF);
    if (!match) return null;
    const [month, day, year] = [MONTHS.indexOf(match[1].toLowerCase()), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCMonth() === month && date.getUTCDate() === day ? date : null;
}

function parsePercent(value: string | undefined): number | null {
    return value && value !== '-' ? parseFloat(value) : null;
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

function format(value: number): string {
    return value.toFixed(2).replace('.', ',');
}

function compare(own: number, benchmark: number): string {
    const difference = round(own - benchmark);
    if (difference === 0) return 'Igual al benchmark';
    return `Por ${difference > 0 ? 'encima' : 'debajo'} por ${format(Math.abs(difference))} puntos`;
}

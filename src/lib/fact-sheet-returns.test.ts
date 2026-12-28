// @spec src/specs/lib/fact-sheet-returns.spec.md
import { describe, it, expect } from 'vitest';
import {
    formatFactSheetReturns, formatFactSheetRisk, parseFactSheetReturns, parseFactSheetRisk, type FactSheetReturns, type PeriodRisk,
} from './fact-sheet-returns';

const TITLE = 'Rentabilidad histórica del portafolio*';

// Textos reales de la spec
const WITH_BENCHMARK = [
    'Noviembre 30 de 2026', TITLE, 'PortafolioBenchmark',
    'Mes-10.47%2.81%', 'Trimestre8.49%20.84%', '1 año32.52%45.23%', '5 años25.66%33.30%', 'Año corrido29.72%38.04%',
].join('\n');
const WITHOUT_BENCHMARK = [
    'Noviembre 30 de 2026', TITLE, 'PortafolioBenchmark',
    'Mes-10.47%-', 'Trimestre8.49%-', '1 año--', '5 años--', 'Año corrido--',
].join('\n');
const VOLATILITY = [
    'Volatilidad histórica del portafolio', 'PortafolioBenchmark',
    'Mes27.40%34.79%', 'Trimestre25.66%32.27%', '1 año30.25%39.43%', '5 años27.81%36.11%', 'Año corrido31.08%40.50%',
    'Inversiones del portafolio',
].join('\n');

const factSheet = (cutoff: string, ...rows: string[]) => [cutoff, TITLE, 'PortafolioBenchmark', ...rows].join('\n');
const NO_BENCHMARK = { benchmarkAnnualized: null, benchmarkActual: null };

describe('parseFactSheetReturns', () => {
    it('should read a real fact sheet with benchmark', () => {
        expect(parseFactSheetReturns(WITH_BENCHMARK)).toEqual({
            cutoff: '2026-11-30',
            periods: [
                { period: 'Mes', annualized: -10.47, actual: -0.9, benchmarkAnnualized: 2.81, benchmarkActual: 0.23 },
                { period: 'Trimestre', annualized: 8.49, actual: 2.05, benchmarkAnnualized: 20.84, benchmarkActual: 4.83 },
                { period: 'Año corrido', annualized: 29.72, actual: 26.88, benchmarkAnnualized: 38.04, benchmarkActual: 34.31 },
                { period: '1 año', annualized: 32.52, actual: null, benchmarkAnnualized: 45.23, benchmarkActual: null },
                { period: '5 años', annualized: 25.66, actual: null, benchmarkAnnualized: 33.3, benchmarkActual: null },
            ],
        });
    });

    it('should omit a period that only has benchmark', () => {
        // El guion es el dato ausente del portafolio, no el signo del benchmark
        const result = parseFactSheetReturns(factSheet('Noviembre 30 de 2026', 'Mes-10.47%2.81%', 'Trimestre-20.84%', '1 año-45.23%'));
        expect(result?.periods.map(period => period.period)).toEqual(['Mes']);
        expect(parseFactSheetReturns(factSheet('Noviembre 30 de 2026', '1 año-45.23%'))).toBeNull();
    });

    it('should read a real fact sheet without benchmark and omit the periods without data', () => {
        expect(parseFactSheetReturns(WITHOUT_BENCHMARK)).toEqual({
            cutoff: '2026-11-30',
            periods: [
                { period: 'Mes', annualized: -10.47, actual: -0.9, ...NO_BENCHMARK },
                { period: 'Trimestre', annualized: 8.49, actual: 2.05, ...NO_BENCHMARK },
            ],
        });
    });

    it('should read negative values in both columns', () => {
        expect(parseFactSheetReturns(factSheet('Noviembre 30 de 2026', 'Mes-1.20%-3.40%', 'Trimestre8.49%-20.00%', '1 año-5.10%-6.20%'))?.periods).toEqual([
            { period: 'Mes', annualized: -1.2, actual: -0.1, benchmarkAnnualized: -3.4, benchmarkActual: -0.28 },
            { period: 'Trimestre', annualized: 8.49, actual: 2.05, benchmarkAnnualized: -20, benchmarkActual: -5.41 },
            { period: '1 año', annualized: -5.1, actual: null, benchmarkAnnualized: -6.2, benchmarkActual: null },
        ]);
    });

    // Días de cada periodo: 31/92/365, 31/92/31, 29/91/60 y 28/90/59
    it.each([
        ['December', 'Diciembre 31 de 2026', '2026-12-31', [3.5, 10.76, 50], [-1.88, -5.47, -20]],
        ['January', 'Enero 31 de 2027', '2027-01-31', [3.5, 10.76, 3.5], [-1.88, -5.47, -1.88]],
        ['February of a leap year', 'Febrero 29 de 2028', '2028-02-29', [3.27, 10.64, 6.89], [-1.76, -5.41, -3.6]],
        ['February of a common year', 'Febrero 28 de 2027', '2027-02-28', [3.16, 10.51, 6.77], [-1.7, -5.35, -3.54]],
    ])('should calculate the actual returns of a cutoff in %s', (_case, date, cutoff, portfolio, benchmark) => {
        const result = parseFactSheetReturns(factSheet(date, 'Mes50.00%-20.00%', 'Trimestre50.00%-20.00%', 'Año corrido50.00%-20.00%'));
        expect(result?.cutoff).toBe(cutoff);
        expect(result?.periods.map(period => period.period)).toEqual(['Mes', 'Trimestre', 'Año corrido']);
        expect(result?.periods.map(period => period.actual)).toEqual(portfolio);
        expect(result?.periods.map(period => period.benchmarkActual)).toEqual(benchmark);
    });

    it.each([
        ['Enero', '01'], ['Febrero', '02'], ['Marzo', '03'], ['Abril', '04'], ['Mayo', '05'], ['Junio', '06'],
        ['Julio', '07'], ['Agosto', '08'], ['Septiembre', '09'], ['Octubre', '10'], ['Noviembre', '11'], ['Diciembre', '12'],
    ])('should read a cutoff date in %s without distinguishing case', (month, number) => {
        for (const name of [month, month.toUpperCase(), month.toLowerCase()]) {
            expect(parseFactSheetReturns(factSheet(`${name} 28 de 2026`, '1 año5.00%-'))?.cutoff).toBe(`2026-${number}-28`);
        }
    });

    it('should use the first cutoff date', () => {
        expect(parseFactSheetReturns(`${WITH_BENCHMARK}\nOctubre 31 de 2025`)?.cutoff).toBe('2026-11-30');
    });

    it('should ignore the volatility table, which repeats the periods', () => {
        expect(parseFactSheetReturns(`${WITH_BENCHMARK}\n${VOLATILITY}`)).toEqual(parseFactSheetReturns(WITH_BENCHMARK));
        expect(parseFactSheetReturns(`${WITHOUT_BENCHMARK}\n${VOLATILITY}`)?.periods.map(period => period.period)).toEqual(['Mes', 'Trimestre']);
    });

    it('should ignore rows before the title of the table', () => {
        const text = ['Noviembre 30 de 2026', 'Mes99.00%98.00%', '1 año97.00%96.00%', TITLE, 'Mes-10.47%2.81%'].join('\n');
        expect(parseFactSheetReturns(text)?.periods).toEqual([
            { period: 'Mes', annualized: -10.47, actual: -0.9, benchmarkAnnualized: 2.81, benchmarkActual: 0.23 },
        ]);
    });

    it.each([
        ['the text is empty', ''],
        ['the table does not exist', `Noviembre 30 de 2026\n${VOLATILITY}`],
        ['there is no cutoff date', WITH_BENCHMARK.replace('Noviembre 30 de 2026\n', '')],
        ['the month of the cutoff date does not exist', WITH_BENCHMARK.replace('Noviembre', 'Brumario')],
        ['the day of the cutoff date does not exist', WITH_BENCHMARK.replace('Noviembre 30', 'Febrero 30')],
        ['no period has data', factSheet('Noviembre 30 de 2026', 'Mes--', 'Trimestre--', '1 año--', '5 años--', 'Año corrido--')],
        ['only the volatility table has data', `${factSheet('Noviembre 30 de 2026', 'Mes--', '1 año--')}\n${VOLATILITY}`],
    ])('should return null when %s', (_case, text) => {
        expect(parseFactSheetReturns(text)).toBeNull();
    });
});

describe('formatFactSheetReturns', () => {
    const HEADER = '**Rentabilidades de la ficha al 2026-11-30** (calculadas a partir de la ficha técnica):';
    const format = (...periods: FactSheetReturns['periods']) => formatFactSheetReturns({ cutoff: '2026-11-30', periods });
    const lines = (text: string) => text.trimEnd().split('\n');

    it('should write the header, a blank line and one line per period with its benchmark', () => {
        expect(lines(format(
            { period: 'Mes', annualized: -10.47, actual: -0.9, benchmarkAnnualized: 2.81, benchmarkActual: 0.23 },
            { period: 'Trimestre', annualized: 8.49, actual: 2.05, benchmarkAnnualized: 20.84, benchmarkActual: 4.83 },
            { period: '1 año', annualized: 32.52, actual: null, benchmarkAnnualized: 45.23, benchmarkActual: null },
            { period: '5 años', annualized: 25.66, actual: null, benchmarkAnnualized: 33.3, benchmarkActual: null },
        ))).toEqual([
            HEADER,
            '',
            '- **Mes:** -0,90% real (la ficha lo muestra anualizado: -10,47%). Benchmark: 0,23%. **Por debajo por 1,13 puntos**',
            '- **Trimestre:** 2,05% real (la ficha lo muestra anualizado: 8,49%). Benchmark: 4,83%. **Por debajo por 2,78 puntos**',
            '- **1 año:** 32,52% efectivo anual. Benchmark: 45,23%. **Por debajo por 12,71 puntos**',
            '- **5 años:** 25,66% efectivo anual. Benchmark: 33,30%. **Por debajo por 7,64 puntos**',
        ]);
    });

    it('should end with a notice when no period has benchmark', () => {
        expect(lines(format(
            { period: 'Mes', annualized: -10.47, actual: -0.9, ...NO_BENCHMARK },
            { period: '5 años', annualized: 25.66, actual: null, ...NO_BENCHMARK },
        ))).toEqual([
            HEADER,
            '',
            '- **Mes:** -0,90% real (la ficha lo muestra anualizado: -10,47%)',
            '- **5 años:** 25,66% efectivo anual',
            '- Sin benchmark en la ficha.',
        ]);
    });

    it('should not add the notice when only some periods have benchmark', () => {
        const result = lines(format(
            { period: '1 año', annualized: 5, actual: null, ...NO_BENCHMARK },
            { period: '5 años', annualized: 6, actual: null, benchmarkAnnualized: 7, benchmarkActual: null },
        ));
        expect(result.slice(2)).toEqual([
            '- **1 año:** 5,00% efectivo anual',
            '- **5 años:** 6,00% efectivo anual. Benchmark: 7,00%. **Por debajo por 1,00 puntos**',
        ]);
    });

    it.each([
        ['actual', { period: 'Año corrido', annualized: 5, actual: 4.5, benchmarkAnnualized: 3, benchmarkActual: 2.25 }, 'Benchmark: 2,25%', '2,25'],
        ['annual', { period: '1 año', annualized: 5, actual: null, benchmarkAnnualized: -1.5, benchmarkActual: null }, 'Benchmark: -1,50%', '6,50'],
    ] as const)('should say that the portfolio is above the benchmark comparing %s values', (_case, period, benchmark, points) => {
        const line = lines(format(period))[2];
        expect(line).toContain(benchmark);
        expect(line).toContain(`. **Por encima por ${points} puntos**`);
        expect(line).not.toContain('Por debajo');
    });

    it('should say that the portfolio is equal to the benchmark when the difference is 0', () => {
        const result = lines(format(
            // Anualizados distintos con la misma variación real: se comparan los reales
            { period: 'Mes', annualized: 1.2, actual: 0.1, benchmarkAnnualized: 1.21, benchmarkActual: 0.1 },
            { period: '1 año', annualized: 7, actual: null, benchmarkAnnualized: 7, benchmarkActual: null },
        ));
        expect(result.slice(2)).toEqual([
            '- **Mes:** 0,10% real (la ficha lo muestra anualizado: 1,20%). Benchmark: 0,10%. **Igual al benchmark**',
            '- **1 año:** 7,00% efectivo anual. Benchmark: 7,00%. **Igual al benchmark**',
        ]);
    });
});

describe('parseFactSheetRisk', () => {
    const ONE_YEAR = { period: '1 año', volatility: 30.25, ratio: 1.08, benchmarkVolatility: 39.43, benchmarkRatio: 1.15 };
    const FIVE_YEARS = { period: '5 años', volatility: 27.81, ratio: 0.92, benchmarkVolatility: 36.11, benchmarkRatio: 0.92 };

    /** Las dos tablas reales, con las filas de 1 año que se indiquen. */
    const withOneYear = (returns: string, volatility: string) => `${WITH_BENCHMARK}\n${VOLATILITY}`
        .replace('1 año32.52%45.23%', returns)
        .replace('1 año30.25%39.43%', volatility);

    it('should calculate the ratios of the two real tables', () => {
        expect(parseFactSheetRisk(`${WITH_BENCHMARK}\n${VOLATILITY}`)).toEqual([ONE_YEAR, FIVE_YEARS]);
    });

    it('should return 1 year before 5 years whatever the order of the rows', () => {
        const text = [
            factSheet('Noviembre 30 de 2026', '5 años25.66%33.30%', '1 año32.52%45.23%'),
            'Volatilidad histórica del portafolio', 'PortafolioBenchmark', '5 años27.81%36.11%', '1 año30.25%39.43%',
        ].join('\n');
        expect(parseFactSheetRisk(text)).toEqual([ONE_YEAR, FIVE_YEARS]);
    });

    it.each([
        ['the volatility has no benchmark', '1 año32.52%45.23%', '1 año30.25%-'],
        ['the return has no benchmark', '1 año32.52%-', '1 año30.25%39.43%'],
        ['the volatility has only benchmark', '1 año32.52%45.23%', '1 año-39.43%'],
        ['the return has only benchmark', '1 año-45.23%', '1 año30.25%39.43%'],
        ['the volatility has no data', '1 año32.52%45.23%', '1 año--'],
        ['the return has no data', '1 año--', '1 año30.25%39.43%'],
        ['the volatility has no row', '1 año32.52%45.23%', ''],
        ['the return has no row', '', '1 año30.25%39.43%'],
        ['the return is negative', '1 año-5.10%45.23%', '1 año30.25%39.43%'],
        ['the benchmark return is negative', '1 año32.52%-6.20%', '1 año30.25%39.43%'],
        ['both returns are negative', '1 año-5.10%-6.20%', '1 año30.25%39.43%'],
        ['the return is 0', '1 año0.00%45.23%', '1 año30.25%39.43%'],
        ['the benchmark return is 0', '1 año32.52%0.00%', '1 año30.25%39.43%'],
        ['the volatility is < 0.01%', '1 año32.52%45.23%', '1 año< 0.01%39.43%'],
        ['the benchmark volatility is < 0.01%', '1 año32.52%45.23%', '1 año30.25%< 0.01%'],
        ['both volatilities are < 0.01%', '1 año32.52%45.23%', '1 año< 0.01%< 0.01%'],
        ['the volatility is 0', '1 año32.52%45.23%', '1 año0.00%39.43%'],
        ['the benchmark volatility is 0', '1 año32.52%45.23%', '1 año30.25%0.00%'],
        ['the volatility is more than 3 times the one of the benchmark (real case)', '1 año8.53%8.59%', '1 año14.09%0.21%'],
        ['the benchmark volatility is more than 3 times the one of the portfolio', '1 año8.53%8.59%', '1 año0.21%14.09%'],
        ['the volatility is slightly more than 3 times the other', '1 año8.53%8.59%', '1 año30.31%10.10%'],
        ['the benchmark volatility is slightly more than 3 times the other', '1 año8.53%8.59%', '1 año10.10%30.31%'],
    ])('should omit only the period where %s', (_case, returns, volatility) => {
        expect(parseFactSheetRisk(withOneYear(returns, volatility))).toEqual([FIVE_YEARS]);
    });

    // 10.10 * 3 no da 30.30 exacto en punto flotante
    it.each([[30, 10], [10, 30], [30.3, 10.1], [10.1, 30.3]])('should keep a period whose volatilities differ exactly 3 times (%d and %d)', (portfolio, benchmark) => {
        const text = withOneYear('1 año30.30%30.30%', `1 año${portfolio.toFixed(2)}%${benchmark.toFixed(2)}%`);
        const ratio = (volatility: number) => Number((30.3 / volatility).toFixed(2));
        expect(parseFactSheetRisk(text)).toEqual([
            { period: '1 año', volatility: portfolio, ratio: ratio(portfolio), benchmarkVolatility: benchmark, benchmarkRatio: ratio(benchmark) },
            FIVE_YEARS,
        ]);
    });

    it('should return an empty array for a fact sheet without benchmark', () => {
        const volatility = ['Volatilidad histórica del portafolio', 'PortafolioBenchmark', 'Mes27.40%-', '1 año30.25%-', '5 años--'].join('\n');
        expect(parseFactSheetRisk(`${WITHOUT_BENCHMARK}\n${volatility}`)).toEqual([]);
        expect(parseFactSheetRisk(`${factSheet('Noviembre 30 de 2026', '1 año32.52%-', '5 años--')}\n${volatility}`)).toEqual([]);
    });

    it.each([
        ['the volatility table', WITH_BENCHMARK],
        ['the returns table', `Noviembre 30 de 2026\n${VOLATILITY}`],
        ['both tables', 'Noviembre 30 de 2026'],
    ])('should return an empty array without %s', (_case, text) => {
        expect(parseFactSheetRisk(text)).toEqual([]);
    });
});

describe('formatFactSheetRisk', () => {
    const HEADER = '**Riesgo frente al benchmark** (rentabilidad efectiva anual dividida por volatilidad, según la ficha; más alto es mejor):';
    const lines = (risk: PeriodRisk[]) => formatFactSheetRisk(risk).trimEnd().split('\n');

    it('should return an empty string without periods', () => {
        expect(formatFactSheetRisk([])).toBe('');
    });

    it('should write the header, a blank line and one line per period with its risk', () => {
        expect(lines([
            { period: '1 año', volatility: 30.25, ratio: 1.08, benchmarkVolatility: 39.43, benchmarkRatio: 1.15 },
            { period: '5 años', volatility: 27.81, ratio: 0.92, benchmarkVolatility: 36.11, benchmarkRatio: 0.92 },
        ])).toEqual([
            HEADER,
            '',
            '- **1 año:** relación 1,08, con volatilidad de 30,25%. Benchmark: 1,15, con volatilidad de 39,43%. **Peor que el benchmark**',
            '- **5 años:** relación 0,92, con volatilidad de 27,81%. Benchmark: 0,92, con volatilidad de 36,11%. **Igual al benchmark**',
        ]);
    });

    it('should say that the portfolio is better than the benchmark, with 2 decimals', () => {
        expect(lines([{ period: '1 año', volatility: 8, ratio: 1.5, benchmarkVolatility: 10.5, benchmarkRatio: 1 }])).toEqual([
            HEADER,
            '',
            '- **1 año:** relación 1,50, con volatilidad de 8,00%. Benchmark: 1,00, con volatilidad de 10,50%. **Mejor que el benchmark**',
        ]);
    });
});

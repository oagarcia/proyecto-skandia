// @spec src/specs/lib/fact-sheet-returns.spec.md
import { describe, it, expect } from 'vitest';
import { formatFactSheetReturns, parseFactSheetReturns, type FactSheetReturns } from './fact-sheet-returns';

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
    'Mes27.40%34.79%', 'Trimestre25.10%30.20%', '1 año22.30%28.40%', '5 años21.50%26.60%', 'Año corrido23.70%29.80%',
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

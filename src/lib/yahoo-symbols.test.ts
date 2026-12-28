// @spec src/specs/lib/yahoo-symbols.spec.md
// Usa la configuración real de yahoo-finance-settings.
import { describe, it, expect, afterEach } from 'vitest';
import { yahooFinanceResearchConfig } from '@/config/yahoo-finance-settings';
import type { Exposure } from './pdf-parser';
import { describeYahooTargets, selectYahooTargets } from './yahoo-symbols';

const PORTFOLIO = 'FPV Portafolio De Prueba';
const TECHNOLOGY = 'FPV Acciones Nuevas Tecnología';
const exposure = (name: string, weight: number, type = 'Deuda Privada'): Exposure => ({ name, type, sector: 'Financiero Local', weight });
const symbols = (exposures: Exposure[], name = PORTFOLIO) => selectYahooTargets(name, exposures).map(target => target.symbol);

const CIBEST = exposure('Grupo Cibest', 95.29, 'Acciones Colombia');
const BOGOTA = exposure('Banco De Bogota', 20);
const POPULAR = exposure('Banco Popular', 10);
const BBVA = exposure('Banco Bilbao Vizcaya Argentaria', 25);

describe('selectYahooTargets - issuers', () => {
    it('should select the issuer of a real portfolio', () => {
        expect(selectYahooTargets('FPV Acciones Grupo Cibest', [CIBEST, exposure('Banco Gnb Sudameris', 4.71, 'Liquidez')]))
            .toEqual([{ symbol: 'CIB', issuer: 'Grupo Cibest', holdings: [CIBEST] }]);
    });

    it('should add the holdings of each issuer and sort the issuers by their sum', () => {
        // AVAL suma 30 aunque ninguna de sus inversiones llega a los 25 de BBVA
        expect(selectYahooTargets(PORTFOLIO, [POPULAR, BBVA, BOGOTA])).toEqual([
            { symbol: 'AVAL', issuer: 'Grupo Aval', holdings: [BOGOTA, POPULAR] },
            { symbol: 'BBVA', issuer: expect.stringContaining('BBVA'), holdings: [BBVA] },
        ]);
    });

    it.each([
        ['one holding', [exposure('Ecopetrol', 15)]],
        ['two holdings', [exposure('Banco De Bogota', 10), exposure('Banco Popular', 5)]],
        // En punto flotante suman 14.999999999999998
        ['three holdings with decimals', [exposure('Banco De Bogota', 9.79), exposure('Banco Popular', 4.02), exposure('Banco De Occidente', 1.19)]],
    ])('should select an issuer that adds up to exactly 15 with %s', (_case, exposures) => {
        expect(symbols(exposures)).toHaveLength(1);
    });

    it.each([
        ['one holding', [exposure('Ecopetrol', 14.99)]],
        ['two holdings', [exposure('Banco De Bogota', 10), exposure('Banco Popular', 4.99)]],
        ['holdings of different issuers', [exposure('Ecopetrol', 14), exposure('Banco Popular', 14)]],
    ])('should not select an issuer below 15 with %s', (_case, exposures) => {
        expect(symbols(exposures)).toEqual([]);
    });

    it('should select at most 2 issuers, the ones with the largest sums', () => {
        expect(symbols([exposure('Ecopetrol', 20), exposure('Repsol', 30, 'Rv. Internacional'), exposure('Bancolombia', 25)])).toEqual(['REP.MC', 'CIB']);
    });

    it.each(['banco de bogota', 'BANCO DE BOGOTA', 'Banco De Bogotá'])('should match the holding "%s" ignoring case and accents', name => {
        expect(symbols([exposure(name, 20)])).toEqual(['AVAL']);
    });

    it.each(['Banco Popular Dominicano', 'Nuevo Banco Popular', 'Banco', 'Ecopetrol Usa', 'EC', 'CIB'])('should not match "%s", which is not a complete name', name => {
        expect(symbols([exposure(name, 50)])).toEqual([]);
    });

    it.each([
        ['liquidity', exposure('Bancolombia', 40, 'Liquidez')],
        ['derivatives', exposure('Bancolombia', 40, 'Derivados')],
        ['weight 0', exposure('Bancolombia', 0)],
        ['negative weight', exposure('Bancolombia', -40)],
    ])('should ignore holdings with %s', (_case, ignored) => {
        expect(symbols([ignored])).toEqual([]);
        // Tampoco completan el mínimo, ni restan, ni aparecen en `holdings`
        expect(symbols([ignored, exposure('Grupo Cibest', 14)])).toEqual([]);
        const valid = exposure('Grupo Cibest', 16, 'Acciones Colombia');
        expect(selectYahooTargets(PORTFOLIO, [ignored, valid])).toEqual([{ symbol: 'CIB', issuer: 'Grupo Cibest', holdings: [valid] }]);
    });

    it('should return an empty array when there is no issuer', () => {
        expect(selectYahooTargets(PORTFOLIO, [])).toEqual([]);
        expect(selectYahooTargets(PORTFOLIO, [exposure('Vanguard S&P 500 Etf Voo', 60, 'Rv. Internacional')])).toEqual([]);
    });

    // Nombres que existen en el prototipo de cualquier objeto
    it.each(['constructor', 'toString', '__proto__'])('should not take symbols from the portfolio name "%s"', name => {
        expect(selectYahooTargets(name, [])).toEqual([]);
        expect(symbols([CIBEST], name)).toEqual(['CIB']);
    });
});

describe('selectYahooTargets - fixed symbols', () => {
    const portfolios = yahooFinanceResearchConfig.portfolios as Record<string, string[]>;
    afterEach(() => { delete portfolios[PORTFOLIO]; });

    it.each([['without holdings', []], ['with holdings of other issuers', [CIBEST, BBVA]]])('should return the three symbols of the technology portfolio %s', (_case, exposures) => {
        expect(selectYahooTargets(TECHNOLOGY, exposures)).toEqual(['^IXIC', 'BST', 'IXN'].map(symbol => ({ symbol, issuer: symbol, holdings: [] })));
    });

    it('should keep the configured order and include the related holdings without a minimum weight', () => {
        portfolios[PORTFOLIO] = ['EC', 'BST', 'AVAL'];
        const small = exposure('Banco Popular', 1);
        const large = exposure('Banco De Bogota', 2);
        expect(selectYahooTargets(PORTFOLIO, [small, large, CIBEST])).toEqual([
            { symbol: 'EC', issuer: 'Ecopetrol', holdings: [] },
            { symbol: 'BST', issuer: 'BST', holdings: [] },
            { symbol: 'AVAL', issuer: 'Grupo Aval', holdings: [large, small] },
        ]);
    });
});

describe('describeYahooTargets', () => {
    it('should write one line per symbol with its holdings', () => {
        expect(describeYahooTargets([
            { symbol: 'AVAL', issuer: 'Grupo Aval', holdings: [exposure('Banco De Bogota', 24.1), exposure('Banco Popular', 5)] },
            { symbol: 'CIB', issuer: 'Grupo Cibest', holdings: [CIBEST] },
        ])).toBe([
            '- AVAL (Grupo Aval): Banco De Bogota, Deuda Privada, 24.1% del portafolio; Banco Popular, Deuda Privada, 5% del portafolio',
            '- CIB (Grupo Cibest): Grupo Cibest, Acciones Colombia, 95.29% del portafolio',
        ].join('\n'));
    });

    it('should omit the symbols without holdings', () => {
        expect(describeYahooTargets([
            { symbol: 'BST', issuer: 'BST', holdings: [] },
            { symbol: 'CIB', issuer: 'Grupo Cibest', holdings: [CIBEST] },
        ])).toBe('- CIB (Grupo Cibest): Grupo Cibest, Acciones Colombia, 95.29% del portafolio');
    });

    it('should return an empty string when no symbol has holdings', () => {
        expect(describeYahooTargets([])).toBe('');
        expect(describeYahooTargets(selectYahooTargets(TECHNOLOGY, []))).toBe('');
    });
});

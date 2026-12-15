// @spec src/specs/lib/holdings.spec.md
import { describe, it, expect } from 'vitest';
import {
    parseHoldingsText, matchFund, buildHoldings, detectHarvested, parseStoredContracts,
    MAX_HOLDINGS_TEXT_LENGTH, type CatalogFund, type ParsedRow,
} from './holdings';

// All balances in this file are made up.
const HEADERS = ['Portafolio', 'Participación', 'Unidades', 'Valor Unidad', 'Saldo total'];
const ROWS = [
    ['FPV Strategist Liquidez Col', '60%', '2000.5', '$3.000,00', '$6.001.500'],
    ['FVP ACCIONES GRUPO CIBEST', '30.01%', '75.0375', '$40.000,00', '$3.001.500'],
    ['FPV Acciones Nuevas Tecnología', '9.99%', '16.66', '$60.000,25', '$999.604'],
];

const CATALOG: CatalogFund[] = [
    { id: 'SKTEMP', name: 'FPV Strategist Liquidez Col', type: 'RF', unitValue: 3000.001 },
    { id: 'OMBCLM', name: 'FPV Acciones Grupo Cibest', type: 'RV', unitValue: 40000 },
    { id: 'OMACTE', name: 'FPV Acciones Nuevas Tecnología', type: 'RV', unitValue: 60000.2549 },
    { id: 'SRF329', name: 'FVP_Renta_Fija_Marzo_2029-I', type: 'RF', unitValue: 10000.12 },
    { id: 'SRFM29', name: 'FVP Renta Fija Marzo 2029-II', type: 'RF', unitValue: 10000.34 },
    { id: 'ZERO01', name: 'Fondo sin valor', type: 'RF', unitValue: 0 },
];

const row = (name: string, unitValue = 1): ParsedRow => ({ name, participation: 1, units: 1, unitValue, balance: unitValue });

describe('parseHoldingsText', () => {
    const expected = [
        { name: 'FPV Strategist Liquidez Col', participation: 60, units: 2000.5, unitValue: 3000, balance: 6001500 },
        { name: 'FVP ACCIONES GRUPO CIBEST', participation: 30.01, units: 75.0375, unitValue: 40000, balance: 3001500 },
        { name: 'FPV Acciones Nuevas Tecnología', participation: 9.99, units: 16.66, unitValue: 60000.25, balance: 999604 },
    ];

    it('should parse tab-separated rows', () => {
        const result = parseHoldingsText([HEADERS, ...ROWS].map(r => r.join('\t')).join('\n'));
        expect(result.rows).toEqual(expected);
        expect(result.rejected).toEqual([]);
        expect(result.error).toBeUndefined();
        expect(result.participationTotal).toBeCloseTo(100);
    });

    it('should parse one cell per line', () => {
        expect(parseHoldingsText([HEADERS, ...ROWS].flat().join('\n')).rows).toEqual(expected);
        expect(parseHoldingsText([HEADERS, ...ROWS].flat().join('\r\n\r\n')).rows).toEqual(expected);
    });

    it('should ignore headers and the future contributions table', () => {
        const future = 'Tus portafolios para futuros aportes\nPortafolio\tParticipación\nFPV Strategist Liquidez Col\t100%\n';
        const table = ROWS.map(r => r.join('\t')).join('\n');
        expect(parseHoldingsText(future + table).rows).toEqual(expected);
        expect(parseHoldingsText(table + '\n' + future).rows).toEqual(expected);
    });

    it('should reject rows whose balance does not add up', () => {
        const result = parseHoldingsText('Fondo A\t50%\t10\t$1.000,00\t$10.000\nFondo B\t50%\t10\t$1.000,00\t$12.000');
        expect(result.rows.map(r => r.name)).toEqual(['Fondo A']);
        expect(result.rejected.map(r => r.name)).toEqual(['Fondo B']);
    });

    it('should expose missing rows through participationTotal', () => {
        expect(parseHoldingsText(ROWS[0].join('\t')).participationTotal).toBe(60);
    });

    it('should return an error for empty or oversized text', () => {
        expect(parseHoldingsText('').error).toBeTruthy();
        expect(parseHoldingsText('hola mundo').error).toBeTruthy();
        const oversized = parseHoldingsText(ROWS[0].join('\t') + ' '.repeat(MAX_HOLDINGS_TEXT_LENGTH));
        expect(oversized.error).toBeTruthy();
        expect(oversized.rows).toEqual([]);
    });
});

describe('matchFund', () => {
    it('should match names ignoring case, accents, underscores and FPV/FVP', () => {
        expect(matchFund(row('FVP ACCIONES GRUPO CIBEST'), CATALOG)).toBe('OMBCLM');
        expect(matchFund(row('fpv acciones nuevas tecnologia'), CATALOG)).toBe('OMACTE');
        expect(matchFund(row('FPV Renta Fija  Marzo 2029-I'), CATALOG)).toBe('SRF329');
        expect(matchFund(row('FVP_Renta_Fija_Marzo_2029-II'), CATALOG)).toBe('SRFM29');
    });

    it('should fall back to the unit value', () => {
        expect(matchFund(row('Nombre distinto', 60000.25), CATALOG)).toBe('OMACTE');
        const duplicated = [...CATALOG, { id: 'OTHER1', name: 'FVP Acciones Grupo Cibest', type: 'RV', unitValue: 5 }];
        expect(matchFund(row('FPV Acciones Grupo Cibest', 40000), duplicated)).toBe('OMBCLM');
    });

    it('should return null when ambiguous or unknown', () => {
        expect(matchFund(row('Nombre distinto', 123), CATALOG)).toBeNull();
        expect(matchFund(row('Nombre distinto', 0), CATALOG)).toBeNull();
        const twins = [{ id: 'A1', name: 'Uno', type: 'RV', unitValue: 7 }, { id: 'A2', name: 'Dos', type: 'RV', unitValue: 7 }];
        expect(matchFund(row('Tres', 7), twins)).toBeNull();
    });
});

describe('buildHoldings', () => {
    it('should merge duplicates and keep harvest dates', () => {
        const result = buildHoldings(
            [{ fundId: 'A1', units: 1 }, { fundId: 'A1', units: 2 }, { fundId: 'A2', units: 5 }],
            [
                { fundId: 'A1', units: 99, harvestedAt: '2026-11-01', snoozedUntil: '2026-11-08' },
                { fundId: 'GONE', units: 1, harvestedAt: '2026-11-01' },
            ],
        );
        expect(result).toEqual([
            { fundId: 'A1', units: 3, harvestedAt: '2026-11-01', snoozedUntil: '2026-11-08' },
            { fundId: 'A2', units: 5 },
        ]);
    });
});

describe('buildHoldings after a harvest', () => {
    it('should restart the count only in the harvested funds', () => {
        const previous = [
            { fundId: 'A1', units: 10, harvestedAt: '2026-10-01', snoozedUntil: '2026-11-08' },
            { fundId: 'A2', units: 10, harvestedAt: '2026-10-01' },
        ];
        const entries = [{ fundId: 'A1', units: 9 }, { fundId: 'A2', units: 10 }];
        expect(buildHoldings(entries, previous, { fundIds: ['A1'], date: '2026-11-05' })).toEqual([
            { fundId: 'A1', units: 9, harvestedAt: '2026-11-05' },
            { fundId: 'A2', units: 10, harvestedAt: '2026-10-01' },
        ]);
    });
});

describe('detectHarvested', () => {
    const previous = [{ fundId: 'CASH', units: 1000 }, { fundId: 'EQ1', units: 100 }, { fundId: 'EQ2', units: 100 }, { fundId: 'BOND', units: 100 }];
    const detect = (units: Record<string, number>) => detectHarvested(
        previous,
        Object.entries({ CASH: 1100, EQ1: 100, EQ2: 100, BOND: 100, ...units }).map(([fundId, value]) => ({ fundId, units: value })),
        new Set(['EQ1', 'EQ2', 'EQ3']),
        'CASH',
    );

    it('should detect equity funds that moved gains to the target', () => {
        expect(detect({ EQ1: 94 })).toEqual(['EQ1']);
        expect(detect({ EQ1: 94, EQ2: 95, BOND: 50, EQ3: 5 })).toEqual(['EQ1', 'EQ2']);
    });

    it('should ignore withdrawals and small differences', () => {
        expect(detect({ EQ1: 94, CASH: 1000 })).toEqual([]);
        expect(detect({ EQ1: 99.6 })).toEqual([]);
        expect(detect({ EQ1: 110 })).toEqual([]);
    });

    it('should add up repeated rows before comparing', () => {
        const next = [{ fundId: 'CASH', units: 1100 }, { fundId: 'EQ1', units: 60 }, { fundId: 'EQ1', units: 40 }];
        expect(detectHarvested(previous, next, new Set(['EQ1']), 'CASH')).toEqual([]);
    });
});

describe('parseStoredContracts', () => {
    it('should discard malformed stored data', () => {
        expect(parseStoredContracts(null)).toEqual([]);
        expect(parseStoredContracts({})).toEqual([]);
        const valid = { id: 'c1', alias: 'Contrato 1', holdings: [{ fundId: 'OMBCLM', units: 2, harvestedAt: '2026-11-01' }] };
        const result = parseStoredContracts([
            valid,
            'x',
            { id: 'c2', alias: 'Sin fondos' },
            {
                id: 'c3', alias: 'Contrato 3', holdings: [
                    { fundId: '../x', units: 1 },
                    { fundId: 'A1', units: -1 },
                    { fundId: 'A2', units: '5' },
                    { fundId: 'A3', units: null },
                    { fundId: 'A4', units: 4, harvestedAt: 'ayer' },
                ],
            },
        ]);
        expect(result).toEqual([valid, { id: 'c3', alias: 'Contrato 3', holdings: [{ fundId: 'A4', units: 4 }] }]);
    });
});

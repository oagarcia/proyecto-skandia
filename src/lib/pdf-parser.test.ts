// @spec src/specs/lib/pdf-parser.spec.md
import { describe, it, expect } from 'vitest';
import {
    extractBenchmarkFromText, extractExposuresFromText, extractFactSheetFromPdf, extractHoldingsFromText, hasHoldingsData, pdfHasHoldingsData,
} from './pdf-parser';

// Tests de la lógica pura de parseo de texto (sin I/O de PDF)
// Las funciones FromPdf solo añaden la capa de I/O

const SECTION_HEADER = 'Principales inversiones del portafolio';

const makePdfText = (holdingLines: string[]) =>
    `Ficha Técnica del Portafolio\n${SECTION_HEADER}\nEmisores\n${holdingLines.join('\n')}`;

describe('extractHoldingsFromText', () => {
    it('should return empty array when section marker is not found', () => {
        const result = extractHoldingsFromText('Texto del PDF sin la sección esperada');
        expect(result).toEqual([]);
    });

    it('should return empty array for text with section but no holding lines (no % endings)', () => {
        const text = `${SECTION_HEADER}\nEmisores\nEsta sección no tiene líneas con porcentajes`;
        const result = extractHoldingsFromText(text);
        expect(result).toEqual([]);
    });

    it('should extract holdings from lines ending in percentage', () => {
        const lines = [
            'Jpmorgan Global Research Enhanced Equity Esg Etf Rv. Internacional 33.09%',
            'Pinebridge Global Dynamic Asset Allocation Fund Fondo Internacional 25.00%',
        ];
        const result = extractHoldingsFromText(makePdfText(lines));
        expect(result.length).toBe(2);
        expect(result.some(h => h.includes('Jpmorgan'))).toBe(true);
        expect(result.some(h => h.includes('Pinebridge'))).toBe(true);
    });

    it('should strip type keywords from holding names', () => {
        const lines = [
            'Jpmorgan Global Research Enhanced Equity Rv. Internacional 33.09%',
        ];
        const result = extractHoldingsFromText(makePdfText(lines));
        expect(result[0]).not.toContain('Rv. Internacional');
        expect(result[0]).toContain('Jpmorgan');
    });

    it('should strip Derivados keyword from holding names', () => {
        const lines = ['Some Fund Name Derivados 12.50%'];
        const result = extractHoldingsFromText(makePdfText(lines));
        expect(result[0]).not.toContain('Derivados');
    });

    it('should return at most 10 holdings', () => {
        // Generar 15 líneas de holdings válidos
        const lines = Array.from({ length: 15 }, (_, i) =>
            `Holding Name ${String(i + 1).padStart(2, '0')} Fund Rv. Internacional ${(i + 1).toFixed(2)}%`
        );
        const result = extractHoldingsFromText(makePdfText(lines));
        expect(result.length).toBeLessThanOrEqual(10);
    });

    it('should filter out noise entries with 3 or fewer characters', () => {
        // Una línea donde el nombre después de limpiar quedaría muy corto
        const lines = ['A Rv. Internacional 5.00%'];
        const result = extractHoldingsFromText(makePdfText(lines));
        expect(result).toEqual([]);
    });

    it('should skip column header lines (Emisores, Tipo de Inversión)', () => {
        const text = `${SECTION_HEADER}\nEmisores\nTipo de Inversión\nJpmorgan Global Research Rv. Internacional 33.09%`;
        const result = extractHoldingsFromText(text);
        expect(result.length).toBe(1);
        expect(result[0]).toContain('Jpmorgan');
    });
});

// Texto real extraído de una ficha sin publicar (plantilla vacía: tiene el título pero no filas)
const EMPTY_TEMPLATE_TEXT = [
    'Distribución del Portafolio5',
    SECTION_HEADER,
    'EmisorParticipación',
    'Revisor Fiscal del Fondo de Pensiones Voluntarias',
    'Hoja de vida del administrador',
    'Empresas vinculadas y relacionadas con la administrado',
    '6',
    '7',
    'Otros fondos a su cargo',
    'Mail',
].join('\n');

// Texto real extraído de una ficha publicada
const PUBLISHED_TEXT = [
    SECTION_HEADER,
    'EmisoresTipo de InversionSector Económico% del Portafolio',
    'Grupo Cibest S AAcciones ColombiaFinanciero Local93.50%',
    'Banco Gnb Sudameris S.A.LiquidezFinanciero Local6.18%',
    'Bancolombia S.A.LiquidezFinanciero Local0.26%',
    'Información adicional del portafolio y el FVP',
].join('\n');

describe('extractHoldingsFromText - issuer name', () => {
    const extract = (...lines: string[]) => extractHoldingsFromText(makePdfText(lines));

    // Filas reales: pdf-parse entrega nombre, tipo, sector y porcentaje pegados
    it.each([
        ['Grupo Cibest S AAcciones ColombiaFinanciero Local35.50%', 'Grupo Cibest'],
        ['Ecopetrol S.A.Acciones ColombiaReal Local7.44%', 'Ecopetrol'],
        ['Interconexion Electrica S.A. EAcciones ColombiaReal Local6.88%', 'Interconexion Electrica'],
        ['Empresa De Energia De Bogota SDeuda PrivadaCuasisoberano6.79%', 'Empresa De Energia De Bogota'],
        ['Ministerio De Hacienda Y Credito PublicoDeuda PúblicaNación99.97%', 'Ministerio De Hacienda Y Credito Publico'],
        ['Citibank NaLiquidezFinanciero Internacional< 0.01%', 'Citibank Na'],
        ['Grupo Aval LimitedRf. InternacionalReal Internacional8.14%', 'Grupo Aval Limited'],
        ['Davivienda Group S AAcciones ColombiaEmisor Extranjero2.85%', 'Davivienda Group'],
        ['Repsol S ARv. InternacionalEmisor Extranjero58.05%', 'Repsol'],
        ['InmovalAlternativosInmobiliario Local6.18%', 'Inmoval'],
        ['Ishares Diversified Commodity Swap Ucits EtfCommodityFondo Internacional38.20%', 'Ishares Diversified Commodity Swap Ucits Etf'],
        ['Vanguard S&P 500 Etf VooRv. InternacionalFondo Internacional39.92%', 'Vanguard S&P 500 Etf Voo'],
        ['Fic Cerrado Ashmore Acciones Colombia  LatamAcciones ColombiaFondo Local3.76%', 'Fic Cerrado Ashmore Acciones Colombia Latam'],
    ])('should return only the issuer name of "%s"', (row, name) => {
        expect(extract(row)).toEqual([name]);
    });

    it.each([
        'Acciones Colombia', 'Rv. Internacional', 'Rf. Internacional', 'Deuda Privada', 'Deuda Pública',
        'Liquidez', 'Alternativos', 'Commodity', 'Derivados',
    ])('should cut the name at the investment type "%s"', type => {
        expect(extract(`Emisor Uno${type}Real Local7.44%`, `Emisor Dos ${type} Real Local 7.44%`)).toEqual(['Emisor Uno', 'Emisor Dos']);
    });

    it('should cut the name at the last investment type', () => {
        expect(extract(
            'Fondo Liquidez PlusLiquidezFinanciero Local1.00%',
            'Fondo Deuda Privada AndinaAlternativosFondo Local2.00%',
        )).toEqual(['Fondo Liquidez Plus', 'Fondo Deuda Privada Andina']);
    });

    it('should collapse repeated spaces in the name', () => {
        expect(extract('Banco   De  BogotaLiquidezFinanciero Local1.00%')).toEqual(['Banco De Bogota']);
    });

    it.each(['S.A.', 'S A', 'S.A. E', 'S'])('should remove the legal suffix "%s"', suffix => {
        expect(extract(`Empresa Andina ${suffix}Acciones ColombiaReal Local1.00%`)).toEqual(['Empresa Andina']);
    });

    it.each(['Ishares', 'Repsa', 'Grupo Repsa', 'Fondos S A Andinos'])('should not remove letters that are not a legal suffix from "%s"', name => {
        expect(extract(`${name}Acciones ColombiaReal Local1.00%`)).toEqual([name]);
    });

    it('should omit repeated names keeping the order of first appearance', () => {
        expect(extract(
            'Bancolombia S.A.LiquidezFinanciero Local5.00%',
            'Ecopetrol S.A.Acciones ColombiaReal Local4.00%',
            'Bancolombia S AAcciones ColombiaFinanciero Local3.00%',
            'InmovalAlternativosInmobiliario Local2.00%',
            'Ecopetrol S.A.Deuda PrivadaReal Local1.00%',
        )).toEqual(['Bancolombia', 'Ecopetrol', 'Inmoval']);
    });

    it('should return the first 10 names without counting repeated ones', () => {
        const names = Array.from({ length: 12 }, (_, i) => `Emisor ${String.fromCharCode(65 + i).repeat(4)}`);
        const rows = names.flatMap(name => [
            `${name}LiquidezFinanciero Local2.00%`,
            `${name} S.A.Acciones ColombiaReal Local1.00%`,
        ]);
        expect(extract(...rows)).toEqual(names.slice(0, 10));
    });

    it('should return the exact names of a published fact sheet', () => {
        expect(extractHoldingsFromText(PUBLISHED_TEXT)).toEqual(['Grupo Cibest', 'Banco Gnb Sudameris', 'Bancolombia']);
    });
});

describe('extractExposuresFromText', () => {
    const extract = (...lines: string[]) => extractExposuresFromText(makePdfText(lines));

    it.each([
        ['Grupo Cibest S AAcciones ColombiaFinanciero Local35.50%', 'Grupo Cibest', 'Acciones Colombia', 'Financiero Local', 35.5],
        ['Ecopetrol S.A.Acciones ColombiaReal Local7.44%', 'Ecopetrol', 'Acciones Colombia', 'Real Local', 7.44],
        ['Interconexion Electrica S.A. EAcciones ColombiaReal Local6.88%', 'Interconexion Electrica', 'Acciones Colombia', 'Real Local', 6.88],
        ['Empresa De Energia De Bogota SDeuda PrivadaCuasisoberano6.79%', 'Empresa De Energia De Bogota', 'Deuda Privada', 'Cuasisoberano', 6.79],
        ['Ministerio De Hacienda Y Credito PublicoDeuda PúblicaNación99.97%', 'Ministerio De Hacienda Y Credito Publico', 'Deuda Pública', 'Nación', 99.97],
        ['Grupo Aval LimitedRf. InternacionalReal Internacional8.14%', 'Grupo Aval Limited', 'Rf. Internacional', 'Real Internacional', 8.14],
        ['Repsol S ARv. InternacionalEmisor Extranjero58.05%', 'Repsol', 'Rv. Internacional', 'Emisor Extranjero', 58.05],
        ['InmovalAlternativosInmobiliario Local6.18%', 'Inmoval', 'Alternativos', 'Inmobiliario Local', 6.18],
        ['Ishares Diversified Commodity Swap Ucits EtfCommodityFondo Internacional38.20%', 'Ishares Diversified Commodity Swap Ucits Etf', 'Commodity', 'Fondo Internacional', 38.2],
        ['Vanguard S&P 500 Etf VooRv. InternacionalFondo Internacional39.92%', 'Vanguard S&P 500 Etf Voo', 'Rv. Internacional', 'Fondo Internacional', 39.92],
        ['Fic Cerrado Ashmore Acciones Colombia  LatamAcciones ColombiaFondo Local3.76%', 'Fic Cerrado Ashmore Acciones Colombia Latam', 'Acciones Colombia', 'Fondo Local', 3.76],
        ['Ecopetrol S.A. Acciones Colombia Real Local 7.44%', 'Ecopetrol', 'Acciones Colombia', 'Real Local', 7.44],
    ])('should split name, type, sector and weight of "%s"', (row, name, type, sector, weight) => {
        expect(extract(row)).toEqual([{ name, type, sector, weight }]);
    });

    it('should remove the trailing hyphen of the sector and keep the weight negative', () => {
        expect(extract('Banco Davivienda S.A.DerivadosFinanciero Local-1.20%'))
            .toEqual([{ name: 'Banco Davivienda', type: 'Derivados', sector: 'Financiero Local', weight: -1.2 }]);
    });

    it('should use weight 0 when the row says "< 0.01%"', () => {
        expect(extract('Citibank NaLiquidezFinanciero Internacional< 0.01%'))
            .toEqual([{ name: 'Citibank Na', type: 'Liquidez', sector: 'Financiero Internacional', weight: 0 }]);
    });

    it('should leave type and sector empty when the row has no known type', () => {
        expect(extract('Pinebridge Global Dynamic Fund 25.00%'))
            .toEqual([{ name: 'Pinebridge Global Dynamic Fund', type: '', sector: '', weight: 25 }]);
    });

    it('should merge rows with the same name and type in the position of the first one', () => {
        expect(extract(
            'Bancolombia S.A.LiquidezFinanciero Local0.10%',
            'Ecopetrol S.A.Acciones ColombiaReal Local7.44%',
            'Bancolombia S ALiquidezFinanciero Local0.20%',
            'Bancolombia S.A.Acciones ColombiaFinanciero Local5.00%',
        )).toEqual([
            { name: 'Bancolombia', type: 'Liquidez', sector: 'Financiero Local', weight: 0.3 },
            { name: 'Ecopetrol', type: 'Acciones Colombia', sector: 'Real Local', weight: 7.44 },
            { name: 'Bancolombia', type: 'Acciones Colombia', sector: 'Financiero Local', weight: 5 },
        ]);
    });

    it('should omit names of 3 characters or fewer', () => {
        expect(extract('AbcLiquidezFinanciero Local1.00%', 'Abc S.A.LiquidezFinanciero Local1.00%', 'AbcdLiquidezFinanciero Local2.00%'))
            .toEqual([{ name: 'Abcd', type: 'Liquidez', sector: 'Financiero Local', weight: 2 }]);
    });

    it('should return at most 10 exposures without counting merged rows', () => {
        const names = Array.from({ length: 12 }, (_, i) => `Emisor ${String.fromCharCode(65 + i).repeat(4)}`);
        const rows = names.flatMap(name => [`${name}LiquidezFinanciero Local2.00%`, `${name} S.A.LiquidezFinanciero Local1.00%`]);
        const result = extract(...rows);
        expect(result.map(exposure => exposure.name)).toEqual(names.slice(0, 10));
        expect(result.slice(0, 9).every(exposure => exposure.weight === 3)).toBe(true);
    });

    it('should return an empty array when the section is missing', () => {
        expect(extractExposuresFromText('Otra sección\nEcopetrol S.A.Acciones ColombiaReal Local7.44%')).toEqual([]);
        expect(extractExposuresFromText(EMPTY_TEMPLATE_TEXT)).toEqual([]);
    });
});

describe('extractBenchmarkFromText', () => {
    const HORIZON = 'Horizonte recomendado: El Horizonte de inversión es mayor a 5 años';
    const extract = (content: string) => extractBenchmarkFromText(`Ficha técnica\nÍndice de referencia:${content}\n${HORIZON}\nOtra sección`);

    // Textos reales de fichas publicadas
    it.each([
        [
            'global stocks',
            ' El índice de referencia es un benchmark teórico compuesto por el índice accionario MSCI\nACWI INDEX en un 95%, IBR Overnight al 5% y exposición cambiaria a dólar del 30%.',
            'El índice de referencia es un benchmark teórico compuesto por el índice accionario MSCI ACWI INDEX en un 95%, IBR Overnight al 5% y exposición cambiaria a dólar del 30%.',
        ],
        [
            'international bonds',
            ' Este portafolio tiene como referencia en renta fija internacional al 50% iShares Global Corp\nBond ETF y 50% iShares US Treasury Bond ETF - 100% descubierto.',
            'Este portafolio tiene como referencia en renta fija internacional al 50% iShares Global Corp Bond ETF y 50% iShares US Treasury Bond ETF - 100% descubierto.',
        ],
    ])('should return the benchmark of a published fact sheet (%s)', (_case, content, expected) => {
        expect(extract(content)).toBe(expected);
    });

    it('should trim the text and collapse line breaks and repeated spaces', () => {
        expect(extract('  \n  MSCI   Emerging \n\n Markets\r\nIndex  al 95%  \n ')).toBe('MSCI Emerging Markets Index al 95%');
    });

    it.each([
        ['both titles are missing', 'Ficha técnica\nMSCI ACWI INDEX'],
        ['the benchmark title is missing', `MSCI ACWI INDEX\n${HORIZON}`],
        ['the horizon title is missing', 'Índice de referencia: MSCI ACWI INDEX\nOtra sección'],
        ['the horizon title is only before the benchmark', `${HORIZON}\nÍndice de referencia: MSCI ACWI INDEX`],
        ['there is no text between the titles', `Índice de referencia:${HORIZON}`],
        ['there are only spaces between the titles', `Índice de referencia:  \n \n${HORIZON}`],
        ['the text is empty', ''],
    ])('should return null when %s', (_case, text) => {
        expect(extractBenchmarkFromText(text)).toBeNull();
    });

    it.each([
        'No presenta índice', 'NO PRESENTA ÍNDICE', 'no presenta', 'No\npresenta índice de referencia', 'N/A', 'n/a',
    ])('should return null when the fact sheet says it has no benchmark (%j)', content => {
        expect(extract(` ${content}`)).toBeNull();
    });

    it('should keep a benchmark that only contains "no presenta" in the middle', () => {
        expect(extract(' MSCI World al 100%, no presenta cobertura')).toBe('MSCI World al 100%, no presenta cobertura');
    });

    it('should return at most 500 characters', () => {
        const limit = 'x'.repeat(500);
        expect(extract(` ${limit}`)).toBe(limit);
        expect(extract(` ${limit}y`)).toBe(limit);
        expect(extract(` ${limit}${'\ny'.repeat(5000)}`)).toBe(limit);
    });

    it('should apply the limit to the text without repeated spaces and leave no space at the end', () => {
        const words = `${'a'.repeat(249)} ${'b'.repeat(250)}`;
        expect(extract(` ${words.replace(' ', '   \n  ')}`)).toBe(words);
        expect(extract(` ${'a'.repeat(499)} resto`)).toBe('a'.repeat(499));
    });
});

/** PDF mínimo de una página con estas líneas (solo Latin-1, sin paréntesis). */
function createPdf(lines: string[]): Buffer {
    const stream = `BT /F1 10 Tf 14 TL 40 760 Td ${lines.map(line => `(${line}) Tj T*`).join(' ')} ET`;
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((object, index) => {
        const offset = pdf.length;
        pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
        return `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    const start = pdf.length;
    pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
    // pdf-parse no lee este PDF mínimo si llega como Buffer de Node, pero sí como Uint8Array
    return new Uint8Array(Buffer.from(pdf, 'latin1')) as Buffer;
}

describe('extractFactSheetFromPdf', () => {
    const HOLDINGS = [SECTION_HEADER, 'Ecopetrol S.A.Acciones ColombiaReal Local7.44%', 'Repsol S ARv. InternacionalEmisor Extranjero58.05%'];
    const EXPOSURES = [
        { name: 'Ecopetrol', type: 'Acciones Colombia', sector: 'Real Local', weight: 7.44 },
        { name: 'Repsol', type: 'Rv. Internacional', sector: 'Emisor Extranjero', weight: 58.05 },
    ];

    it('should return the exposures and the returns of the PDF text', async () => {
        const pdf = createPdf([
            'Noviembre 30 de 2026', 'Rentabilidad histórica del portafolio*', 'PortafolioBenchmark', 'Mes-10.47%2.81%', '1 año32.52%-', ...HOLDINGS,
        ]);
        await expect(extractFactSheetFromPdf(pdf)).resolves.toEqual({
            exposures: EXPOSURES,
            benchmark: null,
            returns: {
                cutoff: '2026-11-30',
                periods: [
                    { period: 'Mes', annualized: -10.47, actual: -0.9, benchmarkAnnualized: 2.81, benchmarkActual: 0.23 },
                    { period: '1 año', annualized: 32.52, actual: null, benchmarkAnnualized: null, benchmarkActual: null },
                ],
            },
            risk: [],
        });
    });

    it('should return the risk of the PDF text', async () => {
        const pdf = createPdf([
            'Noviembre 30 de 2026', 'Rentabilidad histórica del portafolio*', 'PortafolioBenchmark', '1 año32.52%45.23%', '5 años25.66%33.30%',
            'Volatilidad histórica del portafolio', 'PortafolioBenchmark', '1 año30.25%39.43%', '5 años27.81%< 0.01%', ...HOLDINGS,
        ]);
        const factSheet = await extractFactSheetFromPdf(pdf);
        expect(factSheet.exposures).toEqual(EXPOSURES);
        expect(factSheet.returns?.periods.map(period => period.annualized)).toEqual([32.52, 25.66]);
        expect(factSheet.risk).toEqual([{ period: '1 año', volatility: 30.25, ratio: 1.08, benchmarkVolatility: 39.43, benchmarkRatio: 1.15 }]);
    });

    it('should return the benchmark of the PDF text', async () => {
        const pdf = createPdf([
            'Índice de referencia: El índice de referencia es un benchmark teórico compuesto por el índice accionario MSCI',
            'ACWI INDEX en un 95%, IBR Overnight al 5% y exposición cambiaria a dólar del 30%.',
            'Horizonte recomendado: El Horizonte de inversión es mayor a 5 años',
            ...HOLDINGS,
        ]);
        await expect(extractFactSheetFromPdf(pdf)).resolves.toEqual({
            exposures: EXPOSURES,
            benchmark: 'El índice de referencia es un benchmark teórico compuesto por el índice accionario MSCI ACWI INDEX en un 95%, IBR Overnight al 5% y exposición cambiaria a dólar del 30%.',
            returns: null,
            risk: [],
        });
    });

    it('should keep the exposures when the PDF has no returns', async () => {
        await expect(extractFactSheetFromPdf(createPdf(HOLDINGS))).resolves.toEqual({ exposures: EXPOSURES, benchmark: null, returns: null, risk: [] });
    });

    it.each([['a corrupt', 'not a pdf'], ['an empty', '']])('should return an empty fact sheet for %s PDF without throwing', async (_case, content) => {
        await expect(extractFactSheetFromPdf(Buffer.from(content))).resolves.toEqual({ exposures: [], benchmark: null, returns: null, risk: [] });
    });
});

describe('hasHoldingsData', () => {
    it('should return true when the section has at least one holding row', () => {
        expect(hasHoldingsData(PUBLISHED_TEXT)).toBe(true);
    });

    it('should return false when the section marker is present but has no holding rows', () => {
        expect(hasHoldingsData(EMPTY_TEMPLATE_TEXT)).toBe(false);
    });

    it('should return false when the section marker is missing', () => {
        expect(hasHoldingsData('Ficha Técnica del Portafolio\nSin inversiones publicadas')).toBe(false);
    });
});

describe('pdfHasHoldingsData', () => {
    it('should return false on parse error without throwing', async () => {
        await expect(pdfHasHoldingsData(Buffer.from('not a pdf'))).resolves.toBe(false);
    });
});

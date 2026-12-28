// @spec src/specs/lib/pdf-parser.spec.md
import { describe, it, expect } from 'vitest';
import { extractHoldingsFromText, hasHoldingsData, pdfHasHoldingsData } from './pdf-parser';

// Tests de la lógica pura de parseo de texto (sin I/O de PDF)
// extractHoldingsFromPdf solo añade la capa de I/O sobre esta función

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

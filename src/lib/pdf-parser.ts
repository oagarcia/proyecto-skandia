import { parseFactSheetReturns, parseFactSheetRisk, type FactSheetReturns, type PeriodRisk } from './fact-sheet-returns';

// La migración a `import` está pendiente: ver el GAP en src/specs/lib/pdf-parser.spec.md.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdf = require('pdf-parse/lib/pdf-parse.js');

/** `weight` is a percent (7.44) and can be negative for derivatives. */
export interface Exposure { name: string; type: string; sector: string; weight: number }

const MAX_HOLDINGS = 10;
// Rows look like "Ecopetrol S.A.Acciones ColombiaReal Local7.44%": name, type, sector and percent, glued together.
const ROW = /^(.*?)\s*(<|-)?\s*(\d+\.\d+)%$/;
// The first group is greedy to cut at the last type, because a name can contain one ("... Commodity Swap Ucits Etf").
const NAME_TYPE_SECTOR = /^(.*)(Acciones Colombia|Rv\. Internacional|Rf\. Internacional|Deuda Privada|Deuda Pública|Liquidez|Alternativos|Commodity|Derivados)(.*)$/;
// The PDF truncates some of them: "S.A. E" (S.A. E.S.P.) and "S" (S.A.)
const LEGAL_SUFFIX = /\s+(?:S\.A\.(?:\s+E)?|S\s+A|S)$/;

function parseRow(row: string): Exposure | null {
    const match = row.match(ROW);
    if (!match) return null;
    const [, text, sign, percent] = match;
    const [, rawName, type, sector] = text.match(NAME_TYPE_SECTOR) ?? [text, text, '', ''];
    const name = rawName.replace(/\s+/g, ' ').trim().replace(LEGAL_SUFFIX, '');
    if (name.length <= 3) return null;

    // "< 0.01%" is a residual position
    const weight = sign === '<' ? 0 : Number(percent) * (sign === '-' ? -1 : 1);
    return { name, type, sector: sector.trim(), weight };
}

export const HOLDINGS_SECTION_MARKER = "Principales inversiones del portafolio";

/** Every holding row of the section, in order. No I/O. */
function parseRows(text: string): Exposure[] {
    const startIndex = text.indexOf(HOLDINGS_SECTION_MARKER);
    if (startIndex === -1) {
        console.warn(`[PDF Parser] "${HOLDINGS_SECTION_MARKER}" section not found.`);
        return [];
    }
    return text.slice(startIndex).split('\n')
        .map(line => line.trim())
        .filter(line => !line.includes(HOLDINGS_SECTION_MARKER) && !/^(?:Emisores|Tipo de Inversión)/.test(line))
        .map(parseRow)
        .filter(row => row !== null);
}

export function extractHoldingsFromText(text: string): string[] {
    return [...new Set(parseRows(text).map(({ name }) => name))].slice(0, MAX_HOLDINGS);
}

/** Holdings with their type, sector and weight. Rows with the same name and type are merged. */
export function extractExposuresFromText(text: string): Exposure[] {
    const exposures = new Map<string, Exposure>();
    for (const row of parseRows(text)) {
        const key = `${row.name}|${row.type}`;
        const existing = exposures.get(key);
        if (existing) existing.weight = Math.round((existing.weight + row.weight) * 100) / 100;
        else exposures.set(key, row);
    }
    return [...exposures.values()].slice(0, MAX_HOLDINGS);
}

const BENCHMARK = /Índice de referencia:([\s\S]*?)Horizonte recomendado:/;
const NO_BENCHMARK = /^(?:No presenta|N\/A$)/i;
const MAX_BENCHMARK_LENGTH = 500;

/** Description of the benchmark, or null when the fact sheet has none. No I/O. */
export function extractBenchmarkFromText(text: string): string | null {
    const benchmark = text.match(BENCHMARK)?.[1].replace(/\s+/g, ' ').trim();
    if (!benchmark || NO_BENCHMARK.test(benchmark)) return null;
    // 🛡️ SENTINEL: A fact sheet with another format cannot fill the prompt with external text.
    return benchmark.slice(0, MAX_BENCHMARK_LENGTH).trim();
}

export interface FactSheet { exposures: Exposure[]; benchmark: string | null; returns: FactSheetReturns | null; risk: PeriodRisk[] }

export async function extractFactSheetFromPdf(pdfBuffer: Buffer): Promise<FactSheet> {
    try {
        const { text } = await pdf(pdfBuffer);
        const factSheet = {
            exposures: extractExposuresFromText(text),
            benchmark: extractBenchmarkFromText(text),
            returns: parseFactSheetReturns(text),
            risk: parseFactSheetRisk(text),
        };
        console.log('[PDF Parser] Extracted fact sheet:', JSON.stringify(factSheet));
        return factSheet;
    } catch (error) {
        console.error('[PDF Parser] Error parsing PDF:', error);
        return { exposures: [], benchmark: null, returns: null, risk: [] };
    }
}

/**
 * Pure check: whether the PDF text has at least one holding row under the holdings section.
 * The marker alone is not enough — unpublished months ship an empty template that still has the title.
 */
export function hasHoldingsData(text: string): boolean {
    return extractHoldingsFromText(text).length > 0;
}

export async function pdfHasHoldingsData(pdfBuffer: Buffer): Promise<boolean> {
    try {
        const data = await pdf(pdfBuffer);
        return hasHoldingsData(data.text);
    } catch (error) {
        console.error('[PDF Parser] Error parsing PDF:', error);
        return false;
    }
}

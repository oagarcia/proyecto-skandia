// La migración a `import` está pendiente: ver el GAP en src/specs/lib/pdf-parser.spec.md.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdf = require('pdf-parse/lib/pdf-parse.js');

// Rows look like "Ecopetrol S.A.Acciones ColombiaReal Local7.44%": name, type, sector and percent, glued together.
// The first group is greedy to cut at the last type, because a name can contain one ("... Commodity Swap Ucits Etf").
const NAME_BEFORE_TYPE = /^(.*)(?:Acciones Colombia|Rv\. Internacional|Rf\. Internacional|Deuda Privada|Deuda Pública|Liquidez|Alternativos|Commodity|Derivados)/;
const PERCENT = /\s*<?\s*\d+\.\d+%$/;
// The PDF truncates some of them: "S.A. E" (S.A. E.S.P.) and "S" (S.A.)
const LEGAL_SUFFIX = /\s+(?:S\.A\.(?:\s+E)?|S\s+A|S)$/;

function parseHoldingName(row: string): string {
    const text = row.replace(PERCENT, '');
    const name = text.match(NAME_BEFORE_TYPE)?.[1] ?? text;
    return name.replace(/\s+/g, ' ').trim().replace(LEGAL_SUFFIX, '');
}

export const HOLDINGS_SECTION_MARKER = "Principales inversiones del portafolio";

/**
 * Pure function that extracts holding names from the raw text of a PDF.
 * Exported for testability — no I/O, no side effects.
 */
export function extractHoldingsFromText(text: string): string[] {
    const startMarker = HOLDINGS_SECTION_MARKER;
    const startIndex = text.indexOf(startMarker);

    if (startIndex === -1) {
        console.warn('[PDF Parser] "Principales inversiones del portafolio" section not found.');
        return [];
    }

    const sectionText = text.slice(startIndex);
    const lines = sectionText.split('\n');

    const holdings: string[] = [];
    let capturing = false;

    for (let line of lines) {
        line = line.trim();
        if (line.length === 0) continue;

        if (line.includes(startMarker)) {
            capturing = true;
            continue;
        }
        if (line.startsWith("Emisores") || line.startsWith("Tipo de Inversión")) {
            continue;
        }

        if (capturing) {
            if (holdings.length >= 10) break;

            if (/\d+\.\d+%$/.test(line)) {
                const name = parseHoldingName(line);

                if (name.length > 3 && !holdings.includes(name)) {
                    holdings.push(name);
                }
            }
        }
    }

    return holdings;
}

export async function extractHoldingsFromPdf(pdfBuffer: Buffer): Promise<string[]> {
    try {
        const data = await pdf(pdfBuffer);
        const holdings = extractHoldingsFromText(data.text);
        console.log('[PDF Parser] Extracted holdings:', holdings);
        return holdings;
    } catch (error) {
        console.error('[PDF Parser] Error parsing PDF:', error);
        return [];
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

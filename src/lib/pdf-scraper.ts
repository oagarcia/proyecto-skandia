import { pdfHasHoldingsData } from './pdf-parser';
import { fetchCatalog, requestSkandia, SKANDIA_ORIGIN, type SkandiaCatalog } from './skandia-funds';

const REQUEST_TIMEOUT_MS = 30000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

export interface PdfParams {
    origin: string;
    idPortfolio: string;
    idProduct: string;
}

/**
 * Looks up the ficha técnica params for a portfolio. Only the first category is searched
 * (same scope as /api/skandia).
 */
export function findPortfolioPdfParams(catalog: SkandiaCatalog, portfolioName: string): PdfParams | null {
    for (const product of catalog[0]?.products ?? []) {
        const portfolio = product.portfolios?.find(p => p.longName === portfolioName);
        if (!portfolio) continue;
        const { origen: origin, id: idProduct } = product;
        return origin && portfolio.id && idProduct ? { origin, idPortfolio: portfolio.id, idProduct } : null;
    }
    return null;
}

/** Downloads the ficha técnica for the latest period that has holdings data. */
export async function fetchPortfolioPdf(portfolioName: string): Promise<{ buffer: Buffer, url: string } | null> {
    // 🛡️ SENTINEL: Add input length limits to prevent DoS via extremely long portfolio names.
    if (!portfolioName || portfolioName.length > 200) {
        console.warn(`[PDF Scraper] Invalid portfolio name: Name is empty or exceeds maximum length of 200 characters.`);
        return null;
    }

    try {
        const params = findPortfolioPdfParams(await fetchCatalog(REQUEST_TIMEOUT_MS), portfolioName);
        if (!params) {
            console.warn(`[PDF Scraper] Portfolio "${portfolioName}" not found or missing PDF params.`);
            return null;
        }

        // Prefer the latest month (period 0) only if its holdings data is already published;
        // otherwise fall back to the previous month (period 1).
        const latest = await fetchPdfForPeriod('0', params);
        if (latest && await pdfHasHoldingsData(latest.buffer)) return latest;

        console.log('[PDF Scraper] Period 0 has no holdings data, falling back to period 1.');
        return await fetchPdfForPeriod('1', params);
    } catch (error) {
        console.error('[PDF Scraper] Error:', error);
        return null;
    }
}

export async function getPortfolioPdf(portfolioName: string): Promise<{ pdfBase64: string | null, pdfUrl: string | null }> {
    const result = await fetchPortfolioPdf(portfolioName);
    if (!result) {
        return { pdfBase64: null, pdfUrl: null };
    }
    return { pdfBase64: result.buffer.toString('base64'), pdfUrl: result.url };
}

/** Reads the body, or cancels it and returns null as soon as it exceeds `maxBytes`. */
async function readBody(response: Response, maxBytes: number): Promise<Buffer | null> {
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return Buffer.concat(chunks);
        total += value.byteLength;
        // 🛡️ SENTINEL: Measured while reading, because Content-Length may be missing (memory exhaustion).
        if (total > maxBytes) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
}

async function fetchPdfForPeriod(period: string, params: PdfParams): Promise<{ buffer: Buffer, url: string } | null> {
    // 🛡️ SENTINEL: URLSearchParams prevents SSRF / malformed URLs from the catalog values.
    const path = `/api/fichas-tecnicas?${new URLSearchParams({
        origen: params.origin,
        period,
        idVariable: params.idPortfolio,
        product: params.idProduct,
    })}`;

    try {
        // 🛡️ SENTINEL: requestSkandia sets the timeout (DoS) and refuses redirects (SSRF).
        const response = await requestSkandia(path, REQUEST_TIMEOUT_MS);
        if (!response.ok) {
            console.warn(`[PDF Scraper] Fetch for period ${period} failed with status ${response.status}`);
            return null;
        }

        // 🛡️ SENTINEL: Cap the PDF size to prevent memory exhaustion from oversized responses.
        if (Number(response.headers.get('content-length')) > MAX_PDF_BYTES) {
            console.warn(`[PDF Scraper] PDF for period ${period} exceeds ${MAX_PDF_BYTES} bytes.`);
            return null;
        }
        const buffer = await readBody(response, MAX_PDF_BYTES);
        if (!buffer) {
            console.warn(`[PDF Scraper] PDF for period ${period} exceeds ${MAX_PDF_BYTES} bytes.`);
            return null;
        }

        if (!buffer.subarray(0, 1024).includes('%PDF')) {
            // 🛡️ SENTINEL: Do not log raw response buffers to prevent sensitive data disclosure
            console.warn('[PDF Scraper] Response does not look like a PDF (missing %PDF signature).');
            return null;
        }
        return { buffer, url: `${SKANDIA_ORIGIN}${path}` };
    } catch (error) {
        // Return null instead of throwing so the caller can fall back to another period
        console.error(`[PDF Scraper] Fetch for period ${period} failed:`, error);
        return null;
    }
}

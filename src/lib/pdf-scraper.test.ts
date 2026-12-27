// @spec src/specs/lib/pdf-scraper.spec.md
// fetch se stubbea con vi.stubGlobal: los tests no tocan la API real.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./pdf-parser', () => ({
    pdfHasHoldingsData: vi.fn(),
}));

import { pdfHasHoldingsData } from './pdf-parser';
import { SKANDIA_ORIGIN, type SkandiaCatalog } from './skandia-funds';
import { getPortfolioPdf, fetchPortfolioPdf, findPortfolioPdfParams } from './pdf-scraper';

const NAME = 'FPV Acciones Global';
const LONGEST_NAME = 'A'.repeat(200);
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const PDF_PATH = '/api/fichas-tecnicas';

const CATALOG: SkandiaCatalog = [
    {
        categoryName: 'Skandia Pensiones y Cesantías S.A.',
        products: [
            { id: 'NUL', origen: '1', productName: 'Sin portafolios', portfolios: null },
            {
                id: 'IND',
                origen: '6',
                productName: 'Portafolios Abiertos',
                portfolios: [
                    { id: 'OMACCG', longName: NAME },
                    { id: 'A&period=9#/../x', longName: 'FPV Id Especial' },
                    { id: 'LONG', longName: LONGEST_NAME },
                    { id: '', longName: 'FPV Sin Id' },
                ],
            },
            { id: 'STL', origen: '', productName: 'Sin origen', portfolios: [{ id: 'NOORIG', longName: 'FPV Sin Origen' }] },
            { id: '', origen: '6', productName: 'Sin id', portfolios: [{ id: 'NOPROD', longName: 'FPV Sin Producto' }] },
        ],
    },
    {
        categoryName: 'Skandia Fiduciaria',
        products: [
            { id: 'FCO', origen: '7', productName: 'FIC Efectivo', portfolios: [{ id: 'FIDU01', longName: 'FIC Solo Fiduciaria' }] },
        ],
    },
];

const pdfBytes = (period: string) => Buffer.from(`%PDF-1.4 period ${period}`);

/** Body served in parts, without Content-Length. Records how many parts were read and whether it was cancelled. */
function streamedPdf(parts: number, partSize = 1024 * 1024) {
    const stats = { read: 0, cancelled: 0 };
    const body = new ReadableStream<Uint8Array>({
        pull(controller) {
            if (stats.read === parts) return controller.close();
            const part = new Uint8Array(partSize).fill(stats.read);
            if (stats.read === 0) part.set(pdfBytes('0'));
            stats.read++;
            controller.enqueue(part);
        },
        cancel() { stats.cancelled++; },
    }, { highWaterMark: 0 });
    return { stats, response: new Response(body) };
}

/** Simulates the API: JSON catalog and direct PDF download. `pdf` overrides the response of a period. */
function stubApi(pdf: (period: string) => Response | undefined = () => undefined) {
    const calls: { url: URL; init: RequestInit }[] = [];
    const fn = vi.fn(async (input: string | URL, init: RequestInit = {}) => {
        const url = new URL(String(input));
        calls.push({ url, init });
        if (url.origin === SKANDIA_ORIGIN && url.pathname === '/api') return Response.json(CATALOG);
        if (url.origin === SKANDIA_ORIGIN && url.pathname === PDF_PATH) {
            const period = url.searchParams.get('period') ?? '';
            return pdf(period) ?? new Response(pdfBytes(period), { headers: { 'Content-Type': 'text/html' } });
        }
        return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fn);
    const periods = () => calls.filter(c => c.url.pathname === PDF_PATH).map(c => c.url.searchParams.get('period'));
    return { fn, calls, periods };
}

beforeEach(() => {
    vi.mocked(pdfHasHoldingsData).mockReset().mockResolvedValue(true);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('findPortfolioPdfParams', () => {
    it('should map product and portfolio ids to PDF params', () => {
        expect(findPortfolioPdfParams(CATALOG, NAME)).toEqual({ origin: '6', idPortfolio: 'OMACCG', idProduct: 'IND' });
    });

    it('should only search the first category', () => {
        expect(findPortfolioPdfParams(CATALOG, 'FIC Solo Fiduciaria')).toBeNull();
    });

    it('should require an exact name match', () => {
        for (const name of ['FPV Acciones', NAME.toLowerCase(), ` ${NAME}`, `${NAME} `]) {
            expect(findPortfolioPdfParams(CATALOG, name), JSON.stringify(name)).toBeNull();
        }
    });

    it('should return null for unknown portfolio or empty params', () => {
        for (const name of ['FPV No Existe', 'FPV Sin Origen', 'FPV Sin Id', 'FPV Sin Producto']) {
            expect(findPortfolioPdfParams(CATALOG, name), name).toBeNull();
        }
        expect(findPortfolioPdfParams([], NAME)).toBeNull();
    });
});

describe('fetchPortfolioPdf', () => {
    it('should return null without calling the API for an empty or too long name', async () => {
        const { fn } = stubApi();
        expect(await fetchPortfolioPdf('')).toBeNull();
        expect(await fetchPortfolioPdf('A'.repeat(201))).toBeNull();
        expect(fn).not.toHaveBeenCalled();
        expect(await fetchPortfolioPdf(LONGEST_NAME)).not.toBeNull();
    });

    it('should return null when the catalog fails or the portfolio is not found', async () => {
        for (const response of [new Response('error', { status: 503 }), new Response('<html></html>'), Response.json([])]) {
            const fn = vi.fn().mockResolvedValue(response);
            vi.stubGlobal('fetch', fn);
            expect(await fetchPortfolioPdf(NAME)).toBeNull();
            expect(fn).toHaveBeenCalledTimes(1);
        }
        const { periods } = stubApi();
        expect(await fetchPortfolioPdf('FPV No Existe')).toBeNull();
        expect(periods()).toEqual([]);
    });

    it('should use period 0 when it has holdings', async () => {
        const { periods } = stubApi();
        const result = await fetchPortfolioPdf(NAME);

        expect(result?.buffer.equals(pdfBytes('0'))).toBe(true);
        const url = new URL(result!.url);
        expect(url.origin + url.pathname).toBe(SKANDIA_ORIGIN + PDF_PATH);
        expect(Object.fromEntries(url.searchParams)).toEqual({ origen: '6', period: '0', idVariable: 'OMACCG', product: 'IND' });
        expect(periods()).toEqual(['0']);
    });

    it('should fall back to period 1 when period 0 has no holdings', async () => {
        vi.mocked(pdfHasHoldingsData).mockResolvedValue(false);
        const { periods } = stubApi();
        const result = await fetchPortfolioPdf(NAME);

        expect(result?.buffer.equals(pdfBytes('1'))).toBe(true);
        expect(new URL(result!.url).searchParams.get('period')).toBe('1');
        expect(periods()).toEqual(['0', '1']);
    });

    it.each<[string, () => Response]>([
        ['HTTP 404', () => Response.json({ error: 'not found' }, { status: 404 })],
        ['HTTP 500 with a PDF body', () => new Response(pdfBytes('0'), { status: 500 })],
        ['timeout', () => { throw new DOMException('timed out', 'TimeoutError'); }],
        ['not a PDF', () => new Response('<html></html>')],
        ['too large', () => new Response(Buffer.concat([pdfBytes('0'), Buffer.alloc(MAX_PDF_BYTES)]))],
    ])('should fall back to period 1 when the period 0 download fails: %s', async (_, response) => {
        const { periods } = stubApi(period => (period === '0' ? response() : undefined));
        const result = await fetchPortfolioPdf(NAME);

        expect(result?.buffer.equals(pdfBytes('1'))).toBe(true);
        expect(periods()).toEqual(['0', '1']);
    });

    it('should encode the PDF URL params', async () => {
        const { calls } = stubApi();
        const result = await fetchPortfolioPdf('FPV Id Especial');

        expect(calls.at(-1)?.url.href).toBe(new URL(result!.url).href);
        expect(calls.at(-1)?.url.pathname).toBe(PDF_PATH);
        expect([...calls.at(-1)!.url.searchParams].sort()).toEqual([
            ['idVariable', 'A&period=9#/../x'],
            ['origen', '6'],
            ['period', '0'],
            ['product', 'IND'],
        ]);
    });

    it('should use a 30 second timeout on every request', async () => {
        const signals = vi.spyOn(AbortSignal, 'timeout');
        const timers = vi.spyOn(globalThis, 'setTimeout');
        vi.mocked(pdfHasHoldingsData).mockResolvedValue(false);
        const { calls } = stubApi();
        await fetchPortfolioPdf(NAME);

        const timeouts = [...signals.mock.calls.map(([ms]) => ms), ...timers.mock.calls.map(([, ms]) => ms ?? 0)].filter(ms => ms >= 1000);
        expect(calls).toHaveLength(3); // catalog + 2 periods
        expect(calls.every(c => c.init.signal instanceof AbortSignal)).toBe(true);
        expect(timeouts).toEqual([30000, 30000, 30000]);
    });

    it('should reject redirects on every request', async () => {
        vi.mocked(pdfHasHoldingsData).mockResolvedValue(false);
        const { calls } = stubApi();
        await fetchPortfolioPdf(NAME);
        expect(calls.map(c => c.init.redirect)).toEqual(['error', 'error', 'error']);
    });

    it('should look for the PDF signature in the first 1024 bytes, ignoring the content type', async () => {
        const withPrefix = (length: number) => Buffer.concat([Buffer.alloc(length, ' '), pdfBytes('0')]);
        const respond = (body: Buffer) => () => new Response(new Uint8Array(body), { headers: { 'Content-Type': 'application/pdf' } });

        stubApi(respond(withPrefix(1020)));
        expect((await fetchPortfolioPdf(NAME))?.buffer.equals(withPrefix(1020))).toBe(true);
        stubApi(respond(withPrefix(1024)));
        expect(await fetchPortfolioPdf(NAME)).toBeNull();
        stubApi(respond(Buffer.from('<html>not a pdf</html>')));
        expect(await fetchPortfolioPdf(NAME)).toBeNull();
    });

    it('should reject PDFs larger than 20 MB', async () => {
        const sized = (size: number) => {
            const body = new Uint8Array(size);
            body.set(pdfBytes('0'));
            return () => new Response(body);
        };
        stubApi(sized(MAX_PDF_BYTES));
        expect((await fetchPortfolioPdf(NAME))?.buffer.length).toBe(MAX_PDF_BYTES);
        stubApi(sized(MAX_PDF_BYTES + 1));
        expect(await fetchPortfolioPdf(NAME)).toBeNull();
    });

    it('should stop reading and cancel the body once it exceeds 20 MB without Content-Length', async () => {
        const { stats, response } = streamedPdf(40);
        expect(response.headers.has('Content-Length')).toBe(false);
        const { periods } = stubApi(period => (period === '0' ? response : undefined));
        const result = await fetchPortfolioPdf(NAME);

        expect(stats.cancelled).toBe(1);
        expect(stats.read).toBe(21); // la parte 21 es la que pasa de 20 MB
        expect(result?.buffer.equals(pdfBytes('1'))).toBe(true);
        expect(periods()).toEqual(['0', '1']);
    });

    it('should read a body in parts of exactly 20 MB without cancelling it', async () => {
        const { stats, response } = streamedPdf(20);
        stubApi(() => response);
        const buffer = (await fetchPortfolioPdf(NAME))?.buffer;

        expect(buffer?.length).toBe(MAX_PDF_BYTES);
        expect(buffer?.subarray(0, pdfBytes('0').length).equals(pdfBytes('0'))).toBe(true);
        expect([1, 10, 19].map(part => buffer?.[part * 1024 * 1024])).toEqual([1, 10, 19]);
        expect(stats).toEqual({ read: 20, cancelled: 0 });
    });

    it('should return null instead of throwing on network errors', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
        await expect(fetchPortfolioPdf(NAME)).resolves.toBeNull();
        stubApi(() => { throw new TypeError('fetch failed'); });
        await expect(fetchPortfolioPdf(NAME)).resolves.toBeNull();
    });

    it('should never log the response body', async () => {
        const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => vi.spyOn(console, m).mockImplementation(() => {}));
        for (const body of ['%PDF-1.4 SECRET-BODY', '<html>SECRET-BODY</html>']) {
            stubApi(() => new Response(body));
            await fetchPortfolioPdf(NAME);
        }
        stubApi(() => new Response('SECRET-BODY', { status: 500 }));
        await fetchPortfolioPdf(NAME);

        for (const arg of logs.flatMap(log => log.mock.calls.flat())) {
            expect(arg).not.toBeInstanceOf(Uint8Array);
            expect(arg).not.toBeInstanceOf(ArrayBuffer);
            expect(String(arg)).not.toContain('SECRET-BODY');
        }
    });
});

describe('getPortfolioPdf', () => {
    it('should return the base64 PDF and its URL on success', async () => {
        const { calls } = stubApi();
        const result = await getPortfolioPdf(NAME);

        expect(result.pdfBase64).toBe(pdfBytes('0').toString('base64'));
        expect(new URL(result.pdfUrl!).href).toBe(calls.at(-1)?.url.href);
    });

    it('should return nulls when there is no PDF', async () => {
        const empty = { pdfBase64: null, pdfUrl: null };
        const { fn } = stubApi(() => new Response('', { status: 404 }));
        expect(await getPortfolioPdf('')).toEqual(empty);
        expect(await getPortfolioPdf('A'.repeat(201))).toEqual(empty);
        expect(fn).not.toHaveBeenCalled();
        expect(await getPortfolioPdf(NAME)).toEqual(empty);
    });

    it('should never throw', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
        await expect(getPortfolioPdf(NAME)).resolves.toEqual({ pdfBase64: null, pdfUrl: null });
    });
});

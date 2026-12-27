// @spec src/specs/lib/news-scraper.spec.md
// Tests sin I/O real: el browser de Puppeteer siempre está simulado.
// La extracción del DOM de Google News no se verifica aquí.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Browser } from 'puppeteer-core';

// Mock getBrowser para que los tests no lancen un browser real
vi.mock('./browser', () => ({
    getBrowser: vi.fn().mockRejectedValue(new Error('Browser not available in unit tests')),
}));

import { searchGoogleNews } from './news-scraper';
import { getBrowser } from './browser';

describe('searchGoogleNews - input validation', () => {
    async function getNavigatedQuery(query: string): Promise<string[]> {
        const { browser, goto } = createFakeBrowser();
        await searchGoogleNews(query, browser);
        expect(goto).toHaveBeenCalledTimes(1);
        return new URL(goto.mock.calls[0][0]).searchParams.getAll('q');
    }

    // 200 caracteres no repetitivos, para detectar también un recorte por el lado equivocado
    const query200 = Array.from({ length: 50 }, (_, i) => `n${String(i).padStart(3, '0')}`).join('');

    it('should truncate queries over 200 characters and continue', async () => {
        for (const excess of ['Z', 'Z'.repeat(5000)]) {
            const [q, ...others] = await getNavigatedQuery(query200 + excess);
            expect(others).toEqual([]);
            expect(q).toHaveLength(200);
            expect(q).toBe(query200);
        }
    });

    it('should not truncate queries of exactly 200 characters', async () => {
        expect(query200).toHaveLength(200);
        expect(await getNavigatedQuery(query200)).toEqual([query200]);
    });

    it('should return error message for empty query (after potential truncation)', async () => {
        const result = await searchGoogleNews('');
        // Query vacío → mensaje de error en español, no excepción
        expect(result).toContain('No se pudieron obtener noticias');
        expect(result).toContain('inválida');
    });

    it('should not throw for valid queries even when browser fails', async () => {
        // Verificar que la función nunca lanza una excepción, aunque el browser falle.
        await expect(searchGoogleNews('Fondo de Acciones Colombia')).resolves.toBeTypeOf('string');
    });
});

/**
 * Browser simulado. Los métodos de página que la spec no menciona se resuelven a
 * undefined, para no acoplar los tests a qué llamadas de Puppeteer usa el módulo.
 */
function createFakeBrowser({ gotoError, newPageError }: { gotoError?: Error; newPageError?: Error } = {}) {
    const goto = vi.fn(async (url: string) => {
        if (gotoError) throw gotoError;
        return url;
    });
    const known: Record<string, unknown> = {
        goto,
        evaluate: vi.fn().mockResolvedValue([]),
        $$eval: vi.fn().mockResolvedValue([]),
        $$: vi.fn().mockResolvedValue([]),
    };
    const page = new Proxy(known, {
        get(target, prop) {
            // Sin `then`, para que `await browser.newPage()` no trate la página como promesa
            if (typeof prop === 'symbol' || prop === 'then') return undefined;
            return (target[prop] ??= vi.fn().mockResolvedValue(undefined));
        },
    });
    const newPage = vi.fn(async () => {
        if (newPageError) throw newPageError;
        return page;
    });
    const close = vi.fn().mockResolvedValue(undefined);
    return { browser: { newPage, close } as unknown as Browser, goto, newPage, close };
}

// La spec no fija el texto exacto, solo que sea un mensaje de error en español.
const SPANISH_ERROR = /no se pud|no fue posible|no es posible|ocurrió|hubo un/i;

describe('searchGoogleNews - search URL', () => {
    async function getSearchUrl(query: string): Promise<string> {
        const { browser, goto } = createFakeBrowser();
        await searchGoogleNews(query, browser);
        expect(goto).toHaveBeenCalled();
        return goto.mock.calls[0][0];
    }

    it('should include the required Google News search parameters', async () => {
        const { searchParams } = new URL(await getSearchUrl('Fondo de Acciones Colombia'));
        expect(searchParams.getAll('tbm')).toEqual(['nws']);
        expect(searchParams.getAll('hl')).toEqual(['en']);
        expect(searchParams.getAll('gl')).toEqual(['US']);
        expect(searchParams.getAll('tbs')).toEqual(['qdr:m']);
    });

    it('should encode the query so it cannot alter the search URL', async () => {
        const query = 'S&P 500 + acción 100%?&tbm=isch&gl=RU#frag=1';
        const rawUrl = await getSearchUrl(query);
        const url = new URL(rawUrl);
        expect(url.searchParams.getAll('q')).toEqual([query]);
        expect(url.searchParams.getAll('tbm')).toEqual(['nws']);
        expect(url.searchParams.getAll('gl')).toEqual(['US']);
        expect(url.hash).toBe('');
        expect(rawUrl).toContain(new URLSearchParams({ q: query }).toString());
    });
});

describe('searchGoogleNews - browser lifecycle', () => {
    beforeEach(() => {
        vi.mocked(getBrowser).mockClear();
    });

    it('should launch a new browser when browserInstance is not provided', async () => {
        const own = createFakeBrowser();
        vi.mocked(getBrowser).mockResolvedValueOnce(own.browser);
        await searchGoogleNews('Ecopetrol');
        expect(getBrowser).toHaveBeenCalledTimes(1);
        expect(own.goto).toHaveBeenCalled();
    });

    it('should use the provided browserInstance without launching a new browser', async () => {
        const external = createFakeBrowser();
        await searchGoogleNews('Ecopetrol', external.browser);
        expect(getBrowser).not.toHaveBeenCalled();
        expect(external.goto).toHaveBeenCalled();
    });

    it('should close its own browser after a successful search', async () => {
        const own = createFakeBrowser();
        vi.mocked(getBrowser).mockResolvedValueOnce(own.browser);
        const result = await searchGoogleNews('Ecopetrol');
        expect(result).not.toMatch(SPANISH_ERROR);
        expect(own.goto).toHaveBeenCalled();
        expect(own.close).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['navigation fails', { gotoError: new Error('net::ERR_TIMED_OUT') }],
        ['page creation fails', { newPageError: new Error('Target closed') }],
    ])('should close its own browser when %s', async (_case, failure) => {
        const own = createFakeBrowser(failure);
        vi.mocked(getBrowser).mockResolvedValueOnce(own.browser);
        await searchGoogleNews('Ecopetrol');
        expect(own.newPage).toHaveBeenCalled();
        expect(own.close).toHaveBeenCalledTimes(1);
    });

    it('should not close an external browser after a successful search', async () => {
        const external = createFakeBrowser();
        const result = await searchGoogleNews('Ecopetrol', external.browser);
        expect(result).not.toMatch(SPANISH_ERROR);
        expect(external.goto).toHaveBeenCalled();
        expect(external.close).not.toHaveBeenCalled();
    });

    it('should not close an external browser when navigation fails', async () => {
        const external = createFakeBrowser({ gotoError: new Error('net::ERR_TIMED_OUT') });
        await searchGoogleNews('Ecopetrol', external.browser);
        expect(external.goto).toHaveBeenCalled();
        expect(external.close).not.toHaveBeenCalled();
    });
});

describe('searchGoogleNews - Puppeteer errors', () => {
    it('should return a Spanish error message when the browser cannot be launched', async () => {
        vi.mocked(getBrowser).mockRejectedValueOnce(new Error('Failed to launch'));
        await expect(searchGoogleNews('Ecopetrol')).resolves.toMatch(SPANISH_ERROR);
    });

    it('should return a Spanish error message when navigation fails', async () => {
        const { browser, goto } = createFakeBrowser({ gotoError: new Error('net::ERR_TIMED_OUT') });
        await expect(searchGoogleNews('Ecopetrol', browser)).resolves.toMatch(SPANISH_ERROR);
        expect(goto).toHaveBeenCalled();
    });
});

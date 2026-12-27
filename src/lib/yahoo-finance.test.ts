// @spec src/specs/lib/yahoo-finance.spec.md
// Tests sin I/O real: el browser de Puppeteer siempre está simulado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import vm from 'node:vm';
import type { Browser } from 'puppeteer-core';

vi.mock('./browser', () => ({ getBrowser: vi.fn() }));

import { fetchYahooFinanceData, fetchYahooFinanceDataForSymbols } from './yahoo-finance';
import { getBrowser } from './browser';
import { yahooFinanceResearchConfig } from '@/config/yahoo-finance-settings';

interface NewsItem { title: string; url: string }

interface SymbolSetup {
    log?: string;
    news?: NewsItem[];
    /** Ejecuta los scripts de extracción contra este documento en lugar de devolver datos fijos */
    document?: unknown;
    delayMs?: number;
    gotoError?: Error;
    evaluateError?: Error;
}

interface ArticleSetup { summary?: string; gotoError?: Error; evaluateError?: Error }

interface FakeSetup {
    symbols?: Record<string, SymbolSetup>;
    articles?: Record<string, ArticleSetup>;
    newPageError?: Error;
}

const SECRET = 'net::ERR_INTERNAL at 10.0.0.5:8443';
const failure = () => new Error(SECRET);
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Browser simulado: distingue la página de cotización de la de un artículo por la URL que navega. */
function createFakeBrowser({ symbols = {}, articles = {}, newPageError }: FakeSetup = {}) {
    const quoteUrls: string[] = [];
    const otherUrls: string[] = [];
    const activity = { current: 0, max: 0 };

    const createPage = () => {
        let quote: SymbolSetup | undefined;
        let article: ArticleSetup | undefined;
        let evaluations = 0;
        let closed = false;

        const known: Record<string, unknown> = {
            goto: vi.fn(async (url: string) => {
                const symbol = Object.keys(symbols).find(name => url.split(/[/?]/).includes(encodeURIComponent(name)));
                if (symbol === undefined) {
                    otherUrls.push(url);
                    article = articles[url] ?? {};
                    if (article.gotoError) throw article.gotoError;
                    return;
                }
                quoteUrls.push(url);
                quote = symbols[symbol];
                activity.max = Math.max(activity.max, ++activity.current);
                await wait(quote.delayMs ?? 0);
                if (quote.gotoError) throw quote.gotoError;
            }),
            evaluate: vi.fn(async (script: string) => {
                if (!quote) {
                    if (article?.evaluateError) throw article.evaluateError;
                    return article?.summary ?? '';
                }
                if (quote.evaluateError) throw quote.evaluateError;
                await wait(quote.delayMs ?? 0);
                evaluations++;
                if (evaluations === 2) activity.current--;
                if (quote.document) return vm.runInNewContext(script, { document: quote.document, URL, console });
                return evaluations === 1 ? { log: quote.log ?? '' } : quote.news ?? [];
            }),
            close: vi.fn(async () => { closed = true; }),
            isClosed: vi.fn(() => closed),
        };
        return new Proxy(known, {
            get(target, prop) {
                // Sin `then`, para que `await browser.newPage()` no trate la página como promesa
                if (typeof prop === 'symbol' || prop === 'then') return undefined;
                return (target[prop] ??= vi.fn().mockResolvedValue(undefined));
            },
        });
    };

    const newPage = vi.fn(async () => {
        if (newPageError) throw newPageError;
        return createPage();
    });
    const close = vi.fn().mockResolvedValue(undefined);
    return { browser: { newPage, close } as unknown as Browser, newPage, close, quoteUrls, otherUrls, activity };
}

/** Documento mínimo que responde igual a cualquier selector, para no acoplarse a los de Yahoo. */
function createFakeDocument(newsCount: number) {
    const element = (index: number): Record<string, unknown> => {
        const text = `Noticia de mercado ${index}.`;
        const href = `https://finance.yahoo.com/news/item-${index}`;
        const node: Record<string, unknown> = {
            textContent: text,
            innerText: text,
            href,
            getAttribute: (name: string) => (name === 'href' ? href : text),
            querySelectorAll: () => [node],
        };
        node.querySelector = () => node;
        node.closest = () => node;
        return node;
    };
    const items = Array.from({ length: newsCount }, (_, index) => element(index + 1));
    return { title: 'Quote', querySelector: () => items[0] ?? null, querySelectorAll: () => items };
}

const news = (id: string): NewsItem => ({ title: `Titular ${id}`, url: `https://finance.yahoo.com/news/${id}` });
const quote = (name: string, extra: SymbolSetup = {}): SymbolSetup => ({ log: `${name} precio 10.50`, ...extra });

beforeEach(() => {
    vi.mocked(getBrowser).mockReset();
    vi.mocked(getBrowser).mockRejectedValue(new Error('Browser not available in unit tests'));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network not available in unit tests')));
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('fetchYahooFinanceDataForSymbols - result', () => {
    it('should return the blocks in the order of symbols separated by a newline', async () => {
        // El primero es el más lento: el orden no puede depender de cuál termina antes
        const symbols = { AAA: quote('AAA', { delayMs: 30, news: [news('a')] }), BBB: quote('BBB', { delayMs: 10 }), CCC: quote('CCC') };
        const blocks = [];
        for (const name of ['AAA', 'BBB', 'CCC']) {
            const block = await fetchYahooFinanceDataForSymbols([name], createFakeBrowser({ symbols }).browser);
            expect(block).toContain(`${name} precio 10.50`);
            blocks.push(block);
        }
        const result = await fetchYahooFinanceDataForSymbols(['AAA', 'BBB', 'CCC'], createFakeBrowser({ symbols }).browser);
        expect(result).toBe(blocks.join('\n'));
    });

    it('should identify each block with its symbol and a source link to its quote', async () => {
        // El documento simulado no menciona los símbolos: deben salir del parámetro
        const fake = createFakeBrowser({
            symbols: { AAA: { document: createFakeDocument(0) }, BBB: { document: createFakeDocument(0) } },
        });
        const result = await fetchYahooFinanceDataForSymbols(['AAA', 'BBB'], fake.browser);
        expect(fake.quoteUrls).toHaveLength(2);
        for (const name of ['AAA', 'BBB']) {
            const url = fake.quoteUrls.find(quoteUrl => quoteUrl.includes(name));
            expect(result).toContain(`[Fuente Yahoo Finance](${url})`);
            expect(result.replace(/\(https?:[^)]*\)/g, '')).toContain(name);
        }
    });

    it.each([
        ['navigation', { gotoError: failure() }],
        ['data extraction', { evaluateError: failure() }],
    ])('should omit a symbol whose %s fails and keep the others', async (_case, broken) => {
        const symbols = { AAA: quote('AAA'), BAD: quote('BAD', broken), CCC: quote('CCC') };
        const expected = await fetchYahooFinanceDataForSymbols(['AAA', 'CCC'], createFakeBrowser({ symbols }).browser);
        const result = await fetchYahooFinanceDataForSymbols(['AAA', 'BAD', 'CCC'], createFakeBrowser({ symbols }).browser);
        expect(expected).toContain('AAA precio 10.50');
        expect(expected).toContain('CCC precio 10.50');
        expect(result).toBe(expected);
    });

    it('should omit a symbol whose page cannot be opened and keep the others', async () => {
        const symbols = { AAA: quote('AAA'), BBB: quote('BBB') };
        const fake = createFakeBrowser({ symbols });
        fake.newPage.mockRejectedValueOnce(failure());
        const result = await fetchYahooFinanceDataForSymbols(['AAA', 'BBB'], fake.browser);
        // Solo un símbolo llegó a navegar; el resultado debe ser exactamente su bloque
        expect(fake.quoteUrls).toHaveLength(1);
        const survivor = fake.quoteUrls[0].includes('AAA') ? 'AAA' : 'BBB';
        expect(result).toBe(await fetchYahooFinanceDataForSymbols([survivor], createFakeBrowser({ symbols }).browser));
    });

    it.each([
        ['page creation', { newPageError: failure() }],
        ['navigation', { symbols: { AAA: { gotoError: failure() }, BBB: { gotoError: failure() } } }],
        ['data extraction', { symbols: { AAA: { evaluateError: failure() }, BBB: { evaluateError: failure() } } }],
    ])('should return an empty string when %s fails for all symbols', async (_case, setup) => {
        const fake = createFakeBrowser(setup);
        await expect(fetchYahooFinanceDataForSymbols(['AAA', 'BBB'], fake.browser)).resolves.toBe('');
        expect(fake.newPage).toHaveBeenCalled();
    });

    it('should return an empty string without launching a browser when symbols is empty', async () => {
        vi.mocked(getBrowser).mockResolvedValue(createFakeBrowser().browser);
        await expect(fetchYahooFinanceDataForSymbols([])).resolves.toBe('');
        expect(getBrowser).not.toHaveBeenCalled();
    });

    it('should return an empty string when the browser cannot be launched', async () => {
        vi.mocked(getBrowser).mockRejectedValue(failure());
        await expect(fetchYahooFinanceDataForSymbols(['AAA', 'BBB'])).resolves.toBe('');
        expect(getBrowser).toHaveBeenCalled();
    });

    it('should keep a symbol without price or news', async () => {
        const fake = createFakeBrowser({ symbols: { AAA: { log: 'AAA precio N/A', news: [] } } });
        await expect(fetchYahooFinanceDataForSymbols(['AAA'], fake.browser)).resolves.toContain('AAA precio N/A');
    });
});

describe('fetchYahooFinanceDataForSymbols - news', () => {
    const { settings } = yahooFinanceResearchConfig;
    const originalMax = settings.maxNewsToAnalyze;
    afterEach(() => { settings.maxNewsToAnalyze = originalMax; });

    it.each([originalMax, 2])('should include at most maxNewsToAnalyze news per symbol (%i)', async max => {
        settings.maxNewsToAnalyze = max;
        const fake = createFakeBrowser({ symbols: { AAA: { document: createFakeDocument(max + 5) } } });
        const result = await fetchYahooFinanceDataForSymbols(['AAA'], fake.browser);
        expect(new Set(fake.otherUrls).size).toBe(max);
        expect(new Set(result.match(/Noticia de mercado \d+/g)).size).toBe(max);
    });

    it('should open articles under /news/ and /m/ and include them', async () => {
        const items = [
            { title: 'Titular uno', url: 'https://finance.yahoo.com/news/uno.html' },
            { title: 'Titular dos', url: 'https://finance.yahoo.com/m/dos' },
        ];
        const fake = createFakeBrowser({ symbols: { AAA: quote('AAA', { news: items }) } });
        const result = await fetchYahooFinanceDataForSymbols(['AAA'], fake.browser);
        expect([...fake.otherUrls].sort()).toEqual(items.map(item => item.url).sort());
        for (const { title } of items) expect(result).toContain(title);
    });

    it.each([
        'http://attacker.com/?finance.yahoo.com/news/',
        'https://other.domain.com/finance.yahoo.com/news/x',
        'https://finance.yahoo.com.attacker.com/news/x',
        'https://finance.yahoo.com@attacker.com/news/x',
        'https://sub.finance.yahoo.com/news/x',
        'http://169.254.169.254/news/latest',
        'http://localhost:3000/m/x',
        'file:///news/passwd',
        'https://finance.yahoo.com/newsletter',
        'https://finance.yahoo.com/video/news/x',
        'https://finance.yahoo.com/news/../portfolios',
        '/news/relative',
        'not a url',
        '',
    ])('should not open or include news with the disallowed URL "%s"', async url => {
        const items = [news('valida-1'), { title: 'Titular malicioso', url }, news('valida-2')];
        const fake = createFakeBrowser({ symbols: { AAA: quote('AAA', { news: items }) } });
        const result = await fetchYahooFinanceDataForSymbols(['AAA'], fake.browser);
        expect([...fake.otherUrls].sort()).toEqual([items[0].url, items[2].url]);
        expect(fetch).not.toHaveBeenCalled();
        expect(result).not.toContain('Titular malicioso');
        expect(result).toContain('Titular valida-1');
        expect(result).toContain('Titular valida-2');
    });

    it.each([
        ['navigation', { gotoError: failure() }],
        ['extraction', { evaluateError: failure() }],
    ])('should keep the symbol and its other news when an article %s fails', async (_case, broken) => {
        const items = [news('uno'), news('rota'), news('tres')];
        const fake = createFakeBrowser({
            symbols: { AAA: quote('AAA', { news: items }) },
            articles: { [items[1].url]: broken },
        });
        const result = await fetchYahooFinanceDataForSymbols(['AAA'], fake.browser);
        expect(fake.otherUrls).toContain(items[1].url);
        expect(result).toContain('AAA precio 10.50');
        expect(result).toContain('Titular uno');
        expect(result).toContain('Titular tres');
        expect(result).not.toContain(SECRET);
    });
});

describe('fetchYahooFinanceDataForSymbols - browser lifecycle', () => {
    const symbols = Object.fromEntries(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'].map(name => [name, quote(name, { delayMs: 5 })]));

    it('should launch a single browser for all symbols when none is provided', async () => {
        const own = createFakeBrowser({ symbols });
        vi.mocked(getBrowser).mockResolvedValue(own.browser);
        await fetchYahooFinanceDataForSymbols(['S1', 'S2', 'S3', 'S4']);
        expect(getBrowser).toHaveBeenCalledTimes(1);
        expect(own.quoteUrls).toHaveLength(4);
    });

    it.each([
        ['success', { symbols }],
        ['failure', { newPageError: failure() }],
    ])('should close its own browser after %s', async (_case, setup) => {
        const own = createFakeBrowser(setup);
        vi.mocked(getBrowser).mockResolvedValue(own.browser);
        await fetchYahooFinanceDataForSymbols(['S1', 'S2']);
        expect(own.newPage).toHaveBeenCalled();
        expect(own.close).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['success', { symbols }],
        ['failure', { newPageError: failure() }],
    ])('should use an external browser without closing it after %s', async (_case, setup) => {
        const external = createFakeBrowser(setup);
        await fetchYahooFinanceDataForSymbols(['S1', 'S2'], external.browser);
        expect(external.newPage).toHaveBeenCalled();
        expect(external.close).not.toHaveBeenCalled();
        expect(getBrowser).not.toHaveBeenCalled();
    });

    it('should process at most 3 symbols at a time', async () => {
        const fake = createFakeBrowser({ symbols });
        await fetchYahooFinanceDataForSymbols(Object.keys(symbols), fake.browser);
        expect(fake.quoteUrls).toHaveLength(7);
        expect(fake.activity.max).toBeLessThanOrEqual(3);
    });
});

describe('fetchYahooFinanceDataForSymbols - security', () => {
    it('should encode the symbol so it cannot alter the quote URL', async () => {
        const symbol = '../../@evil.com/x?a=1#b';
        const fake = createFakeBrowser({ symbols: { [symbol]: quote('RARO') } });
        await fetchYahooFinanceDataForSymbols([symbol], fake.browser);
        expect(fake.otherUrls).toEqual([]);
        expect(fake.quoteUrls).toHaveLength(1);
        const url = new URL(fake.quoteUrls[0]);
        expect(url.hostname).toBe('finance.yahoo.com');
        expect(url.pathname.split('/')).toContain(encodeURIComponent(symbol));
        expect(url.searchParams.has('a')).toBe(false);
        expect(url.hash).toBe('');
    });

    it('should log error details on the server without including them in the result', async () => {
        const fake = createFakeBrowser({ symbols: { AAA: quote('AAA'), BAD: { gotoError: failure() } } });
        const result = await fetchYahooFinanceDataForSymbols(['AAA', 'BAD'], fake.browser);
        expect(result).toContain('AAA precio 10.50');
        expect(result).not.toContain(SECRET);
        const logged = [console.log, console.warn, console.error]
            .flatMap(method => vi.mocked(method).mock.calls.flat())
            .map(value => (value instanceof Error ? value.message : String(value)));
        expect(logged.join('\n')).toContain(SECRET);
    });
});

describe('fetchYahooFinanceData', () => {
    it.each([
        ['success', { symbols: { AAA: quote('AAA', { news: [news('uno')] }) } }],
        ['failure', { symbols: { AAA: { gotoError: failure() } } }],
    ])('should behave like fetchYahooFinanceDataForSymbols with one symbol on %s', async (_case, setup) => {
        const many = createFakeBrowser(setup);
        const one = createFakeBrowser(setup);
        const expected = await fetchYahooFinanceDataForSymbols(['AAA'], many.browser);
        await expect(fetchYahooFinanceData('AAA', one.browser)).resolves.toBe(expected);
        expect(one.quoteUrls).toEqual(many.quoteUrls);
        expect(one.otherUrls).toEqual(many.otherUrls);
        expect(one.close).not.toHaveBeenCalled();
        expect(getBrowser).not.toHaveBeenCalled();
    });

    it('should launch and close its own browser when none is provided', async () => {
        const own = createFakeBrowser({ symbols: { AAA: quote('AAA') } });
        vi.mocked(getBrowser).mockResolvedValue(own.browser);
        await expect(fetchYahooFinanceData('AAA')).resolves.toContain('AAA precio 10.50');
        expect(getBrowser).toHaveBeenCalledTimes(1);
        expect(own.close).toHaveBeenCalledTimes(1);
    });

    it('should return an empty string when the browser cannot be launched', async () => {
        await expect(fetchYahooFinanceData('AAA')).resolves.toBe('');
        expect(getBrowser).toHaveBeenCalled();
    });
});

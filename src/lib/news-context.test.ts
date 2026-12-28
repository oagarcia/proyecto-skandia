// @spec src/specs/lib/news-context.spec.md
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./google-news', () => ({ searchGoogleNews: vi.fn() }));

import { buildNewsContext } from './news-context';
import { searchGoogleNews, type NewsItem } from './google-news';
import type { NewsQuery } from './news-planner';

const LINK = 'https://news.google.com/rss/articles/x';
const news = (title: string): NewsItem => ({ title, source: 'La República', date: '2026-12-23', link: LINK });
const many = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => news(`${prefix} ${index + 1}`));
const line = (title: string) => `- **${title}** (La República, 2026-12-23) [Fuente Noticia](${LINK})`;
const topic = (name: string, weight = 20): NewsQuery => ({ topic: name, query: `consulta ${name}`, edition: 'CO', weight });

/** Respuesta de cada búsqueda según el nombre de su tema. */
function mockSearch(results: Record<string, NewsItem[] | Error>) {
    vi.mocked(searchGoogleNews).mockImplementation(async query => {
        const result = results[query.replace('consulta ', '')] ?? [];
        if (result instanceof Error) throw result;
        return result;
    });
}

const titles = (result: string) => [...result.matchAll(/^- \*\*(.*?)\*\*/gm)].map(match => match[1]);
const headings = (result: string) => result.match(/^### .*$/gm) ?? [];

beforeEach(() => {
    vi.mocked(searchGoogleNews).mockReset();
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

describe('buildNewsContext - search', () => {
    it('should run every search in parallel with its query and edition', async () => {
        const pending: ((items: NewsItem[]) => void)[] = [];
        vi.mocked(searchGoogleNews).mockImplementation(() => new Promise(resolve => { pending.push(resolve); }));
        const result = buildNewsContext([topic('Uno'), { ...topic('Dos'), edition: 'US' }, topic('Tres')]);
        await new Promise(resolve => setImmediate(resolve));
        // Ninguna ha respondido y ya se hicieron todas
        expect(vi.mocked(searchGoogleNews).mock.calls).toEqual([['consulta Uno', 'CO'], ['consulta Dos', 'US'], ['consulta Tres', 'CO']]);
        // Responden en orden inverso: el resultado sigue el orden de las búsquedas
        [...pending].reverse().forEach((resolve, index) => resolve([news(`Noticia ${3 - index}`)]));
        expect(titles(await result)).toEqual(['Noticia 1', 'Noticia 2', 'Noticia 3']);
    });

    it.each([
        ['fails', new Error('ECONNREFUSED 10.0.0.5')],
        ['has no news', []],
        ['only has quote pages', [news('Ecopetrol Market Cap')]],
    ])('should omit a topic whose search %s and keep the others', async (_case, broken) => {
        mockSearch({ Uno: [news('Primera')], Roto: broken, Tres: [news('Tercera')] });
        const result = await buildNewsContext([topic('Uno'), topic('Roto'), topic('Tres')]);
        expect(result).toBe(`### Uno (20% del portafolio)\n${line('Primera')}\n\n### Tres (20% del portafolio)\n${line('Tercera')}`);
    });

    it('should return an empty string without queries', async () => {
        await expect(buildNewsContext([])).resolves.toBe('');
        expect(searchGoogleNews).not.toHaveBeenCalled();
    });

    it('should return an empty string when no news is left', async () => {
        mockSearch({ Uno: [], Dos: new Error('timeout'), Tres: [news('Ecopetrol market cap')] });
        await expect(buildNewsContext([topic('Uno'), topic('Dos'), topic('Tres')])).resolves.toBe('');
    });
});

describe('buildNewsContext - selection', () => {
    it.each([
        'Ecopetrol (EC) Stock Price, News, Quote & History',
        'Ecopetrol: noticias, cotización y gráficos',
        'NOTICIAS, COTIZACIÓN de Ecopetrol',
        'Ecopetrol Market Cap 2026',
        'Ecopetrol: Capitalización bursátil',
        'ECOPETROL Gráfico Interactivo',
    ])('should discard the quote page "%s"', async title => {
        mockSearch({ Uno: [news(title), news('Ecopetrol sube en bolsa')] });
        expect(titles(await buildNewsContext([topic('Uno')]))).toEqual(['Ecopetrol sube en bolsa']);
    });

    it('should discard a title already chosen, even in another topic', async () => {
        mockSearch({
            Uno: [news('El dólar sube: ¿qué pasará?'), news('EL DOLAR SUBE, que pasara')],
            Dos: [news('¡El Dólar sube... qué pasará!'), news('Otra noticia')],
        });
        expect(titles(await buildNewsContext([topic('Uno'), topic('Dos')]))).toEqual(['El dólar sube: ¿qué pasará?', 'Otra noticia']);
    });

    it('should keep a title that another topic found but did not choose', async () => {
        mockSearch({ Uno: [news('A uno'), news('A dos'), news('Compartida')], Dos: [news('Compartida')] });
        expect(titles(await buildNewsContext([topic('Uno', 5), topic('Dos', 5)]))).toEqual(['A uno', 'A dos', 'Compartida']);
    });

    it.each([
        [4, 99.97], [4, 50], [3, 49.99], [3, 15], [2, 14.99], [2, 0], [2, -1.2],
    ])('should choose %i news for a topic with weight %d', async (count, weight) => {
        mockSearch({ Uno: many('Noticia', 10) });
        expect(titles(await buildNewsContext([topic('Uno', weight)]))).toEqual(many('Noticia', count).map(({ title }) => title));
    });

    it('should not count discarded news toward the topic limit', async () => {
        mockSearch({ Uno: [news('Ecopetrol market cap'), news('Primera'), news('PRIMERA'), news('Segunda'), news('Tercera')] });
        expect(titles(await buildNewsContext([topic('Uno', 5)]))).toEqual(['Primera', 'Segunda']);
    });

    it('should return at most 14 news in the order of the queries', async () => {
        const names = ['A', 'B', 'C', 'D', 'E'];
        mockSearch(Object.fromEntries(names.map(name => [name, many(name, 10)])));
        const result = await buildNewsContext(names.map(name => topic(name, 60)));
        expect(titles(result)).toEqual([
            ...['A', 'B', 'C'].flatMap(name => many(name, 4)), ...many('D', 2),
        ].map(({ title }) => title));
        // Un tema sin noticias no deja su encabezado
        expect(headings(result)).toHaveLength(4);
    });
});

describe('buildNewsContext - format', () => {
    it('should format topics and news in the order of the queries', async () => {
        const custom = { title: 'Fed holds rates', source: 'Reuters', date: '2026-12-01', link: 'https://news.google.com/rss/articles/y%281%29' };
        mockSearch({ Bolsa: [news('Primera'), news('Segunda')], Bonos: [custom], General: [news('Tercera')] });
        const result = await buildNewsContext([topic('Bolsa', 7.44), topic('Bonos', 50), topic('General', 0)]);
        expect(result).toBe([
            '### Bolsa (7.44% del portafolio)', line('Primera'), line('Segunda'), '',
            '### Bonos (50% del portafolio)',
            '- **Fed holds rates** (Reuters, 2026-12-01) [Fuente Noticia](https://news.google.com/rss/articles/y%281%29)', '',
            '### General (contexto general)', line('Tercera'),
        ].join('\n'));
    });

    it.each([0, -1.2])('should use the general context heading for weight %d', async weight => {
        mockSearch({ Uno: [news('Primera')] });
        expect(headings(await buildNewsContext([topic('Uno', weight)]))).toEqual(['### Uno (contexto general)']);
    });
});

// @spec src/specs/lib/google-news.spec.md
// Tests sin I/O real: `fetch` siempre está simulado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { searchGoogleNews, type NewsItem } from './google-news';

const SECRET = 'connect ECONNREFUSED 10.0.0.5:8443';
const COLOMBIA = { hl: 'es-419', gl: 'CO', ceid: 'CO:es-419' };
const UNITED_STATES = { hl: 'en-US', gl: 'US', ceid: 'US:en' };

/** `null` omite la etiqueta */
interface FeedItem { title?: string; link?: string; pubDate?: string | null; source?: string | null }

/** Los valores van tal cual al XML: quien llama escribe las entidades. */
function itemXml({ title, link, pubDate = 'Wed, 23 Dec 2026 18:15:56 GMT', source = 'TradingView' }: FeedItem): string {
    return [
        '<item>',
        title === undefined ? '' : `<title>${title}</title>`,
        link === undefined ? '' : `<link>${link}</link>`,
        '<guid isPermaLink="false">CBMiabc</guid>',
        pubDate === null ? '' : `<pubDate>${pubDate}</pubDate>`,
        '<description>&lt;a href="https://news.google.com/rss/articles/desc?oc=5" target="_blank"&gt;Texto de la descripcion&lt;/a&gt;&amp;nbsp;&lt;font color="#6f6f6f"&gt;TradingView&lt;/font&gt;</description>',
        source === null ? '' : `<source url="https://es.tradingview.com">${source}</source>`,
        '</item>',
    ].join('');
}

// El canal tiene título y enlace propios, que no son noticias
const feed = (...items: FeedItem[]) =>
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><rss version="2.0"><channel><generator>NFE/5.0</generator>'
    + '<title>Titulo del canal - Google News</title><link>https://news.google.com/search?q=canal</link>'
    + `<language>es-419</language>${items.map(itemXml).join('')}</channel></rss>`;

const link = (id: string | number) => `https://news.google.com/rss/articles/CBMi${id}?oc=5`;
const item = (id: string | number): FeedItem => ({ title: `Noticia ${id} - TradingView`, link: link(id) });
const news = (id: string | number): NewsItem =>
    ({ title: `Noticia ${id}`, source: 'TradingView', date: '2026-12-23', link: link(id) });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

interface SentRequest { url: URL; redirect?: RequestRedirect; signal?: AbortSignal | null }
type Reply = (request: SentRequest) => Response | Promise<Response>;

/** Simula `fetch` con una respuesta fija y registra cada petición. */
function mockFetch(reply: Reply = () => new Response(feed())): SentRequest[] {
    const requests: SentRequest[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const options = input instanceof Request ? input : init;
        const url = new URL(input instanceof Request ? input.url : input);
        const request = { url, redirect: options?.redirect, signal: options?.signal };
        requests.push(request);
        return reply(request);
    }));
    return requests;
}

const xml = (...items: FeedItem[]): Reply => () => new Response(feed(...items));

async function searchWith(...items: FeedItem[]): Promise<NewsItem[]> {
    mockFetch(xml(...items));
    return searchGoogleNews('Cibest', 'CO');
}

// setImmediate no se simula: deja avanzar las promesas sin mover el reloj
const flush = async () => {
    for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve));
};
const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await flush();
};
const onAbort = ({ signal }: SentRequest, callback: (reason: unknown) => void) =>
    signal?.addEventListener('abort', () => callback(signal.reason));

function useFakeClock() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // AbortSignal.timeout usa un reloj interno de Node que Vitest no simula
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException(SECRET, 'TimeoutError')), ms);
        return controller.signal;
    });
}

/** Inicia la búsqueda sin esperarla: `result` queda sin definir hasta que termine. */
function startSearch() {
    const state: { result?: NewsItem[] } = {};
    void searchGoogleNews('Cibest', 'CO').then(result => { state.result = result; });
    return state;
}

const logged = () => [console.log, console.warn, console.error]
    .flatMap(method => vi.mocked(method).mock.calls.flat())
    .map(value => (value instanceof Error ? value.message : String(value)))
    .join('\n');

beforeEach(() => {
    mockFetch();
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('searchGoogleNews - input validation', () => {
    // 200 caracteres no repetitivos, para detectar también un recorte por el lado equivocado
    const query200 = Array.from({ length: 50 }, (_, i) => `n${String(i).padStart(3, '0')}`).join('');

    it.each([
        ['truncate queries over 200 characters', 'Z'],
        ['truncate extremely long queries', 'Z'.repeat(5000)],
        ['not truncate queries of exactly 200 characters', ''],
    ])('should %s', async (_case, excess) => {
        const requests = mockFetch();
        await searchGoogleNews(query200 + excess, 'CO');
        expect(requests).toHaveLength(1);
        expect(requests[0].url.searchParams.getAll('q')).toEqual([`${query200} when:30d`]);
    });

    it.each([
        ['an empty', ''],
        ['a blank', '   '],
        ['a long blank', ' \t\n'.repeat(100)],
    ])('should return an empty array for %s query without making requests', async (_case, query) => {
        const requests = mockFetch(xml(item(1)));
        expect(await searchGoogleNews(query, 'CO')).toEqual([]);
        expect(requests).toEqual([]);
    });
});

describe('searchGoogleNews - request', () => {
    it('should search the last 30 days in the Google News RSS feed', async () => {
        const requests = mockFetch(xml(item(1)));
        await searchGoogleNews('Grupo Cibest', 'CO');
        expect(requests[0].url.origin + requests[0].url.pathname).toBe('https://news.google.com/rss/search');
        expect(requests[0].url.searchParams.get('q')).toBe('Grupo Cibest when:30d');
    });

    it.each([
        ['CO', 'has news', COLOMBIA, xml(item(1))],
        ['CO', 'has no news', COLOMBIA, xml()],
        ['US', 'has news', UNITED_STATES, xml(item(1))],
        ['US', 'has no news', UNITED_STATES, xml()],
    ] as const)('should make a single request to the %s edition when it %s', async (edition, _case, params, reply) => {
        const requests = mockFetch(reply);
        await searchGoogleNews('Cibest', edition);
        expect(requests).toHaveLength(1);
        expect(Object.fromEntries(requests[0].url.searchParams)).toMatchObject(params);
    });

    it.each([['CO', COLOMBIA], ['US', UNITED_STATES]] as const)('should encode the query so it cannot alter the request URL (%s)', async (edition, params) => {
        const query = '@evil.com/../x?q=2&hl=xx&gl=YY&ceid=ZZ#frag +100% ñ';
        const requests = mockFetch();
        await searchGoogleNews(query, edition);
        expect(requests).toHaveLength(1);
        const { url } = requests[0];
        expect(url.origin + url.pathname).toBe('https://news.google.com/rss/search');
        expect(url.username + url.hash).toBe('');
        expect([...url.searchParams].sort()).toEqual(Object.entries({ q: `${query} when:30d`, ...params }).sort());
    });

    it('should reject redirects', async () => {
        const requests = mockFetch();
        await searchGoogleNews('Cibest', 'CO');
        expect(requests.map(request => request.redirect)).toEqual(['error']);
    });
});

describe('searchGoogleNews - timeout', () => {
    const hangingRequest: Reply = request => new Promise((_, reject) => onAbort(request, reject));
    const hangingBody: Reply = request =>
        new Response(new ReadableStream({ start: controller => onAbort(request, reason => controller.error(reason)) }));

    beforeEach(useFakeClock);

    it.each([
        ['the request does not respond', hangingRequest],
        ['the response body never ends', hangingBody],
    ])('should abort after 10 seconds when %s', async (_case, reply) => {
        const requests = mockFetch(reply);
        let result: NewsItem[] | undefined;
        const search = searchGoogleNews('Cibest', 'CO').then(value => { result = value; });
        await flush();
        expect(requests).toHaveLength(1);
        expect(requests[0].signal).toBeInstanceOf(AbortSignal);

        await advance(9_900);
        expect(result).toBeUndefined();
        await advance(200);
        expect(result).toEqual([]);
        await search;
    });
});

describe('searchGoogleNews - result', () => {
    it('should return the news in feed order', async () => {
        const result = await searchWith(
            { ...item('b'), pubDate: 'Mon, 21 Dec 2026 10:00:00 GMT' },
            { title: 'Citibank, N.A. eleva su tasa base - Bloomberg Línea', link: link('a'), source: 'Bloomberg Línea' },
            item('c'),
        );
        expect(result).toEqual([
            { ...news('b'), date: '2026-12-21' },
            { title: 'Citibank, N.A. eleva su tasa base', source: 'Bloomberg Línea', date: '2026-12-23', link: link('a') },
            news('c'),
        ]);
    });

    it.each([
        ['Thu, 24 Dec 2026 00:30:00 GMT', '2026-12-24'],
        ['Thu, 24 Dec 2026 23:30:00 GMT', '2026-12-24'],
        ['Thu, 31 Dec 2026 22:00:00 -0500', '2027-01-01'],
    ])('should return the date of "%s" in UTC', async (pubDate, date) => {
        vi.stubEnv('TZ', 'America/Bogota');
        expect(await searchWith({ ...item(1), pubDate })).toEqual([{ ...news(1), date }]);
    });

    it.each([
        ['Dólar - euro: qué esperar - TradingView', 'TradingView', 'Dólar - euro: qué esperar'],
        ['TradingView - TradingView gana usuarios - TradingView', 'TradingView', 'TradingView - TradingView gana usuarios'],
        ['Mercados al alza - S&amp;P Global', 'S&amp;P Global', 'Mercados al alza'],
        ['Mercados (hoy) - Valora (CO)', 'Valora (CO)', 'Mercados (hoy)'],
        ['Mercados - Otra Fuente', 'TradingView', 'Mercados - Otra Fuente'],
    ])('should remove only the source suffix from the title "%s"', async (title, source, expected) => {
        expect(await searchWith({ title, source, link: link(1) })).toMatchObject([{ title: expected }]);
    });

    it.each([
        ['A &amp; B', 'A & B'],
        // `<` y `>` se quitan después de decodificar
        ['A&lt;B', 'AB'],
        ['A&gt;B', 'AB'],
        ['A &quot;B&quot;', 'A "B"'],
        ['A&apos;s B', "A's B"],
        ['A&#39;s B', "A's B"],
        ['A &amp;lt; B', 'A &lt; B'],
        ['A &amp;gt; B', 'A &gt; B'],
        ['A &amp;amp; B', 'A &amp; B'],
        ['A &amp;#39; B', 'A &#39; B'],
        ['A &amp;quot; B', 'A &quot; B'],
    ])('should decode the XML entities of "%s" only once in title and source', async (encoded, decoded) => {
        const result = await searchWith({ title: `${encoded} sube - ${encoded}`, source: encoded, link: link(1) });
        expect(result).toEqual([{ ...news(1), title: `${decoded} sube`, source: decoded }]);
    });

    it('should remove markdown and HTML characters from title and source', async () => {
        const result = await searchWith({
            title: '[Gana](https://evil.com) **ya** &lt;b&gt;hoy&lt;/b&gt; - Valora [CO]*&lt;i&gt;',
            source: 'Valora [CO]*&lt;i&gt;',
            link: link(1),
        });
        expect(result).toEqual([{ ...news(1), title: 'Gana(https://evil.com) ya bhoy/b', source: 'Valora COi' }]);
    });

    it('should encode the parentheses and decode the ampersands of the link', async () => {
        const result = await searchWith({ ...item(1), link: 'https://news.google.com/rss/articles/a(b)c(d)?oc=5&amp;hl=es&amp;gl=CO' });
        expect(result).toEqual([{ ...news(1), link: 'https://news.google.com/rss/articles/a%28b%29c%28d%29?oc=5&hl=es&gl=CO' }]);
    });

    it('should return at most 20 news items', async () => {
        expect(await searchWith(...range(1, 25).map(item))).toEqual(range(1, 20).map(news));
    });

    it('should not count omitted items toward the limit of 20', async () => {
        const omitted = { title: 'Omitida - TradingView', link: 'https://evil.com/x' };
        const result = await searchWith(omitted, item(1), omitted, ...range(2, 21).map(item));
        expect(result).toEqual(range(1, 20).map(news));
    });

    it.each([
        ['a missing title', { title: undefined }],
        ['an empty title', { title: '' }],
        ['a blank title', { title: '  ' }],
        ['only the source suffix as title', { title: ' - TradingView' }],
        ['a missing source', { source: null }],
        ['a missing date', { pubDate: null }],
        ['an empty date', { pubDate: '' }],
        ['an invalid date', { pubDate: 'no es una fecha' }],
        ['a missing link', { link: undefined }],
        ['an empty link', { link: '' }],
        ['an http link', { link: 'http://news.google.com/rss/articles/x' }],
        ['a link to another host', { link: 'https://evil.com/https://news.google.com/x' }],
        ['a link to a host that starts with the allowed one', { link: 'https://news.google.com.evil.com/x' }],
        ['a link with the allowed host as user', { link: 'https://news.google.com@evil.com/x' }],
        ['a link to a subdomain', { link: 'https://evil.news.google.com/x' }],
        ['a javascript link', { link: 'javascript:alert(1)//https://news.google.com/' }],
    ])('should omit a news item with %s', async (_case, broken) => {
        const invalid = { title: 'Titular omitido - TradingView', link: link('omitida'), ...broken };
        expect(await searchWith(item(1), invalid, item(2))).toEqual([news(1), news(2)]);
    });

    it('should return an empty array when the feed has no news', async () => {
        expect(await searchWith()).toEqual([]);
    });
});

describe('searchGoogleNews - errors', () => {
    const networkError: Reply = () => { throw new TypeError(SECRET); };
    // El cuerpo trae noticias válidas: lo que descarta la respuesta es el status
    const withStatus = (status: number): Reply => () =>
        new Response(feed(item(1)), { status, statusText: SECRET });
    const inOrder = (...replies: Reply[]): Reply => request => (replies.shift() ?? networkError)(request);

    beforeEach(useFakeClock);

    it.each([
        ['fails', networkError, SECRET],
        ['responds with status 302', withStatus(302), '302'],
        ['responds with status 404', withStatus(404), '404'],
        ['responds with status 500', withStatus(500), '500'],
        ['responds with status 503', withStatus(503), '503'],
    ])('should return an empty array and log the detail, without retrying, when the request %s', async (_case, reply, detail) => {
        const requests = mockFetch(inOrder(reply, xml(item(1))));
        const search = startSearch();
        await advance(5_000);
        expect(search.result).toEqual([]);
        expect(requests).toHaveLength(1);
        expect(logged()).toContain(detail);
    });

    it('should retry the same request 1 second after a 429', async () => {
        const requests = mockFetch(inOrder(withStatus(429), xml(item(2))));
        const search = startSearch();
        await advance(900);
        expect(requests).toHaveLength(1);
        expect(search.result).toBeUndefined();
        await advance(200);
        expect(requests).toHaveLength(2);
        expect(requests[1].url.href).toBe(requests[0].url.href);
        expect(requests[1].redirect).toBe('error');
        expect(search.result).toEqual([news(2)]);
    });

    it.each([
        ['another 429', withStatus(429), '429'],
        ['another status', withStatus(503), '503'],
        ['a network error', networkError, SECRET],
    ])('should return an empty array without a second retry when the retry gets %s', async (_case, reply, detail) => {
        const requests = mockFetch(inOrder(withStatus(429), reply, xml(item(1))));
        const search = startSearch();
        await advance(10_000);
        expect(search.result).toEqual([]);
        expect(requests).toHaveLength(2);
        expect(logged()).toContain(detail);
    });

    it('should give the retry its own 10 second timeout', async () => {
        const hanging: Reply = request => new Promise((_, reject) => onAbort(request, reject));
        const requests = mockFetch(inOrder(withStatus(429), hanging));
        const search = startSearch();
        await advance(1_100);
        expect(requests).toHaveLength(2);
        await advance(9_700);
        expect(search.result).toBeUndefined();
        await advance(300);
        expect(search.result).toEqual([]);
    });
});

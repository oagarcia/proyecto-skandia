// @spec src/specs/lib/google-news.spec.md
// Tests sin I/O real: `fetch` siempre está simulado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { searchGoogleNews } from './google-news';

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
const line = (id: string | number) => `- **Noticia ${id}** (TradingView, 2026-12-23) [Fuente Noticia](${link(id)})`;

interface SentRequest { url: URL; redirect?: RequestRedirect; signal?: AbortSignal | null }
type Reply = (request: SentRequest) => Response | Promise<Response>;

/** Simula `fetch` con una respuesta por edición y registra cada petición. */
function mockFetch(replies: { co?: Reply; us?: Reply } = {}): SentRequest[] {
    const requests: SentRequest[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const options = input instanceof Request ? input : init;
        const url = new URL(input instanceof Request ? input.url : input);
        const request = { url, redirect: options?.redirect, signal: options?.signal };
        requests.push(request);
        const reply = url.searchParams.get('gl') === 'US' ? replies.us : replies.co;
        return reply ? reply(request) : new Response(feed());
    }));
    return requests;
}

const xml = (...items: FeedItem[]): Reply => () => new Response(feed(...items));

/** Resultado para un feed de Colombia con estos items. */
async function searchWith(...items: FeedItem[]): Promise<string> {
    mockFetch({ co: xml(...items) });
    return (await searchGoogleNews('Cibest')).trimEnd();
}

/** La spec no fija el texto: basta con que sea un mensaje en español, sin noticias ni detalles. */
function expectSpanishError(result: string) {
    expect(result).toMatch(/no se pud|no fue posible|no es posible|error al|ocurrió|vac[ií]/i);
    expect(result).not.toContain('- **');
    expect(result).not.toContain('Fuente Noticia');
    expect(result).not.toContain(SECRET);
}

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
        await searchGoogleNews(query200 + excess);
        expect(requests).toHaveLength(2);
        for (const { url } of requests) expect(url.searchParams.getAll('q')).toEqual([`${query200} when:30d`]);
    });

    it.each([
        ['an empty', ''],
        ['a blank', '   '],
        ['a long blank', ' \t\n'.repeat(100)],
    ])('should return a Spanish error message for %s query without making requests', async (_case, query) => {
        const requests = mockFetch({ co: xml(item(1)) });
        expectSpanishError(await searchGoogleNews(query));
        expect(requests).toEqual([]);
    });
});

describe('searchGoogleNews - request', () => {
    it('should search the last 30 days in the Google News RSS feed', async () => {
        const requests = mockFetch({ co: xml(item(1)) });
        await searchGoogleNews('Grupo Cibest');
        expect(requests).toHaveLength(1);
        expect(requests[0].url.origin + requests[0].url.pathname).toBe('https://news.google.com/rss/search');
        expect(requests[0].url.searchParams.get('q')).toBe('Grupo Cibest when:30d');
    });

    it('should encode the query so it cannot alter the request URL', async () => {
        const query = '@evil.com/../x?q=2&hl=xx&gl=YY&ceid=ZZ#frag +100% ñ';
        const requests = mockFetch();
        await searchGoogleNews(query);
        expect(requests).toHaveLength(2);
        for (const [index, edition] of [COLOMBIA, UNITED_STATES].entries()) {
            const { url } = requests[index];
            expect(url.origin + url.pathname).toBe('https://news.google.com/rss/search');
            expect(url.username + url.hash).toBe('');
            expect([...url.searchParams].sort()).toEqual(Object.entries({ q: `${query} when:30d`, ...edition }).sort());
        }
    });

    it('should search only the Colombian edition when it has news', async () => {
        const requests = mockFetch({ co: xml(item('co')), us: xml(item('us')) });
        const result = await searchGoogleNews('Cibest');
        expect(requests).toHaveLength(1);
        expect(Object.fromEntries(requests[0].url.searchParams)).toMatchObject(COLOMBIA);
        expect(result.trimEnd()).toBe(line('co'));
    });

    it.each([
        ['has no items', xml()],
        ['only has omitted items', xml({ title: 'Titular - TradingView', link: 'https://evil.com/x' })],
    ])('should search the United States edition when the Colombian one %s', async (_case, co) => {
        const requests = mockFetch({ co, us: xml(item('us')) });
        const result = await searchGoogleNews('Cibest');
        expect(requests).toHaveLength(2);
        expect(Object.fromEntries(requests[0].url.searchParams)).toMatchObject(COLOMBIA);
        expect(Object.fromEntries(requests[1].url.searchParams)).toMatchObject(UNITED_STATES);
        expect(result.trimEnd()).toBe(line('us'));
    });

    it('should reject redirects in every request', async () => {
        const requests = mockFetch();
        await searchGoogleNews('Cibest');
        expect(requests.map(request => request.redirect)).toEqual(['error', 'error']);
    });
});

describe('searchGoogleNews - timeout', () => {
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

    const hangingRequest: Reply = request => new Promise((_, reject) => onAbort(request, reject));
    const hangingBody: Reply = request =>
        new Response(new ReadableStream({ start: controller => onAbort(request, reason => controller.error(reason)) }));
    const slowEmptyFeed: Reply = () => new Promise(resolve => setTimeout(() => resolve(new Response(feed())), 6_000));

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        // AbortSignal.timeout usa un reloj interno de Node que Vitest no simula
        vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
            const controller = new AbortController();
            setTimeout(() => controller.abort(new DOMException(SECRET, 'TimeoutError')), ms);
            return controller.signal;
        });
    });

    it.each([
        ['the Colombian edition does not respond', { co: hangingRequest }, 0],
        ['the response body never ends', { co: hangingBody }, 0],
        // El plazo es de cada petición: la segunda no hereda el tiempo que gastó la primera
        ['the United States edition does not respond', { co: slowEmptyFeed, us: hangingRequest }, 6_000],
    ])('should abort after 10 seconds when %s', async (_case, replies, startsAt) => {
        const requests = mockFetch(replies);
        let result: string | undefined;
        const search = searchGoogleNews('Cibest').then(value => { result = value; });
        await flush();
        await advance(startsAt);
        expect(requests).toHaveLength(startsAt ? 2 : 1);
        expect(requests.at(-1)?.signal).toBeInstanceOf(AbortSignal);

        await advance(9_900);
        expect(result).toBeUndefined();
        await advance(200);
        expect(result).toBeDefined();
        await search;
        expectSpanishError(result ?? '');
    });
});

describe('searchGoogleNews - result', () => {
    it('should return one markdown line per news item in feed order', async () => {
        const result = await searchWith(
            { ...item('b'), pubDate: 'Mon, 21 Dec 2026 10:00:00 GMT' },
            { title: 'Citibank, N.A. eleva su tasa base - Bloomberg Línea', link: link('a'), source: 'Bloomberg Línea' },
            item('c'),
        );
        expect(result).toBe([
            `- **Noticia b** (TradingView, 2026-12-21) [Fuente Noticia](${link('b')})`,
            `- **Citibank, N.A. eleva su tasa base** (Bloomberg Línea, 2026-12-23) [Fuente Noticia](${link('a')})`,
            line('c'),
        ].join('\n'));
    });

    it.each([
        ['Thu, 24 Dec 2026 00:30:00 GMT', '2026-12-24'],
        ['Thu, 24 Dec 2026 23:30:00 GMT', '2026-12-24'],
        ['Thu, 31 Dec 2026 22:00:00 -0500', '2027-01-01'],
    ])('should show the date of "%s" in UTC', async (pubDate, date) => {
        vi.stubEnv('TZ', 'America/Bogota');
        expect(await searchWith({ ...item(1), pubDate })).toContain(`(TradingView, ${date})`);
    });

    it.each([
        ['Dólar - euro: qué esperar - TradingView', 'TradingView', 'Dólar - euro: qué esperar'],
        ['TradingView - TradingView gana usuarios - TradingView', 'TradingView', 'TradingView - TradingView gana usuarios'],
        ['Mercados al alza - S&amp;P Global', 'S&amp;P Global', 'Mercados al alza'],
        ['Mercados (hoy) - Valora (CO)', 'Valora (CO)', 'Mercados (hoy)'],
        ['Mercados - Otra Fuente', 'TradingView', 'Mercados - Otra Fuente'],
    ])('should remove only the source suffix from the title "%s"', async (title, source, expected) => {
        expect(await searchWith({ title, source, link: link(1) })).toContain(`- **${expected}** (`);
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
        expect(result).toBe(`- **${decoded} sube** (${decoded}, 2026-12-23) [Fuente Noticia](${link(1)})`);
    });

    it('should remove markdown and HTML characters from title and source', async () => {
        const result = await searchWith({
            title: '[Gana](https://evil.com) **ya** &lt;b&gt;hoy&lt;/b&gt; - Valora [CO]*&lt;i&gt;',
            source: 'Valora [CO]*&lt;i&gt;',
            link: link(1),
        });
        expect(result).toBe(`- **Gana(https://evil.com) ya bhoy/b** (Valora COi, 2026-12-23) [Fuente Noticia](${link(1)})`);
    });

    it('should encode the parentheses and decode the ampersands of the link', async () => {
        const result = await searchWith({ ...item(1), link: 'https://news.google.com/rss/articles/a(b)c(d)?oc=5&amp;hl=es&amp;gl=CO' });
        expect(result).toContain('[Fuente Noticia](https://news.google.com/rss/articles/a%28b%29c%28d%29?oc=5&hl=es&gl=CO)');
    });

    it('should return at most 5 news items', async () => {
        expect(await searchWith(...[1, 2, 3, 4, 5, 6, 7, 8].map(item))).toBe([1, 2, 3, 4, 5].map(line).join('\n'));
    });

    it('should not count omitted items toward the limit of 5', async () => {
        const omitted = { title: 'Omitida - TradingView', link: 'https://evil.com/x' };
        const result = await searchWith(omitted, item(1), omitted, ...[2, 3, 4, 5, 6].map(item));
        expect(result).toBe([1, 2, 3, 4, 5].map(line).join('\n'));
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
        expect(await searchWith(item(1), invalid, item(2))).toBe([line(1), line(2)].join('\n'));
    });

    it('should return an empty string when no edition has news', async () => {
        const requests = mockFetch();
        await expect(searchGoogleNews('Cibest')).resolves.toBe('');
        expect(requests).toHaveLength(2);
    });
});

describe('searchGoogleNews - errors', () => {
    const networkError: Reply = () => { throw new TypeError(SECRET); };
    // El cuerpo trae noticias válidas: lo que descarta la respuesta es el status
    const withStatus = (status: number): Reply => () =>
        new Response(feed(item(1)), { status, statusText: SECRET });

    const failures: [string, Reply][] = [
        ['fails', networkError],
        ['responds with status 302', withStatus(302)],
        ['responds with status 404', withStatus(404)],
        ['responds with status 429', withStatus(429)],
        ['responds with status 503', withStatus(503)],
    ];

    it.each(failures)('should return a Spanish error message without details when the first request %s', async (_case, co) => {
        const requests = mockFetch({ co });
        expectSpanishError(await searchGoogleNews('Cibest'));
        expect(requests.length).toBeGreaterThan(0);
    });

    it.each(failures)('should return a Spanish error message without details when the second request %s', async (_case, us) => {
        const requests = mockFetch({ us });
        expectSpanishError(await searchGoogleNews('Cibest'));
        expect(requests).toHaveLength(2);
    });
});

const MAX_QUERY_LENGTH = 200;
const MAX_NEWS = 20;
const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1_000;

const EDITIONS = {
    CO: { hl: 'es-419', gl: 'CO', ceid: 'CO:es-419' },
    US: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
};

/** `date` is YYYY-MM-DD in UTC. */
export interface NewsItem { title: string; source: string; date: string; link: string }

const XML_ENTITIES: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
};

/** Searches the Google News RSS feed. The results page blocks automated browsers (429). */
export async function searchGoogleNews(query: string, edition: keyof typeof EDITIONS): Promise<NewsItem[]> {
    if (!query?.trim()) return [];

    // 🛡️ SENTINEL: Limit the query length to prevent DoS via extremely long queries.
    const safeQuery = query.slice(0, MAX_QUERY_LENGTH);
    try {
        const news = parseFeed(await fetchFeed(safeQuery, EDITIONS[edition]));
        console.log(`[Google News] Found ${news.length} articles (${edition}) for: ${safeQuery}`);
        return news;
    } catch (error) {
        console.error(`[Google News] Error fetching news (${edition}) for: ${safeQuery}`, error);
        return [];
    }
}

async function fetchFeed(query: string, edition: Record<string, string>): Promise<string> {
    // 🛡️ SENTINEL: Fixed host, URLSearchParams and no redirects, so the query cannot send
    // the request to another server (SSRF).
    const url = new URL('https://news.google.com/rss/search');
    url.search = new URLSearchParams({ q: `${query} when:30d`, ...edition }).toString();

    const request = () => fetch(url, {
        redirect: 'error',
        // 🛡️ SENTINEL: A slow service must not block the analysis. Also covers reading the body.
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let response = await request();
    // Google rejects some of the parallel searches at random
    if (response.status === 429) {
        console.warn(`[Google News] Rate limited, retrying: ${query}`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        response = await request();
    }
    if (!response.ok) throw new Error(`Google News responded with status ${response.status}`);
    return response.text();
}

function parseFeed(xml: string): NewsItem[] {
    const news: NewsItem[] = [];
    for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const parsed = parseItem(item);
        if (parsed) news.push(parsed);
        if (news.length === MAX_NEWS) break;
    }
    return news;
}

/** Returns null when the item is not valid, so the caller can omit it. */
function parseItem(item: string): NewsItem | null {
    const source = cleanText(readTag(item, 'source'));
    const link = parseLink(decodeEntities(readTag(item, 'link')));
    const date = new Date(readTag(item, 'pubDate'));
    let title = cleanText(readTag(item, 'title'));

    if (source && title.endsWith(`- ${source}`)) {
        title = title.slice(0, -`- ${source}`.length).trim();
    }
    if (!title || !source || !link || Number.isNaN(date.getTime())) return null;

    return { title, source, date: date.toISOString().slice(0, 10), link };
}

function readTag(item: string, tag: string): string {
    return item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1].trim() ?? '';
}

function decodeEntities(text: string): string {
    return text.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, entity => XML_ENTITIES[entity]);
}

// 🛡️ SENTINEL: Without markdown or HTML characters, a headline cannot inject links or tags
// into the prompt or the answer shown to the user.
function cleanText(text: string): string {
    return decodeEntities(text).replace(/[[\]*<>]/g, '').replace(/\s+/g, ' ').trim();
}

// 🛡️ SENTINEL: Only links to Google News are accepted, because they end up in the answer.
function parseLink(link: string): string | null {
    if (!URL.canParse(link)) return null;
    const url = new URL(link);
    if (url.origin !== 'https://news.google.com' || url.username || url.password) return null;
    return url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
}

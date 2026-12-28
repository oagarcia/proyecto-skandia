import { searchGoogleNews, type NewsItem } from './google-news';
import type { NewsQuery } from './news-planner';

const MAX_NEWS = 14;
const MAX_GENERAL_NEWS = 6;
const RECENT_DAYS = 14;

// Quote and chart pages that Google News lists as if they were articles
const QUOTE_PAGE = /stock price, news|noticias, cotización|market cap|capitalización bursátil|gráfico interactivo/i;

/** Runs the planned searches and formats the news for the prompt, grouped by topic. */
export async function buildNewsContext(queries: NewsQuery[]): Promise<string> {
    const results = await Promise.allSettled(queries.map(({ query, edition }) => searchGoogleNews(query, edition)));
    const chosenTitles = new Set<string>();
    const sections: string[] = [];
    // Without known holdings (no fact sheet) everything is general context, so it is not limited
    let generalSlots = queries.some(({ weight }) => weight > 0) ? MAX_GENERAL_NEWS : MAX_NEWS;
    let generalLeft = queries.filter(({ weight }) => weight <= 0).length;

    results.forEach((result, index) => {
        if (queries[index].weight <= 0) generalLeft--;
        if (result.status === 'rejected') {
            console.error(`[News Context] Search failed for "${queries[index].topic}":`, result.reason);
            return;
        }
        const { topic, weight } = queries[index];
        const isGeneral = weight <= 0;
        // Each general topic leaves a slot for each of the next ones
        const generalLimit = Math.min(generalSlots, Math.max(1, generalSlots - generalLeft));
        const limit = Math.min(getTopicLimit(weight), MAX_NEWS - chosenTitles.size, isGeneral ? generalLimit : MAX_NEWS);
        const news = chooseNews(recentFirst(result.value), limit, chosenTitles);
        if (isGeneral) generalSlots -= news.length;
        if (news.length === 0) return;

        const share = isGeneral ? 'contexto general' : `${weight}% del portafolio`;
        sections.push([`### ${topic} (${share})`, ...news.map(formatNews)].join('\n'));
    });

    return sections.join('\n\n');
}

function getTopicLimit(weight: number): number {
    if (weight >= 50) return 6;
    return weight >= 15 ? 4 : 2;
}

/** Keeps the search order within the recent news and within the older ones. */
function recentFirst(items: NewsItem[]): NewsItem[] {
    const oldest = new Date();
    oldest.setUTCDate(oldest.getUTCDate() - RECENT_DAYS);
    const oldestDate = oldest.toISOString().slice(0, 10);
    const isRecent = ({ date }: NewsItem) => date >= oldestDate;
    return [...items.filter(isRecent), ...items.filter(item => !isRecent(item))];
}

/** Adds the titles it chooses to `chosenTitles`, so other topics do not repeat them. */
function chooseNews(items: NewsItem[], limit: number, chosenTitles: Set<string>): NewsItem[] {
    const chosen: NewsItem[] = [];
    for (const item of items) {
        if (chosen.length >= limit) break;
        const title = normalizeTitle(item.title);
        if (QUOTE_PAGE.test(item.title) || chosenTitles.has(title)) continue;
        chosenTitles.add(title);
        chosen.push(item);
    }
    return chosen;
}

function normalizeTitle(title: string): string {
    return title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Google News only gives headlines. The mark warns the model, so it does not invent the details.
function formatNews({ title, source, date, link }: NewsItem): string {
    return `- **${title}** (${source}, ${date}, solo titular) [Fuente Noticia](${link})`;
}

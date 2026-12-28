import { searchGoogleNews, type NewsItem } from './google-news';
import type { NewsQuery } from './news-planner';

const MAX_NEWS = 14;

// Quote and chart pages that Google News lists as if they were articles
const QUOTE_PAGE = /stock price, news|noticias, cotización|market cap|capitalización bursátil|gráfico interactivo/i;

/** Runs the planned searches and formats the news for the prompt, grouped by topic. */
export async function buildNewsContext(queries: NewsQuery[]): Promise<string> {
    const results = await Promise.allSettled(queries.map(({ query, edition }) => searchGoogleNews(query, edition)));
    const chosenTitles = new Set<string>();
    const sections: string[] = [];

    results.forEach((result, index) => {
        if (result.status === 'rejected') {
            console.error(`[News Context] Search failed for "${queries[index].topic}":`, result.reason);
            return;
        }
        const { topic, weight } = queries[index];
        const limit = Math.min(getTopicLimit(weight), MAX_NEWS - chosenTitles.size);
        const news = chooseNews(result.value, limit, chosenTitles);
        if (news.length === 0) return;

        const share = weight > 0 ? `${weight}% del portafolio` : 'contexto general';
        sections.push([`### ${topic} (${share})`, ...news.map(formatNews)].join('\n'));
    });

    return sections.join('\n\n');
}

function getTopicLimit(weight: number): number {
    if (weight >= 50) return 4;
    return weight >= 15 ? 3 : 2;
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

function formatNews({ title, source, date, link }: NewsItem): string {
    return `- **${title}** (${source}, ${date}) [Fuente Noticia](${link})`;
}

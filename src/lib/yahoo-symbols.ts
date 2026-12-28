import { yahooFinanceResearchConfig } from '@/config/yahoo-finance-settings';
import type { Exposure } from './pdf-parser';

/** A symbol to look up, and the holdings of the fact sheet that its news are about. */
export interface YahooTarget { symbol: string; issuer: string; holdings: Exposure[] }

const IRRELEVANT_TYPES = ['Liquidez', 'Derivados'];

const normalize = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const sumWeights = (holdings: Exposure[]) => Math.round(holdings.reduce((sum, { weight }) => sum + weight, 0) * 100) / 100;

/** Uses the fixed symbols of the portfolio, or the issuers with the most weight in its fact sheet. */
export function selectYahooTargets(portfolioName: string, exposures: Exposure[]): YahooTarget[] {
    const { portfolios, issuers, settings } = yahooFinanceResearchConfig;
    const relevant = exposures
        .filter(({ type, weight }) => !IRRELEVANT_TYPES.includes(type) && weight > 0)
        .sort((a, b) => b.weight - a.weight);

    // 🛡️ SENTINEL: The symbols only come from the configuration. The fact sheet cannot choose which page is opened (SSRF).
    const targets = issuers.map(({ symbol, issuer, holdings }) => {
        const names = holdings.map(normalize);
        return { symbol, issuer, holdings: relevant.filter(({ name }) => names.includes(normalize(name))) };
    });

    if (Object.hasOwn(portfolios, portfolioName)) {
        return portfolios[portfolioName].map(symbol =>
            targets.find(target => target.symbol === symbol) ?? { symbol, issuer: symbol, holdings: [] });
    }
    return targets
        .filter(({ holdings }) => sumWeights(holdings) >= settings.minIssuerWeight)
        .sort((a, b) => sumWeights(b.holdings) - sumWeights(a.holdings))
        .slice(0, settings.maxSymbols);
}

/** Tells the model which holding the news of each symbol are about, and whether it is stock or debt. */
export function describeYahooTargets(targets: YahooTarget[]): string {
    return targets
        .filter(({ holdings }) => holdings.length > 0)
        .map(({ symbol, issuer, holdings }) => {
            const list = holdings.map(({ name, type, weight }) => `${name}, ${type}, ${weight}% del portafolio`);
            return `- ${symbol} (${issuer}): ${list.join('; ')}`;
        })
        .join('\n');
}

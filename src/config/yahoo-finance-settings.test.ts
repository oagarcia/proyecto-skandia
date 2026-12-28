// @spec src/specs/config/yahoo-finance-settings.spec.md
import { describe, it, expect } from 'vitest';
import { yahooFinanceResearchConfig } from './yahoo-finance-settings';

const { portfolios, issuers, settings } = yahooFinanceResearchConfig;
const normalize = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

describe('yahooFinanceResearchConfig invariants', () => {
    it('should not have encoded symbols', () => {
        const symbols = [...Object.values(portfolios).flat(), ...issuers.map(issuer => issuer.symbol)];
        expect(symbols).toContain('^IXIC');
        for (const symbol of symbols) {
            expect(symbol).toBeTruthy();
            expect(symbol).not.toContain('%');
        }
    });

    it('should not repeat a symbol in issuers', () => {
        const symbols = issuers.map(issuer => issuer.symbol.toUpperCase());
        expect(symbols.length).toBeGreaterThan(0);
        expect(symbols).toEqual([...new Set(symbols)]);
    });

    it('should not repeat a holding in issuers', () => {
        // Se comparan como los relaciona yahoo-symbols: sin mayúsculas ni tildes
        const holdings = issuers.flatMap(issuer => issuer.holdings).map(normalize);
        expect(holdings.length).toBeGreaterThan(0);
        expect(holdings).toEqual([...new Set(holdings)]);
    });

    it('should have the documented limits', () => {
        expect(settings).toEqual({ maxNewsToAnalyze: 5, maxNewsAgeDays: 60, minIssuerWeight: 15, maxSymbols: 2 });
    });
});

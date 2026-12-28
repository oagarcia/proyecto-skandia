interface YahooFinanceResearchConfig {
    portfolios: Record<string, string[]>;
    issuers: { symbol: string; issuer: string; holdings: string[] }[];
    settings: { maxNewsToAnalyze: number; maxNewsAgeDays: number; minIssuerWeight: number; maxSymbols: number };
}

export const yahooFinanceResearchConfig: YahooFinanceResearchConfig = {
    // Fixed symbols for a portfolio. The other portfolios get theirs from `issuers`.
    portfolios: {
        "FPV Acciones Nuevas Tecnología": [
            "^IXIC",   // NASDAQ Composite
            "BST",     // BlackRock Science and Technology Trust
            "IXN"      // iShares Global Tech ETF
        ]
    },
    // Issuers with useful news in Yahoo Finance. `holdings` are the names as the fact sheet writes them.
    issuers: [
        { symbol: "CIB", issuer: "Grupo Cibest", holdings: ["Grupo Cibest", "Bancolombia", "Bancolombia Panama"] },
        {
            symbol: "AVAL",
            issuer: "Grupo Aval",
            holdings: [
                "Grupo Aval Limited",
                "Banco De Bogota",
                "Banco De Occidente",
                "Banco Popular",
                "Banco Comercial Av Villas",
                "Corporacion Financiera Colombi" // The fact sheet truncates it
            ]
        },
        { symbol: "EC", issuer: "Ecopetrol", holdings: ["Ecopetrol"] },
        {
            symbol: "BBVA",
            issuer: "BBVA, matriz en España",
            holdings: ["Banco Bilbao Vizcaya Argentaria", "Banco Bilbao Vizcaya Argentaria Sa Espana"]
        },
        { symbol: "SAN", issuer: "Santander, matriz en España", holdings: ["Banco Santander De Negocios Colombia"] },
        { symbol: "REP.MC", issuer: "Repsol", holdings: ["Repsol"] },
        { symbol: "IBIT", issuer: "iShares Bitcoin Trust", holdings: ["Ishares Bitcoin Trust Etf"] }
    ],
    settings: {
        maxNewsToAnalyze: 5, // News items per symbol
        maxNewsAgeDays: 60,
        minIssuerWeight: 15, // Percent of the portfolio
        maxSymbols: 2        // Per analysis, unless the portfolio has fixed symbols
    }
};

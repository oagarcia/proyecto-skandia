# Spec: yahoo-finance-settings

**Archivo:** `src/config/yahoo-finance-settings.ts`
**Creada:** 2026-04-14
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Símbolos de Yahoo Finance: fijos para algunos portafolios y por emisor para los demás. Los elige `yahoo-symbols.ts`. Yahoo Finance complementa a Google News, no lo reemplaza.

---

## Estructura

```typescript
const yahooFinanceResearchConfig = {
    portfolios: { [portfolioName: string]: string[] },  // símbolos fijos
    issuers: { symbol: string; issuer: string; holdings: string[] }[],  // holdings: nombres tal como los trae la ficha
    settings: {
        maxNewsToAnalyze: 5,   // noticias por símbolo
        maxNewsAgeDays: 60,    // antigüedad máxima de una noticia
        minIssuerWeight: 15,   // porcentaje mínimo de un emisor para consultarlo
        maxSymbols: 2          // símbolos por análisis, si el portafolio no los tiene fijos
    }
}
```

## Configuración actual

| Portafolio | Símbolos | Descripción |
|------------|----------|-------------|
| "FPV Acciones Nuevas Tecnología" | `^IXIC`, `BST`, `IXN` | NASDAQ, BlackRock Tech Trust, iShares Global Tech |

| Símbolo | Emisor | Inversiones |
|---------|--------|-------------|
| `CIB` | Grupo Cibest | Grupo Cibest, Bancolombia, Bancolombia Panama |
| `AVAL` | Grupo Aval | Grupo Aval Limited, Banco De Bogota, Banco De Occidente, Banco Popular, Banco Comercial Av Villas, Corporacion Financiera Colombi (así la corta la ficha) |
| `EC` | Ecopetrol | Ecopetrol |
| `BBVA` | BBVA, matriz en España | Banco Bilbao Vizcaya Argentaria, Banco Bilbao Vizcaya Argentaria Sa Espana |
| `SAN` | Santander, matriz en España | Banco Santander De Negocios Colombia |
| `REP.MC` | Repsol | Repsol |
| `IBIT` | iShares Bitcoin Trust | Ishares Bitcoin Trust Etf |

No se incluyen los ETF y fondos internacionales (sus noticias comparan ETF, sin efecto en el portafolio) ni las acciones que solo cotizan en Colombia, como ISA, Sura, Argos, GEB y Nutresa (pocas noticias y antiguas). Revisado el 2026-12-27 con las fichas de noviembre de 2026.

## Invariantes

- MUST: los símbolos van sin codificar (`^IXIC`, no `%5EIXIC`), porque `yahoo-finance.ts` los codifica
- MUST: ningún símbolo ni inversión se repite en `issuers`
- `maxNewsToAnalyze` SHOULD ser un entero positivo
- Los símbolos deben existir en Yahoo Finance; no se valida en runtime

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST: símbolos sin codificar | `src/config/yahoo-finance-settings.test.ts` | `"should not have encoded symbols"` | COVERED |
| MUST: ningún símbolo ni inversión se repite en `issuers` | `src/config/yahoo-finance-settings.test.ts` | `"should not repeat a symbol in issuers"`, `"should not repeat a holding in issuers"` | COVERED |
| Límites documentados, con `maxNewsToAnalyze` entero positivo | `src/config/yahoo-finance-settings.test.ts` | `"should have the documented limits"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Símbolos por emisor, antigüedad máxima y límites; `^IXIC` sin codificar. Cibest pasa a la tabla de emisores |

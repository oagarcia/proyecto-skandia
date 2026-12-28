# Spec: yahoo-symbols

**Archivo:** `src/lib/yahoo-symbols.ts`
**Creada:** 2026-12-27
**Última revisión:** 2026-12-27
**Estado:** ACTIVE

## Propósito

Decide qué símbolos de Yahoo Finance consultar según las inversiones de la ficha. Yahoo Finance aporta resúmenes y cifras; Google News, solo titulares.

## Dependencias

- `@/config/yahoo-finance-settings` — `portfolios`, `issuers` y `settings`
- `./pdf-parser` — tipo `Exposure`

---

## API Pública

```typescript
interface YahooTarget {
    symbol: string;        // 'AVAL'
    issuer: string;        // 'Grupo Aval'; el símbolo si no está en `issuers`
    holdings: Exposure[];  // inversiones de la ficha relacionadas con el símbolo; puede estar vacío
}
```

### `selectYahooTargets(portfolioName: string, exposures: Exposure[]): YahooTarget[]`

**Postcondiciones:**
- MUST relacionar una inversión con un emisor si su nombre está en `issuers[].holdings`, sin distinguir mayúsculas ni tildes. El nombre debe coincidir completo
- MUST ignorar las inversiones de tipo `Liquidez` o `Derivados` y las de peso 0 o negativo
- MUST retornar, si el portafolio está en `portfolios`, exactamente esos símbolos en ese orden, sin aplicar el peso mínimo ni el máximo de símbolos
- MUST retornar, si no está, los emisores cuyas inversiones sumen al menos `settings.minIssuerWeight` (15), de mayor a menor suma, máximo `settings.maxSymbols` (2)
- MUST incluir en `holdings` las inversiones relacionadas, de mayor a menor peso
- MUST retornar `[]` si no hay ninguno

**Invariantes de seguridad:**
- `[SENTINEL]` Los símbolos salen solo de la configuración: ni la ficha ni un modelo pueden decidir qué página se abre (SSRF)

### `describeYahooTargets(targets: YahooTarget[]): string`

**Descripción:** Le dice al modelo con qué inversión se relacionan las noticias de cada símbolo, y si es acción o deuda.

**Postcondiciones:**
- MUST escribir una línea por símbolo con inversiones: `- AVAL (Grupo Aval): Banco De Bogota, Deuda Privada, 24.1% del portafolio; Banco Popular, Deuda Privada, 5% del portafolio`
- MUST omitir los símbolos sin inversiones y retornar `''` si no queda ninguno

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST relacionar por nombre completo, sin distinguir mayúsculas ni tildes | `src/lib/yahoo-symbols.test.ts` | `"should match the holding "%s" ignoring case and accents"`, `"should not match "%s", which is not a complete name"` | COVERED |
| MUST ignorar `Liquidez`, `Derivados` y pesos 0 o negativos | `src/lib/yahoo-symbols.test.ts` | `"should ignore holdings with %s"` | COVERED |
| MUST retornar los símbolos fijos en su orden, sin mínimo ni máximo | `src/lib/yahoo-symbols.test.ts` | `"should return the three symbols of the technology portfolio %s"`, `"should keep the configured order and include the related holdings without a minimum weight"` | COVERED |
| MUST retornar los emisores que sumen al menos 15, de mayor a menor, máximo 2 | `src/lib/yahoo-symbols.test.ts` | `"should select the issuer of a real portfolio"`, `"should add the holdings of each issuer and sort the issuers by their sum"`, `"should select an issuer that adds up to exactly 15 with %s"`, `"should not select an issuer below 15 with %s"`, `"should select at most 2 issuers, the ones with the largest sums"` | COVERED |
| MUST incluir en `holdings` las inversiones relacionadas, de mayor a menor peso | `src/lib/yahoo-symbols.test.ts` | `"should add the holdings of each issuer and sort the issuers by their sum"`, `"should keep the configured order and include the related holdings without a minimum weight"` | COVERED |
| MUST retornar `[]` si no hay ninguno | `src/lib/yahoo-symbols.test.ts` | `"should return an empty array when there is no issuer"` | COVERED |
| `[SENTINEL]` Los símbolos salen solo de la configuración | `src/lib/yahoo-symbols.test.ts` | `"should not match "%s", which is not a complete name"`, `"should not take symbols from the portfolio name "%s""` | COVERED |
| describe: MUST escribir una línea por símbolo con inversiones | `src/lib/yahoo-symbols.test.ts` | `"should write one line per symbol with its holdings"` | COVERED |
| describe: MUST omitir los símbolos sin inversiones y retornar `''` si no queda ninguno | `src/lib/yahoo-symbols.test.ts` | `"should omit the symbols without holdings"`, `"should return an empty string when no symbol has holdings"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-27 | Spec inicial creada |

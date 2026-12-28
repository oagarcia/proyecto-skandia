# SDD Coverage Index

Estado de cobertura de Specification-Driven Development en el proyecto Skandia Intelligence.

> **Convención:** Cada regla `MUST` en una spec debe tener al menos un test `COVERED`. Las reglas `SHOULD` son deseables pero no bloqueantes.

---

## Módulos de librería (`src/lib/`)

| Módulo | Spec | Estado spec | Tests | Cobertura MUST |
|--------|------|-------------|-------|----------------|
| `validation.ts` | [validation.spec.md](lib/validation.spec.md) | ACTIVE | `validation.test.ts` | 100% |
| `rate-limit.ts` | [rate-limit.spec.md](lib/rate-limit.spec.md) | ACTIVE | `rate-limit.test.ts` | 100% |
| `intelligence.ts` | [intelligence.spec.md](lib/intelligence.spec.md) | ACTIVE | `intelligence.test.ts` | 100% |
| `pdf-parser.ts` | [pdf-parser.spec.md](lib/pdf-parser.spec.md) | ACTIVE | `pdf-parser.test.ts` | 100% |
| `browser.ts` | [browser.spec.md](lib/browser.spec.md) | ACTIVE | `browser.test.ts` (solo `closeBrowser`) | parcial |
| `google-news.ts` | [google-news.spec.md](lib/google-news.spec.md) | ACTIVE | `google-news.test.ts` | 100% |
| `news-planner.ts` | [news-planner.spec.md](lib/news-planner.spec.md) | ACTIVE | `news-planner.test.ts` | 100% |
| `fact-sheet-returns.ts` | [fact-sheet-returns.spec.md](lib/fact-sheet-returns.spec.md) | ACTIVE | `fact-sheet-returns.test.ts` | 100% |
| `news-links.ts` | [news-links.spec.md](lib/news-links.spec.md) | ACTIVE | `news-links.test.ts` | 100% |
| `yahoo-symbols.ts` | [yahoo-symbols.spec.md](lib/yahoo-symbols.spec.md) | ACTIVE | `yahoo-symbols.test.ts` | 100% |
| `timeout.ts` | [timeout.spec.md](lib/timeout.spec.md) | ACTIVE | `timeout.test.ts` | 100% |
| `prompt-safety.ts` | [prompt-safety.spec.md](lib/prompt-safety.spec.md) | ACTIVE | `prompt-safety.test.ts` | 100% |
| `news-context.ts` | [news-context.spec.md](lib/news-context.spec.md) | ACTIVE | `news-context.test.ts` | 100% |
| `pdf-scraper.ts` | [pdf-scraper.spec.md](lib/pdf-scraper.spec.md) | ACTIVE | `pdf-scraper.test.ts` | 100% |
| `portfolio-pdf-link.ts` | [portfolio-pdf-link.spec.md](lib/portfolio-pdf-link.spec.md) | ACTIVE | `portfolio-pdf-link.test.ts` | 100% |
| `holdings.ts` | [holdings.spec.md](lib/holdings.spec.md) | ACTIVE | `holdings.test.ts` | 100% |
| `auth.ts` | [auth.spec.md](lib/auth.spec.md) | ACTIVE | `auth.test.ts` | 100% |
| `harvest-crypto.ts` | [harvest-crypto.spec.md](lib/harvest-crypto.spec.md) | ACTIVE | `harvest-crypto.test.ts` | 100% |
| `harvest-store.ts` | [harvest-store.spec.md](lib/harvest-store.spec.md) | ACTIVE | *(requiere Postgres)* | N/A |
| `harvest.ts` | [harvest.spec.md](lib/harvest.spec.md) | ACTIVE | `harvest.test.ts` | 100% |
| `harvest-guard.ts` | [harvest-route.spec.md](api/harvest-route.spec.md) | ACTIVE | `api/harvest/route.test.ts` | 100% |
| `harvest-alerts.ts` | [harvest-alerts.spec.md](lib/harvest-alerts.spec.md) | ACTIVE | `harvest-alerts.test.ts` | 100% |
| `notifications.ts` | [notifications.spec.md](lib/notifications.spec.md) | ACTIVE | `notifications.test.ts` | 100% |
| `contract-history.ts` | [contract-history.spec.md](lib/contract-history.spec.md) | ACTIVE | `contract-history.test.ts` | 100% |
| `history-export.ts` | [history-export.spec.md](lib/history-export.spec.md) | ACTIVE | `history-export.test.ts` | 100% |
| `history-storage.ts` | [history-storage.spec.md](lib/history-storage.spec.md) | ACTIVE | `history-storage.test.ts` | 100% |
| `skandia-funds.ts` | [skandia-funds.spec.md](lib/skandia-funds.spec.md) | ACTIVE | `skandia-funds.test.ts` | 100% |
| `yahoo-finance.ts` | [yahoo-finance.spec.md](lib/yahoo-finance.spec.md) | ACTIVE | `yahoo-finance.test.ts` | 100% |

## API Routes (`src/app/api/`)

| Ruta | Spec | Estado spec | Tests unitarios |
|------|------|-------------|-----------------|
| `api/analyze/route.ts` | [analyze-route.spec.md](api/analyze-route.spec.md) | ACTIVE | `route.test.ts` (parcial: noticias de Yahoo Finance) |
| `api/skandia/route.ts` | [skandia-route.spec.md](api/skandia-route.spec.md) | ACTIVE | `route.test.ts` |
| `api/skandia/series/route.ts` | [skandia-series-route.spec.md](api/skandia-series-route.spec.md) | ACTIVE | `route.test.ts` |
| `api/models/route.ts` | [models-route.spec.md](api/models-route.spec.md) | ACTIVE | *(requiere Next.js runtime)* |
| `api/harvest/route.ts` | [harvest-route.spec.md](api/harvest-route.spec.md) | ACTIVE | `route.test.ts` |
| `api/harvest/notifications/route.ts` | [harvest-notifications-route.spec.md](api/harvest-notifications-route.spec.md) | ACTIVE | `route.test.ts` |
| `api/harvest/history/route.ts` | [harvest-history-route.spec.md](api/harvest-history-route.spec.md) | ACTIVE | `route.test.ts` |
| `api/cron/harvest-alerts/route.ts` | [harvest-alerts-cron.spec.md](api/harvest-alerts-cron.spec.md) | ACTIVE | `route.test.ts` |
| `api/portfolio-pdf/route.ts` | [portfolio-pdf-route.spec.md](api/portfolio-pdf-route.spec.md) | ACTIVE | `route.test.ts` |

## Configuración (`src/config/`)

| Módulo | Spec | Estado spec | Tests |
|--------|------|-------------|-------|
| `ai-settings.ts` | [ai-settings.spec.md](config/ai-settings.spec.md) | ACTIVE | `ai-settings.test.ts` |
| `harvest-settings.ts` | [harvest-settings.spec.md](config/harvest-settings.spec.md) | ACTIVE | `harvest.test.ts` |
| `yahoo-finance-settings.ts` | [yahoo-finance-settings.spec.md](config/yahoo-finance-settings.spec.md) | ACTIVE | `yahoo-finance-settings.test.ts` |

---

## Workflow para nuevas features

```
1. SPEC   → Crear src/specs/lib/nueva-feature.spec.md
2. TYPES  → Definir interfaces TypeScript en el módulo
3. TESTS  → Escribir tests que fallan (red) — referenciar spec con @spec
4. IMPL   → Implementar hasta pasar los tests (green)
5. REFINE → Actualizar spec si el diseño evolucionó
6. PR     → Incluir spec + tests + impl juntos con checklist SDD
```

## Leyenda de estados

- **DRAFT** — en construcción, puede cambiar sin aviso
- **ACTIVE** — contrato estable, cambios requieren actualizar tests
- **DEPRECATED** — módulo en proceso de eliminación, no usar en nuevas features

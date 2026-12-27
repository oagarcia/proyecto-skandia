# AGENTS.md

Instrucciones de proyecto para agentes de código (Claude Code, Antigravity, Jules, etc.) al trabajar en **Skandia Intelligence App**.

Este archivo es la fuente única de verdad, compartida entre herramientas:
- **Claude Code** lo carga vía el import `@AGENTS.md` en `CLAUDE.md`.
- **Antigravity** lo lee automáticamente al abrir el proyecto (soporte nativo de `AGENTS.md`).
- Cualquier otra herramienta compatible con el estándar `AGENTS.md` lo lee igual.

Si agregas una regla nueva, agrégala aquí — no dupliques contenido en `CLAUDE.md`.

## Qué es este proyecto

App Next.js 16 / React 19 / TypeScript de inteligencia financiera para portafolios Skandia Colombia: scraping (Puppeteer + `pdf-parse`), análisis con Google Gemini, visualización con Recharts. Ver `README.md` para arquitectura completa.

## Metodología: Specification-Driven Development (SDD)

Este proyecto sigue SDD. **Toda la lógica de negocio no trivial en `src/lib/`, `src/app/api/` y `src/config/` debe tener una spec en `src/specs/` que la respalde**, con la misma ruta relativa (ej: `src/lib/pdf-parser.ts` → `src/specs/lib/pdf-parser.spec.md`).

El formato de spec está en `src/specs/_template.spec.md` y el estado de cobertura global en `src/specs/_index.md`. Léelos antes de tocar cualquier módulo con spec existente.

### Regla obligatoria al modificar un módulo existente que tiene spec

Cuando cambies el comportamiento de una función documentada en una spec (no solo un refactor interno sin cambio observable):

1. **Lee la spec correspondiente primero** (`src/specs/.../<módulo>.spec.md`) antes de escribir código.
2. Si el cambio altera precondiciones, postcondiciones (`MUST`/`SHOULD`/`MAY`), casos de error o invariantes de seguridad → **actualiza la spec en el mismo cambio**, no después:
   - Actualiza `**Última revisión:**` a la fecha de hoy.
   - Agrega una fila en `## Historial de cambios`.
   - Si el estado del módulo cambia (DRAFT/ACTIVE/DEPRECATED), actualízalo.
3. **Cada regla `MUST` debe tener al menos un test `COVERED`** en la tabla "Test Coverage" de la spec. Si agregas o cambias un `MUST`, agrega o actualiza el test correspondiente en `<módulo>.test.ts` (o en `tests/` si es un test de integración) y referencia su nombre exacto en la tabla.
4. Actualiza `src/specs/_index.md` si cambia el estado de cobertura (`100%` / `parcial` / `N/A`) o el estado de la spec.
5. Antes de dar el cambio por terminado, corre:
   - `npm test` (o `pnpm test`) — debe pasar sin errores.
   - `npm run build` — debe compilar sin errores de TypeScript.

### Regla para funcionalidad nueva (spec-first)

Para un módulo o función completamente nueva, sigue el workflow documentado en `src/specs/_index.md`:

```
1. SPEC   → Crear src/specs/.../nueva-feature.spec.md (basado en _template.spec.md)
2. TYPES  → Definir interfaces TypeScript
3. TESTS  → Escribir tests que fallan (red)
4. IMPL   → Implementar hasta pasar los tests (green)
5. REFINE → Actualizar la spec si el diseño evolucionó durante la implementación
6. INDEX  → Agregar la fila correspondiente en src/specs/_index.md
```

No escribas la implementación antes que la spec y los tests para funcionalidad nueva.

### Tests independientes

Quien implementa no debe ser quien decide si la implementación cumple la spec.

- Al agregar o cambiar una regla `MUST`, los tests los escribe el subagente `tester` (`.claude/agents/tester.md`) **antes** de la implementación. Pásale la ruta de la spec, las firmas públicas y las reglas a cubrir; no le pases el código ni cómo piensas implementarlo.
- No aplica a textos, estilos ni refactors sin cambio observable.
- Una spec equivocada produce tests equivocados. `tests/spec-exports.test.ts` falla si una spec documenta una función que el código no exporta; al corregir un desfase conocido, quítalo de `KNOWN_MISMATCHES`.
- Quien implementa no modifica esos tests. Si uno parece incorrecto, devuélvelo al `tester` con la razón; se decide según la spec, y si la spec es ambigua decide el usuario.
- Después de usar el `tester`, revisa con `git status` que solo haya tocado tests y specs.
- Si tu herramienta no soporta subagentes de Claude Code (Jules, Antigravity), escribe los tests desde la spec antes del código e indícalo en el PR.

El CI (`.github/workflows/ci.yml`) corre tests, build, typecheck y lint en cada PR. Antes de un merge importante, corre además `/code-review` en Claude Code.

### Invariantes de seguridad (`[SENTINEL]`)

Cuando un cambio introduce o modifica un control de seguridad (validación de input, límites de longitud, timeouts, manejo de cookies/headers, sanitización de URLs, etc.):

- Documenta el invariante en la spec bajo `**Invariantes de seguridad:**` con el prefijo `[SENTINEL]`, explicando qué ataque previene.
- Agrega o actualiza el comentario `// 🛡️ SENTINEL: <explicación>` en el código, justo en la línea donde se aplica el control.

**Nota:** los commits de `google-labs-jules[bot]` con título `🛡️ Sentinel: [SEVERIDAD] ...` vienen de un agente externo (Jules) que escanea vulnerabilidades automáticamente — no repliques ese formato de commit/PR salvo que se te pida explícitamente reproducirlo; para cambios normales de seguridad basta con el invariante `[SENTINEL]` en la spec y el comentario en el código.

## Pull Requests

Usa el checklist de `.github/pull_request_template.md` con honestidad: solo marca un ítem si de verdad se cumplió (spec actualizada, tests `COVERED`, `npm test` y `npm run build` pasando). Lista en el PR las specs y tests tocados.

## Comandos

- `pnpm dev` — desarrollo local
- `npm test` / `pnpm test` — correr suite Vitest
- `npm run test:coverage` — cobertura
- `npm run build` — build de producción / chequeo de tipos
- `npm run lint` — ESLint

## Qué NO hacer

- No modifiques `skandia-funds.ts`, `pdf-scraper.ts` o cualquier lógica que llame a la API de Skandia sin revisar antes las specs `skandia-funds.spec.md` y `pdf-scraper.spec.md` — tienen invariantes `[SENTINEL]` sobre SSRF, DoS y disclosure de datos.
- No agregues `ignoreHTTPSErrors: true` ni desactives verificación TLS en Puppeteer (ver `.jules/sentinel.md`, aprendizaje del 2025-04-16).
- No inyectes contenido externo (noticias scrapeadas, texto de terceros) directamente en prompts de Gemini sin aislarlo en tags como `<noticias_externas>` (prompt injection indirecto, ver `.jules/sentinel.md`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

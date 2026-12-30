# Skandia Intelligence App

Aplicación web de inteligencia financiera y monitoreo en tiempo real para los portafolios de inversión de **Skandia Colombia**. Combina extracción automatizada de datos (web scraping & PDF parsing), visualizaciones interactivas de series históricas y análisis cuantitativo/cualitativo potenciado por modelos **Google Gemini AI**.

---

## 🚀 Características Principales

- **Monitoreo & Scraping en Tiempo Real**:
  - Extracción automatizada de rentabilidades (último día, 30, 180 y 365 días) directamente de la API de rentabilidades de Skandia Colombia.
  - Descarga de Fichas Técnicas oficiales (PDF) por portafolio y extracción automática de las principales composiciones/activos (*holdings*).
  - Contextualización de noticias de mercado en tiempo real a través de **Yahoo Finance** y fallback dinámico a **Google News**.

- **Análisis Financiero con IA Generativa (Google Gemini)**:
  - Generación paralela con la menor latencia posible (`Promise.any`) integrando modelos Gemini (ej. `gemini-2.5-flash`, `gemini-2.0-flash`, `gemini-2.5-pro`).
  - Adjunta de forma nativa la ficha técnica oficial en PDF al prompt para análisis profundo.
  - Generación de resúmenes ejecutivos, interpretación de riesgo/retorno, estrategia del gestor, análisis de sentimiento de noticias y veredicto de inversión (Comprar / Mantener / Vender).

- **Visualización de Series Históricas & Gráficos**:
  - Gráficos interactivos de evolución con **Recharts** indexados a base 1000.
  - Selección de rangos predefinidos (1 Día, 1 Mes, 180 Días, 1 Año) y consulta personalizada por fechas.

- **Ranking & Exploración Avanzada**:
  - Clasificación multicriterio (Puntaje Combinado ponderado, último año, 6M, 1M, 1D).
  - Filtros dinámicos por categorías (*Portafolios Abiertos, Portafolios a la Medida, Portafolios Especiales*) y perfil de riesgo (*Conservador, Moderado, Agresivo*).

- **Menú Principal**:
  - **Ranking de desempeño** (`/`): página de inicio, pública. Incluye el explorador de portafolios.
  - **Asegurar ganancias** (`/asegurar-ganancias`) e **Historial de contratos** (`/historial-contratos`): piden iniciar sesión con Google.

- **Seguridad & Arquitectura Defense-in-Depth**:
  - **Mitigación de Prompt Injection Indirecto**: Aislamiento estricto de noticias externas en etiquetas `<noticias_externas>`, sanitización de contenido dinámico y directivas explícitas de lectura en el prompt del sistema.
  - **Rate Limiting con Cache LRU**: Control de tasa de peticiones por cliente IP con prevención contra IP spoofing mediante lectura segura del encabezado `x-forwarded-for`.
  - **Validación Estricta de Entradas**: Listas blancas de caracteres regex, límites máximos de longitud en entradas de texto y parámetros.
  - **Manejo Seguro de Llaves de API**: Envío de API Key a servicios de Google mediante cabeceras HTTP (`x-goog-api-key`), evitando filtración en URLs.
  - **Cabeceras de Seguridad HTTP**: Configuración global de CSP, HSTS, X-Frame-Options, anti-clickjacking y prevención de MIME-sniffing en rutas de API.

---

## 🛠️ Stack Tecnológico

- **Framework Principal**: [Next.js 16](https://nextjs.org/) (App Router, Turbopack) & [React 19](https://react.dev/)
- **Lenguaje**: [TypeScript 5](https://www.typescriptlang.org/)
- **Modelos IA**: [Google Generative AI SDK](https://www.npmjs.com/package/@google/generative-ai) (Gemini 2.5 / 2.0)
- **Scraping & Automatización**: [Puppeteer](https://pptr.dev/), `@sparticuz/chromium`, `pdf-parse`, `p-limit`
- **UI & Estilos**: [Tailwind CSS v4](https://tailwindcss.com/), [Framer Motion](https://www.framer.com/motion/), [Lucide React](https://lucide.dev/)
- **Gráficos**: [Recharts](https://recharts.org/)
- **Markdown Rendering**: `react-markdown`
- **Pruebas & Calidad**: [Vitest](https://vitest.dev/), [ESLint 9](https://eslint.org/)
- **Gestor de Paquetes**: `pnpm`

---

## 📐 Arquitectura del Proyecto

```text
src/
├── app/
│   ├── (cuenta)/          # Secciones con inicio de sesión: asegurar-ganancias e historial-contratos
│   ├── api/
│   │   ├── analyze/       # Endpoint de análisis financiero con Gemini, PDFs y noticias
│   │   ├── models/        # Validación y lista de modelos Gemini disponibles
│   │   └── skandia/       # Rentabilidades y series históricas
│   ├── globals.css        # Estilos globales Tailwind CSS v4
│   ├── layout.tsx         # Layout principal: header con el menú y datos de fondos compartidos
│   └── page.tsx           # Página de inicio pública (Ranking, Explorador, Modales)
├── config/
│   ├── ai-settings.ts     # Configuración y lista blanca de modelos de IA
│   ├── navigation.ts      # Rutas y nombres del menú principal
│   └── yahoo-finance-settings.ts # Símbolos por portafolio y por emisor
└── lib/
    ├── browser.ts         # Instancia compartida Puppeteer / Chromium
    ├── fact-sheet-returns.ts # Rentabilidades de la ficha: variación real y comparación con el benchmark
    ├── google-news.ts     # Noticias recientes vía RSS de Google News
    ├── news-context.ts    # Selección y formato de noticias por tema para el prompt
    ├── news-links.ts      # Enlaces de noticias como identificadores en el prompt
    ├── news-planner.ts    # Búsquedas de noticias según la exposición del portafolio
    ├── pdf-parser.ts      # Inversiones de la ficha PDF: nombre, tipo, sector y peso
    ├── pdf-scraper.ts     # Obtención automatizada de fichas técnicas PDF
    ├── prompt-safety.ts   # Aislamiento de contenido externo en los prompts
    ├── rate-limit.ts      # Control de tasa de peticiones e IP LRU eviction
    ├── skandia-funds.ts   # Cliente de la API de rentabilidades de Skandia (catálogo y series)
    ├── timeout.ts         # Límite de tiempo para operaciones externas
    ├── validation.ts      # Validadores estrictos para llaves, fechas e insumos
    ├── yahoo-finance.ts   # Extractor concurrente limitado (p-limit) para Yahoo Finance
    └── yahoo-symbols.ts    # Símbolos de Yahoo Finance según las inversiones de la ficha
```

---

## 🚦 Instrucciones de Instalación y Uso

### Requisitos Previos

- [Node.js](https://nodejs.org/) v20+
- [pnpm](https://pnpm.io/) (recomendado)

### 1. Instalación de Dependencias

```bash
pnpm install
```

*Nota: En desarrollo se usa el Google Chrome instalado en tu equipo. Si no está en la ruta por defecto de macOS, indícala en `PUPPETEER_EXECUTABLE_PATH`.*

### 2. Ejecutar en Modo Desarrollo

```bash
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000) en tu navegador.

### 3. Configuración de API Key para Análisis IA

Para utilizar las funciones de **Análisis AI**, ingresa tu **Google Gemini API Key** directamente en la interfaz cuando se requiera en el modal de análisis. La clave se almacena de forma segura en `localStorage` de tu navegador.

### 4. Panel "Asegurar ganancias" (opcional)

Avisa cuándo conviene pasar ganancias de renta variable a FPV Strategist Liquidez Col. Guarda tu cartera cifrada en Postgres y solo deja entrar a un correo de Google.

1. **Base de datos:** en tu proyecto de Vercel, entra a *Storage*, crea una base **Neon** y conéctala. Eso agrega `DATABASE_URL`. Las tablas se crean solas.
2. **Google:** en [Google Cloud Console](https://console.cloud.google.com/apis/credentials) configura la pantalla de consentimiento y crea un *ID de cliente de OAuth* de tipo *Aplicación web*, con estas URI de redireccionamiento:
   - `https://TU-DOMINIO/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (con `pnpm dev-https`, usa `https://`)
3. **Variables:** agrega en Vercel las de [`.env.example`](.env.example), excepto `NEXTAUTH_URL`, y vuelve a desplegar. En local, cópialas a `.env.local`.

4. **Avisos (opcional):** la app revisa tus fondos cada mañana, excepto los lunes ([`vercel.json`](vercel.json)), y avisa las alertas nuevas, sin montos. Necesita `CRON_SECRET`.
   - **Notificaciones:** crea las claves con `npx web-push generate-vapid-keys` y actívalas en cada dispositivo desde el panel. En iPhone, primero agrega la app a la pantalla de inicio desde Safari.
   - **Correo:** crea una cuenta en [Resend](https://resend.com) con el mismo correo de `HARVEST_ALLOWED_EMAIL` y guarda la clave en `RESEND_API_KEY`.

5. **Historial de contratos:** esa misma revisión guarda las unidades, el valor y el total de cada contrato. Los traslados aparecen el día en que los registras en la app, con los saldos de antes y después. Usa «Descargar historial» de vez en cuando: es la única copia que se puede leer sin la clave de cifrado.

El login no funciona en los despliegues *preview*, porque su dirección no está registrada en Google. Guarda una copia de `HARVEST_ENCRYPTION_KEY` en un gestor de contraseñas: sin ella, los datos guardados no se pueden leer y el historial se pierde. Si la cambias por error, vuelve a poner la anterior; no borres los datos.

---

## 🧪 Pruebas y Linting

El proyecto cuenta con una suite de pruebas unitarias automatizadas con **Vitest**:

```bash
# Ejecutar todas las pruebas unitarias
pnpm test

# Ejecutar pruebas en modo de observación (watch)
pnpm test:watch

# Ejecutar análisis de código (linter)
pnpm run lint
```

---

## 📦 Construcción para Producción

Para validar el proyecto y generar el build optimizado de Next.js:

```bash
pnpm build
pnpm start
```

---

## 🛡️ Notas de Mantenimiento y Seguridad

- **API de Skandia**: Los datos vienen de la API que usa `https://www.skandia.co/rentabilidades`, que no está documentada y puede cambiar. Todas las llamadas pasan por `src/lib/skandia-funds.ts`. Si deja de responder, busca el host nuevo en el iframe de esa página y cambia `SKANDIA_ORIGIN`.
- **Límites de Concurrencia & Tiempos de Espera**: Para evitar saturación de memoria o bloqueos IP por scrapers, las llamadas de scraping utilizan un límite de concurrencia controlled (`p-limit`) e incluyen un `AbortSignal.timeout` o tiempo de espera explícito (`timeout: 30000`).

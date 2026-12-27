// @spec src/specs/api/analyze-route.spec.md
// Cubre solo la "Lógica de noticias (Yahoo Finance)". Todas las dependencias externas están simuladas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock('@google/generative-ai', () => ({
    GoogleGenerativeAI: class {
        getGenerativeModel() {
            return { generateContent };
        }
    },
}));
vi.mock('@/lib/browser', () => ({ getBrowser: vi.fn() }));
vi.mock('@/lib/pdf-scraper', () => ({ getPortfolioPdf: vi.fn() }));
vi.mock('@/lib/pdf-parser', () => ({ extractHoldingsFromPdf: vi.fn() }));
vi.mock('@/lib/news-scraper', () => ({ searchGoogleNews: vi.fn() }));
vi.mock('@/lib/yahoo-finance', () => ({
    fetchYahooFinanceDataForSymbols: vi.fn(),
    fetchYahooFinanceData: vi.fn(),
}));

import { POST } from './route';
import { getBrowser } from '@/lib/browser';
import { getPortfolioPdf } from '@/lib/pdf-scraper';
import { extractHoldingsFromPdf } from '@/lib/pdf-parser';
import { searchGoogleNews } from '@/lib/news-scraper';
import { fetchYahooFinanceDataForSymbols } from '@/lib/yahoo-finance';

const GOOGLE_NEWS = '- **Titular de Google News** (Fuente, hoy): resumen';

async function analyzeAndGetPrompt(): Promise<string> {
    const response = await POST(new Request('http://localhost/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            portfolio: {
                name: 'FPV Acciones Grupo Cibest',
                type: 'FPV',
                risk: 'Alto',
                value: '1000',
                returns: { daily: '0.1%', monthly: '1%', sixMonths: '5%', yearly: '10%' },
            },
            apiKey: 'test-api-key-1234567890',
            model: 'gemini-2.5-flash-lite',
        }),
    }));
    expect(response.status).toBe(200);
    expect(generateContent).toHaveBeenCalled();
    return JSON.stringify(generateContent.mock.calls[0]);
}

beforeEach(() => {
    vi.resetAllMocks();
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
    generateContent.mockResolvedValue({ response: { text: () => '# Análisis' } });
    vi.mocked(getBrowser).mockResolvedValue({ close: vi.fn().mockResolvedValue(undefined) } as never);
    vi.mocked(getPortfolioPdf).mockResolvedValue({ pdfBase64: null, pdfUrl: null });
    vi.mocked(extractHoldingsFromPdf).mockResolvedValue([]);
    vi.mocked(searchGoogleNews).mockResolvedValue(GOOGLE_NEWS);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('POST /api/analyze - Yahoo Finance news', () => {
    it.each([
        ['regular content', 'CIB precio 45.10 Titular de Yahoo'],
        // El fallo se indica solo con string vacío, no con el texto del contenido
        ['content starting with "Error"', 'Error contable en CIB: Titular de Yahoo'],
    ])('should use Yahoo Finance as the news source when it returns %s', async (_case, content) => {
        vi.mocked(fetchYahooFinanceDataForSymbols).mockResolvedValue(content);
        const prompt = await analyzeAndGetPrompt();
        expect(vi.mocked(fetchYahooFinanceDataForSymbols).mock.calls[0][0]).toEqual(['CIB']);
        expect(prompt).toContain(content);
        expect(prompt).not.toContain('Titular de Google News');
    });

    it.each([
        ['without holdings', null, []],
        ['with PDF holdings', Buffer.from('%PDF-1.4').toString('base64'), ['Ecopetrol']],
    ])('should fall back to Google News when Yahoo Finance returns an empty string (%s)', async (_case, pdfBase64, holdings) => {
        vi.mocked(getPortfolioPdf).mockResolvedValue({ pdfBase64, pdfUrl: null });
        vi.mocked(extractHoldingsFromPdf).mockResolvedValue(holdings);
        vi.mocked(fetchYahooFinanceDataForSymbols).mockResolvedValue('');
        const prompt = await analyzeAndGetPrompt();
        expect(fetchYahooFinanceDataForSymbols).toHaveBeenCalled();
        expect(searchGoogleNews).toHaveBeenCalled();
        expect(prompt).toContain('Titular de Google News');
    });
});

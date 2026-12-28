import { Browser } from 'puppeteer-core';
import { getBrowser } from './browser';
import { yahooFinanceResearchConfig } from '@/config/yahoo-finance-settings';
import pLimit from 'p-limit';

/**
 * Global concurrency limit for scraping operations.
 *
 * RATIONALE:
 * 1. Memory Management: Each Puppeteer page consumes significant memory (approx 100-300MB).
 *    Unbounded concurrency can lead to Out-Of-Memory (OOM) errors in resource-constrained environments.
 * 2. Stability: Yahoo Finance may implement rate-limiting or IP blocking if too many
 *    simultaneous requests are detected. Limiting concurrency makes the scraper more resilient.
 * 3. Efficiency: Spawning too many pages simultaneously causes CPU and network contention,
 *    often resulting in slower overall performance than a controlled parallel approach.
 */
const CONCURRENCY_LIMIT = 3;
const symbolLimit = pLimit(CONCURRENCY_LIMIT);

// /news/..., /m/... or /<section>[/<subsection>...]/articles/<article>
const ARTICLE_PATH = /^\/(?:(?:news|m)\/|(?:[a-z0-9-]+\/){1,3}articles\/[^/]+\/?$)/;

// Fetches data for multiple symbols using a single browser instance.
// Failed symbols are omitted; returns '' when there is nothing to report.
export async function fetchYahooFinanceDataForSymbols(symbols: string[], browserInstance?: Browser): Promise<string> {
    if (symbols.length === 0) return '';

    let browser = browserInstance;
    let ownBrowser = false;

    try {
        if (!browser) {
            console.log(`[Yahoo Finance] Launching shared browser for ${symbols.length} symbols...`);
            browser = await getBrowser();
            ownBrowser = true;
        } else {
            console.log(`[Yahoo Finance] Using shared browser instance for ${symbols.length} symbols...`);
        }

        // Execute symbol scraping in parallel with concurrency limit
        const promises = symbols.map(symbol => symbolLimit(() => fetchYahooDataWithBrowser(browser!, symbol)));
        const results = await Promise.all(promises);

        return results.filter(result => result !== null).join('\n');
    } catch (error: unknown) {
        console.error('[Yahoo Finance] Error in shared browser session:', error);
        // 🛡️ SENTINEL: Error details stay in the server log. The result ends up in the Gemini prompt.
        return '';
    } finally {
        if (ownBrowser && browser) await browser.close();
    }
}

// Wrapper for single symbol to maintain backward compatibility (if needed)
export async function fetchYahooFinanceData(symbol: string, browserInstance?: Browser): Promise<string> {
    return fetchYahooFinanceDataForSymbols([symbol], browserInstance);
}


// Returns null when the symbol fails, so the caller can omit it.
async function fetchYahooDataWithBrowser(browser: Browser, symbol: string): Promise<string | null> {
    // SENTINEL: Use the URL interface to safely construct paths, avoiding potential
    // manipulation that could break the URL structure or lead to SSRF if abused.
    const urlObj = new URL(`https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/`);
    const mainUrl = urlObj.toString();
    console.log(`[Yahoo Finance] Processing ${symbol}...`);

    let page;
    try {
        page = await browser.newPage();

        // Optimizar carga bloqueando recursos innecesarios
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            if (['image', 'stylesheet', 'font', 'media'].includes(req.resourceType())) {
                req.abort();
            } else {
                req.continue();
            }
        });

        await page.setViewport({ width: 1280, height: 800 });

        // Timeout generoso para evitar fallos por red lenta
        await page.goto(mainUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        console.log(`[Yahoo Finance] Navigated to ${mainUrl}`);

        // Esperar selectores clave
        try {
            await page.waitForSelector('[data-testid="qsp-price"]', { timeout: 15000 });
        } catch {
            console.log(`[Yahoo Finance] Price element wait timeout for ${symbol}, trying to proceed...`);
        }

        // Use string evaluation to avoid transpilation issues (e.g. __name undefined)
        // Interpolate symbol directly into the string IIFE
        const data = await page.evaluate(`((symbol) => {
            let log = "\\n--- INFORMACIÓN YAHOO FINANCE: " + symbol + " ---\\n";

            // The value is in a <span> next to a <style>, so the element's own textContent includes CSS
            const getValue = (testId) => {
                const el = document.querySelector('[data-testid="' + testId + '"] number-flow-svelte > span');
                return (el && el.textContent && el.textContent.trim()) || "N/A";
            };

            const price = getValue('qsp-price');
            const change = getValue('qsp-price-change');
            // Yahoo already wraps the percent in parentheses
            const pct = getValue('qsp-price-change-percent').replace(/[()]/g, '');

            log += "PRECIO ACTUAL: " + price + "\\n";
            log += "CAMBIO: " + change + " (" + pct + ")\\n\\n";

            return { log };
        })(${JSON.stringify(symbol)})`) as { log: string };

        let extractedText = data.log;
        extractedText += `[Fuente Yahoo Finance](${mainUrl})\n`;
        extractedText += "NOTICIAS RECIENTES (Con detalle):\n";

        // Extracción de noticias
        const maxNews = yahooFinanceResearchConfig.settings?.maxNewsToAnalyze || 5;
        const newsLinks = await page.evaluate(`((maxNews) => {
            const results = [];
            const storyItems = document.querySelectorAll('[data-testid="storyitem"]');

            for (let i = 0; i < storyItems.length; i++) {
                const item = storyItems[i];
                const titleEl = item.querySelector('h3');
                const linkEl = item.querySelector('a');

                if (titleEl && linkEl && linkEl.href) {
                    const title = titleEl.textContent ? titleEl.textContent.trim() : "";
                    const url = linkEl.href;

                    // Filtros básicos de calidad
                    if (title.length > 10 && !title.includes("Ad") && !url.includes("google")) {
                        results.push({ title, url });
                    }
                }
                if (results.length >= maxNews) break;
            }

            // Fallback
            if (results.length === 0) {
                const newsSection = document.querySelector('[data-testid="recent-news"]');
                if (newsSection) {
                    const links = newsSection.querySelectorAll('h3 a, a h3');
                    for (let i = 0; i < links.length; i++) {
                        const el = links[i];
                        const aTag = (el.tagName === 'A' ? el : el.closest('a'));
                        if (aTag && aTag.href && aTag.textContent) {
                            results.push({
                                title: aTag.textContent.trim(),
                                url: aTag.href
                            });
                        }
                        if (results.length >= maxNews) break;
                    }
                }
            }
            return results;
        })(${JSON.stringify(maxNews)})`) as { title: string; url: string }[];

        console.log(`[Yahoo Finance] Found ${newsLinks.length} news items for ${symbol}.`);

        // Close page before processing articles to save resources
        await page.close();

        // Parallelize article scraping with concurrency limit
        const articleLimit = pLimit(CONCURRENCY_LIMIT);
        const articlePromises = newsLinks
            .filter((item: { url: string; title: string }) => {
                try {
                    const parsedUrl = new URL(item.url);
                    // 🛡️ SENTINEL: Prevent SSRF. Only scrape trusted Yahoo Finance articles, not attacker-controlled domains
                    return parsedUrl.hostname === 'finance.yahoo.com' && ARTICLE_PATH.test(parsedUrl.pathname);
                } catch {
                    return false;
                }
            })
            .map((item: { url: string; title: string }) => articleLimit(async () => {
                 console.log(`[Yahoo Finance] Scraping article: ${item.title}`);
                 let content = `\n### ${item.title}\n`;
                 try {
                     content += await scrapeArticleContent(browser, item.url);
                 } catch (e) {
                     console.error('[Yahoo Finance] Error scraping article detail', e);
                     content += `(No se pudo cargar el detalle)\n [Fuente](${item.url})\n`;
                 }
                 return content;
            }));

        const articleResults = await Promise.all(articlePromises);
        extractedText += articleResults.join('');

        if (newsLinks.length === 0) {
            extractedText += "No se encontraron noticias recientes automáticamente.\n";
        }

        return extractedText;

    } catch (error: unknown) {
        if (page && !page.isClosed()) await page.close().catch(() => {});
        console.error(`[Yahoo Finance] Error scraping ${symbol}:`, error);
        // 🛡️ SENTINEL: Error details stay in the server log. The result ends up in the Gemini prompt.
        return null;
    }
}

// 🛡️ SENTINEL: The page is external. Only a parsed date reaches the prompt, never its raw text (prompt injection).
function formatDate(datetime: unknown): string {
    const date = new Date(typeof datetime === 'string' ? datetime : NaN);
    return Number.isNaN(date.getTime()) ? 'no disponible' : date.toISOString().slice(0, 10);
}

async function scrapeArticleContent(browser: Browser, url: string): Promise<string> {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', (req) => {
        if (['image', 'stylesheet', 'font', 'media'].includes(req.resourceType())) {
            req.abort();
        } else {
            req.continue();
        }
    });

    try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        // console.log('go to article url -----------> ', url);

        const datetime = await page.evaluate(`(() => {
            const el = document.querySelector('article time[datetime]');
            return el ? el.getAttribute('datetime') : null;
        })()`);
        const dateLine = `Fecha: ${formatDate(datetime)}\n`;

        const summary = await page.evaluate(`(() => {
            const body = document.querySelector('.caas-body');
            if (body) {
                const paragraphs = body.querySelectorAll('p');
                const result = [];
                for (let i = 0; i < paragraphs.length; i++) {
                    const p = paragraphs[i];
                    const text = p.textContent ? p.textContent.trim() : "";
                    if (text.length > 50) {
                        result.push(text);
                        if (result.length >= 5) break;
                    }
                }
                return result.join('\\\\n\\\\n');
            }
            const paragraphs = document.querySelectorAll('article p, .body p');
            const result = [];
            for (let i = 0; i < Math.min(paragraphs.length, 4); i++) {
                const p = paragraphs[i];
                const text = p.textContent ? p.textContent.trim() : "";
                result.push(text);
            }
            return result.join('\\\\n\\\\n');
        })()`);

        await page.close();
        if (summary && (summary as string).length > 0) {
            return `${dateLine}Resumen:\n> ${(summary as string).replace(/\n/g, '\n> ')}\n\n[Fuente Noticia](${url})\n`;
        }
        return `${dateLine}(Sin contenido extraíble)\n\n[Fuente Noticia](${url})\n`;

    } catch {
        if (page && !page.isClosed()) await page.close().catch(() => {});
        return "(Error cargando artículo)\n";
    }
}

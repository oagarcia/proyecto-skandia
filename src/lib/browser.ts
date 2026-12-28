import puppeteer, { Browser } from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import { withTimeout } from './timeout';

const CLOSE_TIMEOUT_MS = 5_000;

/**
 * Returns a configured Puppeteer browser instance that works both in
 * local development (Mac) and serverless environments (Vercel).
 */
export async function getBrowser(): Promise<Browser> {
    console.log('[Browser] Launching browser...');
    
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let options: any = {};
    const isDev = process.env.NODE_ENV === 'development' || process.platform === 'darwin';
    
    if (isDev) {
        // Local Mac environment
        options = {
            args: [
                '--no-sandbox', 
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-gpu'
            ],
            // Use local Chrome path by default, or specific environment variable
            executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            headless: true,
        };
    } else {
        // Production environments (Vercel, Render.com)
        options = {
            args: chromium.args,
            executablePath: await chromium.executablePath(
                'https://github.com/Sparticuz/chromium/releases/download/v143.0.4/chromium-v143.0.4-pack.x64.tar'
            ),
            headless: true,
            // 🛡️ SENTINEL: Removed ignoreHTTPSErrors: true to enforce strict TLS certificate validation
            // and prevent Man-in-the-Middle (MitM) attacks in production.
        };
    }

    return await puppeteer.launch(options);
}

/** Closes the browser, or kills its process when it hangs. Never throws. */
export async function closeBrowser(browser: Browser): Promise<void> {
    try {
        await withTimeout(browser.close(), CLOSE_TIMEOUT_MS);
    } catch (error) {
        console.error('[Browser] Could not close the browser, killing its process:', error);
        try {
            browser.process()?.kill('SIGKILL');
        } catch (killError) {
            console.error('[Browser] Could not kill the browser process:', killError);
        }
    }
}

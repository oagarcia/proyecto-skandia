import { NextResponse } from 'next/server';
import { getBrowser } from '@/lib/browser';
import { isValidDate } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

// Forma de `window.data` en el portal. Es externa y no está documentada: todo puede faltar.
interface PortalPortfolio {
    Id?: string;
    LongName?: string;
    Clasification?: string;
    FundValueForExcel?: string;
    LastClose?: string | number;
    ProfileRisk?: string | number;
    UnitValueDay1?: string | number;
    UnitValueDay30?: string | number;
    UnitValueDay180?: string | number;
    UnitValueDay365?: string | number;
}

interface PortalProduct {
    ProductName?: string;
    Portfolios?: PortalPortfolio[];
}

type PortalWindow = Window & { data?: Record<string, { Products?: PortalProduct[] } | undefined> };

export async function GET(request: Request) {
    // Rate Limiting
    const ip = getClientIp(request);
    // Allow slightly more generous limit for the main data fetch, but still protect it
    if (!checkRateLimit(ip, 20, 60 * 1000)) {
        return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    const { searchParams } = new URL(request.url);
    const now = new Date();
    // Default to a reasonable range if needed, but the portal seems to load data by default or we just need to trigger calculation.
    // The debug script showed data loaded even without explicit date setting if we just wait, but let's be safe.
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

    let from = searchParams.get('from');
    let to = searchParams.get('to');

    if (from && !isValidDate(from)) {
        return NextResponse.json({ success: false, error: 'Invalid "from" date format. Use YYYY-MM-DD.' }, { status: 400 });
    }
    if (to && !isValidDate(to)) {
        return NextResponse.json({ success: false, error: 'Invalid "to" date format. Use YYYY-MM-DD.' }, { status: 400 });
    }

    if (from && to && from > to) {
        return NextResponse.json({ success: false, error: '"from" date cannot be after "to" date.' }, { status: 400 });
    }

    from = from || firstDay;
    to = to || lastDay;

    let browser;

    try {
        console.log('Launching browser...');
        
        browser = await getBrowser();
        console.log('Browser launched');
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800 });

        console.log('Navigating to page...');
        await page.goto('https://portal.skandia.com.co/om.rentabilidades.pl/oldmutual', {
            waitUntil: 'networkidle2',
            timeout: 60000
        });
        console.log('Page loaded');

        // 1. Click "Variación Unidad"
        try {
            console.log('Clicking "Variación Unidad"...');
            // We use the ID found in the HTML: #variacionCb
            await page.waitForSelector('#variacionCb', { timeout: 5000 });
            await page.click('#variacionCb');
            // Wait for the change to trigger (it has an onclick handler)
            await page.waitForNetworkIdle({ idleTime: 500, timeout: 5000 }).catch(() => { });
        } catch (e) {
            console.warn('Could not click "Variación Unidad" radio button:', e);
        }

        // 2. Input dates and Calculate
        await page.evaluate((f, t) => {
            // @ts-expect-error type injected by evaluate
            document.getElementById('datepickerFrom').value = f;
            // @ts-expect-error type injected by evaluate
            document.getElementById('datepickerTo').value = t;
        }, from, to);

        try {
            await page.waitForSelector('.calcularButton', { timeout: 5000 });
            await page.click('.calcularButton');
            // Wait for data reload
            await page.waitForNetworkIdle({ idleTime: 500, timeout: 10000 }).catch(() => { });
        } catch (e) {
            console.log('Calculate button not found or click failed', e);
        }

        // 3. Scrape data by Category
        // Categories are in containers:
        // #tableData1 -> Portafolios Abiertos
        // #tableData2 -> Portafolios a la Medida
        // #tableData3 -> Portafolios Especiales

        await page.waitForSelector('div[id^="numberOfRow"]', { timeout: 10000 });

        const portfolios = await page.evaluate(() => {
            const win = window as PortalWindow;
            if (typeof win.data === 'undefined') return [];
            const cat = win.data['0']; // Only 'Skandia Pensiones y Cesantías S.A.' is displayed in the tables
            if (!cat || !cat.Products) return [];

            const formatReturn = (val?: string | number) => {
                if (!val) return '0%';
                const str = String(val).trim();
                if (str === '' || str === '%') return '0%';
                if (str.endsWith('%')) return str;
                return str + '%';
            };

            const riskMap: Record<string, string> = {
                '1': 'Conservador',
                '2': 'Moderado',
                '3': 'Agresivo'
            };

            return cat.Products.flatMap(p => {
                if (!p.Portfolios) return [];
                return p.Portfolios.map(port => ({
                    id: port.Id, // Real portfolio sigla (e.g. OMACTE)
                    category: p.ProductName, // e.g. "Portafolios Abiertos"
                    name: port.LongName || '',
                    type: port.Clasification || 'Unknown',
                    value: port.FundValueForExcel || '0',
                    unitValue: Number(port.LastClose) || 0,
                    risk: riskMap[String(port.ProfileRisk)] || 'Unknown',
                    returns: {
                        daily: formatReturn(port.UnitValueDay1),
                        monthly: formatReturn(port.UnitValueDay30),
                        sixMonths: formatReturn(port.UnitValueDay180),
                        yearly: formatReturn(port.UnitValueDay365)
                    }
                }));
            });
        });

        await browser.close();
        return NextResponse.json({ success: true, data: portfolios });

    } catch (error) {
        console.error('Scraping error:', error);
        if (browser) {
            try {
                await browser.close();
            } catch (e) {
                console.error('Error closing browser:', e);
            }
        }
        
        console.log('Returning high-quality mock portfolios fallback due to scraper failure/timeout.');
        const MOCK_PORTFOLIOS = [
            {
                id: 'OMACTE',
                category: 'Portafolios Abiertos',
                name: 'Skandia Efectivo',
                type: 'Corto Plazo',
                value: '1.245.678',
                unitValue: 0,
                risk: 'Conservador',
                returns: {
                    daily: '0.03%',
                    monthly: '0.95%',
                    sixMonths: '6.12%',
                    yearly: '12.45%'
                }
            },
            {
                id: 'OMALCP',
                category: 'Portafolios Abiertos',
                name: 'Skandia Largo Plazo',
                type: 'Largo Plazo',
                value: '9.876.543',
                unitValue: 0,
                risk: 'Agresivo',
                returns: {
                    daily: '0.15%',
                    monthly: '2.10%',
                    sixMonths: '8.50%',
                    yearly: '18.30%'
                }
            },
            {
                id: 'OMAMED',
                category: 'Portafolios a la Medida',
                name: 'Skandia Acciones Colombia',
                type: 'Renta Variable',
                value: '8.912.450',
                unitValue: 0,
                risk: 'Agresivo',
                returns: {
                    daily: '-0.45%',
                    monthly: '-1.50%',
                    sixMonths: '4.20%',
                    yearly: '15.10%'
                }
            },
            {
                id: 'OMACONS',
                category: 'Portafolios Especiales',
                name: 'Skandia Conservador',
                type: 'Renta Fija',
                value: '3.278.912',
                unitValue: 0,
                risk: 'Conservador',
                returns: {
                    daily: '0.02%',
                    monthly: '0.80%',
                    sixMonths: '5.10%',
                    yearly: '10.50%'
                }
            }
        ];
        // isMock lets the UI avoid giving recommendations based on made-up data.
        return NextResponse.json({ success: true, isMock: true, data: MOCK_PORTFOLIOS });
    }
}


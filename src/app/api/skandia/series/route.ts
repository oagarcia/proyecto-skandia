import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { fetchUnitSeries, parseSeriesPeriod, type UnitSeries } from '@/lib/skandia-funds';

// '2026-03-01T00:00:00' → '01/03/2026'
const formatDate = (date: string) => date.slice(0, 10).split('-').reverse().join('/');

const getLabel = (series: UnitSeries['series']) =>
    series.length > 0 ? `${formatDate(series[0].Date)} - ${formatDate(series[series.length - 1].Date)}` : '';

export async function GET(request: Request) {
    // 🛡️ SENTINEL: Rate limit protects the external API from abuse through this route.
    if (!checkRateLimit(getClientIp(request), 60, 60 * 1000)) {
        return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const period = searchParams.get('period') || 'P4';

    // 🛡️ SENTINEL: The ID ends up in the path of an external URL (path traversal / SSRF).
    if (!id || !/^[A-Z0-9_]{1,50}$/.test(id)) {
        return NextResponse.json({ success: false, error: 'Invalid or missing portfolio ID' }, { status: 400 });
    }
    if (!parseSeriesPeriod(period)) {
        return NextResponse.json({ success: false, error: 'Invalid period parameter. Use P1, P2, P3, P4, or P0_DD-MM-YYYY_DD-MM-YYYY.' }, { status: 400 });
    }

    try {
        const { var: variation, series } = await fetchUnitSeries(id, period);
        return NextResponse.json({ success: true, data: { var: variation, label: getLabel(series), series } });
    } catch (error) {
        console.error('[Series API] Error:', error);
        // 🛡️ SENTINEL: Generic message, internal details stay in the server log.
        return NextResponse.json({ success: false, error: 'No se pudieron obtener los datos históricos de Skandia.' }, { status: 502 });
    }
}

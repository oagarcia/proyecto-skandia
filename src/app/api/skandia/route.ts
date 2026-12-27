import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { fetchPortfolios } from '@/lib/skandia-funds';

export async function GET(request: Request) {
    // 🛡️ SENTINEL: Rate limit protects the external API from abuse through this route.
    if (!checkRateLimit(getClientIp(request), 20, 60 * 1000)) {
        return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    try {
        return NextResponse.json({ success: true, data: await fetchPortfolios() });
    } catch (error) {
        console.error('[Skandia API] Error:', error);
        // 🛡️ SENTINEL: Generic message, internal details stay in the server log.
        return NextResponse.json({ success: false, error: 'No se pudieron obtener los datos de Skandia.' }, { status: 502 });
    }
}

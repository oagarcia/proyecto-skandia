import type { HistoryDay } from '@/lib/contract-history';
import { addDays } from '@/lib/harvest';
import { fail, respond, withOwner } from '@/lib/harvest-guard';
import { readHistory } from '@/lib/history-storage';
import { isValidDate } from '@/lib/validation';

const MAX_DAYS = 366;

export const GET = (request: Request) => withOwner(request, async owner => {
    const params = new URL(request.url).searchParams;
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    // 🛡️ SENTINEL: A bounded range limits the rows read and the size of the response (DoS).
    if (!isValidDate(from) || !isValidDate(to) || from > to || addDays(from, MAX_DAYS - 1) < to) {
        return fail(400, 'invalid', 'El rango de fechas no es válido.');
    }

    let days: HistoryDay[];
    try {
        days = await readHistory(owner, from, to);
    } catch (error) {
        console.error('[Harvest History] Error:', error instanceof Error ? error.message : 'unknown');
        return fail(500, 'unreadable', 'No se pudo leer el historial.');
    }
    return respond({ success: true, days });
});

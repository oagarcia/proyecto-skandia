import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getOwnerEmail } from '@/lib/auth';
import { parseHarvestSettings } from '@/lib/harvest';
import { buildMessage, findAlerts, getColombiaDate, selectPending } from '@/lib/harvest-alerts';
import type { HarvestNotice, HarvestState } from '@/lib/harvest-api';
import { decryptJson, encryptJson } from '@/lib/harvest-crypto';
import { loadNotice, loadState, saveNotice } from '@/lib/harvest-store';
import { recordMorning } from '@/lib/history-storage';
import { parseStoredContracts, type CatalogFund } from '@/lib/holdings';
import { sendEmail, sendPush } from '@/lib/notifications';
import { fetchFunds, fetchSeries } from '@/lib/skandia-funds';

export const maxDuration = 60;

const channels = { push: sendPush, email: sendEmail };
type Channel = keyof typeof channels;

const sha256 = (text: string) => createHash('sha256').update(text).digest();

// 🛡️ SENTINEL: Fails closed without CRON_SECRET, and compares in constant time.
function isAuthorized(request: Request): boolean {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    return timingSafeEqual(sha256(request.headers.get('authorization') ?? ''), sha256(`Bearer ${secret}`));
}

async function loadPortfolio(owner: string): Promise<HarvestState | null> {
    const stored = await loadState(owner);
    if (!stored) return null;
    const value = decryptJson(stored.payload, owner) as Record<string, unknown>;
    const contracts = parseStoredContracts(value.contracts);
    return contracts.length > 0 ? { contracts, settings: parseHarvestSettings(value.settings) } : null;
}

async function runDailyCheck(owner: string) {
    const state = await loadPortfolio(owner);
    if (!state) return { history: 'off', alerts: 0, push: 'off', email: 'off' };

    const funds = await fetchFunds();
    // Runs first and on its own: neither the history nor the alerts may stop the other
    const history = await recordMorning(owner, state.contracts, funds).then(() => 'ok', error => {
        console.error('[Harvest Cron] History not saved:', error instanceof Error ? error.message : 'unknown');
        return 'failed';
    });
    return { history, ...await checkAlerts(owner, state, funds) };
}

async function checkAlerts(owner: string, state: HarvestState, funds: CatalogFund[]) {
    const equityIds = new Set(funds.filter(fund => fund.type === 'RV').map(fund => fund.id));
    const heldIds = [...new Set(state.contracts.flatMap(contract => contract.holdings.map(holding => holding.fundId)))]
        .filter(fundId => equityIds.has(fundId));
    const seriesById = Object.fromEntries(await Promise.all(
        heldIds.map(async fundId => [fundId, await fetchSeries(fundId)] as const),
    ));

    const today = getColombiaDate();
    const { alerts, hasData } = findAlerts(state, funds, seriesById, today);
    if (!hasData) throw new Error('No fund could be evaluated');

    const stored = await loadNotice(owner);
    const notified: HarvestNotice['notified'] = stored ? (decryptJson(stored, owner) as HarvestNotice).notified : {};

    const notify = async (channel: Channel) => {
        const { pending, notified: updated } = selectPending(alerts, notified[channel] ?? {}, today);
        if (pending.length === 0) return 'nothing-new';
        const result = await channels[channel](owner, buildMessage(pending, state.settings));
        // Only a delivered alert is recorded, so a failed one is retried on the next run
        if (result === 'sent') notified[channel] = updated;
        return result;
    };
    const [push, email] = await Promise.all([notify('push'), notify('email')]);

    const notice: HarvestNotice = { checkedAt: new Date().toISOString(), notified };
    await saveNotice(owner, encryptJson(notice, owner));
    return { alerts: alerts.length, push, email };
}

export async function GET(request: Request) {
    if (!isAuthorized(request)) return NextResponse.json({ success: false }, { status: 401 });
    try {
        const owner = getOwnerEmail();
        if (!owner) throw new Error('HARVEST_ALLOWED_EMAIL is missing');
        const result = await runDailyCheck(owner);
        console.log('[Harvest Cron]', JSON.stringify(result));
        const success = ![result.history, result.push, result.email].includes('failed');
        return NextResponse.json({ success, ...result }, { status: success ? 200 : 500 });
    } catch (error) {
        console.error('[Harvest Cron] Error:', error instanceof Error ? error.message : 'unknown');
        return NextResponse.json({ success: false }, { status: 500 });
    }
}

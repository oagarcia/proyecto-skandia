import { hasSameUnits } from '@/lib/contract-history';
import { parseHarvestSettings } from '@/lib/harvest';
import { MAX_BODY_LENGTH, type HarvestState, type HistoryResult } from '@/lib/harvest-api';
import { decryptJson, encryptJson } from '@/lib/harvest-crypto';
import { fail, respond, withOwner } from '@/lib/harvest-guard';
import { deleteState, loadState, saveState } from '@/lib/harvest-store';
import { recordChange } from '@/lib/history-storage';
import { parseStoredContracts, type Contract } from '@/lib/holdings';
import { fetchFunds } from '@/lib/skandia-funds';

/** The user is waiting for the save, so the portal gets less time than in the daily check */
const PORTAL_TIMEOUT_MS = 5000;

/** Returns null unless every contract and fund is valid, so a partial portfolio is never saved. */
function parseBody(text: string): (HarvestState & { revision: string | null }) | null {
    let body: unknown;
    try {
        body = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof body !== 'object' || body === null) return null;
    const { contracts: raw, settings, revision } = body as Record<string, unknown>;
    if (!Array.isArray(raw) || !(revision === null || typeof revision === 'string')) return null;

    const contracts = parseStoredContracts(raw);
    const isComplete = contracts.length === raw.length
        && contracts.every((contract, index) => contract.holdings.length === raw[index].holdings.length);
    return isComplete ? { contracts, settings: parseHarvestSettings(settings), revision } : null;
}

async function loadContracts(owner: string): Promise<Contract[]> {
    const stored = await loadState(owner);
    return stored ? parseStoredContracts((decryptJson(stored.payload, owner) as Record<string, unknown>).contracts) : [];
}

/** The portfolio is already saved, so a failure here is reported but does not undo it. */
async function updateHistory(owner: string, previous: Contract[] | null, next: Contract[]): Promise<HistoryResult> {
    if (previous && hasSameUnits(previous, next)) return 'unchanged';
    try {
        if (!previous) throw new Error('Previous portfolio cannot be read');
        await recordChange(owner, previous, next, await fetchFunds(PORTAL_TIMEOUT_MS));
        return 'updated';
    } catch (error) {
        console.error('[Harvest API] History not updated:', error instanceof Error ? error.message : 'unknown');
        return 'failed';
    }
}

export const GET = (request: Request) => withOwner(request, async owner => {
    const stored = await loadState(owner);
    if (!stored) return respond({ success: true, data: null, revision: null });

    let value: Record<string, unknown>;
    try {
        value = decryptJson(stored.payload, owner) as Record<string, unknown>;
    } catch {
        console.error('[Harvest API] Stored data cannot be decrypted. Did HARVEST_ENCRYPTION_KEY change?');
        return fail(500, 'unreadable', 'Tus datos guardados no se pueden leer.');
    }
    const data: HarvestState = {
        contracts: parseStoredContracts(value.contracts),
        settings: parseHarvestSettings(value.settings),
    };
    return respond({ success: true, data, revision: stored.revision });
});

export const PUT = (request: Request) => withOwner(request, async owner => {
    const text = await request.text();
    if (text.length > MAX_BODY_LENGTH) return fail(413, 'invalid', 'Hay demasiados datos para guardar.');

    const body = parseBody(text);
    if (!body) return fail(400, 'invalid', 'Los datos no son válidos.');

    const { contracts, settings } = body;
    const previous = await loadContracts(owner).catch(() => null);
    const revision = await saveState(owner, encryptJson({ contracts, settings }, owner), body.revision);
    if (!revision) return fail(409, 'conflict', 'Los datos cambiaron en otro dispositivo.');
    return respond({ success: true, revision, history: await updateHistory(owner, previous, contracts) });
});

export const DELETE = (request: Request) => withOwner(request, async owner => {
    await deleteState(owner);
    return respond({ success: true });
});

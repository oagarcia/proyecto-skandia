import { parseHarvestSettings } from '@/lib/harvest';
import { MAX_BODY_LENGTH, type HarvestState } from '@/lib/harvest-api';
import { decryptJson, encryptJson } from '@/lib/harvest-crypto';
import { fail, respond, withOwner } from '@/lib/harvest-guard';
import { deleteState, loadState, saveState } from '@/lib/harvest-store';
import { parseStoredContracts } from '@/lib/holdings';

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
    const revision = await saveState(owner, encryptJson({ contracts, settings }, owner), body.revision);
    if (!revision) return fail(409, 'conflict', 'Los datos cambiaron en otro dispositivo.');
    return respond({ success: true, revision });
});

export const DELETE = (request: Request) => withOwner(request, async owner => {
    await deleteState(owner);
    return respond({ success: true });
});

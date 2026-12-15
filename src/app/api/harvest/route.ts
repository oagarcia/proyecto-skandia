import { NextResponse } from 'next/server';
import { getAuthorizedEmail } from '@/lib/auth';
import { parseHarvestSettings } from '@/lib/harvest';
import { MAX_BODY_LENGTH, type HarvestErrorCode, type HarvestState } from '@/lib/harvest-api';
import { decryptJson, encryptJson, hasValidEncryptionKey } from '@/lib/harvest-crypto';
import { deleteState, loadState, saveState } from '@/lib/harvest-store';
import { parseStoredContracts } from '@/lib/holdings';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const REQUIRED_ENV = ['DATABASE_URL', 'NEXTAUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'HARVEST_ALLOWED_EMAIL'];

// 🛡️ SENTINEL: Personal balances must never be kept by the browser cache or a CDN.
const respond = (body: object, status = 200) =>
    NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

const fail = (status: number, code: HarvestErrorCode, error: string) => respond({ success: false, code, error }, status);

function getMissingConfig(): string[] {
    const missing = REQUIRED_ENV.filter(name => !process.env[name]?.trim());
    return hasValidEncryptionKey() ? missing : [...missing, 'HARVEST_ENCRYPTION_KEY'];
}

/** Runs the handler only for the authorized user. The owner always comes from the session. */
async function withOwner(request: Request, handler: (owner: string) => Promise<NextResponse>): Promise<NextResponse> {
    if (!checkRateLimit(getClientIp(request), 60, 60 * 1000)) {
        return fail(429, 'rate-limited', 'Demasiadas solicitudes. Intenta de nuevo en un minuto.');
    }
    const missing = getMissingConfig();
    if (missing.length > 0) {
        console.warn(`[Harvest API] Missing or invalid configuration: ${missing.join(', ')}`);
        return fail(503, 'not-configured', 'El guardado no está configurado en el servidor.');
    }
    try {
        const owner = await getAuthorizedEmail();
        if (!owner) return fail(401, 'signed-out', 'Inicia sesión para ver tus datos.');
        return await handler(owner);
    } catch (error) {
        // 🛡️ SENTINEL: Only the message is logged; never the request body, which has personal balances.
        console.error('[Harvest API] Error:', error instanceof Error ? error.message : 'unknown');
        return fail(500, 'internal', 'No se pudo completar la operación. Intenta de nuevo.');
    }
}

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

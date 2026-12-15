// Checks shared by the /api/harvest routes. See src/specs/api/harvest-route.spec.md
import { NextResponse } from 'next/server';
import { getAuthorizedEmail } from './auth';
import type { HarvestErrorCode } from './harvest-api';
import { hasValidEncryptionKey } from './harvest-crypto';
import { checkRateLimit, getClientIp } from './rate-limit';

const REQUIRED_ENV = ['DATABASE_URL', 'NEXTAUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'HARVEST_ALLOWED_EMAIL'];

// 🛡️ SENTINEL: Personal balances must never be kept by the browser cache or a CDN.
export const respond = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export const fail = (status: number, code: HarvestErrorCode, error: string) => respond({ success: false, code, error }, status);

function getMissingConfig(): string[] {
  const missing = REQUIRED_ENV.filter(name => !process.env[name]?.trim());
  return hasValidEncryptionKey() ? missing : [...missing, 'HARVEST_ENCRYPTION_KEY'];
}

/** Runs the handler only for the authorized user. The owner always comes from the session. */
export async function withOwner(request: Request, handler: (owner: string) => Promise<NextResponse>): Promise<NextResponse> {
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

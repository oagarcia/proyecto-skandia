import type { HarvestNotice, NotificationStatus } from '@/lib/harvest-api';
import { decryptJson, encryptJson } from '@/lib/harvest-crypto';
import { fail, respond, withOwner } from '@/lib/harvest-guard';
import { deleteDevice, listDevices, loadNotice, saveDevice } from '@/lib/harvest-store';
import { getDeviceId, parseSubscription, sendEmail, sendPush } from '@/lib/notifications';

const MAX_SUBSCRIPTION_LENGTH = 5000;

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

export const GET = (request: Request) => withOwner(request, async owner => {
    const [devices, notice] = await Promise.all([listDevices(owner), loadNotice(owner)]);
    const status: NotificationStatus = {
        pushPublicKey: (process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY) || null,
        emailEnabled: !!process.env.RESEND_API_KEY,
        deviceIds: devices.map(device => device.id),
        checkedAt: notice ? (decryptJson(notice, owner) as HarvestNotice).checkedAt : null,
    };
    return respond({ success: true, ...status });
});

export const PUT = (request: Request) => withOwner(request, async owner => {
    const text = await request.text();
    if (text.length > MAX_SUBSCRIPTION_LENGTH) return fail(413, 'invalid', 'La suscripción no es válida.');
    const subscription = parseSubscription(parseJson(text));
    if (!subscription) return fail(400, 'invalid', 'Este navegador no es compatible con las notificaciones.');
    await saveDevice(owner, getDeviceId(subscription.endpoint), encryptJson(subscription, owner));
    return respond({ success: true });
});

export const DELETE = (request: Request) => withOwner(request, async owner => {
    const body = parseJson(await request.text()) as { endpoint?: unknown } | null;
    if (typeof body?.endpoint !== 'string') return fail(400, 'invalid', 'Falta el dispositivo.');
    await deleteDevice(owner, getDeviceId(body.endpoint));
    return respond({ success: true });
});

/** Sends a test through every configured channel */
export const POST = (request: Request) => withOwner(request, async owner => {
    // The time makes each test different, so the email service does not discard it as a duplicate
    const time = new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' });
    const message = { title: 'Prueba de Skandia Intelligence', body: `Así te llegarán las alertas. Enviada a las ${time}.` };
    const [push, email] = await Promise.all([sendPush(owner, message), sendEmail(owner, message)]);
    return respond({ success: true, push, email });
});

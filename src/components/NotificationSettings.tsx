'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import type { NotificationStatus } from '@/lib/harvest-api';
import type { ChannelResult } from '@/lib/notifications';

const ENDPOINT = '/api/harvest/notifications';
// There is no check on Mondays, so two days between checks is normal
const STALE_CHECK_MS = 3 * 24 * 60 * 60 * 1000;
const CONNECTION_ERROR = 'Sin conexión con el servidor. Intenta de nuevo.';

type Device = 'on' | 'off' | 'blocked' | 'needs-install' | 'unsupported';
interface View extends NotificationStatus {
  device: Device;
  isStale: boolean;
}

async function request<T = object>(method: string, body?: object): Promise<({ success: true } & T) | { success: false; error: string }> {
  try {
    const response = await fetch(ENDPOINT, {
      method,
      cache: 'no-store',
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { success: false, error: CONNECTION_ERROR };
  }
}

/** Same value as `getDeviceId` on the server */
async function getDeviceId(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function getSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return await registration?.pushManager.getSubscription() ?? null;
}

async function getDevice(deviceIds: string[]): Promise<Device> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    const isAppleMobile = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return isAppleMobile ? 'needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await getSubscription();
  return subscription && deviceIds.includes(await getDeviceId(subscription.endpoint)) ? 'on' : 'off';
}

async function loadView(): Promise<View | null> {
  const reply = await request<NotificationStatus>('GET');
  if (!reply.success) return null;
  const { pushPublicKey, emailEnabled, deviceIds, checkedAt } = reply;
  return {
    pushPublicKey, emailEnabled, deviceIds, checkedAt,
    device: await getDevice(deviceIds),
    isStale: !!checkedAt && Date.now() - Date.parse(checkedAt) > STALE_CHECK_MS,
  };
}

/** Returns an error message, or null on success */
async function enable(publicKey: string): Promise<string | null> {
  // Safari requires this to be the first call after the click
  if (await Notification.requestPermission() !== 'granted') return 'No diste permiso para mostrar notificaciones.';
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  // A subscription made with another server key would never receive anything
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  const reply = await request('PUT', subscription.toJSON());
  return reply.success ? null : reply.error;
}

async function disable(): Promise<string | null> {
  const subscription = await getSubscription();
  if (!subscription) return null;
  const reply = await request('DELETE', { endpoint: subscription.endpoint });
  if (!reply.success) return reply.error;
  await subscription.unsubscribe();
  return null;
}

const deviceText: Record<Device, string> = {
  on: 'Activadas en este dispositivo.',
  off: 'Desactivadas en este dispositivo.',
  blocked: 'Bloqueadas. Permite las notificaciones de este sitio en los ajustes del navegador y recarga.',
  'needs-install': 'En iPhone y iPad: abre esta página en Safari, toca Compartir → Agregar a inicio, y actívalas desde ese ícono.',
  unsupported: 'Este navegador no es compatible con las notificaciones.',
};

const resultText: Record<ChannelResult, string> = { sent: 'OK', failed: 'falló', off: 'sin activar' };

const buttonClass = 'bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg text-xs border border-white/10 transition-colors shrink-0';

export default function NotificationSettings() {
  const [view, setView] = useState<View | null>(null);
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isActive = true;
    loadView().then(next => {
      if (isActive) setView(next);
    }).catch(() => { /* The section stays hidden */ });
    return () => { isActive = false; };
  }, []);

  if (!view) return null;

  const run = async (action: () => Promise<string | null>, done: string) => {
    setIsBusy(true);
    setMessage('');
    const error = await action().catch(() => 'El navegador no pudo completar la acción. Intenta de nuevo.');
    setMessage(error ?? done);
    const next = await loadView().catch(() => null);
    if (next) setView(next);
    setIsBusy(false);
  };

  const sendTest = async () => {
    setIsBusy(true);
    const reply = await request<{ push: ChannelResult; email: ChannelResult }>('POST');
    setMessage(reply.success ? `Prueba: notificación ${resultText[reply.push]}, correo ${resultText[reply.email]}.` : reply.error);
    setIsBusy(false);
  };

  const { device, pushPublicKey, emailEnabled, checkedAt, isStale } = view;
  return (
    <details className="bg-slate-900/50 border border-white/10 rounded-xl p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        <Bell size={16} className="inline mr-2 text-emerald-400" />
        Avisos: notificaciones {pushPublicKey && device === 'on' ? 'activadas' : 'desactivadas'} aquí, correo {emailEnabled ? 'activado' : 'desactivado'}
      </summary>
      <div className="mt-4 space-y-4 text-sm text-slate-300">
        <div className="flex items-center justify-between gap-4">
          <p><strong>Notificaciones.</strong> {pushPublicKey ? deviceText[device] : 'Falta configurarlas en el servidor.'}</p>
          {pushPublicKey && device === 'off' && (
            <button type="button" disabled={isBusy} onClick={() => run(() => enable(pushPublicKey), 'Listo. Envía una prueba para confirmar que llegan.')} className={buttonClass}>Activar aquí</button>
          )}
          {pushPublicKey && device === 'on' && (
            <button type="button" disabled={isBusy} onClick={() => run(disable, 'Este dispositivo ya no recibirá notificaciones.')} className={buttonClass}>Desactivar</button>
          )}
        </div>
        <div className="flex items-center justify-between gap-4">
          <p><strong>Correo.</strong> {emailEnabled ? 'Activado, al correo con el que entras.' : 'Falta configurarlo en el servidor.'}</p>
          <button type="button" disabled={isBusy} onClick={sendTest} className={buttonClass}>Enviar prueba</button>
        </div>
        <p role="status" className="text-emerald-400 empty:hidden">{message}</p>
        <p className={`text-xs ${isStale ? 'text-yellow-400' : 'text-slate-500'}`}>
          La app revisa tus fondos cada mañana, excepto los lunes, y avisa las alertas nuevas. Si una sigue activa, la repite a los 7 días. Los avisos no incluyen montos.
          {checkedAt && ` Última revisión: ${new Date(checkedAt).toLocaleDateString('es-CO', { dateStyle: 'long' })}.`}
          {isStale && ' Las revisiones recientes fallaron.'}
        </p>
      </div>
    </details>
  );
}

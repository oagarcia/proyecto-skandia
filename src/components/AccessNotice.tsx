'use client';

import { signIn, signOut } from 'next-auth/react';
import { LogIn, LogOut, RefreshCw } from 'lucide-react';
import { routes } from '@/config/navigation';
import { primaryButton, secondaryButton } from './styles';
import type { StoreStatus } from './useHarvestStore';

const boxClass = 'bg-slate-900/50 border border-white/10 rounded-xl p-6 text-center space-y-4 text-sm text-slate-300';

const signInErrors: Record<string, string> = {
  AccessDenied: 'Esa cuenta de Google no tiene acceso.',
};

/** Shown in the private sections while the account data cannot be displayed */
export default function AccessNotice({ status, onRetry }: { status: Exclude<StoreStatus, 'ready'>; onRetry: () => void }) {
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-400 flex items-center gap-2">
        <RefreshCw size={16} className="animate-spin" /> Cargando tus datos…
      </p>
    );
  }
  if (status === 'not-configured') {
    return <p className={boxClass}>Esta sección todavía no está configurada en el servidor. Los pasos están en el README.</p>;
  }
  if (status === 'unreadable') {
    return (
      <div className={boxClass}>
        <p className="font-semibold text-yellow-400">Tus datos no se pueden leer, pero siguen guardados. No los borres todavía.</p>
        <p>
          Seguramente cambió la clave de cifrado del servidor. Busca la anterior en tu gestor de contraseñas o en el archivo{' '}
          <code>.env.local</code>, ponla en <code>HARVEST_ENCRYPTION_KEY</code> en Vercel y vuelve a desplegar: todo vuelve a aparecer.
        </p>
        <p>
          Borra tus datos solo si la clave se perdió para siempre. Podrás pegar de nuevo las tablas de tus contratos, pero el historial no se recupera.
        </p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className={boxClass}>
        <p>No se pudieron cargar tus datos. Siguen guardados en tu cuenta.</p>
        <button type="button" onClick={onRetry} className={`${secondaryButton} mx-auto`}><RefreshCw size={16} /> Reintentar</button>
      </div>
    );
  }
  // Only rendered after a request from the browser, so `window` exists
  const errorCode = new URLSearchParams(window.location.search).get('error');
  return (
    <div className={boxClass}>
      <p>Inicia sesión para ver tus contratos y alertas desde cualquier dispositivo.</p>
      {errorCode && <p role="alert" className="text-red-400">{signInErrors[errorCode] ?? 'No se pudo iniciar sesión. Intenta de nuevo.'}</p>}
      {/* Returns to this section, without the error of a previous attempt */}
      <button type="button" onClick={() => signIn('google', { callbackUrl: window.location.pathname })} className={`${primaryButton} mx-auto`}>
        <LogIn size={16} /> Entrar con Google
      </button>
    </div>
  );
}

export const SignOutButton = () => (
  <button type="button" onClick={() => signOut({ callbackUrl: routes.ranking })} className="hover:text-white hover:underline flex items-center gap-1">
    <LogOut size={12} /> Cerrar sesión
  </button>
);

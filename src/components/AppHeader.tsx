'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { navigation, routes } from '@/config/navigation';
import { useFunds } from './FundsProvider';

export default function AppHeader() {
  const pathname = usePathname();
  const { loading, fetchData } = useFunds();

  return (
    <header className="mb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
            Skandia Intelligence
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-2">Monitor de Rentabilidades y Análisis en Tiempo Real</p>
        </div>
        {/* The history does not use the data of the portal */}
        {pathname !== routes.history && (
          <button
            type="button"
            onClick={fetchData}
            className="flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 px-4 py-2 rounded-lg transition-colors border border-emerald-500/20 w-full sm:w-auto justify-center"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            Actualizar
          </button>
        )}
      </div>

      <nav aria-label="Principal" className="mt-6 border-b border-white/10">
        <ul className="grid grid-cols-3 sm:flex sm:gap-2">
          {navigation.map(({ href, label }) => (
            <li key={href} className="flex">
              <Link
                href={href}
                aria-current={pathname === href ? 'page' : undefined}
                className="grow flex items-center justify-center text-center px-2 sm:px-4 py-3 -mb-px text-sm font-semibold border-b-2 border-transparent text-slate-400 hover:text-white transition-colors aria-[current=page]:border-emerald-400 aria-[current=page]:text-emerald-400 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400 rounded-t-lg"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

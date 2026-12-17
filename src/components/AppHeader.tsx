'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, RefreshCw, X } from 'lucide-react';
import { navigation, routes } from '@/config/navigation';
import { useFunds } from './FundsProvider';

export default function AppHeader() {
  const pathname = usePathname();
  const { loading, fetchData } = useFunds();
  // Only matters on small screens: from `md` up the links are always visible
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || !isMenuOpen) return;
    setIsMenuOpen(false);
    menuButton.current?.focus();
  };

  return (
    <header className="relative mb-8">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent w-fit max-md:mr-14">
          Skandia Intelligence
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-2">Monitor de Rentabilidades y Análisis en Tiempo Real</p>
      </div>

      <nav aria-label="Principal" onKeyDown={handleKeyDown} className="mt-4 md:mt-6 md:border-b md:border-white/10">
        <button
          ref={menuButton}
          type="button"
          aria-label="Menú"
          aria-expanded={isMenuOpen}
          aria-controls="main-menu"
          onClick={() => setIsMenuOpen(prev => !prev)}
          className="md:hidden absolute top-0 right-0 size-11 flex items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          {isMenuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
        <ul
          id="main-menu"
          className={`${isMenuOpen ? 'block' : 'hidden'} md:flex md:gap-2 max-md:bg-slate-900 max-md:border max-md:border-white/10 max-md:rounded-xl max-md:p-2`}
        >
          {navigation.map(({ href, label }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={pathname === href ? 'page' : undefined}
                onClick={() => setIsMenuOpen(false)}
                className="block px-4 py-3 text-sm font-semibold text-slate-400 hover:text-white transition-colors border-transparent max-md:border-l-2 md:border-b-2 md:-mb-px aria-[current=page]:border-emerald-400 aria-[current=page]:text-emerald-400 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* The history does not use the data of the portal */}
      {pathname !== routes.history && (
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={fetchData}
            className="flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 px-4 py-2 rounded-lg transition-colors border border-emerald-500/20 w-full md:w-auto justify-center"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            Actualizar
          </button>
        </div>
      )}
    </header>
  );
}

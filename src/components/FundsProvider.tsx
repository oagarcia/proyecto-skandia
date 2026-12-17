'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface Portfolio {
  id: string;
  name: string;
  type: string;
  value: string;
  unitValue: number;
  risk: 'Conservador' | 'Moderado' | 'Agresivo' | 'Unknown';
  category?: string;
  returns: {
    daily: string;
    monthly: string;
    sixMonths: string;
    yearly: string;
  };
}

interface Funds {
  portfolios: Portfolio[];
  /** The portal failed and `portfolios` is made-up data: never recommend with it */
  isMock: boolean;
  loading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
}

const FundsContext = createContext<Funds | null>(null);

/** Lives in the root layout: reading the portal is slow, so changing section must not repeat it. */
export function FundsProvider({ children }: { children: React.ReactNode }) {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [isMock, setIsMock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/skandia');
      const json = await res.json();
      if (json.success) {
        setPortfolios(json.data);
        setIsMock(json.isMock === true);
      } else {
        setError('No se pudo cargar la información. Intente nuevamente.');
      }
    } catch (e) {
      console.error(e);
      setError('Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return <FundsContext value={{ portfolios, isMock, loading, error, fetchData }}>{children}</FundsContext>;
}

export function useFunds(): Funds {
  const funds = useContext(FundsContext);
  if (!funds) throw new Error('useFunds needs FundsProvider');
  return funds;
}

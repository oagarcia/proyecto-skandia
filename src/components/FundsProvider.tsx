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
  loading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
}

type FundsResult = { portfolios: Portfolio[] } | { error: string };

/** Never rejects: failures come back as `error` */
async function requestFunds(): Promise<FundsResult> {
  try {
    const res = await fetch('/api/skandia');
    const json = await res.json();
    if (json.success) return { portfolios: json.data };
    return { error: 'No se pudo cargar la información. Intente nuevamente.' };
  } catch (e) {
    console.error(e);
    return { error: 'Error de conexión con el servidor.' };
  }
}

const FundsContext = createContext<Funds | null>(null);

/** Lives in the root layout: changing section must not read the funds again. */
export function FundsProvider({ children }: { children: React.ReactNode }) {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyFunds = useCallback((result: FundsResult) => {
    if ('error' in result) {
      setError(result.error);
    } else {
      setPortfolios(result.portfolios);
    }
    setLoading(false);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    applyFunds(await requestFunds());
  }, [applyFunds]);

  // First load: the initial state is already "loading", so only the result is applied
  useEffect(() => {
    requestFunds().then(applyFunds);
  }, [applyFunds]);

  return <FundsContext value={{ portfolios, loading, error, fetchData }}>{children}</FundsContext>;
}

export function useFunds(): Funds {
  const funds = useContext(FundsContext);
  if (!funds) throw new Error('useFunds needs FundsProvider');
  return funds;
}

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

type FundsResult = { portfolios: Portfolio[]; isMock: boolean } | { error: string };

/** Never rejects: failures come back as `error` */
async function requestFunds(): Promise<FundsResult> {
  try {
    const res = await fetch('/api/skandia');
    const json = await res.json();
    if (json.success) return { portfolios: json.data, isMock: json.isMock === true };
    return { error: 'No se pudo cargar la información. Intente nuevamente.' };
  } catch (e) {
    console.error(e);
    return { error: 'Error de conexión con el servidor.' };
  }
}

const FundsContext = createContext<Funds | null>(null);

/** Lives in the root layout: reading the portal is slow, so changing section must not repeat it. */
export function FundsProvider({ children }: { children: React.ReactNode }) {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [isMock, setIsMock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyFunds = useCallback((result: FundsResult) => {
    if ('error' in result) {
      setError(result.error);
    } else {
      setPortfolios(result.portfolios);
      setIsMock(result.isMock);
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

  return <FundsContext value={{ portfolios, isMock, loading, error, fetchData }}>{children}</FundsContext>;
}

export function useFunds(): Funds {
  const funds = useContext(FundsContext);
  if (!funds) throw new Error('useFunds needs FundsProvider');
  return funds;
}

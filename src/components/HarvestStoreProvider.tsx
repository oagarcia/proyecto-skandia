'use client';

import { createContext, useContext } from 'react';
import { useHarvestStore } from './useHarvestStore';

type HarvestStore = ReturnType<typeof useHarvestStore>;

const HarvestStoreContext = createContext<HarvestStore | null>(null);

/** Shares the account data between the private sections, so moving between them does not load it again. */
export function HarvestStoreProvider({ children }: { children: React.ReactNode }) {
  const store = useHarvestStore();
  return <HarvestStoreContext value={store}>{children}</HarvestStoreContext>;
}

export function useSharedHarvestStore(): HarvestStore {
  const store = useContext(HarvestStoreContext);
  if (!store) throw new Error('useSharedHarvestStore needs HarvestStoreProvider');
  return store;
}

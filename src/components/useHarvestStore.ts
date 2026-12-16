import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultHarvestSettings } from '@/config/harvest-settings';
import { parseHarvestSettings } from '@/lib/harvest';
import type { HarvestErrorCode, HarvestState, HistoryResult } from '@/lib/harvest-api';
import { parseStoredContracts } from '@/lib/holdings';

const ENDPOINT = '/api/harvest';
// The first version of the panel stored everything here; only read to move it to the account.
const LEGACY_KEY = 'skandia_harvest_v1';

export type StoreStatus = 'loading' | 'signed-out' | 'not-configured' | 'unreadable' | 'error' | 'ready';

interface Snapshot {
  status: StoreStatus;
  state: HarvestState;
  /** Identifies the version read, so a device with old data cannot overwrite a newer one */
  revision: string | null;
}

const emptyState: HarvestState = { contracts: [], settings: defaultHarvestSettings };

function readLegacy(): HarvestState | null {
  try {
    const value = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null');
    const contracts = parseStoredContracts(value?.contracts);
    return contracts.length > 0 ? { contracts, settings: parseHarvestSettings(value?.settings) } : null;
  } catch {
    return null;
  }
}

type Reply = { success: true; data?: HarvestState | null; revision?: string | null; history?: HistoryResult }
  | { success: false; code?: HarvestErrorCode; error: string };

async function request(method: 'GET' | 'PUT' | 'DELETE', body?: object): Promise<Reply> {
  try {
    const response = await fetch(ENDPOINT, {
      method,
      cache: 'no-store',
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { success: false, error: 'Sin conexión con el servidor. Intenta de nuevo.' };
  }
}

const statusByCode: Partial<Record<HarvestErrorCode, StoreStatus>> = {
  'signed-out': 'signed-out',
  'not-configured': 'not-configured',
  unreadable: 'unreadable',
};

/** Portfolio stored in the user's account. Every function resolves to an error message, or null on success. */
export function useHarvestStore() {
  const [snapshot, setSnapshot] = useState<Snapshot>({ status: 'loading', state: emptyState, revision: null });
  const [legacy, setLegacy] = useState<HarvestState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  // Discards the reply of a read that was overtaken by a newer read or a save
  const latestRequest = useRef(0);

  const reload = useCallback(() => {
    const requestId = ++latestRequest.current;
    return request('GET').then(reply => {
      if (requestId !== latestRequest.current) return;
      if (reply.success) {
        setLegacy(readLegacy());
        setSnapshot({ status: 'ready', state: reply.data ?? emptyState, revision: reply.revision ?? null });
        return;
      }
      const status = (reply.code && statusByCode[reply.code]) ?? 'error';
      // A temporary failure must not hide data that is already on screen
      setSnapshot(prev => (status === 'error' && prev.status === 'ready' ? prev : { status, state: emptyState, revision: null }));
    });
  }, []);

  useEffect(() => {
    void reload();
    // Picks up changes made on another device
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  const write = async (method: 'PUT' | 'DELETE', state: HarvestState): Promise<string | null> => {
    setIsSaving(true);
    const requestId = ++latestRequest.current;
    const reply = await request(method, method === 'PUT' ? { ...state, revision: snapshot.revision } : undefined);
    setIsSaving(false);
    if (reply.success) {
      // Also invalidates reads that started while saving
      latestRequest.current = Math.max(latestRequest.current, requestId) + 1;
      setSnapshot({ status: 'ready', state, revision: reply.revision ?? null });
      setHistoryFailed(reply.history === 'failed');
      return null;
    }
    if (reply.code === 'conflict') {
      await reload();
      return 'Los datos cambiaron en otro dispositivo. Ya ves la versión más reciente: revisa y repite el cambio.';
    }
    if (reply.code === 'signed-out') await reload();
    return reply.error;
  };

  return {
    status: snapshot.status,
    state: snapshot.state,
    revision: snapshot.revision,
    historyFailed,
    legacy,
    isSaving,
    reload,
    save: (state: HarvestState) => write('PUT', state),
    clear: () => write('DELETE', emptyState),
    clearLegacy: () => {
      try {
        localStorage.removeItem(LEGACY_KEY);
      } catch {
        // Storage blocked: nothing to remove
      }
      setLegacy(null);
    },
  };
}

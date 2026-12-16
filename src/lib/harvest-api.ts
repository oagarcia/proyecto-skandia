// Contract shared by /api/harvest and the panel. See src/specs/api/harvest-route.spec.md
import type { HarvestSettings } from '@/config/harvest-settings';
import type { Contract } from './holdings';

export const MAX_BODY_LENGTH = 100_000;

export interface HarvestState {
  contracts: Contract[];
  settings: HarvestSettings;
}

export type HarvestErrorCode =
  | 'rate-limited' | 'not-configured' | 'signed-out' | 'invalid' | 'conflict' | 'unreadable' | 'internal';

/** What a save did to the history of contracts */
export type HistoryResult = 'updated' | 'unchanged' | 'failed';

export interface NotificationStatus {
  /** Null when push is not configured on the server */
  pushPublicKey: string | null;
  emailEnabled: boolean;
  /** SHA-256 of each registered endpoint */
  deviceIds: string[];
  /** ISO date of the last daily check that could evaluate the portfolio */
  checkedAt: string | null;
}

/** Written by the daily check, encrypted */
export interface HarvestNotice {
  checkedAt: string;
  /** Date each alert was last sent, per channel */
  notified: { push?: Record<string, string>; email?: Record<string, string> };
}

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

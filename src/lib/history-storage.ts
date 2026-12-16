import { buildCapture, updateDay, type HistoryDay } from './contract-history';
import { getColombiaDate } from './harvest-alerts';
import { decryptJson, encryptJson } from './harvest-crypto';
import { insertDay, loadDay, loadHistory, saveDay } from './harvest-store';
import type { CatalogFund, Contract } from './holdings';

// 🛡️ SENTINEL: The date is authenticated with the owner, so a row moved to another day cannot be decrypted.
const context = (owner: string, date: string) => `${owner}|${date}`;
const seal = (day: HistoryDay, owner: string) => encryptJson(day, context(owner, day.date));
const open = (payload: string, owner: string, date: string) => decryptJson(payload, context(owner, date)) as HistoryDay;

/** Daily record. Never replaces one that already exists. */
export async function recordMorning(owner: string, contracts: Contract[], funds: CatalogFund[]): Promise<void> {
  const date = getColombiaDate();
  const before = buildCapture(contracts, funds, new Date().toISOString());
  await insertDay(owner, date, seal({ date, before }, owner));
}

/** Adds a change made during the day to today's record. */
export async function recordChange(
  owner: string, previous: Contract[], next: Contract[], funds: CatalogFund[],
): Promise<void> {
  const date = getColombiaDate();
  const takenAt = new Date().toISOString();
  const stored = await loadDay(owner, date);
  const day = updateDay(
    stored ? open(stored, owner, date) : null,
    date,
    previous.length > 0 ? buildCapture(previous, funds, takenAt) : null,
    buildCapture(next, funds, takenAt),
  );
  await saveDay(owner, date, seal(day, owner));
}

export async function readHistory(owner: string, from: string, to: string): Promise<HistoryDay[]> {
  const rows = await loadHistory(owner, from, to);
  return rows.map(({ date, payload }) => open(payload, owner, date));
}

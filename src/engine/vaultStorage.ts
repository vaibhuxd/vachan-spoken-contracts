import { SpokenContract } from '../types/vachan';

/**
 * Offline-First Vault Storage (IndexedDB + localStorage mirror)
 * Stores sealed Spoken Contracts, offline pending-seal queue,
 * and computes the contractor's portable Spoken Credit History score.
 */

const DB_NAME = 'vachan_vault_db';
const STORE_NAME = 'contracts';
const DB_VERSION = 1;
const LS_FALLBACK_KEY = 'vachan_contracts_v1';

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'contractId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveContractToVault(contract: SpokenContract): Promise<void> {
  const db = await openVaultDb();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(contract);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  try {
    const existing = getLocalStorageContracts().filter(
      (c) => c.contractId !== contract.contractId
    );
    existing.unshift(contract);
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(existing.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

function getLocalStorageContracts(): SpokenContract[] {
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as SpokenContract[]) : [];
  } catch {
    return [];
  }
}

export async function loadContractsFromVault(): Promise<SpokenContract[]> {
  const db = await openVaultDb();
  if (db) {
    const items = await new Promise<SpokenContract[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SpokenContract[]) || []);
      req.onerror = () => resolve([]);
    });
    if (items.length > 0) {
      return items.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
    }
  }
  return getLocalStorageContracts();
}

export interface SpokenCreditSummary {
  totalContracts: number;
  sealedContracts: number;
  pendingOfflineContracts: number;
  verifiedVolumeInr: number;
  trustScore: number;
  tierLabel: string;
}

export function computeSpokenCreditSummary(contracts: SpokenContract[]): SpokenCreditSummary {
  const sealed = contracts.filter((c) => c.status === 'SEALED');
  const pending = contracts.filter((c) => c.status === 'PENDING_SYNC');
  const verifiedVolumeInr = sealed.reduce((sum, c) => sum + (c.totalAmountInr || 0), 0);

  // Portable spoken trust score (starts at 620, scales with verified sealed contracts)
  const trustScore = Math.min(900, 620 + sealed.length * 38 + Math.min(90, Math.floor(verifiedVolumeInr / 10000) * 5));
  const tierLabel =
    sealed.length >= 5
      ? 'Bank-Ready Spoken Ledger'
      : sealed.length >= 2
      ? 'Verified Local Pro'
      : sealed.length === 1
      ? 'First Vachan Sealed'
      : 'Ready to Seal First Deal';

  return {
    totalContracts: contracts.length,
    sealedContracts: sealed.length,
    pendingOfflineContracts: pending.length,
    verifiedVolumeInr,
    trustScore,
    tierLabel,
  };
}

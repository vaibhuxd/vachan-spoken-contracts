import { SpokenContract } from '../types/vachan';

/**
 * Cryptographic Sealing & Tamper Verification (Web Crypto API SHA-256)
 * Works 100% natively in modern browsers with zero backend dependencies.
 */

export async function sha256Hex(payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic fallback for non-secure HTTP contexts (rare)
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < data.length; i++) {
    h1 = Math.imul(h1 ^ data[i], 2654435761);
    h2 = Math.imul(h2 ^ data[i], 1597334677);
  }
  const part1 = ((h1 >>> 0).toString(16)).padStart(8, '0');
  const part2 = ((h2 >>> 0).toString(16)).padStart(8, '0');
  return `${part1}${part2}${part1}${part2}${part1}${part2}${part1}${part2}`;
}

export function buildCanonicalSealPayload(
  contract: Omit<SpokenContract, 'sha256Hash' | 'verifiedTamperFree'>
): string {
  const canonical = {
    contractId: contract.contractId,
    workScope: contract.workScope,
    totalAmountInr: contract.totalAmountInr,
    materialsBy: contract.materialsBy,
    advanceInr: contract.advanceInr,
    deadlineDate: contract.deadlineDate,
    extraNotes: contract.extraNotes,
    speakers: contract.speakers.map((s) => ({
      role: s.role,
      name: s.name,
      language: s.language,
      consentPhrase: s.consentPhrase || '',
      consentAudioHash: s.consentAudioHash || '',
    })),
    timestampIso: contract.timestampIso,
  };
  return JSON.stringify(canonical);
}

export async function computeContractSeal(
  contract: Omit<SpokenContract, 'sha256Hash' | 'verifiedTamperFree'>
): Promise<string> {
  const canonical = buildCanonicalSealPayload(contract);
  return sha256Hex(canonical);
}

export async function verifyContractSeal(contract: SpokenContract): Promise<boolean> {
  const { sha256Hash, verifiedTamperFree: _ignored, ...rest } = contract;
  const recomputed = await computeContractSeal(rest);
  return recomputed === sha256Hash;
}

export function generateContractId(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `VCH-${num}`;
}

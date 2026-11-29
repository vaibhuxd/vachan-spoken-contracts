import { SpokenContract } from '../types/vachan';
import { formatInr } from './indianNumeralParser';

/**
 * WhatsApp Share (wa.me), UPI Milestone Payment Deep Link (upi://pay),
 * and Downloadable Tamper-Proof Contract JSON Certificate.
 */

export function buildWhatsAppShareUrl(contract: SpokenContract): string {
  const summaryLines = Object.entries(contract.summariesByLang)
    .map(([lang, text]) => `[${lang.toUpperCase()}] ${text}`)
    .join('\n\n');

  const message = [
    `VACHAN — SPOKEN CONTRACT (${contract.contractId})`,
    `Status: ${contract.status === 'SEALED' ? 'CRYPTOGRAPHICALLY SEALED' : 'PENDING SYNC'}`,
    `--------------------------------`,
    `Work: ${contract.workScope}`,
    `Total: ${formatInr(contract.totalAmountInr)}`,
    `Materials: ${contract.materialsBy}`,
    `Advance Today: ${formatInr(contract.advanceInr)}`,
    `Deadline: ${contract.deadlineDate}`,
    `--------------------------------`,
    summaryLines,
    `--------------------------------`,
    `Timestamp: ${new Date(contract.timestampIso).toLocaleString('en-IN')}`,
    `SHA-256 Proof: ${contract.sha256Hash.slice(0, 24)}...`,
    `Verified by Vachan — Voice-First Trust Protocol`,
  ].join('\n');

  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildUpiMilestoneUrl(contract: SpokenContract): string {
  const payable = contract.advanceInr > 0 ? contract.advanceInr : contract.totalAmountInr;
  const contractor = contract.speakers.find((s) => s.role === 'contractor')?.name || 'VachanContractor';
  const note = `Vachan ${contract.contractId} ${contract.workScope}`;
  return `upi://pay?pa=vachan.demo@upi&pn=${encodeURIComponent(contractor)}&am=${payable}&cu=INR&tn=${encodeURIComponent(note)}`;
}

export function downloadContractProofJson(contract: SpokenContract) {
  const blob = new Blob([JSON.stringify(contract, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${contract.contractId}-spoken-contract.json`;
  a.click();
  URL.revokeObjectURL(url);
}

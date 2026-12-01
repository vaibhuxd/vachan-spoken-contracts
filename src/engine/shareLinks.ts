import { SpokenContract } from '../types/vachan';
import { formatInr } from './indianNumeralParser';

/**
 * WhatsApp Share (wa.me), Dedicated Prototype Payment Page URL,
 * and Pure-Client Selectable-Text PDF Certificate Generator (PDF 1.4).
 */

export function buildWhatsAppShareUrl(contract: SpokenContract): string {
  const summaryLines = Object.entries(contract.summariesByLang)
    .map(([lang, text]) => `[${lang.toUpperCase()}] ${text}`)
    .join('\n\n');

  const message = [
    `VACHAN — SPOKEN CONTRACT (${contract.contractId})`,
    `Status: ${contract.status === 'SEALED' ? 'CRYPTOGRAPHICALLY SEALED' : 'PENDING SYNC'}`,
    `--------------------------------`,
    `Work / Deal: ${contract.workScope}`,
    `Total: ${formatInr(contract.totalAmountInr)}`,
    `Materials / Terms: ${contract.materialsBy}`,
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

/**
 * Opens the dedicated prototype payment notice page instead of a dead desktop `upi://` URI.
 */
export function buildPaymentPrototypeUrl(contract: SpokenContract): string {
  const payable = contract.advanceInr > 0 ? contract.advanceInr : contract.totalAmountInr;
  const contractor =
    contract.speakers.find((s) => s.role === 'contractor')?.name || 'Party 2';
  const qs = new URLSearchParams({
    id: contract.contractId,
    amount: String(payable),
    scope: contract.workScope,
    payee: contractor,
  });
  return `/payment-prototype.html?${qs.toString()}`;
}

function toPdfSafeAscii(input: string): string {
  return input
    .replace(/₹/g, 'INR ')
    .replace(/[—–]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapAsciiLine(text: string, maxChars = 76): string[] {
  const clean = toPdfSafeAscii(text);
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a real, standards-compliant PDF 1.4 binary document with selectable text
 * (zero external PDF library needed, instant download in every browser).
 */
export function buildContractCertificatePdfBytes(contract: SpokenContract): Uint8Array {
  const lines: Array<{ text: string; size: number; bold?: boolean; gap?: number }> = [
    { text: 'VACHAN - SPOKEN CONTRACT CERTIFICATE', size: 17, bold: true, gap: 22 },
    {
      text: `Contract ID: ${contract.contractId}   |   Status: ${contract.status}   |   Date: ${new Date(contract.timestampIso).toLocaleString('en-IN')}`,
      size: 10,
      gap: 20,
    },
    { text: '------------------------------------------------------------------------------', size: 10, gap: 16 },
    { text: 'AGREED TERMS', size: 12, bold: true, gap: 18 },
    { text: `Work / Deal Scope : ${contract.workScope}`, size: 11, gap: 16 },
    { text: `Total Amount      : INR ${contract.totalAmountInr.toLocaleString('en-IN')}`, size: 11, gap: 16 },
    { text: `Materials / Terms : ${contract.materialsBy}`, size: 11, gap: 16 },
    { text: `Advance Today     : INR ${contract.advanceInr.toLocaleString('en-IN')}`, size: 11, gap: 16 },
    { text: `Deadline          : ${contract.deadlineDate}`, size: 11, gap: 20 },
  ];

  if (contract.extraNotes.length > 0) {
    lines.push({ text: `Additional Notes  : ${contract.extraNotes.join('; ')}`, size: 10, gap: 18 });
  }

  lines.push({ text: '------------------------------------------------------------------------------', size: 10, gap: 16 });
  lines.push({ text: 'PLAIN-LANGUAGE SUMMARY', size: 12, bold: true, gap: 18 });

  for (const [lang, summary] of Object.entries(contract.summariesByLang)) {
    if (!summary) continue;
    for (const wrapped of wrapAsciiLine(`[${lang.toUpperCase()}] ${summary}`, 78)) {
      lines.push({ text: wrapped, size: 10, gap: 14 });
    }
    lines.push({ text: '', size: 8, gap: 6 });
  }

  lines.push({ text: '------------------------------------------------------------------------------', size: 10, gap: 16 });
  lines.push({ text: 'DUAL SPOKEN CONSENT RECORD', size: 12, bold: true, gap: 18 });
  for (const sp of contract.speakers) {
    lines.push({
      text: `${sp.name} (${sp.role.toUpperCase()}, ${sp.language.toUpperCase()}): "${sp.consentPhrase || 'Agreed aloud'}"`,
      size: 10,
      gap: 15,
    });
  }

  lines.push({ text: '', size: 8, gap: 8 });
  lines.push({ text: '------------------------------------------------------------------------------', size: 10, gap: 16 });
  lines.push({ text: 'CRYPTOGRAPHIC INTEGRITY PROOF (SHA-256)', size: 12, bold: true, gap: 18 });
  lines.push({ text: contract.sha256Hash, size: 9, gap: 18 });
  lines.push({
    text: 'Generated by Vachan (Voice-First Spoken Contracts Prototype). Payment gateway not attached.',
    size: 9,
    gap: 14,
  });

  // Build PDF content stream
  let y = 785;
  const cmds: string[] = [];
  for (const item of lines) {
    if (y < 52) break;
    if (item.text) {
      const fontRef = item.bold ? '/F2' : '/F1';
      cmds.push(`BT ${fontRef} ${item.size} Tf 48 ${y} Td (${toPdfSafeAscii(item.text)}) Tj ET`);
    }
    y -= item.gap || 15;
  }
  const streamContent = cmds.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export function downloadContractProofPdf(contract: SpokenContract) {
  const bytes = buildContractCertificatePdfBytes(contract);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${contract.contractId}-Spoken-Contract.pdf`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

import React, { useState } from 'react';
import {
  ShieldCheck,
  Share2,
  IndianRupee,
  Volume2,
  Download,
  CheckCircle2,
  WifiOff,
  Lock,
} from 'lucide-react';
import { SpokenContract, SUPPORTED_LANGUAGES } from '../types/vachan';
import { formatInr } from '../engine/indianNumeralParser';
import {
  buildPaymentPrototypeUrl,
  buildWhatsAppShareUrl,
  downloadContractProofPdf,
} from '../engine/shareLinks';
import { verifyContractSeal } from '../engine/cryptoSeal';

interface SealedContractCardProps {
  contract: SpokenContract;
  onReplaySummary: (contract: SpokenContract) => void;
  onStartNew: () => void;
}

export const SealedContractCard: React.FC<SealedContractCardProps> = ({
  contract,
  onReplaySummary,
  onStartNew,
}) => {
  const [verifiedState, setVerifiedState] = useState<'idle' | 'valid' | 'tampered'>('idle');

  const handleVerifyHash = async () => {
    const ok = await verifyContractSeal(contract);
    setVerifiedState(ok ? 'valid' : 'tampered');
  };

  const whatsappUrl = buildWhatsAppShareUrl(contract);
  const paymentPageUrl = buildPaymentPrototypeUrl(contract);

  return (
    <div className={`sealed-card ${contract.status === 'PENDING_SYNC' ? 'pending-sync' : ''}`}>
      <div className="sealed-top">
        <div className="sealed-badge-group">
          {contract.status === 'SEALED' ? (
            <span className="sealed-pill">
              <ShieldCheck size={15} /> SEALED · {contract.contractId}
            </span>
          ) : (
            <span className="sealed-pill offline">
              <WifiOff size={15} /> OFFLINE QUEUED · {contract.contractId}
            </span>
          )}
          <span className="sealed-time">
            {new Date(contract.timestampIso).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
        <button type="button" className="mini-action-btn" onClick={onStartNew}>
          + New Vachan
        </button>
      </div>

      {/* Bilingual Summaries */}
      <div className="bilingual-summaries">
        {Object.entries(contract.summariesByLang).map(([langCode, summary]) => {
          const info = SUPPORTED_LANGUAGES[langCode as keyof typeof SUPPORTED_LANGUAGES];
          return (
            <div key={langCode} className="summary-block">
              <span className="summary-lang-tag">{info?.nativeLabel || langCode.toUpperCase()}</span>
              <p className="summary-text">{summary}</p>
            </div>
          );
        })}
      </div>

      {/* Dual Spoken Consent Proofs */}
      <div className="consent-clips-row">
        {contract.speakers.map((sp) => (
          <div key={sp.role} className="consent-chip">
            <div className="consent-chip-head">
              <CheckCircle2 size={14} className="check-icon" />
              <strong>{sp.name}</strong>
              <span className="role-mini">{sp.role}</span>
            </div>
            <p className="consent-phrase">&ldquo;{sp.consentPhrase || 'Manzoor hai'}&rdquo;</p>
            {sp.consentAudioDataUrl && (
              <audio controls src={sp.consentAudioDataUrl} className="mini-audio-player" />
            )}
          </div>
        ))}
      </div>

      {/* SHA-256 Tamper-Proof Proof Box */}
      <div className="hash-box">
        <div className="hash-row">
          <span className="hash-label">
            <Lock size={13} /> SHA-256 Cryptographic Seal
          </span>
          <button type="button" className="verify-btn" onClick={handleVerifyHash}>
            {verifiedState === 'valid'
              ? '✓ Verified Tamper-Free'
              : verifiedState === 'tampered'
              ? '✗ Hash Mismatch'
              : 'Verify Integrity'}
          </button>
        </div>
        <code className="hash-value">{contract.sha256Hash}</code>
      </div>

      {/* Action Buttons: Replay, WhatsApp, UPI Milestone, Download JSON */}
      <div className="sealed-actions">
        <button
          type="button"
          className="action-btn replay"
          onClick={() => onReplaySummary(contract)}
        >
          <Volume2 size={16} /> Replay Aloud
        </button>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="action-btn whatsapp"
        >
          <Share2 size={16} /> Share on WhatsApp
        </a>
        <a
          href={paymentPageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="action-btn upi"
        >
          <IndianRupee size={16} /> Pay {formatInr(contract.advanceInr > 0 ? contract.advanceInr : contract.totalAmountInr)}
        </a>
        <button
          type="button"
          className="action-btn json"
          onClick={() => downloadContractProofPdf(contract)}
        >
          <Download size={16} /> Download PDF
        </button>
      </div>
    </div>
  );
};

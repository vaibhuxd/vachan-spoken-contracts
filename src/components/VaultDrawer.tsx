import React from 'react';
import { Award, ShieldCheck, Volume2, WifiOff, X } from 'lucide-react';
import { SpokenContract } from '../types/vachan';
import { computeSpokenCreditSummary } from '../engine/vaultStorage';
import { formatInr } from '../engine/indianNumeralParser';

interface VaultDrawerProps {
  isOpen: boolean;
  contracts: SpokenContract[];
  onClose: () => void;
  onSelectContract: (c: SpokenContract) => void;
  onReplayContract: (c: SpokenContract) => void;
}

export const VaultDrawer: React.FC<VaultDrawerProps> = ({
  isOpen,
  contracts,
  onClose,
  onSelectContract,
  onReplayContract,
}) => {
  if (!isOpen) return null;

  const credit = computeSpokenCreditSummary(contracts);

  return (
    <div className="vault-overlay" onClick={onClose}>
      <div className="vault-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="vault-header">
          <div>
            <h3>Spoken Credit Ledger &amp; Vault</h3>
            <p>Stored offline in IndexedDB · Portable proof-of-work</p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close vault">
            <X size={18} />
          </button>
        </div>

        {/* Spoken Credit Identity Card */}
        <div className="credit-card">
          <div className="credit-score-row">
            <div>
              <span className="credit-kicker">
                <Award size={14} /> Vachan Spoken Trust Score
              </span>
              <div className="credit-score-val">{credit.trustScore} <span>/ 900</span></div>
              <span className="credit-tier">{credit.tierLabel}</span>
            </div>
            <div className="credit-stats">
              <div>
                <strong>{credit.sealedContracts}</strong>
                <span>Sealed Deals</span>
              </div>
              <div>
                <strong>{formatInr(credit.verifiedVolumeInr)}</strong>
                <span>Verified Volume</span>
              </div>
            </div>
          </div>
        </div>

        <div className="vault-list">
          {contracts.length === 0 ? (
            <p className="vault-empty">
              No Spoken Contracts yet. Tap the orb or run the Kitchen Deal walkthrough to seal your first Vachan.
            </p>
          ) : (
            contracts.map((c) => (
              <div key={c.contractId} className="vault-item" onClick={() => onSelectContract(c)}>
                <div className="vault-item-top">
                  <span className="vault-id">
                    {c.status === 'SEALED' ? <ShieldCheck size={14} /> : <WifiOff size={14} />}
                    {c.contractId} · {c.workScope}
                  </span>
                  <strong>{formatInr(c.totalAmountInr)}</strong>
                </div>
                <div className="vault-item-meta">
                  <span>{c.deadlineDate}</span>
                  <span>Advance {formatInr(c.advanceInr)}</span>
                  <button
                    type="button"
                    className="vault-play-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReplayContract(c);
                    }}
                  >
                    <Volume2 size={13} /> Hear
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { CheckCircle2, AlertCircle, Calendar, IndianRupee, Hammer, Package, Wallet } from 'lucide-react';
import { ContractTerms, DisambiguationPrompt, LoopholeQuestion } from '../types/vachan';
import { formatInr } from '../engine/indianNumeralParser';

interface ContractCardProps {
  terms: ContractTerms;
  highlightedFields: string[];
  activeLoopholes: LoopholeQuestion[];
  disambiguation: DisambiguationPrompt | null;
  onResolveDisambiguation: (amount: number) => void;
}

export const ContractCard: React.FC<ContractCardProps> = ({
  terms,
  highlightedFields,
  activeLoopholes,
  disambiguation,
  onResolveDisambiguation,
}) => {
  const fields = [
    {
      key: 'workScope',
      label: 'Work Scope',
      value: terms.workScope || 'Listening for work...',
      filled: Boolean(terms.workScope),
      icon: <Hammer size={15} />,
    },
    {
      key: 'totalAmountInr',
      label: 'Total Price',
      value: formatInr(terms.totalAmountInr),
      filled: terms.totalAmountInr !== null,
      icon: <IndianRupee size={15} />,
    },
    {
      key: 'materialsBy',
      label: 'Materials',
      value: terms.materialsBy || 'Who buys materials?',
      filled: Boolean(terms.materialsBy),
      icon: <Package size={15} />,
    },
    {
      key: 'advanceInr',
      label: 'Advance Today',
      value: terms.advanceInr !== null ? formatInr(terms.advanceInr) : 'Pending advance',
      filled: terms.advanceInr !== null,
      icon: <Wallet size={15} />,
    },
    {
      key: 'deadlineDate',
      label: 'Deadline',
      value: terms.deadlineDate || 'Completion date?',
      filled: Boolean(terms.deadlineDate),
      icon: <Calendar size={15} />,
    },
  ];

  const filledCount = fields.filter((f) => f.filled).length;

  return (
    <div className="contract-live-card">
      <div className="card-header-row">
        <div>
          <h2 className="card-title">Live Spoken Contract</h2>
          <p className="card-subtitle">Auto-filled by voice · Zero typing required</p>
        </div>
        <span className="slot-counter">{filledCount}/5 Terms</span>
      </div>

      {/* Low-confidence number guard banner (< 0.85) */}
      {disambiguation && (
        <div className="disambiguation-banner">
          <div className="banner-head">
            <AlertCircle size={16} />
            <span>
              Low ASR Confidence ({Math.round(disambiguation.confidence * 100)}%) — Never Auto-Accepted
            </span>
          </div>
          <p className="banner-quote">&ldquo;{disambiguation.spokenPrompt}&rdquo;</p>
          <p className="banner-gloss">{disambiguation.englishGloss}</p>
          <div className="disambiguation-actions">
            <button
              type="button"
              className="choice-btn primary"
              onClick={() => onResolveDisambiguation(disambiguation.heardAmount)}
            >
              Confirm ₹{disambiguation.heardAmount.toLocaleString('en-IN')}
            </button>
            <button
              type="button"
              className="choice-btn secondary"
              onClick={() => onResolveDisambiguation(disambiguation.alternativeAmount)}
            >
              Change to ₹{disambiguation.alternativeAmount.toLocaleString('en-IN')}
            </button>
          </div>
        </div>
      )}

      {/* Active loophole alert */}
      {activeLoopholes.length > 0 && !disambiguation && (
        <div className="loophole-banner">
          <div className="banner-head">
            <AlertCircle size={15} />
            <span>Loophole Caught Aloud</span>
          </div>
          <p className="banner-quote">&ldquo;{activeLoopholes[0].questionHi}&rdquo;</p>
          <p className="banner-gloss">{activeLoopholes[0].questionEn}</p>
        </div>
      )}

      <div className="fields-grid">
        {fields.map((f) => {
          const isHighlighted = highlightedFields.includes(f.key);
          return (
            <div
              key={f.key}
              className={`field-tile ${f.filled ? 'filled' : 'empty'} ${isHighlighted ? 'flash-green' : ''}`}
            >
              <div className="field-label">
                {f.icon}
                <span>{f.label}</span>
                {f.filled && <CheckCircle2 size={13} className="check-icon" />}
              </div>
              <div className="field-value">{f.value}</div>
            </div>
          );
        })}
      </div>

      {terms.extraNotes.length > 0 && (
        <div className="extra-notes-row">
          {terms.extraNotes.map((note) => (
            <span key={note} className="note-tag">
              ✓ {note}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

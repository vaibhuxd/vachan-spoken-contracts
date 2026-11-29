import React from 'react';
import { Mic, MicOff, ShieldCheck, Volume2, AlertTriangle, Sparkles } from 'lucide-react';
import { OrbVisualState, VachanState } from '../types/vachan';

interface VoiceOrbProps {
  orbState: OrbVisualState;
  vachanState: VachanState;
  waveform: number[];
  isMicActive: boolean;
  isSpeechLive: boolean;
  interimText: string;
  onTap: () => void;
  statusLine: string;
  subHint: string;
}

const ORB_PALETTE: Record<
  OrbVisualState,
  { ring: string; core: string; glow: string; badge: string }
> = {
  Idle: {
    ring: 'rgba(249, 115, 22, 0.35)',
    core: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
    glow: '0 0 42px rgba(249, 115, 22, 0.42)',
    badge: 'Tap to Start Spoken Contract',
  },
  Listening: {
    ring: 'rgba(16, 185, 129, 0.45)',
    core: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    glow: '0 0 54px rgba(16, 185, 129, 0.55)',
    badge: 'Listening Continuously · Speak Naturally',
  },
  Thinking: {
    ring: 'rgba(139, 92, 246, 0.45)',
    core: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
    glow: '0 0 48px rgba(139, 92, 246, 0.5)',
    badge: 'Checking Terms & Loopholes',
  },
  Speaking: {
    ring: 'rgba(6, 182, 212, 0.48)',
    core: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)',
    glow: '0 0 52px rgba(6, 182, 212, 0.52)',
    badge: 'Vachan Speaking · Tap Orb to Interrupt',
  },
  Warning: {
    ring: 'rgba(245, 158, 11, 0.6)',
    core: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    glow: '0 0 56px rgba(245, 158, 11, 0.62)',
    badge: 'Attention Needed · Noise or Clarification',
  },
  Sealed: {
    ring: 'rgba(234, 179, 8, 0.55)',
    core: 'linear-gradient(135deg, #eab308 0%, #10b981 100%)',
    glow: '0 0 56px rgba(16, 185, 129, 0.55)',
    badge: 'Vachan Cryptographically Sealed',
  },
};

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  orbState,
  vachanState,
  waveform,
  isMicActive,
  isSpeechLive,
  interimText,
  onTap,
  statusLine,
  subHint,
}) => {
  const palette = ORB_PALETTE[orbState];

  const renderIcon = () => {
    if (orbState === 'Sealed') return <ShieldCheck size={42} strokeWidth={2.2} />;
    if (orbState === 'Warning') return <AlertTriangle size={40} strokeWidth={2.2} />;
    if (orbState === 'Speaking') return <Volume2 size={40} strokeWidth={2.2} />;
    if (orbState === 'Thinking') return <Sparkles size={40} strokeWidth={2.2} />;
    if (orbState === 'Listening') return <Mic size={42} strokeWidth={2.2} />;
    return isMicActive ? <Mic size={42} strokeWidth={2.2} /> : <MicOff size={38} strokeWidth={2} />;
  };

  return (
    <div className="orb-section">
      <div className="state-pill-row">
        <span className={`state-chip state-${orbState.toLowerCase()}`}>
          {vachanState} · {palette.badge}
        </span>
        {isSpeechLive && orbState !== 'Speaking' && (
          <span className="mic-live-badge">
            <span className="live-dot" /> Mic Live
          </span>
        )}
      </div>

      <div className="orb-wrapper">
        <div
          className={`orb-pulse-ring ${orbState === 'Listening' || orbState === 'Speaking' || orbState === 'Warning' ? 'pulsing' : ''}`}
          style={{ borderColor: palette.ring }}
        />
        <div
          className={`orb-pulse-ring outer ${orbState === 'Listening' || orbState === 'Warning' ? 'pulsing-slow' : ''}`}
          style={{ borderColor: palette.ring }}
        />

        <button
          type="button"
          className="voice-orb-btn"
          onClick={onTap}
          aria-label="Vachan Voice Orb"
          style={{
            background: palette.core,
            boxShadow: palette.glow,
          }}
        >
          {renderIcon()}
        </button>
      </div>

      {/* Live 16-bar acoustic waveform */}
      <div className="waveform-bars" aria-hidden="true">
        {waveform.map((v, idx) => (
          <span
            key={idx}
            className="wave-bar"
            style={{
              height: `${Math.max(6, Math.round(v * 34))}px`,
              backgroundColor:
                orbState === 'Warning'
                  ? '#f59e0b'
                  : orbState === 'Speaking'
                  ? '#38bdf8'
                  : orbState === 'Sealed'
                  ? '#10b981'
                  : orbState === 'Listening'
                  ? '#34d399'
                  : '#64748b',
            }}
          />
        ))}
      </div>

      {/* Live word-by-word interim caption so you see the mic continuously hearing you */}
      {interimText && (
        <div className="interim-caption-pill">
          <span className="interim-label">Hearing live:</span> &ldquo;{interimText}&rdquo;
        </div>
      )}

      <p className="orb-status-line">{statusLine}</p>
      <p className="orb-sub-hint">{subHint}</p>
    </div>
  );
};

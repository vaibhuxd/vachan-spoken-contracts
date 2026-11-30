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

/**
 * Pure Porcelain / Obsidian / Botanical Emerald / Crisp Crimson Palette
 * (Zero blue, zero yellow, zero orange)
 */
const ORB_PALETTE: Record<
  OrbVisualState,
  { ring: string; core: string; glow: string; badge: string }
> = {
  Idle: {
    ring: 'rgba(17, 24, 22, 0.22)',
    core: 'linear-gradient(145deg, #181c1a 0%, #090c0b 100%)',
    glow: '0 20px 44px rgba(11, 18, 16, 0.28)',
    badge: 'Tap to Start Spoken Contract',
  },
  Listening: {
    ring: 'rgba(225, 29, 72, 0.42)',
    core: 'linear-gradient(145deg, #f43f5e 0%, #be123c 100%)',
    glow: '0 20px 48px rgba(225, 29, 72, 0.38)',
    badge: 'Recording Continuously · Speak Naturally',
  },
  Thinking: {
    ring: 'rgba(24, 24, 27, 0.3)',
    core: 'linear-gradient(145deg, #27272a 0%, #09090b 100%)',
    glow: '0 18px 42px rgba(24, 24, 27, 0.3)',
    badge: 'Checking Terms & Loopholes',
  },
  Speaking: {
    ring: 'rgba(5, 150, 105, 0.44)',
    core: 'linear-gradient(145deg, #10b981 0%, #047857 100%)',
    glow: '0 20px 48px rgba(5, 150, 105, 0.36)',
    badge: 'Vachan Speaking · Tap Orb to Interrupt',
  },
  Warning: {
    ring: 'rgba(220, 38, 38, 0.5)',
    core: 'linear-gradient(145deg, #ef4444 0%, #991b1b 100%)',
    glow: '0 22px 50px rgba(220, 38, 38, 0.42)',
    badge: 'Attention Needed · Noise or Clarification',
  },
  Sealed: {
    ring: 'rgba(4, 120, 87, 0.45)',
    core: 'linear-gradient(145deg, #059669 0%, #065f46 100%)',
    glow: '0 22px 52px rgba(4, 120, 87, 0.4)',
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
    if (orbState === 'Sealed') return <ShieldCheck size={42} strokeWidth={2.1} />;
    if (orbState === 'Warning') return <AlertTriangle size={40} strokeWidth={2.1} />;
    if (orbState === 'Speaking') return <Volume2 size={40} strokeWidth={2.1} />;
    if (orbState === 'Thinking') return <Sparkles size={40} strokeWidth={2.1} />;
    if (orbState === 'Listening') return <Mic size={42} strokeWidth={2.1} />;
    return isMicActive ? <Mic size={42} strokeWidth={2.1} /> : <MicOff size={38} strokeWidth={2} />;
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
              height: `${Math.max(6, Math.round(v * 32))}px`,
              backgroundColor:
                orbState === 'Warning'
                  ? '#dc2626'
                  : orbState === 'Listening'
                  ? '#e11d48'
                  : orbState === 'Speaking' || orbState === 'Sealed'
                  ? '#059669'
                  : '#94a39e',
            }}
          />
        ))}
      </div>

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

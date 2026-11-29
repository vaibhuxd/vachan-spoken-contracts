import { LanguageCode } from '../types/vachan';

/**
 * Web Audio API Acoustic Engine, Live Noise/SNR Analyzer, MediaRecorder Consent Capture,
 * Bulletproof Continuous Speech Listener (interim captions + auto-heal + pause buffering),
 * and Studio-Quality Neural TTS Playback (ElevenLabs -> Zero-Key Neural Indian -> Browser Fallback)
 * with instant 200ms barge-in.
 */

export interface AudioMetrics {
  rms: number;
  noiseDb: number;
  isTooNoisy: boolean;
  waveform: number[];
}

export type VoiceGender = 'female' | 'male';

export interface TtsConfig {
  gender: VoiceGender;
  elevenLabsKey?: string;
  elevenLabsVoiceId?: string;
}

export interface TtsPlaybackResult {
  provider: 'elevenlabs' | 'neural-indian' | 'browser-fallback' | 'muted';
  voiceName: string;
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAudioResolver: (() => void) | null = null;
let activeAbortController: AbortController | null = null;

export function stopSpeakingNow() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (activeAudioResolver) {
    const res = activeAudioResolver;
    activeAudioResolver = null;
    res();
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function speakWithBrowserFallback(text: string, lang: LanguageCode): Promise<TtsPlaybackResult> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve({ provider: 'browser-fallback', voiceName: 'Text Only' });
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const localeMap: Record<LanguageCode, string> = {
      hi: 'hi-IN',
      en: 'en-IN',
      mr: 'mr-IN',
      ta: 'ta-IN',
      te: 'te-IN',
      bn: 'bn-IN',
      kn: 'kn-IN',
    };
    utterance.lang = localeMap[lang] || 'hi-IN';
    utterance.rate = 0.98;

    const voices = window.speechSynthesis.getVoices();
    const matchingVoice =
      voices.find((v) => v.lang.toLowerCase() === utterance.lang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().includes('in'));
    if (matchingVoice) utterance.voice = matchingVoice;

    utterance.onend = () =>
      resolve({ provider: 'browser-fallback', voiceName: matchingVoice?.name || 'Browser Voice' });
    utterance.onerror = () =>
      resolve({ provider: 'browser-fallback', voiceName: 'Browser Voice' });

    window.speechSynthesis.speak(utterance);
  });
}

/**
 * Primary Neural Speech Playback:
 * Calls POST /api/tts (ElevenLabs Multilingual v2 if key set -> Zero-Key Neural Indian Voices)
 * and plays crisp studio MP3 audio. Falls back gracefully to browser synthesis only if offline.
 */
export async function speakAloud(
  spokenText: string,
  lang: LanguageCode,
  options: {
    muted?: boolean;
    offline?: boolean;
    ttsConfig?: TtsConfig;
    onStart?: (meta: TtsPlaybackResult) => void;
    onEnd?: () => void;
  } = {}
): Promise<TtsPlaybackResult> {
  stopSpeakingNow();

  if (options.muted) {
    const res: TtsPlaybackResult = { provider: 'muted', voiceName: 'Muted' };
    options.onStart?.(res);
    await new Promise((r) => setTimeout(r, 250));
    options.onEnd?.();
    return res;
  }

  // Try neural server TTS unless explicitly simulating offline mode
  if (!options.offline) {
    try {
      const controller = new AbortController();
      activeAbortController = controller;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (options.ttsConfig?.elevenLabsKey?.trim()) {
        headers['x-elevenlabs-key'] = options.ttsConfig.elevenLabsKey.trim();
      }

      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          text: spokenText,
          lang,
          gender: options.ttsConfig?.gender || 'female',
          elevenLabsVoiceId: options.ttsConfig?.elevenLabsVoiceId || undefined,
        }),
      });

      if (resp.ok) {
        const providerHeader = resp.headers.get('X-Vachan-TTS-Provider');
        const voiceHeader = resp.headers.get('X-Vachan-TTS-Voice') || 'Neural Indian';
        const provider: TtsPlaybackResult['provider'] =
          providerHeader === 'elevenlabs' ? 'elevenlabs' : 'neural-indian';
        const meta: TtsPlaybackResult = { provider, voiceName: voiceHeader };

        const blob = await resp.blob();
        if (controller.signal.aborted) {
          options.onEnd?.();
          return meta;
        }

        const audioUrl = URL.createObjectURL(blob);
        activeAudioUrl = audioUrl;
        const audio = new Audio(audioUrl);
        activeAudioEl = audio;

        await new Promise<void>((resolve) => {
          activeAudioResolver = resolve;
          audio.onplay = () => options.onStart?.(meta);
          audio.onended = () => {
            if (activeAudioUrl === audioUrl) {
              URL.revokeObjectURL(audioUrl);
              activeAudioUrl = null;
            }
            if (activeAudioEl === audio) activeAudioEl = null;
            activeAudioResolver = null;
            options.onEnd?.();
            resolve();
          };
          audio.onerror = () => {
            activeAudioResolver = null;
            options.onEnd?.();
            resolve();
          };
          audio.play().catch(() => {
            activeAudioResolver = null;
            options.onEnd?.();
            resolve();
          });
        });

        return meta;
      }
    } catch {
      // Aborted by barge-in or network unavailable -> fall through cleanly
      if (activeAbortController?.signal.aborted) {
        options.onEnd?.();
        return { provider: 'neural-indian', voiceName: 'Interrupted' };
      }
    }
  }

  // Offline / fallback path
  options.onStart?.({ provider: 'browser-fallback', voiceName: 'Offline Browser Voice' });
  const fallbackRes = await speakWithBrowserFallback(spokenText, lang);
  options.onEnd?.();
  return fallbackRes;
}

/**
 * Bulletproof Continuous Speech Recognition Manager
 * Fixes mid-sentence cutoffs and silent drops:
 *  - interimResults = true for real-time captions + activity keepalive
 *  - 1.3s smart breathing-pause accumulator so natural pauses don't chop sentences
 *  - Clean pause/resume around TTS audio so Vachan never hears itself or dies after speaking
 *  - Auto-heals on Chrome's `no-speech` / `aborted` / `onend` events
 */
interface SpeechRecEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string; confidence: number };
  }>;
}

interface SpeechRecInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onsoundstart: (() => void) | null;
  onresult: ((ev: SpeechRecEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export class ContinuousSpeechListener {
  private rec: SpeechRecInstanceLike | null = null;
  private shouldListen = false;
  private pausedForTts = false;
  private isRunning = false;
  private currentLocale = 'hi-IN';

  private finalBuffer = '';
  private bestConfidence = 0.92;
  private commitTimer: number | null = null;
  private restartTimer: number | null = null;

  private callbacks: {
    onInterim: (text: string) => void;
    onCommittedUtterance: (text: string, confidence: number) => void;
    onListeningChange: (active: boolean) => void;
    onActivity: () => void;
    onPermissionError?: (reason: string) => void;
  };

  constructor(callbacks: ContinuousSpeechListener['callbacks']) {
    this.callbacks = callbacks;
  }

  setLocale(locale: string) {
    if (this.currentLocale === locale) return;
    this.currentLocale = locale;
    if (this.shouldListen && !this.pausedForTts && this.rec) {
      try {
        this.rec.stop(); // onend will cleanly restart with new locale
      } catch {
        // ignore
      }
    }
  }

  start(locale?: string) {
    if (locale) this.currentLocale = locale;
    this.shouldListen = true;
    this.pausedForTts = false;
    this.spawnAndStart();
  }

  stop() {
    this.shouldListen = false;
    this.pausedForTts = false;
    this.clearTimers();
    this.finalBuffer = '';
    this.callbacks.onInterim('');
    if (this.rec) {
      try {
        this.rec.onend = null;
        this.rec.stop();
      } catch {
        // ignore
      }
      this.rec = null;
    }
    this.isRunning = false;
    this.callbacks.onListeningChange(false);
  }

  pauseForTts() {
    if (!this.shouldListen) return;
    this.pausedForTts = true;
    this.clearTimers();
    this.finalBuffer = '';
    this.callbacks.onInterim('');
    if (this.rec && this.isRunning) {
      try {
        this.rec.stop();
      } catch {
        // ignore
      }
    }
  }

  resumeAfterTts() {
    if (!this.shouldListen) return;
    this.pausedForTts = false;
    if (this.restartTimer) window.clearTimeout(this.restartTimer);
    this.restartTimer = window.setTimeout(() => {
      if (this.shouldListen && !this.pausedForTts && !this.isRunning) {
        this.spawnAndStart();
      }
    }, 180);
  }

  private clearTimers() {
    if (this.commitTimer) {
      window.clearTimeout(this.commitTimer);
      this.commitTimer = null;
    }
    if (this.restartTimer) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private flushBufferNow() {
    if (this.commitTimer) {
      window.clearTimeout(this.commitTimer);
      this.commitTimer = null;
    }
    const text = this.finalBuffer.trim();
    const conf = this.bestConfidence;
    this.finalBuffer = '';
    this.bestConfidence = 0.92;
    this.callbacks.onInterim('');
    if (text.length > 1) {
      this.callbacks.onCommittedUtterance(text, conf);
    }
  }

  private spawnAndStart() {
    if (!this.shouldListen || this.pausedForTts || this.isRunning) return;

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecInstanceLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecInstanceLike }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      this.callbacks.onListeningChange(false);
      return;
    }

    const rec = new SpeechRecCtor();
    rec.lang = this.currentLocale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.isRunning = true;
      this.callbacks.onListeningChange(true);
    };

    rec.onspeechstart = () => {
      this.callbacks.onActivity();
    };

    rec.onsoundstart = () => {
      this.callbacks.onActivity();
    };

    rec.onresult = (event) => {
      if (this.pausedForTts) return;
      this.callbacks.onActivity();

      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        const conf = res[0]?.confidence || 0.91;

        if (res.isFinal) {
          if (transcript.trim()) {
            this.finalBuffer = `${this.finalBuffer} ${transcript.trim()}`.trim();
            this.bestConfidence = conf > 0 ? conf : 0.91;
          }
        } else {
          interimChunk += transcript;
        }
      }

      const livePreview = `${this.finalBuffer} ${interimChunk}`.trim();
      this.callbacks.onInterim(livePreview);

      // Reset the 1.3s natural-breath commit timer whenever new words arrive
      if (this.commitTimer) window.clearTimeout(this.commitTimer);
      if (this.finalBuffer.length > 0 && interimChunk.trim().length === 0) {
        this.commitTimer = window.setTimeout(() => {
          this.flushBufferNow();
        }, 1250);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.shouldListen = false;
        this.isRunning = false;
        this.callbacks.onListeningChange(false);
        this.callbacks.onPermissionError?.('Microphone permission denied. Allow mic access in browser bar.');
        return;
      }
      // For `no-speech`, `aborted`, `network`: NEVER die — let onend auto-heal!
    };

    rec.onend = () => {
      this.isRunning = false;
      // Flush any buffered speech if browser ended the turn cleanly
      if (this.finalBuffer.trim().length > 0 && !this.pausedForTts) {
        this.flushBufferNow();
      }
      if (this.shouldListen && !this.pausedForTts) {
        if (this.restartTimer) window.clearTimeout(this.restartTimer);
        this.restartTimer = window.setTimeout(() => {
          this.spawnAndStart();
        }, 220);
      } else {
        this.callbacks.onListeningChange(false);
      }
    };

    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.isRunning = false;
      this.restartTimer = window.setTimeout(() => this.spawnAndStart(), 400);
    }
  }
}

export class VachanAudioEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private rafId: number | null = null;
  private simulatedNoiseBoost = 0;

  setSimulatedNoise(active: boolean) {
    this.simulatedNoiseBoost = active ? 0.82 : 0;
  }

  async startMicrophone(onMetrics: (m: AudioMetrics) => void): Promise<boolean> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.startSimulatedMetrics(onMetrics);
        return false;
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      source.connect(this.analyser);

      const bufferLength = this.analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        const waveform: number[] = [];
        for (let i = 0; i < 16; i++) {
          const val = dataArray[i] / 255;
          sum += val * val;
          waveform.push(Math.min(1, val + this.simulatedNoiseBoost * (0.4 + Math.random() * 0.6)));
        }
        const rms = Math.min(1, Math.sqrt(sum / 16) + this.simulatedNoiseBoost);
        const noiseDb = Math.round(32 + rms * 58);
        onMetrics({
          rms,
          noiseDb,
          isTooNoisy: noiseDb >= 78 || this.simulatedNoiseBoost > 0.5,
          waveform,
        });
        this.rafId = requestAnimationFrame(tick);
      };

      tick();
      return true;
    } catch {
      this.startSimulatedMetrics(onMetrics);
      return false;
    }
  }

  private startSimulatedMetrics(onMetrics: (m: AudioMetrics) => void) {
    const tick = () => {
      const base = this.simulatedNoiseBoost > 0 ? 0.78 : 0.14;
      const waveform = Array.from({ length: 16 }, () =>
        Math.min(1, base + Math.random() * (this.simulatedNoiseBoost > 0 ? 0.25 : 0.18))
      );
      const rms = waveform.reduce((a, b) => a + b, 0) / waveform.length;
      const noiseDb = Math.round(34 + rms * 56);
      onMetrics({
        rms,
        noiseDb,
        isTooNoisy: noiseDb >= 78 || this.simulatedNoiseBoost > 0.5,
        waveform,
      });
      this.rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  startRecordingConsentClip() {
    this.recordedChunks = [];
    if (!this.stream || typeof MediaRecorder === 'undefined') return;
    try {
      this.mediaRecorder = new MediaRecorder(this.stream);
      this.mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      this.mediaRecorder.start();
    } catch {
      // ignore
    }
  }

  async stopRecordingConsentClip(): Promise<string | null> {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
      return null;
    }
    return new Promise((resolve) => {
      if (!this.mediaRecorder) return resolve(null);
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.readAsDataURL(blob);
      };
      this.mediaRecorder.stop();
    });
  }

  stopMicrophone() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
  }
}

export function isWebSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  );
}

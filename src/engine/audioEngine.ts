import { LanguageCode } from '../types/vachan';

/**
 * Web Audio API Acoustic Engine, 16kHz PCM WAV Encoder (for Wispr Flow / Sarvam /api/stt),
 * Bulletproof Continuous Speech Listener (exclusive mic ownership in zero-key mode,
 * zero getUserMedia/AEC lock conflicts, zero pauseForTts race conditions),
 * and Studio-Quality Neural TTS Playback.
 */

export interface AudioMetrics {
  rms: number;
  speechBandRms: number;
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

export interface SttConfig {
  wisprFlowKey?: string;
  sarvamKey?: string;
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
      if (activeAbortController?.signal.aborted) {
        options.onEnd?.();
        return { provider: 'neural-indian', voiceName: 'Interrupted' };
      }
    }
  }

  options.onStart?.({ provider: 'browser-fallback', voiceName: 'Offline Browser Voice' });
  const fallbackRes = await speakWithBrowserFallback(spokenText, lang);
  options.onEnd?.();
  return fallbackRes;
}

export function encodePcm16kWavBase64(chunks: Float32Array[], sourceSampleRate: number): string {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const ratio = sourceSampleRate / targetRate;
  const rawLength = Math.max(1, Math.floor(merged.length / ratio));
  const resampled = new Float32Array(rawLength);

  for (let i = 0; i < rawLength; i++) {
    const srcIdx = Math.min(merged.length - 1, Math.floor(i * ratio));
    resampled[i] = Math.max(-1, Math.min(1, merged[srcIdx]));
  }

  // Trim excessive leading silence (> 0.4s before first audible sample) for faster, cleaner STT
  let firstSpeechIdx = 0;
  for (let i = 0; i < resampled.length; i++) {
    if (Math.abs(resampled[i]) >= 0.015) {
      firstSpeechIdx = Math.max(0, i - Math.floor(targetRate * 0.4));
      break;
    }
  }
  const trimmed = firstSpeechIdx > 0 ? resampled.subarray(firstSpeechIdx) : resampled;
  const outLength = Math.max(1, trimmed.length);
  const pcm16 = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const s = trimmed[i];
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + pcm16.length * 2);
  const view = new DataView(buffer);
  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm16.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm16.length * 2, true);

  let dataPos = 44;
  for (let i = 0; i < pcm16.length; i++, dataPos += 2) {
    view.setInt16(dataPos, pcm16[i], true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface CloudSttExtracted {
  workScope?: string | null;
  totalAmountInr?: number | null;
  materialsBy?: string | null;
  advanceInr?: number | null;
  deadlineDate?: string | null;
  speaker1Name?: string | null;
  speaker2Name?: string | null;
  intent?: 'negotiation' | 'confirm' | 'edit' | 'consent' | 'refuse' | 'send' | 'replay';
}

export interface CloudSttResult {
  usedCloud: boolean;
  heardSpeech: boolean;
  text: string;
  provider: string;
  detectedLanguage?: LanguageCode;
  confidence?: number;
  extracted?: CloudSttExtracted | null;
}

export async function transcribeWithCloudStt(
  audioBase64Wav: string,
  lang: LanguageCode | 'auto',
  sttConfig: SttConfig
): Promise<CloudSttResult | null> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sttConfig.wisprFlowKey?.trim()) {
    headers['x-wispr-key'] = sttConfig.wisprFlowKey.trim();
  }
  if (sttConfig.sarvamKey?.trim()) {
    headers['x-sarvam-key'] = sttConfig.sarvamKey.trim();
  }

  const resp = await fetch('/api/stt', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      audioBase64Wav,
      languages: lang === 'auto' ? ['hi', 'en'] : [lang, 'en'],
      languageLock: lang,
    }),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    usedCloud?: boolean;
    heardSpeech?: boolean;
    text?: string;
    provider?: string;
    detectedLanguage?: string;
    confidence?: number;
    extracted?: CloudSttExtracted | null;
  };
  if (!data.usedCloud) return null;
  const validLangs: LanguageCode[] = ['hi', 'en', 'ta', 'mr', 'te', 'bn', 'kn'];
  const det = validLangs.includes(data.detectedLanguage as LanguageCode)
    ? (data.detectedLanguage as LanguageCode)
    : undefined;
  return {
    usedCloud: true,
    heardSpeech: Boolean(data.heardSpeech ?? data.text?.trim()),
    text: (data.text || '').trim(),
    provider: data.provider || 'cloud-stt',
    detectedLanguage: det,
    confidence: data.confidence ?? 0.96,
    extracted: data.extracted || null,
  };
}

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

const QUICK_COMMANDS = /\b(haan|han|yes|manzoor|agree|badlo|change|bhejo|send|nahi|cancel)\b/i;

export class ContinuousSpeechListener {
  private rec: SpeechRecInstanceLike | null = null;
  private shouldListen = false;
  private pausedForTts = false;
  private isRunning = false;
  private currentLocale = 'en-IN';

  private finalBuffer = '';
  private bestConfidence = 0.92;
  private commitTimer: number | null = null;
  private restartTimer: number | null = null;

  private callbacks: {
    onInterim: (text: string) => void;
    onCommittedUtterance: (text: string, confidence: number) => void;
    onListeningChange: (active: boolean) => void;
    onActivity: () => void;
    onError?: (reason: string) => void;
  };

  constructor(callbacks: ContinuousSpeechListener['callbacks']) {
    this.callbacks = callbacks;
  }

  setLocale(locale: string) {
    const effective = locale === 'hi-IN' ? 'en-IN' : locale;
    if (this.currentLocale === effective) return;
    this.currentLocale = effective;
    if (this.shouldListen && !this.pausedForTts) {
      this.teardownRec();
      this.spawnAndStart();
    }
  }

  start(locale?: string) {
    if (locale) this.currentLocale = locale === 'hi-IN' ? 'en-IN' : locale;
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
    this.teardownRec();
    this.callbacks.onListeningChange(false);
  }

  /**
   * Unconditionally tears down any in-flight or starting SpeechRecognition
   * so TTS playback NEVER collides with recognition or leaves isRunning stuck true.
   */
  pauseForTts() {
    this.pausedForTts = true;
    this.clearTimers();
    this.finalBuffer = '';
    this.callbacks.onInterim('');
    this.teardownRec();
    this.callbacks.onListeningChange(false);
  }

  resumeAfterTts() {
    if (!this.shouldListen) return;
    this.pausedForTts = false;
    this.teardownRec();
    if (this.restartTimer) window.clearTimeout(this.restartTimer);
    this.restartTimer = window.setTimeout(() => {
      if (this.shouldListen && !this.pausedForTts) {
        this.spawnAndStart();
      }
    }, 180);
  }

  private teardownRec() {
    const old = this.rec;
    this.rec = null;
    this.isRunning = false;
    if (old) {
      old.onstart = null;
      old.onresult = null;
      old.onerror = null;
      old.onend = null;
      try {
        old.abort();
      } catch {
        try {
          old.stop();
        } catch {
          // ignore
        }
      }
    }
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

  private scheduleCommit(delayMs = 1200) {
    if (this.commitTimer) window.clearTimeout(this.commitTimer);
    this.commitTimer = window.setTimeout(() => {
      this.flushBufferNow();
    }, delayMs);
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
      this.callbacks.onError?.('Browser SpeechRecognition not supported — use Chrome or Edge.');
      return;
    }

    const rec = new SpeechRecCtor();
    rec.lang = this.currentLocale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (this.rec !== rec || this.pausedForTts) {
        try {
          rec.abort();
        } catch {
          // ignore
        }
        return;
      }
      this.isRunning = true;
      this.callbacks.onListeningChange(true);
    };

    rec.onspeechstart = () => {
      this.callbacks.onActivity();
      if (this.commitTimer) {
        window.clearTimeout(this.commitTimer);
        this.commitTimer = null;
      }
    };

    rec.onsoundstart = () => {
      this.callbacks.onActivity();
    };

    rec.onresult = (event) => {
      if (this.pausedForTts || this.rec !== rec) return;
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

      if (interimChunk.trim().length > 0) {
        if (this.commitTimer) {
          window.clearTimeout(this.commitTimer);
          this.commitTimer = null;
        }
      } else if (this.finalBuffer.length > 0) {
        const fastDelay = QUICK_COMMANDS.test(this.finalBuffer) && this.finalBuffer.split(/\s+/).length <= 5 ? 350 : 1200;
        this.scheduleCommit(fastDelay);
      }
    };

    rec.onerror = (ev) => {
      if (this.rec !== rec) return;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.shouldListen = false;
        this.teardownRec();
        this.callbacks.onListeningChange(false);
        this.callbacks.onError?.('Microphone blocked — allow mic permission in your browser address bar.');
        return;
      }
      if (ev.error === 'audio-capture') {
        this.callbacks.onError?.('No active microphone found — check OS default input device.');
      } else if (ev.error === 'network') {
        this.callbacks.onError?.('Browser speech service needs internet (Chrome/Edge). Retrying...');
      }
    };

    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      this.isRunning = false;

      if (this.finalBuffer.trim().length > 0 && !this.commitTimer && !this.pausedForTts) {
        this.scheduleCommit(800);
      }
      if (this.shouldListen && !this.pausedForTts) {
        if (this.restartTimer) window.clearTimeout(this.restartTimer);
        this.restartTimer = window.setTimeout(() => {
          this.spawnAndStart();
        }, 160);
      } else {
        this.callbacks.onListeningChange(false);
      }
    };

    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.rec = null;
      this.isRunning = false;
      this.restartTimer = window.setTimeout(() => this.spawnAndStart(), 320);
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

  private scriptNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private pcmChunks: Float32Array[] = [];
  private isCapturingPcm = false;
  private speechPulseLevel = 0;

  setSimulatedNoise(active: boolean) {
    this.simulatedNoiseBoost = active ? 0.82 : 0;
  }

  pulseVisualActivity(active: boolean) {
    this.speechPulseLevel = active ? 0.55 : 0;
  }

  /**
   * Zero-conflict visual telemetry loop for zero-key Web Speech API mode.
   * Does NOT lock getUserMedia() so Chrome/Edge SpeechRecognition has exclusive
   * access to the OS microphone without AEC/device-lock interference.
   */
  startVisualTelemetry(onMetrics: (m: AudioMetrics) => void) {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    const tick = () => {
      const base = this.simulatedNoiseBoost > 0 ? 0.78 : this.speechPulseLevel > 0 ? 0.36 : 0.12;
      const spread = this.simulatedNoiseBoost > 0 ? 0.25 : this.speechPulseLevel > 0 ? 0.42 : 0.12;
      const waveform = Array.from({ length: 16 }, () =>
        Math.min(1, base + Math.random() * spread)
      );
      const rms = waveform.reduce((a, b) => a + b, 0) / waveform.length;
      const noiseDb = this.simulatedNoiseBoost > 0 ? 86 : Math.round(34 + rms * 28);
      onMetrics({
        rms,
        speechBandRms: this.speechPulseLevel,
        noiseDb,
        isTooNoisy: this.simulatedNoiseBoost > 0.5,
        waveform,
      });
      this.rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  /**
   * Opens hardware getUserMedia ONLY when Cloud STT (Wispr Flow / Sarvam) needs raw 16kHz PCM WAV.
   * Routes through a zero-gain node so live mic audio NEVER plays back into speakers.
   */
  async startMicrophoneForCloudStt(onMetrics: (m: AudioMetrics) => void): Promise<boolean> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.startVisualTelemetry(onMetrics);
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
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);

      // Silent zero-gain sink prevents acoustic feedback / AEC mic muting
      this.scriptNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.silentGain = this.audioCtx.createGain();
      this.silentGain.gain.value = 0;
      this.scriptNode.onaudioprocess = (ev) => {
        if (!this.isCapturingPcm) return;
        const inputData = ev.inputBuffer.getChannelData(0);
        this.pcmChunks.push(new Float32Array(inputData));
      };
      source.connect(this.scriptNode);
      this.scriptNode.connect(this.silentGain);
      this.silentGain.connect(this.audioCtx.destination);

      const bufferLength = this.analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        let speechSum = 0;
        let speechBins = 0;
        const waveform: number[] = [];
        // With fftSize=256 at 48kHz (187.5Hz/bin): bins 2..17 span 375Hz..3187Hz (human speech band),
        // skipping bins 0..1 (DC & 50-200Hz laptop fan/AC hum) while keeping male & female voice pitch!
        for (let i = 0; i < 16; i++) {
          const binVal = dataArray[i + 2] / 255;
          sum += binVal * binVal;
          speechSum += binVal * binVal;
          speechBins++;
          waveform.push(Math.min(1, binVal + this.simulatedNoiseBoost * (0.4 + Math.random() * 0.6)));
        }
        const rms = Math.min(1, Math.sqrt(sum / 16) + this.simulatedNoiseBoost);
        const speechBandRms = Math.min(1, Math.sqrt(speechSum / Math.max(1, speechBins)));
        const noiseDb = Math.round(32 + rms * 58);
        onMetrics({
          rms,
          speechBandRms,
          noiseDb,
          isTooNoisy: noiseDb >= 88 || this.simulatedNoiseBoost > 0.5,
          waveform,
        });
        this.rafId = requestAnimationFrame(tick);
      };

      tick();
      return true;
    } catch {
      this.startVisualTelemetry(onMetrics);
      return false;
    }
  }

  startPcmCapture() {
    this.pcmChunks = [];
    this.isCapturingPcm = true;
  }

  hasRealHardwareStream(): boolean {
    return Boolean(this.stream && this.audioCtx);
  }

  getSampleRate(): number {
    return this.audioCtx?.sampleRate || 48000;
  }

  stopPcmCaptureRaw(): { chunks: Float32Array[]; sampleRate: number } {
    this.isCapturingPcm = false;
    const chunks = this.pcmChunks;
    this.pcmChunks = [];
    return { chunks, sampleRate: this.audioCtx?.sampleRate || 48000 };
  }

  stopPcmCaptureAndEncodeWav(): string | null {
    this.isCapturingPcm = false;
    if (this.pcmChunks.length === 0 || !this.audioCtx) return null;
    const b64 = encodePcm16kWavBase64(this.pcmChunks, this.audioCtx.sampleRate);
    this.pcmChunks = [];
    return b64;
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
    this.isCapturingPcm = false;
    this.pcmChunks = [];
    this.speechPulseLevel = 0;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.scriptNode) {
      try {
        this.scriptNode.disconnect();
      } catch {
        // ignore
      }
      this.scriptNode = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // ignore
      }
      this.silentGain = null;
    }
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

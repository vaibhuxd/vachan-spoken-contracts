/**
 * On-Device Whisper AI Speech-to-Text Engine (Zero API Keys, Offline Fallback)
 * Includes strict peak-amplitude silence gate and anti-hallucination filter so
 * laptop fan hum or quiet audio NEVER hallucinates fake phrases like "That was a great response".
 */

type WhisperPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string }>;

let cachedPipeline: WhisperPipeline | null = null;
let loadingPromise: Promise<WhisperPipeline> | null = null;

// Common whisper-tiny hallucinations on silence / fan noise
const WHISPER_HALLUCINATION_PATTERNS = [
  /^thank\s+you(\s+very\s+much|\s+for\s+watching|\s+so\s+much)?\.?!*$/i,
  /^thanks(\s+for\s+watching)?\.?!*$/i,
  /^that\s+was\s+(a\s+)?great\s+response\.?!*$/i,
  /^please\s+subscribe.*$/i,
  /^subscribe\s+to\s+my\s+channel.*$/i,
  /^you\.?!*$/i,
  /^bye\.?!*$/i,
  /^okay\.?!*$/i,
  /^\.+$/,
];

export function isWhisperHallucination(text: string): boolean {
  const clean = text.trim();
  if (clean.length < 2) return true;
  return WHISPER_HALLUCINATION_PATTERNS.some((rx) => rx.test(clean));
}

export function isLocalWhisperReady(): boolean {
  return cachedPipeline !== null;
}

export async function loadLocalWhisper(
  onProgress?: (percent: number, label: string) => void
): Promise<WhisperPipeline> {
  if (cachedPipeline) return cachedPipeline;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    onProgress?.(5, 'Initializing On-Device Whisper AI...');

    const dynamicImport = new Function('u', 'return import(u)') as (
      url: string
    ) => Promise<{
      pipeline: (
        task: string,
        model: string,
        opts: Record<string, unknown>
      ) => Promise<WhisperPipeline>;
      env: { allowLocalModels: boolean };
    }>;

    const { pipeline, env } = await dynamicImport(
      'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0'
    );
    env.allowLocalModels = false;

    const pipe = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info: { status?: string; progress?: number }) => {
        if (typeof info?.progress === 'number') {
          const pct = Math.min(99, Math.max(8, Math.round(info.progress)));
          onProgress?.(pct, `Loading On-Device Whisper AI (${pct}%) — cached after 1st load`);
        }
      },
    });

    cachedPipeline = pipe;
    onProgress?.(100, 'On-Device Whisper AI ready');
    return pipe;
  })().catch((err) => {
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}

export function downsampleTo16kFloat32(
  chunks: Float32Array[],
  sourceSampleRate: number
): Float32Array {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  if (totalSamples === 0) return new Float32Array(0);

  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  if (sourceSampleRate === targetRate) return merged;

  const ratio = sourceSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(merged.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += merged[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : merged[Math.min(merged.length - 1, start)];
  }
  return out;
}

export async function transcribeWithLocalWhisper(
  chunks: Float32Array[],
  sourceSampleRate: number,
  onProgress?: (percent: number, label: string) => void
): Promise<string> {
  const pcm16k = downsampleTo16kFloat32(chunks, sourceSampleRate);
  if (pcm16k.length < 6400) return '';

  // Reject near-silent / low-energy fan hum before invoking Whisper
  let peak = 0;
  for (let i = 0; i < pcm16k.length; i += 4) {
    const a = Math.abs(pcm16k[i]);
    if (a > peak) peak = a;
  }
  if (peak < 0.03) return '';

  const pipe = await loadLocalWhisper(onProgress);
  const result = await pipe(pcm16k, {
    task: 'transcribe',
    chunk_length_s: 20,
    stride_length_s: 3,
  });

  const text = (result?.text || '')
    .replace(/\[.*?\]|\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isWhisperHallucination(text)) return '';
  return text;
}

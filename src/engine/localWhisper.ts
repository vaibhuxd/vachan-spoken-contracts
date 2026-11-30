/**
 * On-Device Whisper AI Speech-to-Text Engine (Zero API Keys, Works in ALL Browsers)
 * Loads `onnx-community/whisper-tiny` (quantized q8 WASM) via Transformers.js v3 ESM CDN.
 * Caches automatically in browser Cache Storage after first download (~40 MB),
 * completely eliminating Google Web Speech API `network` errors in Edge, Brave,
 * Arc, Firefox, Safari, and Electron/Antigravity browsers.
 */

type WhisperPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string }>;

let cachedPipeline: WhisperPipeline | null = null;
let loadingPromise: Promise<WhisperPipeline> | null = null;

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

    // Dynamic ESM import bypassing Webpack static bundling (keeps dist/ tiny & zero native binaries)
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
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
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

/**
 * Downsample Float32 PCM chunks from browser sampleRate (typically 48kHz) to 16kHz mono Float32Array
 * as expected by Whisper.
 */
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
  if (pcm16k.length < 4800) {
    // Less than 0.3s of audio
    return '';
  }

  const pipe = await loadLocalWhisper(onProgress);
  const result = await pipe(pcm16k, {
    language: 'english',
    task: 'transcribe',
    chunk_length_s: 20,
    stride_length_s: 3,
  });

  const text = (result?.text || '')
    .replace(/\[.*?\]|\(.*?\)/g, '') // strip Whisper non-speech tokens like [BLANK_AUDIO], (music)
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

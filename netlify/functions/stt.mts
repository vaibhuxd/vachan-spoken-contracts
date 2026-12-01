import { GoogleGenAI } from '@google/genai';

declare const Netlify: { env: { get(key: string): string | undefined } };

const VACHAN_DICTIONARY = [
  'Vachan',
  'plywood',
  'hardware',
  'polish',
  'advance',
  'tareekh',
  'hazaar',
  'lakh',
  'udhaar',
  'manzoor',
  'badlo',
  'bhejo',
  'malik',
  'thekedar',
];

const GEMINI_AUDIO_PROMPT = `You are Vachan, a strictly factual Spoken Contract listener and speech-to-JSON witness — NOT a chatbot.
Listen carefully to the attached audio clip.

RULES:
1. If the audio contains ONLY silence, background hum, fan noise, breathing, clicks, or unintelligible noise with NO clear human speech, return:
   {"heardSpeech": false, "transcript": "", "detectedLanguage": "en", "confidence": 0, "extracted": null}
2. If clear human speech is present, transcribe the EXACT verbatim words spoken (in clean readable script: Latin/Hinglish for Hindi/Hinglish/English, or native/Latin for Tamil/Marathi/Telugu/Bengali/Kannada). NEVER invent words, NEVER reply like a chatbot, NEVER output phrases like "That was a great response" or "Thank you" unless literally spoken.
3. Detect the exact primary language spoken by the speaker: one of "en", "hi", "ta", "mr", "te", "bn", "kn". If the speaker spoke mostly English, return "en". If Hindi or Hinglish, return "hi".
4. Extract ONLY contract terms explicitly stated in this audio clip into "extracted" (leave unmentioned fields as null — NEVER guess or fill workScope with greetings or filler):
   - workScope: short noun phrase of the work/deal/service/rental/loan/purchase (or null)
   - totalAmountInr: integer amount in INR if stated (or null)
   - materialsBy: who pays for materials/extra costs, or "All-inclusive" if stated (or null)
   - advanceInr: integer advance amount in INR if stated, 0 if "no advance" stated (or null)
   - deadlineDate: concise deadline date/day/timeframe if stated (or null)
   - speaker1Name: first speaker's name if stated (or null)
   - speaker2Name: counterparty's name if stated (or null)
   - intent: strictly one of:
     * "negotiation" — whenever stating deal terms (work, price, materials, advance, deadline)
     * "edit" — when changing an already stated term (e.g. "change advance to...", "badlo...")
     * "confirm" — ONLY when explicitly confirming a summary ("yes", "haan", "sahi hai", "correct") without adding new terms
     * "consent" — when explicitly giving final consent ("I agree", "manzoor hai", "accepted")
     * "refuse" — when declining or cancelling ("no", "nahi", "cancel")
     * "send" — when asking to share/send ("send on WhatsApp", "bhejo")
     * "replay" — when asking to hear a previous contract ("replay last contract", "pichhla sunao")

Return ONLY valid JSON matching this schema, with no markdown fences.`;

function getCleanEnv(name: string): string {
  const v = Netlify.env.get(name);
  if (!v || v.includes('your_optional')) return '';
  return v.trim();
}

let cachedGeminiModels: { models: string[]; fetchedAt: number } | null = null;
let lastWorkingGeminiModel: string | null = null;

async function resolveGeminiAudioModels(): Promise<string[]> {
  const preferredOrder = [
    'gemini-3.5-flash',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
  ];

  const prioritizeLastWorking = (list: string[]) =>
    lastWorkingGeminiModel && list.includes(lastWorkingGeminiModel)
      ? [lastWorkingGeminiModel, ...list.filter((m) => m !== lastWorkingGeminiModel)]
      : list;

  const now = Date.now();
  if (cachedGeminiModels && now - cachedGeminiModels.fetchedAt < 10 * 60 * 1000) {
    return prioritizeLastWorking(cachedGeminiModels.models);
  }

  try {
    const resp = await fetch('https://api.netlify.com/api/v1/ai-gateway/providers', {
      signal: AbortSignal.timeout(2500),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        providers?: { gemini?: { models?: string[] } };
      };
      const liveModels = (data?.providers?.gemini?.models || []).filter(
        (m) => !m.includes('image') && !m.includes('nano-banana')
      );
      if (liveModels.length > 0) {
        const ranked = [
          ...preferredOrder.filter((m) => liveModels.includes(m)),
          ...liveModels.filter((m) => m.includes('flash') && !preferredOrder.includes(m)),
        ];
        if (ranked.length > 0) {
          cachedGeminiModels = { models: ranked.slice(0, 4), fetchedAt: now };
          return prioritizeLastWorking(cachedGeminiModels.models);
        }
      }
    }
  } catch {
    // Fall back cleanly to known live aliases
  }

  return prioritizeLastWorking(preferredOrder.slice(0, 4));
}

/**
 * Fast server-side PCM energy gate on 16-bit mono WAV.
 * Instantly rejects flat silence or near-zero fan hum (< 0.008 peak) with 0ms AI latency & zero hallucination.
 */
function hasAudibleSpeechEnergy(wavBase64: string): boolean {
  try {
    const binary = atob(wavBase64);
    if (binary.length <= 44 + 640) return false; // < 20ms audio
    let peak = 0;
    let sumSq = 0;
    let count = 0;
    const step = 4; // sample every 2nd 16-bit PCM sample for speed
    for (let i = 44; i + 1 < binary.length; i += step) {
      let sample = binary.charCodeAt(i) | (binary.charCodeAt(i + 1) << 8);
      if (sample >= 0x8000) sample -= 0x10000;
      const norm = Math.abs(sample) / 32768;
      if (norm > peak) peak = norm;
      sumSq += norm * norm;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    return peak >= 0.015 && rms >= 0.0025;
  } catch {
    return true;
  }
}

async function transcribeWithGeminiAudio(audioBase64Wav: string, languageHint?: string) {
  if (!hasAudibleSpeechEnergy(audioBase64Wav)) {
    return {
      usedCloud: true,
      provider: 'gemini-audio (silence-gate)',
      heardSpeech: false,
      text: '',
      detectedLanguage: languageHint && languageHint !== 'auto' ? languageHint : 'en',
      confidence: 0,
      extracted: null,
    };
  }

  const genAI = new GoogleGenAI({});
  const modelsToTry = await resolveGeminiAudioModels();
  const hintLine =
    languageHint && languageHint !== 'auto'
      ? `\nLanguage lock hint from user: prefer "${languageHint}" if ambiguous.`
      : '';

  let lastErr: unknown = null;
  for (const model of modelsToTry) {
    try {
      const result = await genAI.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: GEMINI_AUDIO_PROMPT + hintLine },
              {
                inlineData: {
                  mimeType: 'audio/wav',
                  data: audioBase64Wav,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0,
        },
      });

      const raw = (result.text || '').trim();
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        heardSpeech?: boolean;
        transcript?: string;
        detectedLanguage?: string;
        confidence?: number;
        extracted?: Record<string, unknown> | null;
      };

      const cleanedText = (parsed.transcript || '').trim();
      const lowerText = cleanedText.toLowerCase().replace(/[^a-z\s]/g, '').trim();
      const hallucinated =
        !cleanedText ||
        lowerText === 'that was a great response' ||
        lowerText === 'that was great response' ||
        lowerText === 'thank you for watching' ||
        lowerText === 'subtitles by' ||
        lowerText === 'silence' ||
        lowerText === 'no speech';

      lastWorkingGeminiModel = model;
      return {
        usedCloud: true,
        provider: `gemini-audio (${model})`,
        heardSpeech: Boolean(parsed.heardSpeech && !hallucinated),
        text: hallucinated ? '' : cleanedText,
        detectedLanguage: parsed.detectedLanguage || (languageHint && languageHint !== 'auto' ? languageHint : 'en'),
        confidence: hallucinated ? 0 : typeof parsed.confidence === 'number' ? parsed.confidence : 0.96,
        extracted: hallucinated ? null : parsed.extracted || null,
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini audio transcription failed');
}

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = (await req.json()) as {
      audioBase64Wav?: string;
      languages?: string[];
      languageLock?: string;
    };
    const audioBase64Wav = body?.audioBase64Wav;
    if (!audioBase64Wav) {
      return Response.json({ usedCloud: false, error: 'Missing 16kHz WAV base64 audio' }, { status: 400 });
    }

    const languages = body.languages || ['hi', 'en'];
    const headerWispr = req.headers.get('x-wispr-key')?.trim() || '';
    const headerSarvam = req.headers.get('x-sarvam-key')?.trim() || '';
    const activeWisprKey = headerWispr || getCleanEnv('WISPR_FLOW_API_KEY');
    const activeSarvamKey = headerSarvam || getCleanEnv('SARVAM_API_KEY');
    const hasGemini = Boolean(getCleanEnv('GEMINI_API_KEY') || getCleanEnv('GOOGLE_GEMINI_BASE_URL'));

    // Priority 1: Explicit user-provided Wispr Flow key
    if (activeWisprKey) {
      try {
        const resp = await fetch('https://platform-api.wisprflow.ai/api/v1/dash/api', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${activeWisprKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            audio: audioBase64Wav,
            languages,
            context: { dictionary_context: VACHAN_DICTIONARY },
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { text?: string; detected_language?: string };
          return Response.json({
            usedCloud: true,
            provider: 'wispr-flow',
            heardSpeech: Boolean(data.text?.trim()),
            text: (data.text || '').trim(),
            detectedLanguage: data.detected_language || languages[0] || 'en',
            confidence: 0.96,
            extracted: null,
          });
        }
      } catch {
        // Fall through cleanly
      }
    }

    // Priority 2: Explicit user-provided Sarvam Saaras v4 key
    if (activeSarvamKey) {
      try {
        const binary = atob(audioBase64Wav);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const form = new FormData();
        form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'speech.wav');
        form.append('model', 'saaras:v4');
        form.append('mode', 'codemix');

        const resp = await fetch('https://api.sarvam.ai/speech-to-text', {
          method: 'POST',
          headers: { 'api-subscription-key': activeSarvamKey },
          body: form,
        });
        if (resp.ok) {
          const data = (await resp.json()) as { transcript?: string; language_code?: string };
          return Response.json({
            usedCloud: true,
            provider: 'sarvam-saaras',
            heardSpeech: Boolean(data.transcript?.trim()),
            text: (data.transcript || '').trim(),
            detectedLanguage: (data.language_code || 'hi-IN').slice(0, 2),
            confidence: 0.95,
            extracted: null,
          });
        }
      } catch {
        // Fall through cleanly
      }
    }

    // Priority 3: Netlify AI Gateway — Gemini Multimodal Audio (ZERO keys required in repo!)
    if (hasGemini) {
      try {
        const gemRes = await transcribeWithGeminiAudio(audioBase64Wav, body.languageLock);
        return Response.json(gemRes);
      } catch (gemErr) {
        return Response.json(
          {
            usedCloud: false,
            error: gemErr instanceof Error ? gemErr.message : 'Gemini audio gateway error',
          },
          { status: 502 }
        );
      }
    }

    return Response.json({
      usedCloud: false,
      message: 'Cloud STT key not set — falling back to on-device Whisper AI.',
    });
  } catch (err) {
    return Response.json(
      { usedCloud: false, error: err instanceof Error ? err.message : 'STT failed' },
      { status: 500 }
    );
  }
};

export const config = {
  path: '/api/stt',
};

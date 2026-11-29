import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, '../dist');

app.use(express.json({ limit: '5mb' }));

/**
 * Natural Indian Neural Voice Mapping (Zero-Key Edge Neural Voices)
 * Uses native Devanagari / Tamil / Marathi / Telugu / Bengali / Kannada scripts
 * for authentic Indian pronunciation and natural cadence.
 */
const NEURAL_VOICE_MAP = {
  female: {
    hi: 'hi-IN-SwaraNeural',
    en: 'en-IN-NeerjaNeural',
    ta: 'ta-IN-PallaviNeural',
    mr: 'mr-IN-AarohiNeural',
    te: 'te-IN-ShrutiNeural',
    bn: 'bn-IN-TanishaaNeural',
    kn: 'kn-IN-SapnaNeural',
  },
  male: {
    hi: 'hi-IN-MadhurNeural',
    en: 'en-IN-PrabhatNeural',
    ta: 'ta-IN-ValluvarNeural',
    mr: 'mr-IN-ManoharNeural',
    te: 'te-IN-MohanNeural',
    bn: 'bn-IN-BashkarNeural',
    kn: 'kn-IN-GaganNeural',
  },
};

// Lightweight in-memory LRU cache (max 60 audio buffers) for 0ms repeat latency
const ttsCache = new Map();
const MAX_CACHE_ENTRIES = 60;

function setCache(key, value) {
  if (ttsCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = ttsCache.keys().next().value;
    ttsCache.delete(firstKey);
  }
  ttsCache.set(key, value);
}

async function synthesizeWithElevenLabs(text, apiKey, voiceId) {
  const chosenVoice = voiceId || process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB';
  const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${chosenVoice}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: {
        stability: 0.45,
        similarity_boost: 0.82,
        style: 0.25,
        use_speaker_boost: true,
      },
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(`ElevenLabs HTTP ${resp.status}: ${errBody.slice(0, 120)}`);
  }

  const arrayBuf = await resp.arrayBuffer();
  return Buffer.from(arrayBuf);
}

async function synthesizeWithNeuralIndianEdge(text, lang = 'hi', gender = 'female') {
  const genderMap = NEURAL_VOICE_MAP[gender === 'male' ? 'male' : 'female'];
  const voiceName = genderMap[lang] || genderMap.hi;

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text);

  const chunks = [];
  for await (const chunk of audioStream) {
    chunks.push(chunk);
  }
  return {
    buffer: Buffer.concat(chunks),
    voiceName,
  };
}

/**
 * Health check endpoint for Docker & deployment monitors.
 */
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'vachan-spoken-contracts',
    timestamp: new Date().toISOString(),
  });
});

/**
 * Reports optional cloud AI key availability.
 * Vachan's full core voice flow + Neural Indian TTS runs 100% with ZERO secret keys.
 */
app.get('/api/config', (_req, res) => {
  const hasElevenLabs = Boolean(
    process.env.ELEVENLABS_API_KEY && !process.env.ELEVENLABS_API_KEY.includes('your_optional')
  );
  const hasSarvam = Boolean(
    process.env.SARVAM_API_KEY && !process.env.SARVAM_API_KEY.includes('your_optional')
  );
  const hasOpenAI = Boolean(
    process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('your_optional')
  );
  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('your_optional')
  );

  res.json({
    mode: hasElevenLabs ? 'elevenlabs-neural' : 'zero-key-neural-indian',
    ttsProvider: hasElevenLabs ? 'elevenlabs' : 'neural-indian-edge',
    cloudAiConfigured: hasElevenLabs || hasSarvam || hasOpenAI || hasGemini,
    providers: {
      elevenlabs: hasElevenLabs ? 'configured' : 'key not set (using zero-key Neural Indian TTS)',
      sarvam: hasSarvam ? 'configured' : 'key not set',
      openai: hasOpenAI ? 'configured' : 'key not set',
      gemini: hasGemini ? 'configured' : 'key not set',
    },
    message: hasElevenLabs
      ? 'ElevenLabs Multilingual v2 active.'
      : 'ElevenLabs key not set — running studio-quality zero-key Neural Indian voices (Swara / Madhur / Pallavi / Neerja).',
  });
});

/**
 * Studio-Quality Neural TTS Endpoint
 * Priority 1: ElevenLabs Multilingual v2 (if API key provided via env or optional header)
 * Priority 2: Zero-Key Neural Indian Voices (hi-IN-SwaraNeural, hi-IN-MadhurNeural, ta-IN-PallaviNeural, etc.)
 */
app.post('/api/tts', async (req, res) => {
  try {
    const {
      text,
      lang = 'hi',
      gender = 'female',
      elevenLabsVoiceId,
    } = req.body || {};

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({ error: 'Missing text for TTS' });
    }

    const cleanText = text.trim().slice(0, 700);
    const headerElevenKey = req.headers['x-elevenlabs-key'];
    const envElevenKey =
      process.env.ELEVENLABS_API_KEY && !process.env.ELEVENLABS_API_KEY.includes('your_optional')
        ? process.env.ELEVENLABS_API_KEY
        : '';
    const activeElevenKey =
      (typeof headerElevenKey === 'string' && headerElevenKey.trim()) || envElevenKey;

    const cacheKey = `${activeElevenKey ? 'el' : 'edge'}|${gender}|${lang}|${elevenLabsVoiceId || ''}|${cleanText}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Vachan-TTS-Provider', cached.provider);
      res.setHeader('X-Vachan-TTS-Voice', cached.voice);
      return res.send(cached.buffer);
    }

    // Priority 1: ElevenLabs Multilingual v2 (when user supplies a key)
    if (activeElevenKey) {
      try {
        const elBuffer = await synthesizeWithElevenLabs(cleanText, activeElevenKey, elevenLabsVoiceId);
        setCache(cacheKey, { buffer: elBuffer, provider: 'elevenlabs', voice: elevenLabsVoiceId || 'Multilingual-v2' });
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-Vachan-TTS-Provider', 'elevenlabs');
        res.setHeader('X-Vachan-TTS-Voice', 'ElevenLabs Multilingual v2');
        return res.send(elBuffer);
      } catch (elErr) {
        console.warn('ElevenLabs failed, falling back to Zero-Key Neural Indian TTS:', elErr.message);
      }
    }

    // Priority 2: Zero-Key Neural Indian Voice (Swara / Madhur / Neerja / Pallavi / Aarohi)
    const { buffer, voiceName } = await synthesizeWithNeuralIndianEdge(cleanText, lang, gender);
    setCache(cacheKey, { buffer, provider: 'neural-indian', voice: voiceName });
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Vachan-TTS-Provider', 'neural-indian');
    res.setHeader('X-Vachan-TTS-Voice', voiceName);
    return res.send(buffer);
  } catch (err) {
    console.error('TTS error:', err.message);
    return res.status(503).json({
      error: 'Neural TTS temporarily unavailable; client will use offline fallback.',
    });
  }
});

/**
 * Optional cloud LLM enhancement stub — gracefully returns a clear "key not set"
 * message if invoked without keys, honoring hackathon zero-key rules.
 */
app.post('/api/cloud-enhance', (req, res) => {
  const hasAnyKey = Boolean(
    (process.env.SARVAM_API_KEY && !process.env.SARVAM_API_KEY.includes('your_optional')) ||
      (process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('your_optional')) ||
      (process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('your_optional'))
  );

  if (!hasAnyKey) {
    return res.status(200).json({
      usedCloud: false,
      message: 'Optional cloud API key not set. Using local Vachan Indian voice parser.',
      input: req.body?.text || '',
    });
  }

  return res.status(200).json({
    usedCloud: true,
    message: 'Cloud key configured.',
  });
});

// Serve static production Webpack build
app.use(express.static(distDir));

// SPA fallback route
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vachan Spoken Contracts running at http://0.0.0.0:${PORT}`);
});

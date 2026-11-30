import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, '../dist');

app.use(express.json({ limit: '12mb' }));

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

const ttsCache = new Map();
const MAX_CACHE_ENTRIES = 60;

function setCache(key, value) {
  if (ttsCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = ttsCache.keys().next().value;
    ttsCache.delete(firstKey);
  }
  ttsCache.set(key, value);
}

function getCleanEnv(name) {
  const val = process.env[name];
  if (!val || val.includes('your_optional')) return '';
  return val.trim();
}

async function synthesizeWithElevenLabs(text, apiKey, voiceId) {
  const chosenVoice = voiceId || getCleanEnv('ELEVENLABS_VOICE_ID') || 'pNInz6obpgDQGcFmaJgB';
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
 * Wispr Flow Voice Interface REST API (16kHz PCM WAV Base64 -> polished text)
 */
async function transcribeWithWisprFlow(audioBase64Wav, apiKey, languages = ['hi', 'en']) {
  const resp = await fetch('https://platform-api.wisprflow.ai/api/v1/dash/api', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      audio: audioBase64Wav,
      languages,
      context: {
        dictionary_context: VACHAN_DICTIONARY,
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Wispr Flow HTTP ${resp.status}: ${errText.slice(0, 120)}`);
  }

  const data = await resp.json();
  return {
    text: data.text || '',
    detectedLanguage: data.detected_language || languages[0] || 'hi',
    provider: 'wispr-flow',
  };
}

/**
 * Sarvam AI Saaras v4 REST API (Indian Hinglish/regional codemix ASR)
 */
async function transcribeWithSarvam(audioBase64Wav, apiKey) {
  const wavBuf = Buffer.from(audioBase64Wav, 'base64');
  const form = new FormData();
  form.append('file', new Blob([wavBuf], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', 'saaras:v4');
  form.append('mode', 'codemix');

  const resp = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
    },
    body: form,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Sarvam HTTP ${resp.status}: ${errText.slice(0, 120)}`);
  }

  const data = await resp.json();
  return {
    text: data.transcript || '',
    detectedLanguage: (data.language_code || 'hi-IN').slice(0, 2),
    provider: 'sarvam-saaras',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'vachan-spoken-contracts',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/config', (_req, res) => {
  const hasWispr = Boolean(getCleanEnv('WISPR_FLOW_API_KEY'));
  const hasSarvam = Boolean(getCleanEnv('SARVAM_API_KEY'));
  const hasElevenLabs = Boolean(getCleanEnv('ELEVENLABS_API_KEY'));
  const hasOpenAI = Boolean(getCleanEnv('OPENAI_API_KEY'));
  const hasGemini = Boolean(getCleanEnv('GEMINI_API_KEY'));

  res.json({
    mode: hasElevenLabs ? 'elevenlabs-neural' : 'zero-key-neural-indian',
    ttsProvider: hasElevenLabs ? 'elevenlabs' : 'neural-indian-edge',
    sttProvider: hasWispr ? 'wispr-flow' : hasSarvam ? 'sarvam-saaras' : 'browser-continuous-local',
    cloudAiConfigured: hasWispr || hasSarvam || hasElevenLabs || hasOpenAI || hasGemini,
    providers: {
      wisprFlow: hasWispr ? 'configured' : 'key not set (using continuous zero-key Indian ASR)',
      sarvam: hasSarvam ? 'configured' : 'key not set',
      elevenlabs: hasElevenLabs ? 'configured' : 'key not set (using zero-key Neural Indian TTS)',
      openai: hasOpenAI ? 'configured' : 'key not set',
      gemini: hasGemini ? 'configured' : 'key not set',
    },
    message: hasWispr
      ? 'Wispr Flow Voice Interface API active for STT.'
      : 'No secret keys required — running zero-key Neural Indian TTS + continuous Indian ASR (Wispr Flow / Sarvam / ElevenLabs supported via optional keys).',
  });
});

/**
 * Cloud Speech-to-Text Endpoint (Wispr Flow API -> Sarvam Saaras v4 -> Graceful Zero-Key Status)
 */
app.post('/api/stt', async (req, res) => {
  try {
    const { audioBase64Wav, languages = ['hi', 'en'] } = req.body || {};
    if (!audioBase64Wav || typeof audioBase64Wav !== 'string') {
      return res.status(400).json({ usedCloud: false, error: 'Missing 16kHz WAV base64 audio' });
    }

    const headerWispr = typeof req.headers['x-wispr-key'] === 'string' ? req.headers['x-wispr-key'].trim() : '';
    const headerSarvam = typeof req.headers['x-sarvam-key'] === 'string' ? req.headers['x-sarvam-key'].trim() : '';
    const activeWisprKey = headerWispr || getCleanEnv('WISPR_FLOW_API_KEY');
    const activeSarvamKey = headerSarvam || getCleanEnv('SARVAM_API_KEY');

    if (activeWisprKey) {
      try {
        const result = await transcribeWithWisprFlow(audioBase64Wav, activeWisprKey, languages);
        return res.json({ usedCloud: true, ...result });
      } catch (err) {
        console.warn('Wispr Flow STT error:', err.message);
        if (!activeSarvamKey) {
          return res.status(502).json({ usedCloud: false, error: err.message });
        }
      }
    }

    if (activeSarvamKey) {
      try {
        const result = await transcribeWithSarvam(audioBase64Wav, activeSarvamKey);
        return res.json({ usedCloud: true, ...result });
      } catch (err) {
        console.warn('Sarvam STT error:', err.message);
        return res.status(502).json({ usedCloud: false, error: err.message });
      }
    }

    return res.status(200).json({
      usedCloud: false,
      message: 'STT key not set — running zero-key continuous Indian Speech Recognition.',
    });
  } catch (err) {
    return res.status(500).json({ usedCloud: false, error: err.message });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, lang = 'hi', gender = 'female', elevenLabsVoiceId } = req.body || {};

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({ error: 'Missing text for TTS' });
    }

    const cleanText = text.trim().slice(0, 700);
    const headerElevenKey = req.headers['x-elevenlabs-key'];
    const activeElevenKey =
      (typeof headerElevenKey === 'string' && headerElevenKey.trim()) || getCleanEnv('ELEVENLABS_API_KEY');

    const cacheKey = `${activeElevenKey ? 'el' : 'edge'}|${gender}|${lang}|${elevenLabsVoiceId || ''}|${cleanText}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Vachan-TTS-Provider', cached.provider);
      res.setHeader('X-Vachan-TTS-Voice', cached.voice);
      return res.send(cached.buffer);
    }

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

app.post('/api/cloud-enhance', (req, res) => {
  const hasAnyKey = Boolean(getCleanEnv('SARVAM_API_KEY') || getCleanEnv('OPENAI_API_KEY') || getCleanEnv('GEMINI_API_KEY'));
  if (!hasAnyKey) {
    return res.status(200).json({
      usedCloud: false,
      message: 'Optional cloud API key not set. Using local Vachan Indian voice parser.',
      input: req.body?.text || '',
    });
  }
  return res.status(200).json({ usedCloud: true, message: 'Cloud key configured.' });
});

app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Vachan Spoken Contracts running at http://0.0.0.0:${PORT}`);
});

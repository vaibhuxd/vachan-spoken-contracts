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

function getCleanEnv(name: string): string {
  const v = Netlify.env.get(name);
  if (!v || v.includes('your_optional')) return '';
  return v.trim();
}

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = (await req.json()) as {
      audioBase64Wav?: string;
      languages?: string[];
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

    // Priority 1: Wispr Flow REST API (16kHz PCM WAV Base64)
    if (activeWisprKey) {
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
          text: data.text || '',
          detectedLanguage: data.detected_language || languages[0] || 'hi',
        });
      }
      if (!activeSarvamKey) {
        return Response.json({ usedCloud: false, error: `Wispr Flow HTTP ${resp.status}` }, { status: 502 });
      }
    }

    // Priority 2: Sarvam AI Saaras v4 (Indian code-mixed ASR)
    if (activeSarvamKey) {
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
          text: data.transcript || '',
          detectedLanguage: (data.language_code || 'hi-IN').slice(0, 2),
        });
      }
      return Response.json({ usedCloud: false, error: `Sarvam HTTP ${resp.status}` }, { status: 502 });
    }

    return Response.json({
      usedCloud: false,
      message: 'STT key not set — running zero-key continuous Indian Speech Recognition.',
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

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const NEURAL_VOICE_MAP: Record<'female' | 'male', Record<string, string>> = {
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

declare const Netlify: { env: { get(key: string): string | undefined } };

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = (await req.json()) as {
      text?: string;
      lang?: string;
      gender?: 'female' | 'male';
      elevenLabsVoiceId?: string;
    };

    const text = (body?.text || '').trim().slice(0, 700);
    if (!text) {
      return Response.json({ error: 'Missing text for TTS' }, { status: 400 });
    }

    const lang = body.lang || 'hi';
    const gender: 'female' | 'male' = body.gender === 'male' ? 'male' : 'female';

    const headerKey = req.headers.get('x-elevenlabs-key')?.trim() || '';
    const envKey = Netlify.env.get('ELEVENLABS_API_KEY') || '';
    const activeElevenKey = headerKey || (envKey && !envKey.includes('your_optional') ? envKey : '');

    if (activeElevenKey) {
      try {
        const voiceId =
          body.elevenLabsVoiceId || Netlify.env.get('ELEVENLABS_VOICE_ID') || 'pNInz6obpgDQGcFmaJgB';
        const elResp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
          method: 'POST',
          headers: {
            'xi-api-key': activeElevenKey,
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
        if (elResp.ok) {
          const buf = await elResp.arrayBuffer();
          return new Response(buf, {
            status: 200,
            headers: {
              'Content-Type': 'audio/mpeg',
              'X-Vachan-TTS-Provider': 'elevenlabs',
              'X-Vachan-TTS-Voice': 'ElevenLabs Multilingual v2',
            },
          });
        }
      } catch {
        // Fall through cleanly to Zero-Key Neural Indian voice
      }
    }

    const voiceName = NEURAL_VOICE_MAP[gender][lang] || NEURAL_VOICE_MAP[gender].hi;
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);
    const chunks: Uint8Array[] = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
    }
    const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }

    return new Response(merged, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Vachan-TTS-Provider': 'neural-indian',
        'X-Vachan-TTS-Voice': voiceName,
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'TTS failed' },
      { status: 503 }
    );
  }
};

export const config = {
  path: '/api/tts',
};

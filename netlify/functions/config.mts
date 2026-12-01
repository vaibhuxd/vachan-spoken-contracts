declare const Netlify: { env: { get(key: string): string | undefined } };

export default async () => {
  const getClean = (k: string) => {
    const v = Netlify.env.get(k);
    return Boolean(v && !v.includes('your_optional'));
  };

  const hasWispr = getClean('WISPR_FLOW_API_KEY');
  const hasSarvam = getClean('SARVAM_API_KEY');
  const hasElevenLabs = getClean('ELEVENLABS_API_KEY');
  const hasOpenAI = getClean('OPENAI_API_KEY');
  const hasGemini = getClean('GEMINI_API_KEY') || getClean('GOOGLE_GEMINI_BASE_URL');

  const sttProvider = hasWispr
    ? 'wispr-flow'
    : hasSarvam
    ? 'sarvam-saaras'
    : hasGemini
    ? 'gemini-audio-gateway'
    : 'on-device-whisper';

  return Response.json({
    mode: hasElevenLabs ? 'elevenlabs-neural' : 'zero-key-neural-indian',
    ttsProvider: hasElevenLabs ? 'elevenlabs' : 'neural-indian-edge',
    sttProvider,
    cloudAiConfigured: hasWispr || hasSarvam || hasElevenLabs || hasOpenAI || hasGemini,
    providers: {
      wisprFlow: hasWispr ? 'configured' : 'key not set',
      sarvam: hasSarvam ? 'configured' : 'key not set',
      geminiAudio: hasGemini ? 'active (Netlify AI Gateway)' : 'key not set',
      elevenlabs: hasElevenLabs ? 'configured' : 'key not set (using zero-key Neural Indian TTS)',
      openai: hasOpenAI ? 'configured' : 'key not set',
    },
    message: hasGemini
      ? 'Gemini Multimodal Audio STT (via Netlify AI Gateway) + Studio Neural Indian TTS active.'
      : 'No secret keys required — running On-Device Whisper AI + Neural Indian TTS.',
  });
};

export const config = {
  path: '/api/config',
};

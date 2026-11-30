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
  const hasGemini = getClean('GEMINI_API_KEY');

  return Response.json({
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
      : 'No secret keys required — running studio-quality zero-key Neural Indian TTS + continuous Indian ASR.',
  });
};

export const config = {
  path: '/api/config',
};

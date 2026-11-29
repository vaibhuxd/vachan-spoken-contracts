declare const Netlify: { env: { get(key: string): string | undefined } };

export default async () => {
  const getClean = (k: string) => {
    const v = Netlify.env.get(k);
    return Boolean(v && !v.includes('your_optional'));
  };

  const hasElevenLabs = getClean('ELEVENLABS_API_KEY');
  const hasSarvam = getClean('SARVAM_API_KEY');
  const hasOpenAI = getClean('OPENAI_API_KEY');
  const hasGemini = getClean('GEMINI_API_KEY');

  return Response.json({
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
};

export const config = {
  path: '/api/config',
};

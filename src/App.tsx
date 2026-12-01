import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  FolderLock,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Radio,
  AlertTriangle,
  Globe2,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ContractTerms,
  DisambiguationPrompt,
  LanguageCode,
  LoopholeQuestion,
  OrbVisualState,
  SpeakerProfile,
  SpokenContract,
  SUPPORTED_LANGUAGES,
  UtteranceLog,
  VachanState,
} from './types/vachan';
import {
  createEmptyTerms,
  detectLoopholes,
  extractContractTerms,
} from './engine/contractExtractor';
import {
  amountToDevanagariWords,
  buildSummaryPairForLanguage,
  detectUtteranceLanguage,
  getSpokenPromptPair,
} from './engine/languageDetector';
import {
  computeContractSeal,
  generateContractId,
  sha256Hex,
} from './engine/cryptoSeal';
import {
  CloudSttExtracted,
  encodePcm16kWavBase64,
  speakAloud,
  stopSpeakingNow,
  transcribeWithCloudStt,
  TtsConfig,
  VachanAudioEngine,
  VoiceGender,
} from './engine/audioEngine';
import {
  isLocalWhisperReady,
  loadLocalWhisper,
  transcribeWithLocalWhisper,
} from './engine/localWhisper';
import {
  loadContractsFromVault,
  saveContractToVault,
} from './engine/vaultStorage';
import {
  BILINGUAL_TAMIL_HINDI_TURNS,
  DemoTurn,
  ERROR_STRESS_TESTS,
  KITCHEN_DEAL_TURNS,
} from './engine/demoScenarios';
import { VoiceOrb } from './components/VoiceOrb';
import { ContractCard } from './components/ContractCard';
import { SealedContractCard } from './components/SealedContractCard';
import { VaultDrawer } from './components/VaultDrawer';
import { buildWhatsAppShareUrl } from './engine/shareLinks';

const DEFAULT_SPEAKERS: SpeakerProfile[] = [
  { role: 'owner', name: 'Party 1', language: 'en', consentCaptured: false },
  { role: 'contractor', name: 'Party 2', language: 'en', consentCaptured: false },
];

export default function App() {
  const [vachanState, setVachanState] = useState<VachanState>('IDLE');
  const [orbState, setOrbState] = useState<OrbVisualState>('Idle');
  const [terms, setTerms] = useState<ContractTerms>(createEmptyTerms());
  const [speakers, setSpeakers] = useState<SpeakerProfile[]>(DEFAULT_SPEAKERS);
  const [activeSpeakerSlot, setActiveSpeakerSlot] = useState<'speaker1' | 'speaker2'>('speaker1');
  const [highlightedFields, setHighlightedFields] = useState<string[]>([]);
  const [loopholes, setLoopholes] = useState<LoopholeQuestion[]>([]);
  const [disambiguation, setDisambiguation] = useState<DisambiguationPrompt | null>(null);
  const [transcript, setTranscript] = useState<UtteranceLog[]>([]);
  const [sealedContract, setSealedContract] = useState<SpokenContract | null>(null);
  const [vaultContracts, setVaultContracts] = useState<SpokenContract[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);

  const [isMicActive, setIsMicActive] = useState(false);
  const [isSpeechLive, setIsSpeechLive] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isOfflineSim, setIsOfflineSim] = useState(false);
  const [isNoiseSim, setIsNoiseSim] = useState(false);
  const [noiseDb, setNoiseDb] = useState(38);
  const [waveform, setWaveform] = useState<number[]>(Array(16).fill(0.14));
  const [statusLine, setStatusLine] = useState('Tap the orb and speak your deal aloud');
  const [subHint, setSubHint] = useState(
    'Zero typing · Natural Neural Indian Voice · Continuous mic listening'
  );
  const [demoPanelOpen, setDemoPanelOpen] = useState(false);
  const [engineBadge, setEngineBadge] = useState('Neural Indian Voice · Swara');
  const [consentTurnIndex, setConsentTurnIndex] = useState<0 | 1>(0);

  // Voice Settings (Natural Female/Male Neural Indian + Optional ElevenLabs / Wispr Flow / Sarvam Keys)
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>('female');
  const [elevenLabsKey, setElevenLabsKey] = useState('');
  const [elevenLabsVoiceId, setElevenLabsVoiceId] = useState('pNInz6obpgDQGcFmaJgB');
  const [wisprFlowKey, setWisprFlowKey] = useState('');
  const [sarvamKey, setSarvamKey] = useState('');
  const [serverHasCloudStt, setServerHasCloudStt] = useState(false);
  const [whisperProgress, setWhisperProgress] = useState<number>(0);
  const [isRecordingTurn, setIsRecordingTurn] = useState(false);
  const [languageLock, setLanguageLock] = useState<'auto' | LanguageCode>('auto');

  const audioEngineRef = useRef<VachanAudioEngine | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const isRecordingTurnRef = useRef<boolean>(false);
  const speechDetectedInTurnRef = useRef<boolean>(false);
  const speechFramesCountRef = useRef<number>(0);
  const ambientFloorRef = useRef<number>(0.02);
  const lastSpeechAtRef = useRef<number>(0);
  const turnStartedAtRef = useRef<number>(0);
  const isTranscribingRef = useRef<boolean>(false);
  const beginMicTurnRef = useRef<() => void>(() => {});
  const finishMicTurnRef = useRef<() => void>(() => {});

  const stateRef = useRef({
    vachanState,
    terms,
    speakers,
    activeSpeakerSlot,
    consentTurnIndex,
    isOfflineSim,
    isMuted,
    isNoiseSim,
    transcript,
    vaultContracts,
    voiceGender,
    elevenLabsKey,
    elevenLabsVoiceId,
    wisprFlowKey,
    sarvamKey,
    serverHasCloudStt,
    languageLock,
  });
  stateRef.current = {
    vachanState,
    terms,
    speakers,
    activeSpeakerSlot,
    consentTurnIndex,
    isOfflineSim,
    isMuted,
    isNoiseSim,
    transcript,
    vaultContracts,
    voiceGender,
    elevenLabsKey,
    elevenLabsVoiceId,
    wisprFlowKey,
    sarvamKey,
    serverHasCloudStt,
    languageLock,
  };

  useEffect(() => {
    loadContractsFromVault().then(setVaultContracts);
    fetch('/api/config')
      .then((r) => r.json())
      .then((data) => {
        const cloudSttAvailable =
          data?.sttProvider === 'gemini-audio-gateway' ||
          data?.sttProvider === 'wispr-flow' ||
          data?.sttProvider === 'sarvam-saaras';
        if (cloudSttAvailable) {
          setServerHasCloudStt(true);
        }
        if (data?.sttProvider === 'gemini-audio-gateway') {
          setEngineBadge('Gemini Multimodal Audio · Neural Voice');
        } else if (data?.ttsProvider === 'elevenlabs') {
          setEngineBadge('ElevenLabs · On-Device Whisper AI');
        } else if (data?.sttProvider === 'wispr-flow') {
          setEngineBadge('Wispr Flow STT · Neural Voice');
        } else {
          setEngineBadge('On-Device Whisper AI · Swara (Zero-Key)');
        }

        // Only preload 40MB local Whisper if no cloud STT gateway is active
        if (!cloudSttAvailable) {
          window.setTimeout(() => {
            loadLocalWhisper((pct) => setWhisperProgress(pct)).catch(() => {});
          }, 800);
        }
      })
      .catch(() => {
        setEngineBadge('On-Device Whisper AI · Ready');
      });

    return () => {
      stopSpeakingNow();
      isRecordingTurnRef.current = false;
      audioEngineRef.current?.stopMicrophone();
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
    };
  }, []);

  const appendLog = useCallback((entry: Omit<UtteranceLog, 'id' | 'timestampIso'>) => {
    const full: UtteranceLog = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: new Date().toISOString(),
    };
    setTranscript((prev) => [...prev, full]);
    return full;
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  /**
   * Speaks aloud using ElevenLabs Multilingual v2 (if key set) OR Zero-Key Neural Indian Voice
   * (`hi-IN-SwaraNeural`, `hi-IN-MadhurNeural`, `ta-IN-PallaviNeural`, `en-IN-NeerjaNeural`).
   * Cleanly pauses speech recognition during playback so the mic never hears Vachan or dies after TTS!
   */
  const vachanSpeak = useCallback(
    async (
      displayText: string,
      lang: LanguageCode,
      options?: { spokenText?: string; hint?: string }
    ) => {
      clearSilenceTimer();
      isSpeakingRef.current = true;
      // Pause PCM capture during Vachan's own voice so it never transcribes itself
      if (isRecordingTurnRef.current) {
        isRecordingTurnRef.current = false;
        setIsRecordingTurn(false);
        setIsSpeechLive(false);
        audioEngineRef.current?.stopPcmCaptureRaw();
      }

      setStatusLine(displayText);
      if (options?.hint) setSubHint(options.hint);
      setOrbState('Speaking');

      appendLog({
        speaker: 'vachan',
        speakerLabel: 'Vachan AI Witness',
        text: displayText,
        language: lang,
        confidence: 1,
      });

      const ttsConfig: TtsConfig = {
        gender: stateRef.current.voiceGender,
        elevenLabsKey: stateRef.current.elevenLabsKey,
        elevenLabsVoiceId: stateRef.current.elevenLabsVoiceId,
      };

      const res = await speakAloud(options?.spokenText || displayText, lang, {
        muted: stateRef.current.isMuted,
        offline: stateRef.current.isOfflineSim,
        ttsConfig,
        onStart: (meta) => {
          const sttPrefix = stateRef.current.serverHasCloudStt ? 'Gemini Audio' : 'Whisper AI';
          if (meta.provider === 'elevenlabs') {
            setEngineBadge(`ElevenLabs · ${sttPrefix}`);
          } else if (meta.provider === 'neural-indian') {
            const shortName = meta.voiceName.replace(/^[a-z]{2}-[A-Z]{2}-/, '').replace('Neural', '');
            setEngineBadge(`${sttPrefix} · ${shortName} (${lang.toUpperCase()})`);
          } else if (meta.provider === 'browser-fallback') {
            setEngineBadge('Offline Browser Voice Fallback');
          }
        },
      });

      isSpeakingRef.current = false;

      // Immediately re-arm hardware mic capture once Vachan finishes speaking
      const st = stateRef.current.vachanState;
      if (st !== 'IDLE' && st !== 'SEALED' && audioEngineRef.current?.hasRealHardwareStream()) {
        setOrbState((prev) => (prev === 'Speaking' ? 'Listening' : prev));
        beginMicTurnRef.current();
      } else if (st === 'SEALED') {
        setOrbState('Sealed');
      }

      return res;
    },
    [appendLog, clearSilenceTimer]
  );

  // Gentle silence watchdog — ONLY runs in quiet air, resets on every spoken syllable, never kills mic
  const armSilenceWatchdog = useCallback(() => {
    clearSilenceTimer();
    const st = stateRef.current.vachanState;
    if (st === 'IDLE' || st === 'SEALED' || isSpeakingRef.current) return;

    silenceTimerRef.current = window.setTimeout(() => {
      if (isSpeakingRef.current) return;
      const prompt = getSpokenPromptPair('silencePrompt', stateRef.current.speakers[0].language);
      vachanSpeak(prompt.displayText, stateRef.current.speakers[0].language, {
        spokenText: prompt.spokenText,
        hint: 'Mic is still live — take your time and speak whenever ready.',
      });
    }, 24000);
  }, [clearSilenceTimer, vachanSpeak]);

  // Auto-seal pending offline contracts when network comes back online
  useEffect(() => {
    if (!isOfflineSim) {
      const pending = vaultContracts.filter((c) => c.status === 'PENDING_SYNC');
      if (pending.length > 0) {
        (async () => {
          for (const item of pending) {
            const sealed: SpokenContract = { ...item, status: 'SEALED' };
            sealed.sha256Hash = await computeContractSeal(sealed);
            await saveContractToVault(sealed);
            if (sealedContract?.contractId === sealed.contractId) {
              setSealedContract(sealed);
            }
          }
          const refreshed = await loadContractsFromVault();
          setVaultContracts(refreshed);
          vachanSpeak(
            'Network wapas aa gaya. Pending Spoken Contract cryptographically seal ho gaya hai.',
            'hi',
            {
              spokenText:
                'नेटवर्क वापस आ गया है। आपका पेंडिंग स्पोकन कॉन्ट्रैक्ट सुरक्षित सील हो गया है।',
              hint: 'Offline contract synced and SHA-256 sealed automatically.',
            }
          );
        })();
      }
    }
  }, [isOfflineSim, vaultContracts, sealedContract, vachanSpeak]);

  const enterReadbackState = useCallback(
    async (currentTerms: ContractTerms, currentSpeakers: SpeakerProfile[]) => {
      setVachanState('READBACK');
      setLoopholes([]);
      const lang1 = currentSpeakers[0].language;
      const lang2 = currentSpeakers[1].language;

      const pair1 = buildSummaryPairForLanguage(currentTerms, lang1);
      await vachanSpeak(pair1.displayText, lang1, {
        spokenText: pair1.spokenText,
        hint: "Say 'Haan' to confirm, or 'Badlo' + your edit to change a single field.",
      });

      if (lang2 !== lang1) {
        const pair2 = buildSummaryPairForLanguage(currentTerms, lang2);
        await vachanSpeak(pair2.displayText, lang2, {
          spokenText: pair2.spokenText,
          hint: `Bilingual readback: also spoken in ${SUPPORTED_LANGUAGES[lang2].label}`,
        });
      }
      armSilenceWatchdog();
    },
    [armSilenceWatchdog, vachanSpeak]
  );

  const finalizeAndSealContract = useCallback(
    async (finalSpeakers: SpeakerProfile[], finalTerms: ContractTerms) => {
      setOrbState('Thinking');
      clearSilenceTimer();
      isRecordingTurnRef.current = false;
      setIsRecordingTurn(false);
      setIsSpeechLive(false);
      audioEngineRef.current?.stopPcmCaptureRaw();

      const contractId = generateContractId();
      const timestampIso = new Date().toISOString();

      const summariesByLang: Partial<Record<LanguageCode, string>> = {};
      const uniqueLangs = Array.from(
        new Set([finalSpeakers[0].language, finalSpeakers[1].language, 'en'] as LanguageCode[])
      );
      for (const l of uniqueLangs) {
        summariesByLang[l] = buildSummaryPairForLanguage(finalTerms, l).displayText;
      }

      const offlineNow = stateRef.current.isOfflineSim;
      const baseContract: Omit<SpokenContract, 'sha256Hash' | 'verifiedTamperFree'> = {
        contractId,
        status: offlineNow ? 'PENDING_SYNC' : 'SEALED',
        speakers: finalSpeakers,
        workScope: finalTerms.workScope || 'Agreed work',
        totalAmountInr: finalTerms.totalAmountInr || 0,
        materialsBy: finalTerms.materialsBy || 'As agreed',
        advanceInr: finalTerms.advanceInr || 0,
        deadlineDate: finalTerms.deadlineDate || 'As agreed',
        extraNotes: finalTerms.extraNotes,
        summariesByLang,
        transcript: stateRef.current.transcript,
        audioUrl: finalSpeakers[0].consentAudioDataUrl || null,
        timestampIso,
      };

      const sha256Hash = await computeContractSeal(baseContract);
      const sealed: SpokenContract = {
        ...baseContract,
        sha256Hash,
        verifiedTamperFree: true,
      };

      await saveContractToVault(sealed);
      const updatedVault = await loadContractsFromVault();
      setVaultContracts(updatedVault);
      setSealedContract(sealed);
      setVachanState('SEALED');
      setOrbState('Sealed');

      if (offlineNow) {
        const offlinePrompt = getSpokenPromptPair('offlineNotice', finalSpeakers[0].language);
        await vachanSpeak(offlinePrompt.displayText, finalSpeakers[0].language, {
          spokenText: offlinePrompt.spokenText,
          hint: 'Saved in IndexedDB offline queue — toggle Online to watch auto-sealing!',
        });
      } else {
        const sealPrompt = getSpokenPromptPair('sealed', finalSpeakers[0].language, { contractId });
        await vachanSpeak(sealPrompt.displayText, finalSpeakers[0].language, {
          spokenText: sealPrompt.spokenText,
          hint: 'SHA-256 tamper-proof seal locked. Say "Bhejo" to open WhatsApp share.',
        });
      }
      setOrbState('Sealed');
    },
    [clearSilenceTimer, vachanSpeak]
  );

  /**
   * Core Deterministic State Machine Handler
   */
  const processSpokenUtterance = useCallback(
    async (input: {
      text: string;
      confidence: number;
      speaker: 'speaker1' | 'speaker2';
      speakerName?: string;
      forcedLang?: LanguageCode;
      cloudExtracted?: CloudSttExtracted | null;
    }) => {
      stopSpeakingNow();
      clearSilenceTimer();

      const currentState = stateRef.current.vachanState;
      const locked = stateRef.current.languageLock;
      const detectedLang: LanguageCode =
        input.forcedLang ||
        (locked !== 'auto'
          ? locked
          : detectUtteranceLanguage(
              input.text,
              stateRef.current.speakers[input.speaker === 'speaker1' ? 0 : 1].language || 'en'
            ));

      const nextSpeakers = stateRef.current.speakers.map((sp, i) => {
        if ((i === 0 && input.speaker === 'speaker1') || (i === 1 && input.speaker === 'speaker2')) {
          return {
            ...sp,
            language: detectedLang,
            name: input.speakerName ? input.speakerName.split(' ')[0] : sp.name,
          };
        }
        return sp;
      });
      setSpeakers(nextSpeakers);

      // Noise / Low ASR Confidence Guard (< 0.70)
      if (input.confidence < 0.7 || stateRef.current.isNoiseSim) {
        setOrbState('Warning');
        const nw = getSpokenPromptPair('noiseWarning', detectedLang);
        await vachanSpeak(nw.displayText, detectedLang, {
          spokenText: nw.spokenText,
          hint: `ASR confidence ${Math.round(input.confidence * 100)}% / high noise — paused extraction safely.`,
        });
        setOrbState('Warning');
        return;
      }

      setOrbState('Thinking');
      const localExtraction = extractContractTerms(input.text, stateRef.current.terms, {
        asrConfidence: input.confidence,
        currentState,
      });

      // Merge Gemini Multimodal Audio structured fields (when available) cleanly onto local extraction
      const ce = input.cloudExtracted;
      const mergedTerms: ContractTerms = {
        ...localExtraction.terms,
        fieldConfidence: { ...localExtraction.terms.fieldConfidence },
      };
      const mergedUpdated = [...localExtraction.updatedFields];
      const applyCloudField = <K extends keyof ContractTerms>(
        key: K,
        val: ContractTerms[K] | undefined | null
      ) => {
        if (val !== undefined && val !== null && val !== '' && mergedTerms[key] !== val) {
          mergedTerms[key] = val;
          if (!mergedUpdated.includes(String(key))) mergedUpdated.push(String(key));
        }
      };

      if (ce) {
        applyCloudField('workScope', ce.workScope || null);
        if (typeof ce.totalAmountInr === 'number' && ce.totalAmountInr > 0) {
          applyCloudField('totalAmountInr', Math.round(ce.totalAmountInr));
        }
        applyCloudField('materialsBy', ce.materialsBy || null);
        if (typeof ce.advanceInr === 'number' && ce.advanceInr >= 0) {
          applyCloudField('advanceInr', Math.round(ce.advanceInr));
        }
        applyCloudField('deadlineDate', ce.deadlineDate || null);
      }

      const extraction = {
        ...localExtraction,
        terms: mergedTerms,
        updatedFields: mergedUpdated,
        intent: ce?.intent || localExtraction.intent,
        detectedNames: {
          speaker1: ce?.speaker1Name || localExtraction.detectedNames.speaker1,
          speaker2: ce?.speaker2Name || localExtraction.detectedNames.speaker2,
        },
      };

      // Dynamically apply real spoken speaker names (e.g., "I am Rahul paying Amit...")
      const namedSpeakers = nextSpeakers.map((sp, i) => {
        if (i === 0 && extraction.detectedNames.speaker1 && (sp.name === 'Party 1' || !input.speakerName)) {
          return { ...sp, name: extraction.detectedNames.speaker1 };
        }
        if (i === 1 && extraction.detectedNames.speaker2 && (sp.name === 'Party 2' || !input.speakerName)) {
          return { ...sp, name: extraction.detectedNames.speaker2 };
        }
        return sp;
      });
      setSpeakers(namedSpeakers);

      appendLog({
        speaker: input.speaker,
        speakerLabel:
          input.speakerName ||
          (input.speaker === 'speaker1'
            ? `${namedSpeakers[0].name} (Party 1)`
            : `${namedSpeakers[1].name} (Party 2)`),
        text: input.text,
        language: detectedLang,
        confidence: input.confidence,
        glossaryCorrections: extraction.glossaryCorrections,
      });

      // Voice Retrieval Command ("Pichhla contract sunao")
      if (extraction.intent === 'replay') {
        const latest = stateRef.current.vaultContracts[0];
        if (latest) {
          const fakeTerms: ContractTerms = {
            ...createEmptyTerms(),
            workScope: latest.workScope,
            totalAmountInr: latest.totalAmountInr,
            materialsBy: latest.materialsBy,
            advanceInr: latest.advanceInr,
            deadlineDate: latest.deadlineDate,
          };
          const pair = buildSummaryPairForLanguage(fakeTerms, detectedLang);
          const replayDisplay =
            detectedLang === 'en'
              ? `Last contract ${latest.contractId}: ${pair.displayText}`
              : `Pichhla contract ${latest.contractId}: ${pair.displayText}`;
          const replaySpoken =
            detectedLang === 'en'
              ? `Last contract ${latest.contractId}. ${pair.spokenText}`
              : `पिछला कॉन्ट्रैक्ट सुनिए। ${pair.spokenText}`;
          await vachanSpeak(replayDisplay, detectedLang, {
            spokenText: replaySpoken,
            hint: 'Retrieved from local IndexedDB vault by voice.',
          });
        } else {
          await vachanSpeak(
            detectedLang === 'en'
              ? 'No previous contract saved yet.'
              : 'Abhi koi pichhla contract save nahi hai.',
            detectedLang,
            {
              spokenText:
                detectedLang === 'en'
                  ? 'No previous contract saved yet.'
                  : 'अभी कोई पिछला कॉन्ट्रैक्ट सेव नहीं है।',
              hint: 'No previous contract found in vault.',
            }
          );
        }
        return;
      }

      // Voice WhatsApp Trigger on SEALED ("Bhejo")
      if (currentState === 'SEALED' && extraction.intent === 'send' && sealedContract) {
        window.open(buildWhatsAppShareUrl(sealedContract), '_blank', 'noopener,noreferrer');
        await vachanSpeak(
          detectedLang === 'en' ? 'WhatsApp share opened.' : 'WhatsApp share khul gaya hai.',
          detectedLang,
          {
            spokenText:
              detectedLang === 'en' ? 'WhatsApp share is open.' : 'व्हाट्सऐप शेयर खुल गया है।',
            hint: 'Opened formatted bilingual contract in WhatsApp.',
          }
        );
        return;
      }

      setTerms(extraction.terms);
      if (extraction.updatedFields.length > 0) {
        setHighlightedFields(extraction.updatedFields);
        window.setTimeout(() => setHighlightedFields([]), 1600);
      }

      // Low-confidence critical number guard (< 0.85)
      if (extraction.disambiguationNeeded) {
        setDisambiguation(extraction.disambiguationNeeded);
        setOrbState('Warning');
        await vachanSpeak(extraction.disambiguationNeeded.spokenPrompt, detectedLang, {
          spokenText: extraction.disambiguationNeeded.spokenAudioHi,
          hint: extraction.disambiguationNeeded.englishGloss,
        });
        setOrbState('Warning');
        return;
      }

      // STATE TRANSITIONS (Strictly a Spoken Contract witness — never chats on empty filler!)
      if (currentState === 'IDLE' || currentState === 'LISTENING' || currentState === 'CLARIFYING') {
        const hasAnyRealTerm = Boolean(
          extraction.terms.workScope ||
            extraction.terms.totalAmountInr !== null ||
            extraction.terms.materialsBy ||
            extraction.terms.advanceInr !== null ||
            extraction.terms.deadlineDate
        );

        if (!hasAnyRealTerm && extraction.updatedFields.length === 0) {
          setVachanState('LISTENING');
          setOrbState('Listening');
          setStatusLine(`Heard: "${input.text}" — state the work, amount, and date to begin`);
          setSubHint('Speak your deal naturally (work, price, materials/terms, deadline).');
          beginMicTurnRef.current();
          return;
        }

        const detectedLoopholes = detectLoopholes(extraction.terms);
        setLoopholes(detectedLoopholes);

        if (detectedLoopholes.length === 0) {
          await enterReadbackState(extraction.terms, namedSpeakers);
        } else if (
          extraction.terms.workScope &&
          extraction.terms.totalAmountInr !== null &&
          (currentState === 'CLARIFYING' || extraction.terms.materialsBy !== null || detectedLoopholes.length <= 2)
        ) {
          setVachanState('CLARIFYING');
          const q = detectedLoopholes[0];
          const displayQ =
            detectedLang === 'en'
              ? q.questionEn
              : detectedLang === 'ta'
              ? q.questionTa
              : detectedLang === 'mr'
              ? q.questionMr
              : q.questionHi;
          const spokenQ =
            detectedLang === 'en'
              ? q.questionEn
              : detectedLang === 'ta'
              ? q.spokenTa
              : detectedLang === 'mr'
              ? q.spokenMr
              : q.spokenHi;
          await vachanSpeak(displayQ, detectedLang, {
            spokenText: spokenQ,
            hint: `Missing detail caught: ${q.reason}`,
          });
          armSilenceWatchdog();
        } else {
          setVachanState('LISTENING');
          setOrbState('Listening');
          setStatusLine('Captured live — keep speaking remaining deal terms');
          setSubHint('Speak remaining terms (work, price, materials, advance, deadline) — mic is live.');
          armSilenceWatchdog();
          beginMicTurnRef.current();
        }
        return;
      }

      if (currentState === 'READBACK') {
        if (extraction.intent === 'edit' || extraction.updatedFields.length > 0) {
          if (extraction.terms.advanceInr !== null && extraction.updatedFields.includes('advanceInr')) {
            const amtWords = amountToDevanagariWords(extraction.terms.advanceInr);
            const editDisplay =
              detectedLang === 'en'
                ? `Updated advance to ₹${extraction.terms.advanceInr.toLocaleString('en-IN')}. Is everything correct? Say 'Yes'.`
                : `Theek hai, advance ab ₹${extraction.terms.advanceInr.toLocaleString('en-IN')} kar diya. Kya ab sab sahi hai? 'Haan' boliye.`;
            const editSpoken =
              detectedLang === 'en'
                ? `Updated advance to ${extraction.terms.advanceInr} rupees. Is everything correct? Say yes.`
                : `ठीक है, एडवांस अब ${amtWords} रुपये कर दिया है। क्या अब सब सही है? 'हाँ' बोलिए।`;
            await vachanSpeak(editDisplay, detectedLang, {
              spokenText: editSpoken,
              hint: 'Single-field voice edit applied — only the updated line was re-read.',
            });
          } else {
            const pair = buildSummaryPairForLanguage(extraction.terms, detectedLang);
            await vachanSpeak(
              detectedLang === 'en' ? `Change saved. ${pair.displayText}` : `Badlav save ho gaya. ${pair.displayText}`,
              detectedLang,
              {
                spokenText:
                  detectedLang === 'en'
                    ? `Change saved. ${pair.spokenText}`
                    : `बदलाव सेव हो गया है। ${pair.spokenText}`,
                hint: 'Updated summary read back aloud.',
              }
            );
          }
          armSilenceWatchdog();
          return;
        }

        if (extraction.intent === 'refuse') {
          setVachanState('CLARIFYING');
          const refPrompt = getSpokenPromptPair('consentRefused', detectedLang);
          await vachanSpeak(refPrompt.displayText, detectedLang, {
            spokenText: refPrompt.spokenText,
            hint: 'Returned to CLARIFYING so both parties can adjust terms.',
          });
          return;
        }

        if (extraction.intent === 'confirm') {
          setVachanState('CONSENT');
          setConsentTurnIndex(0);
          audioEngineRef.current?.startRecordingConsentClip();
          const c1 = getSpokenPromptPair('consentOwner', namedSpeakers[0].language, {
            name: namedSpeakers[0].name,
          });
          await vachanSpeak(c1.displayText, namedSpeakers[0].language, {
            spokenText: c1.spokenText,
            hint: `Recording ${namedSpeakers[0].name}'s vocal consent...`,
          });
          armSilenceWatchdog();
          return;
        }
      }

      if (currentState === 'CONSENT') {
        if (extraction.intent === 'refuse') {
          await audioEngineRef.current?.stopRecordingConsentClip();
          setVachanState('CLARIFYING');
          setOrbState('Warning');
          const refPrompt = getSpokenPromptPair('consentRefused', detectedLang);
          await vachanSpeak(refPrompt.displayText, detectedLang, {
            spokenText: refPrompt.spokenText,
            hint: 'Never seals without mutual consent — returned to CLARIFYING.',
          });
          return;
        }

        if (extraction.intent === 'consent' || /manzoor|agree|accept|sammath|haan|yes|ok|okay|done|deal/i.test(input.text)) {
          const clipUrl = await audioEngineRef.current?.stopRecordingConsentClip();
          const clipHash = await sha256Hex(`${input.text}|${clipUrl || Date.now()}`);
          const idx = stateRef.current.consentTurnIndex;

          const updatedSpeakers = namedSpeakers.map((sp, i) =>
            i === idx
              ? {
                  ...sp,
                  consentCaptured: true,
                  consentPhrase: input.text,
                  consentAudioDataUrl: clipUrl || undefined,
                  consentAudioHash: clipHash,
                }
              : sp
          );
          setSpeakers(updatedSpeakers);

          if (idx === 0) {
            setConsentTurnIndex(1);
            audioEngineRef.current?.startRecordingConsentClip();
            const c2 = getSpokenPromptPair('consentContractor', updatedSpeakers[1].language, {
              name: updatedSpeakers[1].name,
            });
            await vachanSpeak(c2.displayText, updatedSpeakers[1].language, {
              spokenText: c2.spokenText,
              hint: 'Speaker 1 consent locked. Now recording Speaker 2 vocal consent...',
            });
            armSilenceWatchdog();
          } else {
            await finalizeAndSealContract(updatedSpeakers, extraction.terms);
          }
        }
      }
    },
    [
      appendLog,
      armSilenceWatchdog,
      clearSilenceTimer,
      enterReadbackState,
      finalizeAndSealContract,
      sealedContract,
      vachanSpeak,
    ]
  );

  // Keep a ref to latest processSpokenUtterance
  const processRef = useRef(processSpokenUtterance);
  processRef.current = processSpokenUtterance;

  const beginRealMicTurn = useCallback(() => {
    if (!audioEngineRef.current?.hasRealHardwareStream()) return;
    if (isSpeakingRef.current || isTranscribingRef.current) return;

    speechDetectedInTurnRef.current = false;
    speechFramesCountRef.current = 0;
    lastSpeechAtRef.current = 0;
    turnStartedAtRef.current = performance.now();
    isRecordingTurnRef.current = true;
    setIsRecordingTurn(true);
    setIsSpeechLive(true);
    setInterimText('');
    setOrbState('Listening');
    audioEngineRef.current.startPcmCapture();

    setSubHint('Mic live — speak your deal clearly, then pause 1.7s or tap the red orb.');
  }, []);

  const finishAndTranscribeTurn = useCallback(async () => {
    if (!isRecordingTurnRef.current || isTranscribingRef.current || !audioEngineRef.current) return;

    isRecordingTurnRef.current = false;
    isTranscribingRef.current = true;
    setIsRecordingTurn(false);
    setIsSpeechLive(false);
    clearSilenceTimer();

    const { chunks, sampleRate } = audioEngineRef.current.stopPcmCaptureRaw();
    setOrbState('Thinking');
    setInterimText('');

    const useCloudStt = Boolean(
      stateRef.current.wisprFlowKey.trim() ||
        stateRef.current.sarvamKey.trim() ||
        stateRef.current.serverHasCloudStt
    );

    try {
      let recognizedText = '';
      let confidence = 0.94;
      let detectedFromCloud: LanguageCode | undefined;
      let cloudExtracted: CloudSttExtracted | null = null;
      let cloudAnsweredNoSpeech = false;

      if (useCloudStt) {
        setStatusLine('Listening and extracting exact spoken words...');
        const wavB64 = encodePcm16kWavBase64(chunks, sampleRate);
        const lock = stateRef.current.languageLock;
        const cloudRes = await transcribeWithCloudStt(wavB64, lock, {
          wisprFlowKey: stateRef.current.wisprFlowKey,
          sarvamKey: stateRef.current.sarvamKey,
        });
        if (cloudRes) {
          if (cloudRes.provider.startsWith('gemini')) {
            setEngineBadge('Gemini Multimodal Audio · Neural Voice');
          } else if (cloudRes.provider === 'wispr-flow') {
            setEngineBadge('Wispr Flow API · Neural Voice');
          } else {
            setEngineBadge('Sarvam Saaras · Neural Voice');
          }

          if (!cloudRes.heardSpeech || !cloudRes.text) {
            cloudAnsweredNoSpeech = true;
          } else {
            recognizedText = cloudRes.text;
            confidence = cloudRes.confidence ?? 0.96;
            detectedFromCloud = cloudRes.detectedLanguage;
            cloudExtracted = cloudRes.extracted || null;
          }
        }
      }

      if (!recognizedText && !cloudAnsweredNoSpeech) {
        setStatusLine(
          isLocalWhisperReady()
            ? 'Transcribing your voice on-device...'
            : 'Loading On-Device Whisper AI (one-time ~40 MB cache)...'
        );
        recognizedText = await transcribeWithLocalWhisper(chunks, sampleRate, (pct, label) => {
          setWhisperProgress(pct);
          setSubHint(label);
        });
      }

      isTranscribingRef.current = false;

      if (recognizedText.length >= 2) {
        await processRef.current({
          text: recognizedText,
          confidence,
          speaker: stateRef.current.activeSpeakerSlot,
          forcedLang: stateRef.current.languageLock !== 'auto' ? stateRef.current.languageLock : detectedFromCloud,
          cloudExtracted,
        });
      } else {
        setOrbState('Listening');
        setStatusLine('Listening — speak clearly into your microphone');
        setSubHint('No speech detected in that clip. Speak your deal, then pause 1.7s or tap orb.');
        if (stateRef.current.vachanState !== 'IDLE' && stateRef.current.vachanState !== 'SEALED') {
          beginMicTurnRef.current();
        }
      }
    } catch (err) {
      isTranscribingRef.current = false;
      setOrbState('Listening');
      setStatusLine('Listening — tap orb and speak again');
      setSubHint(err instanceof Error ? err.message : 'Audio transcription error');
      if (stateRef.current.vachanState !== 'IDLE' && stateRef.current.vachanState !== 'SEALED') {
        beginMicTurnRef.current();
      }
    }
  }, [clearSilenceTimer]);

  beginMicTurnRef.current = beginRealMicTurn;
  finishMicTurnRef.current = finishAndTranscribeTurn;

  // Start / Send / Interrupt Voice Orb (100% Real Hardware Mic + On-Device Whisper AI + VAD)
  const startVoiceSession = useCallback(async () => {
    // 1. If Vachan is speaking right now -> INSTANT 200ms BARGE-IN!
    if (isSpeakingRef.current) {
      stopSpeakingNow();
      isSpeakingRef.current = false;
      beginRealMicTurn();
      return;
    }

    // 2. If already recording user speech -> manual instant tap-to-transcribe!
    if (isRecordingTurnRef.current && !isTranscribingRef.current) {
      await finishAndTranscribeTurn();
      return;
    }

    if (isTranscribingRef.current) return;

    // 3. Open real hardware microphone once (silent GainNode(0) sink -> zero echo/feedback)
    if (!audioEngineRef.current) {
      audioEngineRef.current = new VachanAudioEngine();
    }

    if (!audioEngineRef.current.hasRealHardwareStream()) {
      const micGranted = await audioEngineRef.current.startMicrophoneForCloudStt((metrics) => {
        setWaveform(metrics.waveform);
        setNoiseDb(metrics.noiseDb);

        // Speech-band adaptive VAD (375Hz..3200Hz): ignores 50-200Hz laptop fan/AC hum!
        if (isRecordingTurnRef.current && !isSpeakingRef.current && !isTranscribingRef.current) {
          const now = performance.now();
          const speechEnergy = metrics.speechBandRms;
          const threshold = Math.max(0.068, ambientFloorRef.current * 2.2);

          if (!speechDetectedInTurnRef.current) {
            ambientFloorRef.current = ambientFloorRef.current * 0.94 + speechEnergy * 0.06;
          }

          if (speechEnergy > threshold) {
            speechFramesCountRef.current += 1;
            if (speechFramesCountRef.current >= 4) {
              if (!speechDetectedInTurnRef.current) {
                speechDetectedInTurnRef.current = true;
                setInterimText('Voice detected — keep speaking, pause 1.7s or tap orb to finish');
              }
              lastSpeechAtRef.current = now;
              // Safety cap: if speaking continuously in a noisy room for > 15s, auto-submit turn
              if (now - turnStartedAtRef.current >= 15000) {
                finishMicTurnRef.current();
              }
            }
          } else {
            speechFramesCountRef.current = 0;
            if (
              speechDetectedInTurnRef.current &&
              now - lastSpeechAtRef.current >= 1700 &&
              now - turnStartedAtRef.current >= 1000
            ) {
              finishMicTurnRef.current();
            }
          }
        }
      });

      setIsMicActive(micGranted);
      if (!micGranted) {
        setStatusLine('Microphone permission blocked or no mic found');
        setSubHint('Allow Microphone in your browser address bar, or use the Quick Demo drawer below.');
        return;
      }
    }

    // 4. First tap from IDLE: greet aloud in active/locked language, then arm real mic immediately
    if (vachanState === 'IDLE') {
      stateRef.current.vachanState = 'LISTENING';
      setVachanState('LISTENING');
      const startLang: LanguageCode =
        stateRef.current.languageLock !== 'auto' ? stateRef.current.languageLock : speakers[0].language;
      const g = getSpokenPromptPair('greeting', startLang);
      await vachanSpeak(g.displayText, startLang, {
        spokenText: g.spokenText,
        hint: 'Speaking greeting... your mic will arm automatically right after.',
      });
      return;
    }

    if (vachanState === 'SEALED' && sealedContract) {
      const fakeTerms: ContractTerms = {
        ...createEmptyTerms(),
        workScope: sealedContract.workScope,
        totalAmountInr: sealedContract.totalAmountInr,
        materialsBy: sealedContract.materialsBy,
        advanceInr: sealedContract.advanceInr,
        deadlineDate: sealedContract.deadlineDate,
      };
      const pair = buildSummaryPairForLanguage(fakeTerms, speakers[0].language);
      await vachanSpeak(`Contract ${sealedContract.contractId}: ${pair.displayText}`, speakers[0].language, {
        spokenText: pair.spokenText,
        hint: 'Replaying sealed Spoken Contract aloud.',
      });
      setOrbState('Sealed');
      return;
    }

    beginRealMicTurn();
  }, [beginRealMicTurn, finishAndTranscribeTurn, sealedContract, speakers, vachanSpeak, vachanState]);

  const handleReset = () => {
    stopSpeakingNow();
    isSpeakingRef.current = false;
    isRecordingTurnRef.current = false;
    isTranscribingRef.current = false;
    speechDetectedInTurnRef.current = false;
    clearSilenceTimer();
    audioEngineRef.current?.stopPcmCaptureRaw();
    setIsRecordingTurn(false);
    setIsSpeechLive(false);
    setInterimText('');
    stateRef.current.vachanState = 'IDLE';
    setVachanState('IDLE');
    setOrbState('Idle');
    setTerms(createEmptyTerms());
    setSpeakers(DEFAULT_SPEAKERS);
    setLoopholes([]);
    setDisambiguation(null);
    setTranscript([]);
    setSealedContract(null);
    setConsentTurnIndex(0);
    setIsNoiseSim(false);
    audioEngineRef.current?.setSimulatedNoise(false);
    setStatusLine('Tap the orb and speak your deal aloud');
    setSubHint('Zero typing · On-Device Whisper AI · Neural Indian Voice');
  };

  const handleTriggerDemoTurn = async (turn: DemoTurn) => {
    if (vachanState === 'IDLE') {
      setVachanState('LISTENING');
    }
    if (turn.stageHint === 'CONSENT' && stateRef.current.vachanState === 'READBACK') {
      setVachanState('CONSENT');
    }
    await processSpokenUtterance({
      text: turn.text,
      confidence: turn.confidence,
      speaker: turn.speaker,
      speakerName: turn.speakerName,
      forcedLang: turn.language,
    });
  };

  const handleToggleNoiseTest = () => {
    const next = !isNoiseSim;
    setIsNoiseSim(next);
    audioEngineRef.current?.setSimulatedNoise(next);
    if (next) {
      setNoiseDb(86);
      setWaveform(Array.from({ length: 16 }, () => 0.72 + Math.random() * 0.28));
      setOrbState('Warning');
      const nw = getSpokenPromptPair('noiseWarning', speakers[0].language);
      vachanSpeak(nw.displayText, speakers[0].language, {
        spokenText: nw.spokenText,
        hint: 'Simulated 86 dB construction drill noise — orb flashed amber & extraction paused.',
      });
    } else {
      setNoiseDb(38);
      setOrbState(vachanState === 'SEALED' ? 'Sealed' : 'Listening');
      setStatusLine('Background noise cleared — continuous mic ready');
      beginRealMicTurn();
    }
  };

  const handleResolveDisambiguation = async (chosenAmount: number) => {
    if (!disambiguation) return;
    const field = disambiguation.field;
    const updated: ContractTerms = {
      ...terms,
      [field]: chosenAmount,
      fieldConfidence: { ...terms.fieldConfidence, [field]: 0.99 },
    };
    setTerms(updated);
    setDisambiguation(null);
    setHighlightedFields([field]);
    window.setTimeout(() => setHighlightedFields([]), 1600);

    const amtWords = amountToDevanagariWords(chosenAmount);
    await vachanSpeak(
      `Confirmed: ₹${chosenAmount.toLocaleString('en-IN')} lock kar diya.`,
      speakers[0].language,
      {
        spokenText: `कन्फ़र्म हो गया, ${amtWords} रुपये लॉक कर दिया है।`,
        hint: `Amount confirmed as ₹${chosenAmount.toLocaleString('en-IN')} (99% confidence).`,
      }
    );

    const remaining = detectLoopholes(updated);
    setLoopholes(remaining);
    if (remaining.length === 0) {
      await enterReadbackState(updated, speakers);
    } else {
      setVachanState('CLARIFYING');
      await vachanSpeak(remaining[0].questionHi, speakers[0].language, {
        spokenText: remaining[0].spokenHi,
        hint: remaining[0].reason,
      });
    }
  };

  return (
    <div className="app-shell">
      <div className="phone-frame">
        {/* TOP BAR */}
        <header className="top-bar">
          <div className="brand-row">
            <div className="brand-mark">
              <span className="brand-dot" />
              <div>
                <h1>Vachan</h1>
                <span className="engine-tag">{engineBadge}</span>
              </div>
            </div>

            <div className="top-controls">
              <button
                type="button"
                className={`icon-pill ${voiceSettingsOpen ? 'active-pill' : ''}`}
                onClick={() => setVoiceSettingsOpen((v) => !v)}
                title="Voice Persona & Optional ElevenLabs Settings"
              >
                <SlidersHorizontal size={14} />
                <span>Voice</span>
              </button>
              <button
                type="button"
                className={`icon-pill ${isOfflineSim ? 'offline-active' : ''}`}
                onClick={() => setIsOfflineSim((v) => !v)}
                title="Toggle Weak/Offline Network Mode"
              >
                {isOfflineSim ? <WifiOff size={14} /> : <Wifi size={14} />}
              </button>
              <button
                type="button"
                className="icon-pill"
                onClick={() => {
                  if (!isMuted) stopSpeakingNow();
                  setIsMuted((m) => !m);
                }}
                title="Toggle Spoken TTS Output"
              >
                {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <button
                type="button"
                className="icon-pill vault-btn"
                onClick={() => setVaultOpen(true)}
                title="Open Spoken Contract Vault & Credit Score"
              >
                <FolderLock size={14} />
                <span>{vaultContracts.length}</span>
              </button>
            </div>
          </div>

          {/* Optional Voice Persona & ElevenLabs Settings Panel */}
          {voiceSettingsOpen && (
            <div className="voice-settings-box">
              <div className="voice-settings-head">
                <strong>AI Voice Engine (Studio Neural Indian + ElevenLabs)</strong>
                <button
                  type="button"
                  className="mini-x"
                  onClick={() => setVoiceSettingsOpen(false)}
                  aria-label="Close voice settings"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="voice-persona-row">
                <button
                  type="button"
                  className={`persona-btn ${voiceGender === 'female' ? 'selected' : ''}`}
                  onClick={() => setVoiceGender('female')}
                >
                  Swara / Neerja (Warm Female · Free Neural)
                </button>
                <button
                  type="button"
                  className={`persona-btn ${voiceGender === 'male' ? 'selected' : ''}`}
                  onClick={() => setVoiceGender('male')}
                >
                  Madhur / Prabhat (Calm Male · Free Neural)
                </button>
              </div>
              <div className="elevenlabs-optional">
                <label htmlFor="wf-key">Optional Wispr Flow API Key (16kHz WAV REST STT):</label>
                <input
                  id="wf-key"
                  type="password"
                  placeholder="Leave blank for upgraded zero-key continuous Indian ASR"
                  value={wisprFlowKey}
                  onChange={(e) => setWisprFlowKey(e.target.value)}
                />
                <label htmlFor="sv-key">Optional Sarvam Saaras v4 Key (Indian Code-Mix STT):</label>
                <input
                  id="sv-key"
                  type="password"
                  placeholder="Leave blank for zero-key mode"
                  value={sarvamKey}
                  onChange={(e) => setSarvamKey(e.target.value)}
                />
                <label htmlFor="el-key">Optional ElevenLabs API Key (Multilingual v2 TTS):</label>
                <input
                  id="el-key"
                  type="password"
                  placeholder="Leave blank for zero-key Neural Indian voices"
                  value={elevenLabsKey}
                  onChange={(e) => setElevenLabsKey(e.target.value)}
                />
                {elevenLabsKey.trim() && (
                  <input
                    type="text"
                    placeholder="ElevenLabs Voice ID (default: Adam)"
                    value={elevenLabsVoiceId}
                    onChange={(e) => setElevenLabsVoiceId(e.target.value)}
                  />
                )}
              </div>
            </div>
          )}

          {/* Speaker Language Pills + Noise Meter */}
          <div className="telemetry-bar">
            <button
              type="button"
              className={`lang-pill ${activeSpeakerSlot === 'speaker1' ? 'active' : ''}`}
              onClick={() => setActiveSpeakerSlot('speaker1')}
            >
              <Globe2 size={12} /> S1 ({speakers[0].name}):{' '}
              <strong>{SUPPORTED_LANGUAGES[speakers[0].language].code.toUpperCase()}</strong>
            </button>
            <button
              type="button"
              className={`lang-pill ${activeSpeakerSlot === 'speaker2' ? 'active' : ''}`}
              onClick={() => setActiveSpeakerSlot('speaker2')}
            >
              <Globe2 size={12} /> S2 ({speakers[1].name}):{' '}
              <strong>{SUPPORTED_LANGUAGES[speakers[1].language].code.toUpperCase()}</strong>
            </button>
            <button
              type="button"
              className={`lang-pill ${languageLock !== 'auto' ? 'active' : ''}`}
              onClick={() => {
                const cycle: Array<'auto' | LanguageCode> = ['auto', 'en', 'hi', 'ta', 'mr'];
                const next = cycle[(cycle.indexOf(languageLock) + 1) % cycle.length];
                setLanguageLock(next);
                if (next !== 'auto') {
                  setSpeakers((prev) => prev.map((sp) => ({ ...sp, language: next })));
                }
              }}
              title="Tap to lock listening & response language (Auto / EN / HI / TA / MR)"
            >
              Lang: <strong>{languageLock.toUpperCase()}</strong>
            </button>
            <div className={`noise-pill ${noiseDb >= 76 ? 'noisy' : ''}`}>
              <Radio size={12} />
              <span>{noiseDb} dB</span>
            </div>
          </div>
        </header>

        {/* CENTER: 120px Animated Voice Orb */}
        <VoiceOrb
          orbState={orbState}
          vachanState={vachanState}
          waveform={waveform}
          isMicActive={isMicActive}
          isSpeechLive={isSpeechLive}
          interimText={interimText}
          onTap={startVoiceSession}
          statusLine={statusLine}
          subHint={subHint}
        />

        {/* LIVE 5-FIELD CONTRACT CARD OR SEALED CONTRACT CARD */}
        {vachanState === 'SEALED' && sealedContract ? (
          <SealedContractCard
            contract={sealedContract}
            onReplaySummary={(c) => {
              const fakeTerms: ContractTerms = {
                ...createEmptyTerms(),
                workScope: c.workScope,
                totalAmountInr: c.totalAmountInr,
                materialsBy: c.materialsBy,
                advanceInr: c.advanceInr,
                deadlineDate: c.deadlineDate,
              };
              const pair = buildSummaryPairForLanguage(fakeTerms, speakers[0].language);
              vachanSpeak(`Contract ${c.contractId}: ${pair.displayText}`, speakers[0].language, {
                spokenText: pair.spokenText,
              });
            }}
            onStartNew={handleReset}
          />
        ) : (
          <ContractCard
            terms={terms}
            highlightedFields={highlightedFields}
            activeLoopholes={loopholes}
            disambiguation={disambiguation}
            onResolveDisambiguation={handleResolveDisambiguation}
          />
        )}

        {/* LIVE CONVERSATION TIMELINE */}
        {transcript.length > 0 && (
          <section className="transcript-panel">
            <div className="panel-mini-head">
              <span>Live Spoken Thread</span>
              <button type="button" className="reset-link" onClick={handleReset}>
                <RotateCcw size={12} /> Reset
              </button>
            </div>
            <div className="transcript-list">
              {transcript.slice(-5).map((item) => (
                <div key={item.id} className={`bubble ${item.speaker}`}>
                  <div className="bubble-meta">
                    <strong>{item.speakerLabel}</strong>
                    <span>
                      {item.language.toUpperCase()} · {Math.round(item.confidence * 100)}%
                    </span>
                  </div>
                  <p>{item.text}</p>
                  {item.glossaryCorrections && item.glossaryCorrections.length > 0 && (
                    <div className="glossary-tags">
                      {item.glossaryCorrections.map((g) => (
                        <span key={g}>{g}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* DEMO & ERROR STRESS-TEST DRAWER */}
        <section className="demo-drawer">
          <button
            type="button"
            className="demo-drawer-toggle"
            onClick={() => setDemoPanelOpen((o) => !o)}
          >
            <span>
              <Sparkles size={15} /> Live Voice Walkthrough &amp; Error Stress-Tests (Zero-Mic Ready)
            </span>
            {demoPanelOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {demoPanelOpen && (
            <div className="demo-drawer-body">
              <div className="demo-group">
                <h4>End-to-End Kitchen Woodwork Flow (Tap in Order or Speak Into Mic)</h4>
                <div className="demo-btn-grid">
                  {KITCHEN_DEAL_TURNS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="demo-turn-btn"
                      onClick={() => handleTriggerDemoTurn(t)}
                    >
                      <span className="demo-btn-title">{t.label}</span>
                      <span className="demo-btn-sub">&ldquo;{t.text}&rdquo;</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="demo-group">
                <h4>Bilingual Session (Tamil Homeowner + Hindi Carpenter)</h4>
                <div className="demo-btn-grid two-col">
                  {BILINGUAL_TAMIL_HINDI_TURNS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="demo-turn-btn bilingual"
                      onClick={() => handleTriggerDemoTurn(t)}
                    >
                      <span className="demo-btn-title">{t.label}</span>
                      <span className="demo-btn-sub">&ldquo;{t.text}&rdquo;</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="demo-group">
                <h4>Edge-Case &amp; Error Handling Stress-Tests</h4>
                <div className="stress-row">
                  <button
                    type="button"
                    className={`stress-btn ${isNoiseSim ? 'active-warn' : ''}`}
                    onClick={handleToggleNoiseTest}
                  >
                    <AlertTriangle size={14} /> {isNoiseSim ? 'Stop 86 dB Drill Noise' : '86 dB Drill Noise'}
                  </button>
                  <button
                    type="button"
                    className="stress-btn"
                    onClick={() => {
                      if (vachanState === 'IDLE') setVachanState('LISTENING');
                      processSpokenUtterance(ERROR_STRESS_TESTS.accentAndCodeSwitch);
                    }}
                  >
                    Accent &amp; Glossary (&ldquo;byaalis hazaar, plai&rdquo;)
                  </button>
                  <button
                    type="button"
                    className="stress-btn"
                    onClick={() => {
                      if (vachanState === 'IDLE') setVachanState('LISTENING');
                      processSpokenUtterance(ERROR_STRESS_TESTS.misheardNumber);
                    }}
                  >
                    <ShieldAlert size={14} /> Misheard 40k vs 14k (&lt;0.85)
                  </button>
                  <button
                    type="button"
                    className="stress-btn"
                    onClick={() => {
                      setVachanState('CONSENT');
                      processSpokenUtterance(ERROR_STRESS_TESTS.consentRefusal);
                    }}
                  >
                    Consent Refusal Rollback
                  </button>
                  <button
                    type="button"
                    className="stress-btn"
                    onClick={() =>
                      processSpokenUtterance({
                        text: 'Pichhla contract sunao',
                        confidence: 0.96,
                        speaker: 'speaker1',
                        forcedLang: 'hi',
                      })
                    }
                  >
                    Voice Query: &ldquo;Pichhla contract sunao&rdquo;
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <VaultDrawer
        isOpen={vaultOpen}
        contracts={vaultContracts}
        onClose={() => setVaultOpen(false)}
        onSelectContract={(c) => {
          setSealedContract(c);
          setVachanState('SEALED');
          setOrbState('Sealed');
          setVaultOpen(false);
        }}
        onReplayContract={(c) => {
          const fakeTerms: ContractTerms = {
            ...createEmptyTerms(),
            workScope: c.workScope,
            totalAmountInr: c.totalAmountInr,
            materialsBy: c.materialsBy,
            advanceInr: c.advanceInr,
            deadlineDate: c.deadlineDate,
          };
          const pair = buildSummaryPairForLanguage(fakeTerms, speakers[0].language);
          vachanSpeak(`Contract ${c.contractId}: ${pair.displayText}`, speakers[0].language, {
            spokenText: pair.spokenText,
          });
        }}
      />
    </div>
  );
}

export type LanguageCode = 'hi' | 'en' | 'ta' | 'mr' | 'te' | 'bn' | 'kn';

export interface LanguageInfo {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLocale: string;
  ttsLocale: string;
}

export const SUPPORTED_LANGUAGES: Record<LanguageCode, LanguageInfo> = {
  hi: {
    code: 'hi',
    label: 'Hindi / Hinglish',
    nativeLabel: 'हिन्दी / Hinglish',
    speechLocale: 'hi-IN',
    ttsLocale: 'hi-IN',
  },
  en: {
    code: 'en',
    label: 'Indian English',
    nativeLabel: 'English (IN)',
    speechLocale: 'en-IN',
    ttsLocale: 'en-IN',
  },
  mr: {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    speechLocale: 'mr-IN',
    ttsLocale: 'mr-IN',
  },
  ta: {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    speechLocale: 'ta-IN',
    ttsLocale: 'ta-IN',
  },
  te: {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    speechLocale: 'te-IN',
    ttsLocale: 'te-IN',
  },
  bn: {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    speechLocale: 'bn-IN',
    ttsLocale: 'bn-IN',
  },
  kn: {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    speechLocale: 'kn-IN',
    ttsLocale: 'kn-IN',
  },
};

export type VachanState =
  | 'IDLE'
  | 'LISTENING'
  | 'CLARIFYING'
  | 'READBACK'
  | 'CONSENT'
  | 'SEALED';

export type OrbVisualState =
  | 'Idle'
  | 'Listening'
  | 'Thinking'
  | 'Speaking'
  | 'Warning'
  | 'Sealed';

export type SpeakerRole = 'owner' | 'contractor';

export interface SpeakerProfile {
  role: SpeakerRole;
  name: string;
  language: LanguageCode;
  consentCaptured: boolean;
  consentPhrase?: string;
  consentAudioDataUrl?: string;
  consentAudioHash?: string;
}

export interface UtteranceLog {
  id: string;
  speaker: 'speaker1' | 'speaker2' | 'vachan';
  speakerLabel: string;
  text: string;
  normalizedText?: string;
  language: LanguageCode;
  confidence: number;
  timestampIso: string;
  glossaryCorrections?: string[];
}

export interface LoopholeQuestion {
  id: string;
  field: 'workScope' | 'totalAmountInr' | 'materialsBy' | 'advanceInr' | 'deadlineDate' | 'polishIncluded';
  questionHi: string;
  spokenHi: string;
  questionEn: string;
  questionTa: string;
  spokenTa: string;
  questionMr: string;
  spokenMr: string;
  reason: string;
}

export interface DisambiguationPrompt {
  field: 'totalAmountInr' | 'advanceInr';
  heardAmount: number;
  alternativeAmount: number;
  spokenPrompt: string;
  spokenAudioHi: string;
  englishGloss: string;
  confidence: number;
}

export interface ContractTerms {
  workScope: string | null;
  totalAmountInr: number | null;
  materialsBy: string | null;
  advanceInr: number | null;
  deadlineDate: string | null;
  polishOrFinishIncluded: boolean | null;
  hardwareIncluded: boolean | null;
  extraNotes: string[];
  fieldConfidence: {
    workScope: number;
    totalAmountInr: number;
    materialsBy: number;
    advanceInr: number;
    deadlineDate: number;
  };
}

export interface SpokenContract {
  contractId: string;
  status: 'DRAFT' | 'PENDING_SYNC' | 'SEALED';
  speakers: SpeakerProfile[];
  workScope: string;
  totalAmountInr: number;
  materialsBy: string;
  advanceInr: number;
  deadlineDate: string;
  extraNotes: string[];
  summariesByLang: Partial<Record<LanguageCode, string>>;
  transcript: UtteranceLog[];
  audioUrl: string | null;
  sha256Hash: string;
  timestampIso: string;
  verifiedTamperFree?: boolean;
}

import { LanguageCode } from '../types/vachan';

export interface DemoTurn {
  id: string;
  label: string;
  speaker: 'speaker1' | 'speaker2';
  speakerName: string;
  text: string;
  englishGloss: string;
  language: LanguageCode;
  confidence: number;
  stageHint: string;
}

export const KITCHEN_DEAL_TURNS: DemoTurn[] = [
  {
    id: 'kitchen-1',
    label: '1. Owner states work & rate (Hinglish)',
    speaker: 'speaker1',
    speakerName: 'Ramesh (Homeowner)',
    text: 'Bhaiya, poore kitchen woodwork 42,000 mein, plywood mera, 15 tareekh tak poora.',
    englishGloss: 'Full kitchen woodwork for ₹42,000, I supply plywood, finished by the 15th.',
    language: 'hi',
    confidence: 0.94,
    stageHint: 'LISTENING',
  },
  {
    id: 'kitchen-2',
    label: '2. Carpenter adds material clause',
    speaker: 'speaker2',
    speakerName: 'Suresh (Carpenter)',
    text: 'Haan, par hardware alag lagega.',
    englishGloss: 'Yes, but hardware will be separate.',
    language: 'hi',
    confidence: 0.93,
    stageHint: 'LISTENING',
  },
  {
    id: 'kitchen-3',
    label: '3. Answer Loophole Question (Polish + Advance)',
    speaker: 'speaker1',
    speakerName: 'Ramesh (Homeowner)',
    text: 'Polish shamil, aaj 10,000 advance.',
    englishGloss: 'Polish is included, ₹10,000 advance today.',
    language: 'hi',
    confidence: 0.95,
    stageHint: 'CLARIFYING',
  },
  {
    id: 'kitchen-4',
    label: '4. Voice Edit ("Badlo" → Advance ₹12,000)',
    speaker: 'speaker2',
    speakerName: 'Suresh (Carpenter)',
    text: 'Badlo, advance 12,000 karo.',
    englishGloss: 'Change it, make the advance ₹12,000.',
    language: 'hi',
    confidence: 0.94,
    stageHint: 'READBACK',
  },
  {
    id: 'kitchen-5',
    label: '5. Confirm Summary ("Haan")',
    speaker: 'speaker1',
    speakerName: 'Ramesh (Homeowner)',
    text: 'Haan, sahi hai.',
    englishGloss: 'Yes, that is correct.',
    language: 'hi',
    confidence: 0.96,
    stageHint: 'READBACK',
  },
  {
    id: 'kitchen-6',
    label: '6a. Owner Spoken Consent',
    speaker: 'speaker1',
    speakerName: 'Ramesh (Homeowner)',
    text: 'Main Ramesh, manzoor karta hoon.',
    englishGloss: 'I, Ramesh, agree.',
    language: 'hi',
    confidence: 0.96,
    stageHint: 'CONSENT',
  },
  {
    id: 'kitchen-7',
    label: '6b. Contractor Spoken Consent → SHA-256 Seal',
    speaker: 'speaker2',
    speakerName: 'Suresh (Carpenter)',
    text: 'Main Suresh, manzoor karta hoon.',
    englishGloss: 'I, Suresh, agree.',
    language: 'hi',
    confidence: 0.97,
    stageHint: 'CONSENT',
  },
];

export const BILINGUAL_TAMIL_HINDI_TURNS: DemoTurn[] = [
  {
    id: 'bi-1',
    label: '1. Tamil Owner speaks rate & deadline',
    speaker: 'speaker1',
    speakerName: 'Karthik (Owner · Tamil)',
    text: 'Anna, kitchen woodwork 42,000 rubai, materials owner poruppu, 15 tareekh mudiyum.',
    englishGloss: 'Brother, kitchen woodwork ₹42,000, owner buys materials, finish by 15th.',
    language: 'ta',
    confidence: 0.93,
    stageHint: 'LISTENING',
  },
  {
    id: 'bi-2',
    label: '2. Hindi Carpenter replies with advance & polish',
    speaker: 'speaker2',
    speakerName: 'Suresh (Carpenter · Hindi)',
    text: 'Haan bhaiya, polish shamil, aaj 10,000 advance chahiye.',
    englishGloss: 'Yes brother, polish included, I need ₹10,000 advance today.',
    language: 'hi',
    confidence: 0.94,
    stageHint: 'LISTENING',
  },
];

export const ERROR_STRESS_TESTS = {
  accentAndCodeSwitch: {
    speaker: 'speaker1' as const,
    speakerName: 'Bhojpuri/Hinglish Accent Sample',
    text: 'Kichan wood work byaalis hazaar mein, plai mera, haardwer alag, pandrah tareekh tak.',
    englishGloss: 'Tests phonetic normalization: kichan→kitchen, byaalis hazaar→₹42,000, plai→plywood, haardwer→hardware.',
    language: 'hi' as LanguageCode,
    confidence: 0.91,
  },
  misheardNumber: {
    speaker: 'speaker1' as const,
    speakerName: 'Low-Confidence Amount (0.76)',
    text: 'Kitchen woodwork 40,000 mein, plywood mera, 15 tareekh tak.',
    englishGloss: 'Triggers <0.85 confidence gate: "Aapne chaalees hazaar (40,000) kaha ya chaudah hazaar (14,000)?"',
    language: 'hi' as LanguageCode,
    confidence: 0.76,
  },
  consentRefusal: {
    speaker: 'speaker2' as const,
    speakerName: 'Suresh (Disagrees at Consent)',
    text: 'Nahi, manzoor nahi hai.',
    englishGloss: 'Never seals on refusal — automatically rolls back to CLARIFYING.',
    language: 'hi' as LanguageCode,
    confidence: 0.95,
  },
};

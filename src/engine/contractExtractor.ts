import {
  ContractTerms,
  DisambiguationPrompt,
  LoopholeQuestion,
} from '../types/vachan';
import {
  getAcousticConfusionPair,
  numberToHinglishWords,
  parseIndianAmounts,
} from './indianNumeralParser';
import { amountToDevanagariWords } from './languageDetector';
import { normalizeIndianTradeSpeech } from './tradeGlossary';

/**
 * Structured Contract Slot Extractor, Loophole Detector, & Single-Field "Badlo" Patcher
 * Runs deterministically with ZERO external API keys required.
 */

export function createEmptyTerms(): ContractTerms {
  return {
    workScope: null,
    totalAmountInr: null,
    materialsBy: null,
    advanceInr: null,
    deadlineDate: null,
    polishOrFinishIncluded: null,
    hardwareIncluded: null,
    extraNotes: [],
    fieldConfidence: {
      workScope: 0,
      totalAmountInr: 0,
      materialsBy: 0,
      advanceInr: 0,
      deadlineDate: 0,
    },
  };
}

export interface ExtractionResult {
  terms: ContractTerms;
  updatedFields: string[];
  glossaryCorrections: string[];
  disambiguationNeeded: DisambiguationPrompt | null;
  intent: 'negotiation' | 'confirm' | 'edit' | 'consent' | 'refuse' | 'send' | 'replay';
}

const SCOPE_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /kitchen\s+woodwork|kitchen\s+cabinet|modular\s+kitchen/i, label: 'Kitchen woodwork' },
  { regex: /wardrobe|almirah|cupboard/i, label: 'Wardrobe & carpentry' },
  { regex: /house\s+paint|flat\s+paint|room\s+paint|wall\s+paint|paint\s+ka\s+kaam/i, label: 'House painting' },
  { regex: /bathroom\s+plumb|plumbing|pipe\s+fitting|motor\s+fitting/i, label: 'Plumbing & pipework' },
  { regex: /tile\s+fitting|floor\s+tiling|tiles\s+ka\s+kaam/i, label: 'Floor & wall tiling' },
  { regex: /house\s+wiring|electrical\s+work|inverter\s+fitting/i, label: 'Electrical wiring' },
  { regex: /security\s+deposit|flat\s+deposit|room\s+deposit|rent\s+deposit/i, label: 'Rental security deposit' },
  { regex: /onion|pyaaz|pyaz|kanda|wheat|gehu|mandi|quintal/i, label: 'Mandi produce supply' },
  { regex: /woodwork|carpentry/i, label: 'Woodwork & carpentry' },
  { regex: /paint/i, label: 'Painting work' },
];

export function detectVoiceIntent(
  rawText: string,
  currentState: string
): ExtractionResult['intent'] {
  const lower = rawText.toLowerCase();

  if (/\b(pichhla|last|purana|sunao|play\s+last|read\s+last)\b/.test(lower)) {
    return 'replay';
  }
  if (/\b(bhejo|bhej\s+do|whatsapp|share\s+karo|send)\b/.test(lower) && currentState === 'SEALED') {
    return 'send';
  }
  if (
    /\b(badlo|badal|badla|change|edit|marchu|maatru|nahi\s+galat|galat\s+hai)\b/.test(lower) &&
    currentState === 'READBACK'
  ) {
    return 'edit';
  }
  if (
    /\b(manzoor\s+nahi|nahi\s+manzoor|cancel|mana|refuse|disagree|vendam)\b/.test(lower) &&
    (currentState === 'CONSENT' || currentState === 'READBACK')
  ) {
    return 'refuse';
  }
  if (
    /\b(manzoor|agree|sammatham|sammathikkiren|raji|oppukunnanu|manjur|pakka)\b/.test(lower) &&
    currentState === 'CONSENT'
  ) {
    return 'consent';
  }
  if (
    /\b(haan|han|yes|sahi\s+hai|theek\s+hai|thik\s+hai|seri|ho|confirm|manzoor)\b/.test(lower) &&
    currentState === 'READBACK'
  ) {
    return 'confirm';
  }

  return 'negotiation';
}

export function extractContractTerms(
  rawText: string,
  existing: ContractTerms,
  options: {
    asrConfidence?: number;
    currentState?: string;
    forceEditField?: boolean;
  } = {}
): ExtractionResult {
  const asrConfidence = options.asrConfidence ?? 0.93;
  const currentState = options.currentState ?? 'LISTENING';
  const { normalizedText, corrections } = normalizeIndianTradeSpeech(rawText);
  const lower = normalizedText.toLowerCase();
  const intent = detectVoiceIntent(normalizedText, currentState);

  const next: ContractTerms = {
    ...existing,
    extraNotes: [...existing.extraNotes],
    fieldConfidence: { ...existing.fieldConfidence },
  };
  const updatedFields: string[] = [];
  let disambiguationNeeded: DisambiguationPrompt | null = null;

  // 1. Work Scope extraction
  for (const sp of SCOPE_PATTERNS) {
    if (sp.regex.test(lower)) {
      if (next.workScope !== sp.label) {
        next.workScope = sp.label;
        next.fieldConfidence.workScope = asrConfidence;
        updatedFields.push('workScope');
      }
      break;
    }
  }

  // Fallback custom scope if someone says "ka kaam" or "work for"
  if (!next.workScope) {
    const customMatch = normalizedText.match(/([a-zA-Z\s]{3,28})\s+(?:ka\s+kaam|work|repair|service)/i);
    if (customMatch && customMatch[1].trim().length >= 3) {
      next.workScope = customMatch[1].trim();
      next.fieldConfidence.workScope = asrConfidence;
      updatedFields.push('workScope');
    }
  }

  // 2. Amounts (Total vs Advance) with low-confidence acoustic guard (< 0.85)
  const parsedAmounts = parseIndianAmounts(normalizedText, asrConfidence);
  const mentionsAdvance = /\b(advance|aaj\s+advance|token|booking)\b/i.test(lower);
  const mentionsTotal = /\b(total|poora|poore|mein|rate|price|rupaye|rubai|taka|deal)\b/i.test(lower);

  for (const amt of parsedAmounts) {
    // Check if this specific number is adjacent to "advance"
    const idx = lower.indexOf(amt.rawMatch.toLowerCase());
    const windowText =
      idx >= 0 ? lower.slice(Math.max(0, idx - 22), Math.min(lower.length, idx + amt.rawMatch.length + 22)) : lower;

    const isAdvanceValue =
      /\badvance\b/i.test(windowText) ||
      (mentionsAdvance && !mentionsTotal && next.totalAmountInr !== null && amt.value < next.totalAmountInr) ||
      (currentState === 'CLARIFYING' && next.totalAmountInr !== null && next.advanceInr === null && amt.value < next.totalAmountInr);

    const targetField: 'advanceInr' | 'totalAmountInr' = isAdvanceValue
      ? 'advanceInr'
      : 'totalAmountInr';

    // Confidence gate (< 0.85) on critical amounts!
    if (asrConfidence < 0.85) {
      const alt = amt.ambiguousAlternative ?? getAcousticConfusionPair(amt.value);
      if (alt) {
        disambiguationNeeded = {
          field: targetField,
          heardAmount: amt.value,
          alternativeAmount: alt,
          spokenPrompt: `Aapne ${numberToHinglishWords(amt.value)} (${amt.value.toLocaleString('en-IN')}) kaha ya ${numberToHinglishWords(alt)} (${alt.toLocaleString('en-IN')})?`,
          spokenAudioHi: `माफ़ कीजिए, आपने ${amountToDevanagariWords(amt.value)} रुपये कहा, या ${amountToDevanagariWords(alt)} रुपये?`,
          englishGloss: `Did you say ₹${amt.value.toLocaleString('en-IN')} or ₹${alt.toLocaleString('en-IN')}?`,
          confidence: asrConfidence,
        };
      }
    }

    if (targetField === 'advanceInr') {
      if (next.advanceInr !== amt.value) {
        next.advanceInr = amt.value;
        next.fieldConfidence.advanceInr = asrConfidence;
        updatedFields.push('advanceInr');
      }
    } else {
      if (next.totalAmountInr !== amt.value) {
        next.totalAmountInr = amt.value;
        next.fieldConfidence.totalAmountInr = asrConfidence;
        updatedFields.push('totalAmountInr');
      }
    }
  }

  // Zero advance explicitly stated
  if (/\b(no\s+advance|advance\s+nahi|zero\s+advance|baad\s+mein\s+poora)\b/i.test(lower)) {
    next.advanceInr = 0;
    next.fieldConfidence.advanceInr = asrConfidence;
    updatedFields.push('advanceInr');
  }

  // 3. Materials & Hardware / Polish responsibility
  const materialParts: string[] = next.materialsBy ? next.materialsBy.split(', ') : [];
  const addMaterialNote = (note: string) => {
    if (!materialParts.includes(note)) {
      materialParts.push(note);
    }
  };

  if (/plywood\s+(mera|malik|owner|ghar\s*malik)/i.test(lower) || /owner.*plywood/i.test(lower)) {
    addMaterialNote('Plywood by Owner');
    updatedFields.push('materialsBy');
  } else if (/plywood\s+(tera|contractor|mera\s+samaan|with\s+material)/i.test(lower)) {
    addMaterialNote('Plywood by Contractor');
    updatedFields.push('materialsBy');
  } else if (/materials?\s+(mera|malik|owner)/i.test(lower) || /(porulgal|sahitya)\s+(owner|malik|ennoda)/i.test(lower)) {
    addMaterialNote('All materials by Owner');
    updatedFields.push('materialsBy');
  } else if (/with\s+materials?|saaman\s+samet|samaan\s+mera/i.test(lower)) {
    addMaterialNote('Materials by Contractor');
    updatedFields.push('materialsBy');
  }

  if (/hardware\s+alag|alag\s+hardware/i.test(lower)) {
    next.hardwareIncluded = false;
    addMaterialNote('Hardware extra (Owner)');
    if (!updatedFields.includes('materialsBy')) updatedFields.push('materialsBy');
  } else if (/hardware\s+shamil/i.test(lower)) {
    next.hardwareIncluded = true;
    addMaterialNote('Hardware included');
    if (!updatedFields.includes('materialsBy')) updatedFields.push('materialsBy');
  }

  if (/polish\s+shamil|polish\s+andar|polish\s+included/i.test(lower)) {
    next.polishOrFinishIncluded = true;
    if (!next.extraNotes.includes('Polish included in total')) {
      next.extraNotes.push('Polish included in total');
    }
    if (!updatedFields.includes('materialsBy')) updatedFields.push('materialsBy');
  } else if (/polish\s+alag|polish\s+extra/i.test(lower)) {
    next.polishOrFinishIncluded = false;
    if (!next.extraNotes.includes('Polish charged separately')) {
      next.extraNotes.push('Polish charged separately');
    }
    if (!updatedFields.includes('materialsBy')) updatedFields.push('materialsBy');
  }

  if (materialParts.length > 0) {
    next.materialsBy = materialParts.join(', ');
    next.fieldConfidence.materialsBy = asrConfidence;
  }

  // 4. Deadline date extraction ("15 tareekh", "15 Dec", "10 din mein", "Friday tak", "agla somvaar")
  const datePatterns: Array<{ regex: RegExp; format: (m: RegExpMatchArray) => string }> = [
    {
      regex: /\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*(tareekh|tarikh|dec|december|jan|january|feb|march|april|may|june|july|aug|sept|oct|nov)\b/i,
      format: (m) =>
        m[2].toLowerCase().startsWith('tar')
          ? `${m[1]}th of month`
          : `${m[1]} ${m[2][0].toUpperCase()}${m[2].slice(1)}`,
    },
    {
      regex: /\b(\d{1,2})\s*(din|days?|hafte|weeks?)\s*(?:mein|tak|ke\s+andar|within)?\b/i,
      format: (m) => `Within ${m[1]} ${m[2].toLowerCase().startsWith('haf') || m[2].toLowerCase().startsWith('week') ? 'weeks' : 'days'}`,
    },
    {
      regex: /\b(kal|tomorrow|parso|friday|monday|sunday|saturday|somvaar|shukravaar|ravivaar)\b/i,
      format: (m) => `By ${m[1][0].toUpperCase()}${m[1].slice(1)}`,
    },
  ];

  for (const dp of datePatterns) {
    const dm = normalizedText.match(dp.regex);
    if (dm) {
      const formatted = dp.format(dm);
      if (next.deadlineDate !== formatted) {
        next.deadlineDate = formatted;
        next.fieldConfidence.deadlineDate = asrConfidence;
        updatedFields.push('deadlineDate');
      }
      break;
    }
  }

  return {
    terms: next,
    updatedFields,
    glossaryCorrections: corrections,
    disambiguationNeeded,
    intent,
  };
}

/**
 * Loophole Detector:
 * Finds missing mandatory slots OR common real-world Indian trade loopholes
 * (e.g., woodwork without clarifying polish, total price without clarifying advance).
 * Returns AT MOST 2 concise spoken questions (<12 words each).
 */
export function detectLoopholes(terms: ContractTerms): LoopholeQuestion[] {
  const questions: LoopholeQuestion[] = [];

  if (!terms.workScope) {
    questions.push({
      id: 'missing-scope',
      field: 'workScope',
      questionHi: 'Kaun sa kaam karwana hai? Chhote shabdon mein boliye.',
      spokenHi: 'कौन सा काम करवाना है? कृपया छोटे शब्दों में बोलिए।',
      questionEn: 'What exact work is being agreed upon?',
      questionTa: 'Enna velai seiyya vendum?',
      spokenTa: 'என்ன வேலை செய்ய வேண்டும்?',
      questionMr: 'Nekkicha konta kam karayche aahe?',
      spokenMr: 'नेमके कोणते काम करायचे आहे?',
      reason: 'Work scope is missing',
    });
  }

  if (terms.totalAmountInr === null) {
    questions.push({
      id: 'missing-total',
      field: 'totalAmountInr',
      questionHi: 'Poore kaam ka total rate kitna tay hua?',
      spokenHi: 'पूरे काम का कुल रेट कितना तय हुआ है?',
      questionEn: 'What is the total agreed amount in rupees?',
      questionTa: 'Mottha vilai evvalavu?',
      spokenTa: 'மொத்த விலை எவ்வளவு?',
      questionMr: 'Ekun kitiche bolane jhale?',
      spokenMr: 'एकूण किती रुपये ठरले आहेत?',
      reason: 'Total price is missing',
    });
  }

  // Trade-specific loophole: Woodwork/Carpentry without polish/finish clarity
  if (
    terms.workScope &&
    /woodwork|carpentry|wardrobe/i.test(terms.workScope) &&
    terms.polishOrFinishIncluded === null &&
    terms.advanceInr === null &&
    terms.totalAmountInr !== null
  ) {
    const hindiAmt = amountToDevanagariWords(terms.totalAmountInr);
    questions.push({
      id: 'loophole-polish-advance',
      field: 'advanceInr',
      questionHi: `${terms.totalAmountInr.toLocaleString('en-IN')} mein polish shamil hai, aur aaj advance kitna?`,
      spokenHi: `${hindiAmt} रुपये में पॉलिश शामिल है क्या? और आज एडवांस कितना दे रहे हैं?`,
      questionEn: `Does ₹${terms.totalAmountInr.toLocaleString('en-IN')} include polish, and how much advance today?`,
      questionTa: `${terms.totalAmountInr.toLocaleString('en-IN')} rubaiyil polish serkkappattulladha, inru advance evvalavu?`,
      spokenTa: `${terms.totalAmountInr.toLocaleString('en-IN')} ரூபாயில் பாலிஷ் சேர்க்கப்பட்டுள்ளதா? இன்று அட்வான்ஸ் எவ்வளவு?`,
      questionMr: `${terms.totalAmountInr.toLocaleString('en-IN')} madhye polish shamil aahe ka, aani aaj advance kiti?`,
      spokenMr: `${hindiAmt} रुपयांमध्ये पॉलिश शामिल आहे का? आणि आज ॲडव्हान्स किती देणार आहात?`,
      reason: 'Common dispute loophole: polish inclusion & upfront advance unspecified',
    });
    return questions.slice(0, 2);
  }

  if (!terms.materialsBy) {
    questions.push({
      id: 'missing-materials',
      field: 'materialsBy',
      questionHi: 'Samaan aur materials kaun kharidega—malik ya contractor?',
      spokenHi: 'सामान और मटीरियल कौन ख़रीदेगा—मालिक या कॉन्ट्रैक्टर?',
      questionEn: 'Who pays for materials—owner or contractor?',
      questionTa: 'Porulgal yaar vaanguvaargal—owner aa contractor aa?',
      spokenTa: 'பொருட்கள் யார் வாங்குவார்கள்—உரிமையாளரா அல்லது காண்ட்ராக்டரா?',
      questionMr: 'Sahitya kon ghenar—malik ki contractor?',
      spokenMr: 'साहित्य कोण घेणार—मालक की कॉन्ट्रॅक्टर?',
      reason: 'Material ownership is the #1 cause of informal billing disputes',
    });
  }

  if (terms.advanceInr === null) {
    questions.push({
      id: 'missing-advance',
      field: 'advanceInr',
      questionHi: 'Aaj advance kitna diya ja raha hai?',
      spokenHi: 'आज एडवांस कितना रुपये दिया जा रहा है?',
      questionEn: 'How much advance is being paid today?',
      questionTa: 'Inru advance evvalavu kodukkireergal?',
      spokenTa: 'இன்று அட்வான்ஸ் எவ்வளவு கொடுக்கிறீர்கள்?',
      questionMr: 'Aaj advance kiti det aahat?',
      spokenMr: 'आज ॲडव्हान्स किती रुपये देत आहात?',
      reason: 'Upfront advance amount not specified',
    });
  }

  if (!terms.deadlineDate) {
    questions.push({
      id: 'missing-deadline',
      field: 'deadlineDate',
      questionHi: 'Kaam kis tareekh tak poora karna hai?',
      spokenHi: 'काम किस तारीख़ तक पूरा करना है?',
      questionEn: 'By which date will the work finish?',
      questionTa: 'Velai endha thedhiyil mudiyum?',
      spokenTa: 'வேலை எந்த தேதியில் முடியும்?',
      questionMr: 'Kam kontya tarkheparyant purna honar?',
      spokenMr: 'काम कोणत्या तारखेपर्यंत पूर्ण होणार आहे?',
      reason: 'Completion deadline not specified',
    });
  }

  return questions.slice(0, 2);
}

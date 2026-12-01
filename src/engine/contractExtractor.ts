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
 * Open-Domain Structured Contract Slot Extractor, Dynamic Speaker-Name Detector,
 * Loophole Detector, & Single-Field Edit Patcher.
 * Works on ANY arbitrary spoken deal (repairs, freelance, rent, tutoring, loans,
 * deliveries, shopping, construction, mandi) — never limited to preset scripts!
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
  detectedNames: { speaker1?: string; speaker2?: string };
  intent: 'negotiation' | 'confirm' | 'edit' | 'consent' | 'refuse' | 'send' | 'replay';
}

const SCOPE_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /kitchen\s+woodwork|kitchen\s+cabinet|modular\s+kitchen/i, label: 'Kitchen woodwork' },
  { regex: /wardrobe|almirah|cupboard/i, label: 'Wardrobe & carpentry' },
  { regex: /house\s+paint|flat\s+paint|room\s+paint|wall\s+paint|paint\s+ka\s+kaam|painting/i, label: 'House painting' },
  { regex: /bathroom\s+plumb|plumbing|pipe\s+fitting|motor\s+fitting|tap\s+repair/i, label: 'Plumbing & pipework' },
  { regex: /tile\s+fitting|floor\s+tiling|tiles\s+ka\s+kaam|tiling/i, label: 'Floor & wall tiling' },
  { regex: /house\s+wiring|electrical\s+work|inverter\s+fitting|fan\s+repair|electrician/i, label: 'Electrical work' },
  { regex: /ac\s+repair|ac\s+service|air\s+conditioner|fridge\s+repair|washing\s+machine/i, label: 'Appliance repair & service' },
  { regex: /bike\s+repair|scooter\s+repair|activa|car\s+repair|car\s+service|brake|engine\s+oil|mechanic/i, label: 'Vehicle repair & service' },
  { regex: /laptop\s+repair|phone\s+repair|mobile\s+repair|screen\s+replacement|computer\s+repair/i, label: 'Electronics repair' },
  { regex: /website|web\s+design|app\s+development|logo\s+design|graphic\s+design|video\s+edit|freelance|coding|software/i, label: 'Freelance digital service' },
  { regex: /tutor|tuition|coaching|teaching|classes|music\s+lesson/i, label: 'Tutoring & coaching' },
  { regex: /tailor|stitching|blouse|kurta|suit\s+stitch|alteration/i, label: 'Tailoring & stitching' },
  { regex: /photograph|videograph|wedding\s+shoot|event\s+shoot/i, label: 'Photography & event shoot' },
  { regex: /catering|tiffin|food\s+delivery|cook|chef/i, label: 'Catering & food service' },
  { regex: /cleaning|housekeeping|maid|deep\s+clean|sofa\s+clean/i, label: 'Cleaning & housekeeping' },
  { regex: /moving|shifting|packers|driver|cab|taxi|trip\s+to|transport|deliver/i, label: 'Transport & delivery' },
  { regex: /security\s+deposit|flat\s+deposit|room\s+deposit|rent\s+deposit|renting|flat\s+rent|house\s+rent|pg\s+rent|lease/i, label: 'Rental & security deposit' },
  { regex: /loan|borrow|lend|udhaar\s+dena|udhaar\s+lena|personal\s+loan/i, label: 'Informal loan agreement' },
  { regex: /onion|pyaaz|pyaz|kanda|wheat|gehu|tomato|potato|sabzi|mandi|quintal|crop|grain/i, label: 'Mandi produce supply' },
  { regex: /woodwork|carpentry|furniture/i, label: 'Woodwork & carpentry' },
];

const NON_MATERIAL_SCOPE = /freelance|tutor|rental|loan|transport|delivery|photograph|cleaning|catering/i;

const NAME_STOPWORDS = new Set([
  'the', 'a', 'an', 'this', 'that', 'my', 'your', 'our', 'his', 'her', 'here', 'there',
  'paying', 'giving', 'taking', 'doing', 'making', 'buying', 'selling', 'renting',
  'working', 'fixing', 'agree', 'agreed', 'ready', 'done', 'good', 'fine', 'ok', 'okay',
  'yes', 'no', 'haan', 'nahi', 'owner', 'contractor', 'malik', 'bhaiya', 'sir', 'ji',
  'kitchen', 'woodwork', 'advance', 'total', 'rupees', 'today', 'tomorrow',
]);

function extractSpokenNames(rawText: string): { speaker1?: string; speaker2?: string } {
  const names: { speaker1?: string; speaker2?: string } = {};

  // Self-identification: "I am Rahul", "My name is Priya", "Main Amit", "This is Deepak"
  const selfMatch = rawText.match(
    /\b(?:i\s+am|i'm|my\s+name\s+is|this\s+is|main|mera\s+naam)\s+([A-Z]?[a-z]{2,16})\b/i
  );
  if (selfMatch) {
    const candidate = selfMatch[1];
    if (!NAME_STOPWORDS.has(candidate.toLowerCase())) {
      names.speaker1 = candidate[0].toUpperCase() + candidate.slice(1).toLowerCase();
    }
  }

  // Counterparty identification: "with Amit", "to Vikram", "from Sharma"
  const otherMatch = rawText.match(
    /\b(?:with|to|from|paying|hiring)\s+([A-Z]?[a-z]{2,16})(?:\s+(?:ji|bhai|sir))?\b/i
  );
  if (otherMatch) {
    const candidate = otherMatch[1];
    if (!NAME_STOPWORDS.has(candidate.toLowerCase())) {
      names.speaker2 = candidate[0].toUpperCase() + candidate.slice(1).toLowerCase();
    }
  }

  return names;
}

/**
 * Open-domain fallback: if a user speaks ANY arbitrary work/deal not in SCOPE_PATTERNS,
 * distill the spoken description into a clean concise contract title instead of ignoring it!
 */
const CONVERSATIONAL_FILLER =
  /^(that\s+was\s+(a\s+)?great\s+response|thank\s+you|thanks|hello|hi|hey|testing|test|mic\s+check|can\s+you\s+hear\s+me|good\s+morning|good\s+evening|ok|okay|nothing|never\s+mind|wait\s+a\s+second)[\s.!?]*$/i;

function extractOpenDomainScope(rawText: string): string | null {
  if (CONVERSATIONAL_FILLER.test(rawText.trim())) {
    return null;
  }
  // Check explicit "for <activity>" clause (e.g., "paying 5000 for dog grooming tomorrow")
  const forMatch = rawText.match(
    /\b(?:for|about|regarding)\s+([a-zA-Z0-9\s,&'-]{3,42}?)(?:\s+(?:for|at|in|by|on|before|within|from|to|with|costing|worth|rupees?|rupaye|rs|₹|inr|advance|tomorrow|today|next|\d)|\s*[.,!?]|$)/i
  );
  if (forMatch && forMatch[1].trim().length >= 3) {
    const phrase = forMatch[1].trim();
    if (!/^(my|the|this|that|it|me|you|him|her|today|tomorrow|advance|total)$/i.test(phrase)) {
      return phrase[0].toUpperCase() + phrase.slice(1);
    }
  }

  // Strip greetings, money, dates, and consent words to preserve the core activity phrase
  const cleaned = rawText
    .replace(/\b(hello|hi|hey|bhaiya|brother|sir|ji|please|actually|okay|ok|yes|haan|i\s+am\s+\w+|my\s+name\s+is\s+\w+|main\s+\w+)\b/gi, ' ')
    .replace(/₹|\brs\.?|\binr|\brupees?|\brupaye|\bhaza?ar|\blakh|\bthousand|\bmillion/gi, ' ')
    .replace(/\b\d[\d,.]*k?\b/gi, ' ')
    .replace(/\b(advance|total|deadline|tareekh|today|tomorrow|aaj|kal|evening|morning|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|by|on|in|for|mein|tak|poora|karo|karta|hoon|manzoor|agree|agreed|confirm|confirmed|badlo|change|bhejo|send)\b/gi, ' ')
    .replace(/[^\w\s&'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  if (words.length >= 2) {
    const title = words.slice(0, 6).join(' ');
    return title[0].toUpperCase() + title.slice(1);
  }
  return null;
}

export function detectVoiceIntent(
  rawText: string,
  currentState: string
): ExtractionResult['intent'] {
  const lower = rawText.toLowerCase();

  if (/\b(pichhla|last\s+contract|purana|sunao|play\s+last|read\s+last)\b/.test(lower)) {
    return 'replay';
  }
  if (/\b(bhejo|bhej\s+do|whatsapp|share\s+karo|send\s+it|share\s+it)\b/.test(lower) && currentState === 'SEALED') {
    return 'send';
  }
  if (
    /\b(badlo|badal|badla|change|edit|update|marchu|maatru|wrong|galat|make\s+it)\b/.test(lower) &&
    currentState === 'READBACK'
  ) {
    return 'edit';
  }
  if (
    /\b(manzoor\s+nahi|nahi\s+manzoor|cancel|mana|refuse|disagree|don't\s+agree|do\s+not\s+agree|vendam|no\s+deal)\b/.test(
      lower
    ) &&
    (currentState === 'CONSENT' || currentState === 'READBACK')
  ) {
    return 'refuse';
  }
  if (
    /\b(manzoor|agree|agreed|accept|accepted|sammatham|sammathikkiren|raji|oppukunnanu|manjur|pakka|yes|yeah|haan|confirm|confirmed|deal|done|ok|okay)\b/.test(
      lower
    ) &&
    currentState === 'CONSENT'
  ) {
    return 'consent';
  }
  if (
    /\b(haan|han|yes|yeah|yep|ok|okay|sahi\s+hai|theek\s+hai|thik\s+hai|seri|ho|confirm|confirmed|correct|right|perfect|sounds\s+good|deal|done|manzoor)\b/.test(
      lower
    ) &&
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
  const detectedNames = extractSpokenNames(rawText);

  const next: ContractTerms = {
    ...existing,
    extraNotes: [...existing.extraNotes],
    fieldConfidence: { ...existing.fieldConfidence },
  };
  const updatedFields: string[] = [];
  let disambiguationNeeded: DisambiguationPrompt | null = null;

  // 1. Work Scope extraction (known categories first, then open-domain arbitrary speech!)
  let matchedPattern = false;
  for (const sp of SCOPE_PATTERNS) {
    if (sp.regex.test(lower)) {
      matchedPattern = true;
      if (next.workScope !== sp.label) {
        next.workScope = sp.label;
        next.fieldConfidence.workScope = asrConfidence;
        updatedFields.push('workScope');
      }
      break;
    }
  }

  if (!matchedPattern && !next.workScope && intent === 'negotiation') {
    const customMatch = normalizedText.match(/([a-zA-Z\s]{3,28})\s+(?:ka\s+kaam|work|repair|service)/i);
    const openScope =
      (customMatch && customMatch[1].trim().length >= 3 ? customMatch[1].trim() : null) ||
      extractOpenDomainScope(normalizedText);
    if (openScope) {
      next.workScope = openScope;
      next.fieldConfidence.workScope = asrConfidence;
      updatedFields.push('workScope');
    }
  }

  // 2. Amounts (Total vs Advance) with low-confidence acoustic guard (< 0.85)
  const parsedAmounts = parseIndianAmounts(normalizedText, asrConfidence);
  const mentionsAdvance = /\b(advance|upfront|token|booking|now|today\s+pay)\b/i.test(lower);
  const mentionsTotal = /\b(total|poora|poore|mein|rate|price|rupaye|rupees?|rubai|taka|deal|cost|for)\b/i.test(lower);

  for (const amt of parsedAmounts) {
    const idx = lower.indexOf(amt.rawMatch.toLowerCase());
    const windowText =
      idx >= 0 ? lower.slice(Math.max(0, idx - 24), Math.min(lower.length, idx + amt.rawMatch.length + 24)) : lower;

    const isAdvanceValue =
      /\b(advance|upfront|token|booking)\b/i.test(windowText) ||
      (mentionsAdvance && !mentionsTotal && next.totalAmountInr !== null && amt.value < next.totalAmountInr) ||
      (currentState === 'CLARIFYING' && next.totalAmountInr !== null && next.advanceInr === null && amt.value < next.totalAmountInr);

    const targetField: 'advanceInr' | 'totalAmountInr' = isAdvanceValue
      ? 'advanceInr'
      : 'totalAmountInr';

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

  if (/\b(no\s+advance|zero\s+advance|advance\s+nahi|pay\s+after|pay\s+later|on\s+delivery|baad\s+mein\s+poora)\b/i.test(lower)) {
    next.advanceInr = 0;
    next.fieldConfidence.advanceInr = asrConfidence;
    updatedFields.push('advanceInr');
  }

  // 3. Materials / Extra Terms responsibility (works for both physical & service deals!)
  const materialParts: string[] = next.materialsBy ? next.materialsBy.split(', ') : [];
  const addMaterialNote = (note: string) => {
    if (!materialParts.includes(note)) {
      materialParts.push(note);
    }
  };

  if (/plywood\s+(mera|malik|owner|ghar\s*malik|by\s+owner|by\s+me)/i.test(lower) || /owner.*plywood/i.test(lower)) {
    addMaterialNote('Plywood by Owner');
    updatedFields.push('materialsBy');
  } else if (/plywood\s+(tera|contractor|by\s+contractor|with\s+material)/i.test(lower)) {
    addMaterialNote('Plywood by Contractor');
    updatedFields.push('materialsBy');
  } else if (
    /materials?\s+(mera|malik|owner|by\s+owner|by\s+me|i\s+will\s+buy)/i.test(lower) ||
    /(porulgal|sahitya)\s+(owner|malik|ennoda)/i.test(lower) ||
    /\b(i\s+will\s+provide|i\s+supply|owner\s+buys|buyer\s+provides)\b/i.test(lower)
  ) {
    addMaterialNote('Materials by Owner');
    updatedFields.push('materialsBy');
  } else if (
    /\b(with\s+materials?|saaman\s+samet|samaan\s+mera|contractor\s+buys|seller\s+provides|you\s+provide|provider\s+includes)\b/i.test(
      lower
    )
  ) {
    addMaterialNote('Materials by Provider');
    updatedFields.push('materialsBy');
  } else if (
    /\b(all\s+inclusive|all\s+included|everything\s+included|no\s+materials?|not\s+applicable|no\s+extra|nothing\s+extra|service\s+only|labour\s+only|sab\s+shamil|koi\s+samaan\s+nahi)\b/i.test(
      lower
    )
  ) {
    addMaterialNote('All-inclusive / No extra costs');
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

  // 4. Deadline date/time extraction (dates, weekdays, relative days, evening/today/tomorrow)
  const datePatterns: Array<{ regex: RegExp; format: (m: RegExpMatchArray) => string }> = [
    {
      regex:
        /\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:of\s+)?(tareekh|tarikh|jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/i,
      format: (m) =>
        m[2].toLowerCase().startsWith('tar')
          ? `${m[1]}th of month`
          : `${m[1]} ${m[2][0].toUpperCase()}${m[2].slice(1)}`,
    },
    {
      regex: /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i,
      format: (m) => `${m[2]} ${m[1][0].toUpperCase()}${m[1].slice(1)}`,
    },
    {
      regex: /\b(\d{1,2})\s*(din|days?|hafte|weeks?|months?|mahine)\b/i,
      format: (m) => {
        const unit = m[2].toLowerCase();
        const label = unit.startsWith('haf') || unit.startsWith('week')
          ? 'weeks'
          : unit.startsWith('mon') || unit.startsWith('mah')
          ? 'months'
          : 'days';
        return `Within ${m[1]} ${label}`;
      },
    },
    {
      regex: /\b(end\s+of\s+(?:the\s+)?month|next\s+week|next\s+month|this\s+evening|by\s+evening|tonight|shaam\s+tak|agle\s+hafte|agla\s+mahina)\b/i,
      format: (m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(),
    },
    {
      regex: /\b(today|tomorrow|kal|parso|aaj|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvaar|mangalvaar|budhvaar|guruvaar|shukravaar|shanivaar|ravivaar)\b/i,
      format: (m) => {
        const w = m[1].toLowerCase();
        if (w === 'today' || w === 'aaj') return 'Today';
        if (w === 'tomorrow' || w === 'kal') return 'Tomorrow';
        return `By ${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}`;
      },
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
    detectedNames,
    intent,
  };
}

export function detectLoopholes(terms: ContractTerms): LoopholeQuestion[] {
  const questions: LoopholeQuestion[] = [];

  if (!terms.workScope) {
    questions.push({
      id: 'missing-scope',
      field: 'workScope',
      questionHi: 'Kaun sa kaam ya deal tay kar rahe hain? Chhote shabdon mein boliye.',
      spokenHi: 'कौन सा काम या डील तय कर रहे हैं? कृपया छोटे शब्दों में बोलिए।',
      questionEn: 'What exact work or deal are you agreeing on?',
      questionTa: 'Enna velai seiyya vendum?',
      spokenTa: 'என்ன வேலை செய்ய வேண்டும்?',
      questionMr: 'Nekkicha konta kam karayche aahe?',
      spokenMr: 'नेमके कोणते काम करायचे आहे?',
      reason: 'Work / deal scope is missing',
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
    const isServiceDeal = Boolean(terms.workScope && NON_MATERIAL_SCOPE.test(terms.workScope));
    questions.push({
      id: 'missing-materials',
      field: 'materialsBy',
      questionHi: isServiceDeal
        ? 'Kya sab kharch shamil hai, ya koi extra charge alag se hai?'
        : 'Samaan aur materials kaun kharidega—owner ya provider? Ya sab included hai?',
      spokenHi: isServiceDeal
        ? 'क्या सारा ख़र्च शामिल है, या कोई एक्स्ट्रा चार्ज अलग से होगा?'
        : 'सामान और मटीरियल कौन ख़रीदेगा—मालिक या कॉन्ट्रैक्टर? या सब शामिल है?',
      questionEn: isServiceDeal
        ? 'Is everything all-inclusive, or are there any extra costs?'
        : 'Who pays for materials—owner, provider, or all-inclusive?',
      questionTa: 'Porulgal yaar vaanguvaargal—owner aa provider aa, illai ellam serndha?',
      spokenTa: 'பொருட்கள் யார் வாங்குவார்கள்—உரிமையாளரா அல்லது எல்லாம் சேர்ந்துள்ளதா?',
      questionMr: 'Sahitya kon ghenar—malik ki provider, ki sarva shamil aahe?',
      spokenMr: 'साहित्य कोण घेणार—मालक की कॉन्ट्रॅक्टर, की सर्व शामिल आहे?',
      reason: 'Material / extra-cost responsibility not yet specified',
    });
  }

  if (terms.advanceInr === null) {
    questions.push({
      id: 'missing-advance',
      field: 'advanceInr',
      questionHi: 'Aaj advance kitna diya ja raha hai? (Ya bolo "no advance")',
      spokenHi: 'आज एडवांस कितना रुपये दिया जा रहा है? या कोई एडवांस नहीं है?',
      questionEn: 'How much advance today? (Or say "no advance")',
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
      questionHi: 'Kaam kis tareekh ya din tak poora karna hai?',
      spokenHi: 'काम किस तारीख़ या दिन तक पूरा करना है?',
      questionEn: 'By which date or day will this be finished?',
      questionTa: 'Velai endha thedhiyil mudiyum?',
      spokenTa: 'வேலை எந்த தேதியில் முடியும்?',
      questionMr: 'Kam kontya tarkheparyant purna honar?',
      spokenMr: 'काम कोणत्या तारखेपर्यंत पूर्ण होणार आहे?',
      reason: 'Completion deadline not specified',
    });
  }

  return questions.slice(0, 2);
}

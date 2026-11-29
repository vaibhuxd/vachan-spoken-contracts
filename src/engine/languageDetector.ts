import { ContractTerms, LanguageCode } from '../types/vachan';
import { formatInr } from './indianNumeralParser';

/**
 * Per-Utterance Indian Language Detector & Bilingual Summary Generator
 * Returns BOTH:
 *  - displayText: clean readable text for screen & WhatsApp
 *  - spokenText: authentic native Devanagari / Tamil / Marathi / Telugu / Bengali / Kannada
 *    script so Neural Indian voices & ElevenLabs pronounce every word naturally!
 */

export interface SpokenPair {
  displayText: string;
  spokenText: string;
}

const UNICODE_RANGES: Array<{ code: LanguageCode; regex: RegExp }> = [
  { code: 'ta', regex: /[\u0B80-\u0BFF]/ },
  { code: 'te', regex: /[\u0C00-\u0C7F]/ },
  { code: 'kn', regex: /[\u0C80-\u0CFF]/ },
  { code: 'bn', regex: /[\u0980-\u09FF]/ },
  { code: 'hi', regex: /[\u0900-\u097F]/ },
];

const ROMANIZED_MARKERS: Record<LanguageCode, RegExp> = {
  ta: /\b(anna|seri|panna|vendam|irukku|rooba|rubai|sammatham|velai|naalai|kudunga|illai|enna|sollunga)\b/i,
  mr: /\b(bhau|ahe|aahe|paise|tumcha|majha|manjur|kam|karaycha|udya|kitti|ho|nahi\s+bhau)\b/i,
  te: /\b(anna|cheyyali|entha|undi|sari|oppukunnanu|pani|repu|rupayalu)\b/i,
  bn: /\b(dada|koto|hobe|thik\s+ache|taka|kaaj|ami|raji|bhalo)\b/i,
  kn: /\b(anna|eshtu|agutte|kelasa|sari|oppige|dundu|naale)\b/i,
  hi: /\b(bhaiya|haan|nahi|mein|mera|tera|kaam|rupaye|hazaar|tareekh|poora|alag|shamil|manzoor|badlo|bhejo|kitna|malik|thekedar|aaj|tak|karo|lagega|batao)\b/i,
  en: /\b(please|confirm|agree|total|advance|materials|included|excluded|change|kitchen|contract|deadline|thousand)\b/i,
};

export function detectUtteranceLanguage(
  text: string,
  fallback: LanguageCode = 'hi'
): LanguageCode {
  for (const { code, regex } of UNICODE_RANGES) {
    if (regex.test(text)) {
      if (code === 'hi' && /आहे|माझं|तुमचं|मंजूर/.test(text)) return 'mr';
      return code;
    }
  }

  const checkOrder: LanguageCode[] = ['ta', 'mr', 'te', 'bn', 'kn', 'hi', 'en'];
  let bestLang: LanguageCode = fallback;
  let bestHits = 0;

  for (const lang of checkOrder) {
    const matches = text.match(new RegExp(ROMANIZED_MARKERS[lang].source, 'gi'));
    const hits = matches ? matches.length : 0;
    if (hits > bestHits) {
      bestHits = hits;
      bestLang = lang;
    }
  }

  return bestLang;
}

export function amountToDevanagariWords(amount: number | null): string {
  if (amount === null || Number.isNaN(amount)) return 'तय नहीं';
  const exactMap: Record<number, string> = {
    0: 'शून्य',
    5000: 'पाँच हज़ार',
    10000: 'दस हज़ार',
    12000: 'बारह हज़ार',
    13000: 'तेरह हज़ार',
    14000: 'चौदह हज़ार',
    15000: 'पंद्रह हज़ार',
    20000: 'बीस हज़ार',
    25000: 'पच्चीस हज़ार',
    30000: 'तीस हज़ार',
    40000: 'चालीस हज़ार',
    42000: 'बयालीस हज़ार',
    45000: 'पैंतालीस हज़ार',
    50000: 'पचास हज़ार',
    60000: 'साठ हज़ार',
    80000: 'अस्सी हज़ार',
    100000: 'एक लाख',
  };
  return exactMap[amount] || `${amount.toLocaleString('en-IN')}`;
}

function scopeToHindi(scope: string): string {
  const lower = scope.toLowerCase();
  if (lower.includes('kitchen')) return 'किचन वुडवर्क';
  if (lower.includes('wardrobe')) return 'वॉर्डरोब और कारपेंट्री';
  if (lower.includes('paint')) return 'पेंटिंग का काम';
  if (lower.includes('plumb')) return 'प्लंबिंग का काम';
  if (lower.includes('tile')) return 'टाइल्स फिटिंग का काम';
  if (lower.includes('electric')) return 'इलेक्ट्रिकल वायरिंग';
  if (lower.includes('deposit')) return 'किराए का सिक्योरिटी डिपॉज़िट';
  if (lower.includes('mandi')) return 'मंडी फ़सल सप्लाई';
  return scope;
}

function materialsToHindi(materials: string): string {
  const lower = materials.toLowerCase();
  const parts: string[] = [];
  if (lower.includes('plywood by owner')) parts.push('प्लाईवुड मालिक का');
  else if (lower.includes('plywood by contractor')) parts.push('प्लाईवुड कॉन्ट्रैक्टर का');
  else if (lower.includes('all materials by owner')) parts.push('सारा सामान मालिक का');
  else if (lower.includes('materials by contractor')) parts.push('सारा सामान कॉन्ट्रैक्टर का');

  if (lower.includes('hardware extra')) parts.push('हार्डवेयर अलग से मालिक का');
  else if (lower.includes('hardware included')) parts.push('हार्डवेयर शामिल');

  return parts.length > 0 ? parts.join(' और ') : materials;
}

function deadlineToHindi(deadline: string): string {
  const m = deadline.match(/(\d{1,2})th of month/i);
  if (m) return `${m[1]} तारीख़ तक`;
  const d = deadline.match(/Within (\d+) days/i);
  if (d) return `${d[1]} दिन के अंदर`;
  return `${deadline} तक`;
}

export function buildSummaryPairForLanguage(
  terms: ContractTerms,
  lang: LanguageCode
): SpokenPair {
  const scope = terms.workScope || 'agreed work';
  const total = terms.totalAmountInr ? terms.totalAmountInr.toLocaleString('en-IN') : 'TBD';
  const materials = terms.materialsBy || 'owner';
  const advance = terms.advanceInr !== null ? terms.advanceInr.toLocaleString('en-IN') : '0';
  const deadline = terms.deadlineDate || 'agreed date';

  const polishNoteHi =
    terms.polishOrFinishIncluded === true
      ? ', polish shamil'
      : terms.polishOrFinishIncluded === false
      ? ', polish alag'
      : '';
  const polishDeva =
    terms.polishOrFinishIncluded === true
      ? ', पॉलिश शामिल'
      : terms.polishOrFinishIncluded === false
      ? ', पॉलिश अलग'
      : '';
  const polishNoteEn =
    terms.polishOrFinishIncluded === true
      ? ', polish included'
      : terms.polishOrFinishIncluded === false
      ? ', polish excluded'
      : '';

  switch (lang) {
    case 'en': {
      const text = `Final agreement: ${scope}, total ${formatInr(terms.totalAmountInr)}, materials ${materials}${polishNoteEn}, ${formatInr(terms.advanceInr)} advance today, completion by ${deadline}. Say Yes to confirm, or Change to edit.`;
      return { displayText: text, spokenText: text };
    }
    case 'ta':
      return {
        displayText: `Irudhi oppandham: ${scope}, mottham ₹${total}, materials: ${materials}${polishNoteEn}, inru advance ₹${advance}, deadline: ${deadline}. Sari endral 'Seri' sollunga, maatra 'Maatru' sollunga.`,
        spokenText: `இறுதி ஒப்பந்தம் கேளுங்கள். ${scope}, மொத்தம் ${total} ரூபாய், பொருட்கள் ${materials}, இன்று அட்வான்ஸ் ${advance} ரூபாய், ${deadline} தேதிக்குள் வேலை முடியும். எல்லாம் சரியென்றால் 'சரி' சொல்லுங்கள், மாற்ற வேண்டுமென்றால் 'மாற்று' சொல்லுங்கள்.`,
      };
    case 'mr':
      return {
        displayText: `Antim karar: ${scope}, ekun ₹${total}, sahitya: ${materials}${polishNoteHi}, aaj advance ₹${advance}, purna: ${deadline}. Barobar asel tar 'Ho' mhana, badlayche asel tar 'Badla' mhana.`,
        spokenText: `अंतिम करार ऐका. ${scopeToHindi(scope)}, एकूण ${amountToDevanagariWords(terms.totalAmountInr)} रुपये, ${materialsToHindi(materials)}${polishDeva}, आज ॲडव्हान्स ${amountToDevanagariWords(terms.advanceInr)} रुपये, आणि ${deadlineToHindi(deadline)} काम पूर्ण. बरोबर असेल तर 'हो' म्हणा, किंवा बदलायचे असेल तर 'बदला' म्हणा.`,
      };
    case 'bn':
      return {
        displayText: `Churanto chukti: ${scope}, mot ₹${total}, materials: ${materials}${polishNoteEn}, aaj advance ₹${advance}, deadline: ${deadline}. Thik thakle 'Haan' bolun, bodlate 'Badlo' bolun.`,
        spokenText: `চূড়ান্ত চুক্তি শুনুন। ${scope}, মোট ${total} টাকা, আজ অ্যাডভান্স ${advance} টাকা, এবং ${deadline} এর মধ্যে কাজ শেষ হবে। ঠিক থাকলে 'হ্যাঁ' বলুন, বদলাতে চাইলে 'বদলো' বলুন।`,
      };
    case 'te':
      return {
        displayText: `Thudi oppandam: ${scope}, mottham ₹${total}, materials: ${materials}${polishNoteEn}, eroju advance ₹${advance}, deadline: ${deadline}. Sari aithe 'Sari' cheppandi.`,
        spokenText: `తుది ఒప్పందం వినండి. ${scope}, మొత్తం ${total} రూపాయలు, ఈరోజు అడ్వాన్స్ ${advance} రూపాయలు, ${deadline} లోపు పని పూర్తవుతుంది. సరి అయితే 'సరి' చెప్పండి.`,
      };
    case 'kn':
      return {
        displayText: `Antima oppanda: ${scope}, ottu ₹${total}, materials: ${materials}${polishNoteEn}, indu advance ₹${advance}, deadline: ${deadline}. Sari iddare 'Sari' heli.`,
        spokenText: `ಅಂತಿಮ ಒಪ್ಪಂದ ಕೇಳಿ. ${scope}, ಒಟ್ಟು ${total} ರೂಪಾಯಿ, ಇಂದು ಅಡ್ವಾನ್ಸ್ ${advance} ರೂಪಾಯಿ, ${deadline} ಒಳಗೆ ಕೆಲಸ ಪೂರ್ಣಗೊಳ್ಳುತ್ತದೆ. ಸರಿ ಇದ್ದರೆ 'ಸರಿ' ಹೇಳಿ.`,
      };
    case 'hi':
    default:
      return {
        displayText: `Final samjhauta: ${scope}, total ₹${total}, ${materials}${polishNoteHi}, ₹${advance} advance aaj, ${deadline} tak poora. Sahi hai toh 'Haan' boliye, badalna ho toh 'Badlo'.`,
        spokenText: `फ़ाइनल समझौता सुन लीजिए। ${scopeToHindi(scope)}, कुल ${amountToDevanagariWords(terms.totalAmountInr)} रुपये, ${materialsToHindi(materials)}${polishDeva}, आज ${amountToDevanagariWords(terms.advanceInr)} रुपये एडवांस, और ${deadlineToHindi(deadline)} काम पूरा। सब सही है तो 'हाँ' बोलिए, या कुछ बदलना हो तो 'बदलो' बोलिए।`,
      };
  }
}

export function buildSummaryForLanguage(terms: ContractTerms, lang: LanguageCode): string {
  return buildSummaryPairForLanguage(terms, lang).displayText;
}

export function getSpokenPromptPair(
  key:
    | 'greeting'
    | 'noiseWarning'
    | 'silencePrompt'
    | 'offlineNotice'
    | 'consentOwner'
    | 'consentContractor'
    | 'consentRefused'
    | 'sealed',
  lang: LanguageCode,
  meta?: { name?: string; contractId?: string }
): SpokenPair {
  const isEn = lang === 'en';
  const isTa = lang === 'ta';
  const spokenName = meta?.name || (key === 'consentOwner' ? 'रमेश' : 'सुरेश');
  const contractDigits = (meta?.contractId || 'VCH-4821').replace(/[^0-9]/g, '').split('').join(' ');

  switch (key) {
    case 'greeting':
      if (isTa) {
        return {
          displayText: 'Vachan thayaar. Iruvarum velai, vilai, matrum thedhi sollunga.',
          spokenText: 'வச்சன் தயாராக உள்ளது. இருவரும் வேலை, மொத்த விலை, மற்றும் தேதி சொல்லுங்கள்.',
        };
      }
      if (isEn) {
        const t = 'Vachan is ready. Both of you speak the work, total price, materials, and deadline.';
        return { displayText: t, spokenText: t };
      }
      return {
        displayText: 'Vachan taiyaar hai. Dono log apna kaam, rate, aur tareekh boliye.',
        spokenText: 'वचन तैयार है। दोनों लोग आराम से अपना काम, रेट, और तारीख़ बोलिए।',
      };

    case 'noiseWarning':
      if (isEn) {
        const t = 'Background noise is too high. Please hold the phone closer and repeat.';
        return { displayText: t, spokenText: t };
      }
      return {
        displayText: 'Shor bahut hai, phone paas laakar phir boliye.',
        spokenText: 'शोर बहुत ज़्यादा है। कृपया फ़ोन थोड़ा पास लाकर फिर से बोलिए।',
      };

    case 'silencePrompt':
      if (isEn) {
        const t = 'I am listening. Please go ahead and speak your terms.';
        return { displayText: t, spokenText: t };
      }
      return {
        displayText: 'Main sun raha hoon, boliye.',
        spokenText: 'मैं सुन रही हूँ, आगे बोलिए।',
      };

    case 'offlineNotice':
      return {
        displayText: 'Network kamzor hai, record save ho gaya, signal aate hi seal ho jayega.',
        spokenText: 'नेटवर्क कमज़ोर है, आपका रिकॉर्ड सुरक्षित सेव हो गया है। सिग्नल आते ही कॉन्ट्रैक्ट अपने आप सील हो जाएगा।',
      };

    case 'consentOwner':
      if (isTa) {
        return {
          displayText: `Mudhalil owner sollunga: Naan ${meta?.name || 'Karthik'}, sammathikkiren.`,
          spokenText: `முதலில் உரிமையாளர் சொல்லுங்கள்: நான் ${meta?.name || 'கார்த்திக்'}, இந்த ஒப்பந்தத்திற்கு சம்மதிக்கிறேன்.`,
        };
      }
      if (isEn) {
        const t = `First, owner please say: I, ${meta?.name || 'Owner'}, agree to this contract.`;
        return { displayText: t, spokenText: t };
      }
      return {
        displayText: `Pehle malik boliye: Main ${meta?.name || 'Ramesh'}, manzoor karta hoon.`,
        spokenText: `पहले मालिक बोलिए: मैं ${spokenName}, यह समझौता मंज़ूर करता हूँ।`,
      };

    case 'consentContractor':
      if (isEn) {
        const t = `Now, contractor please say: I, ${meta?.name || 'Contractor'}, agree to this contract.`;
        return { displayText: t, spokenText: t };
      }
      return {
        displayText: `Ab contractor boliye: Main ${meta?.name || 'Suresh'}, manzoor karta hoon.`,
        spokenText: `अब कॉन्ट्रैक्टर बोलिए: मैं ${spokenName}, यह समझौता मंज़ूर करता हूँ।`,
      };

    case 'consentRefused':
      return {
        displayText: 'Dono ki manzoori zaroori hai. Contract seal nahi hua; shartein dobara theek karte hain.',
        spokenText: 'दोनों की मंज़ूरी ज़रूरी है। कॉन्ट्रैक्ट सील नहीं हुआ है। चलिए, शर्तें दोबारा ठीक करते हैं।',
      };

    case 'sealed':
      return {
        displayText: `Vachan pakka ho gaya. Contract ${meta?.contractId || 'VCH-4821'} taiyaar hai; WhatsApp pe bhejne ke liye 'Bhejo' boliye.`,
        spokenText: `वचन पक्का हो गया। कॉन्ट्रैक्ट नंबर ${contractDigits} सुरक्षित सील हो गया है। व्हाट्सऐप पर भेजने के लिए 'भेजो' बोलिए।`,
      };
  }
}

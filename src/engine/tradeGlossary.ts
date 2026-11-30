/**
 * Indian Informal-Economy Trade Glossary, Devanagari Script Bridge & Accent Normalizer
 * Maps Devanagari Hindi words/digits + heavy regional phonetic ASR errors
 * ("plai", "haardwer", "levar", "tarikh") into canonical terms so extraction
 * works accurately whether speech arrives in Devanagari, Hinglish, or Indian English.
 */

export interface NormalizationResult {
  normalizedText: string;
  corrections: string[];
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const DEVANAGARI_LEXICON: Array<[RegExp, string]> = [
  [/किचन/g, 'kitchen'],
  [/रसोई/g, 'kitchen'],
  [/वुडवर्क|वुड\s*वर्क|लकड़ी\s*का\s*काम/g, 'woodwork'],
  [/अलमारी|वॉर्डरोब/g, 'wardrobe'],
  [/पेंटिंग|पेंट|रंगाई/g, 'paint'],
  [/प्लंबिंग|पाइप/g, 'plumbing'],
  [/टाइल्स|टाइल/g, 'tile fitting'],
  [/वायरिंग|बिजली/g, 'electrical work'],
  [/किराया|डिपॉज़िट|डिपॉजिट/g, 'security deposit'],
  [/प्लाईवुड|प्लाई/g, 'plywood'],
  [/हार्डवेयर/g, 'hardware'],
  [/पॉलिश/g, 'polish'],
  [/एडवांस|बयाना|पेशगी/g, 'advance'],
  [/तारीख़|तारीख/g, 'tareekh'],
  [/मज़दूरी|मजदूरी|लेबर/g, 'labour'],
  [/उधार|बाकी/g, 'udhaar'],
  [/सामान|मटीरियल/g, 'materials'],
  [/मालिक/g, 'malik'],
  [/ठेकेदार|कॉन्ट्रैक्टर|मिस्त्री/g, 'contractor'],
  [/शामिल/g, 'shamil'],
  [/अलग|एक्स्ट्रा/g, 'alag'],
  [/मेरा/g, 'mera'],
  [/तुम्हारा|तेरा/g, 'tera'],
  [/पूरा|पूरी/g, 'poora'],
  [/आज/g, 'aaj'],
  [/कल/g, 'kal'],
  [/दिन/g, 'din'],
  [/हज़ार|हजार/g, 'hazaar'],
  [/लाख/g, 'lakh'],
  [/सौ/g, 'sau'],
  [/रुपये|रुपए|रुपया/g, 'rupaye'],
  [/बयालीस/g, 'byaalis'],
  [/चालीस/g, 'chaalees'],
  [/पैंतालीस/g, '45'],
  [/पचास/g, 'pachaas'],
  [/तीस/g, 'tees'],
  [/पच्चीस/g, 'pachchees'],
  [/बीस/g, 'bees'],
  [/पंद्रह/g, '15'],
  [/चौदह/g, 'chaudah'],
  [/तेरह/g, 'terah'],
  [/बारह/g, 'barah'],
  [/दस/g, 'das'],
  [/पाँच|पांच/g, 'paanch'],
  [/मंज़ूर\s*नहीं|मंजूर\s*नहीं|नहीं\s*मंज़ूर/g, 'manzoor nahi'],
  [/मंज़ूर|मंजूर|सहमत/g, 'manzoor'],
  [/बदलो|बदल\s*दो|चेंज/g, 'badlo'],
  [/भेजो|भेज\s*दो|व्हाट्सऐप/g, 'bhejo'],
  [/पिछला|पुराना|सुनाओ/g, 'pichhla sunao'],
  [/हाँ|हां|जी\s*हाँ|सही\s*है|ठीक\s*है/g, 'haan'],
  [/नहीं/g, 'nahi'],
  [/में/g, 'mein'],
  [/तक/g, 'tak'],
  [/करो/g, 'karo'],
];

interface GlossaryEntry {
  pattern: RegExp;
  replacement: string;
  label: string;
}

const TRADE_GLOSSARY: GlossaryEntry[] = [
  { pattern: /\b(plai|ply|playwood|plaiwood|ply\s*wood|livewood|life\s*wood|flywood)\b/gi, replacement: 'plywood', label: 'plai → plywood' },
  { pattern: /\b(haardwer|hardwear|hard\s*ware|hardwar)\b/gi, replacement: 'hardware', label: 'haardwer → hardware' },
  { pattern: /\b(lebar|levar|labor|laibar|majdoori|mazdoori)\b/gi, replacement: 'labour', label: 'lebar → labour' },
  { pattern: /\b(paalish|polesh|palish|varnish)\b/gi, replacement: 'polish', label: 'palish → polish' },
  { pattern: /\b(pent|pait|paints|rangai)\b/gi, replacement: 'paint', label: 'pent → paint' },
  { pattern: /\b(tarikh|tareek|tarik|taarikh|tariq)\b/gi, replacement: 'tareekh', label: 'tarikh → tareekh' },
  { pattern: /\b(baya\s*lee|byalis|biolies|bayalis)\b/gi, replacement: 'byaalis', label: 'byaalis → 42' },
  { pattern: /\b(sajar|hajar|hazar)\b/gi, replacement: 'hazaar', label: 'hajar → hazaar' },
  { pattern: /\b(udhar|oodhar|baaki|baki)\b/gi, replacement: 'udhaar', label: 'udhar → udhaar' },
  { pattern: /\b(maalik|malkin|gharmalik|owner)\b/gi, replacement: 'malik', label: 'maalik → malik' },
  { pattern: /\b(thekedaar|tekedar|mistri|karigar|carpenter|plumber|mason)\b/gi, replacement: 'contractor', label: 'mistri/thekedar → contractor' },
  { pattern: /\b(advans|advaans|bayana|bayaana|peshgi)\b/gi, replacement: 'advance', label: 'bayana/advans → advance' },
  { pattern: /\b(kichen|kichan|rasoi)\b/gi, replacement: 'kitchen', label: 'kichan → kitchen' },
  { pattern: /\b(wood\s*work|lakdi\s*ka\s*kaam|furniture\s*kaam)\b/gi, replacement: 'woodwork', label: 'lakdi ka kaam → woodwork' },
  { pattern: /\b(shamil|shaamil|included|andar\s*hi|sath\s*mein|saath\s*mein)\b/gi, replacement: 'shamil', label: 'included → shamil' },
  { pattern: /\b(alag|alleg|extra|bahar\s*se|excluded)\b/gi, replacement: 'alag', label: 'extra → alag' },
  { pattern: /\b(samaan|saaman|material|maaterial|maal)\b/gi, replacement: 'materials', label: 'samaan → materials' },
  { pattern: /\b(manjur|manjoor|manzur)\b/gi, replacement: 'manzoor', label: 'manjur → manzoor' },
  { pattern: /\b(kiraya|bhaada|rent|deposit|sikyoriti)\b/gi, replacement: 'deposit', label: 'rent/sikyoriti → deposit' },
  { pattern: /\b(pyaaz|pyaz|kanda|onion|gehu|wheat|sabzi|mandi)\b/gi, replacement: '$1', label: 'mandi produce term recognized' },
];

export const GLOSSARY_KEYWORDS = [
  'Vachan',
  'hazaar',
  'lakh',
  'tareekh',
  'plywood',
  'hardware',
  'labour',
  'polish',
  'udhaar',
  'advance',
  'malik',
  'contractor',
  'manzoor',
  'badlo',
  'bhejo',
];

export function bridgeDevanagariToCanonical(text: string): string {
  let out = text.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
  for (const [pattern, rep] of DEVANAGARI_LEXICON) {
    out = out.replace(pattern, ` ${rep} `);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function normalizeIndianTradeSpeech(rawText: string): NormalizationResult {
  const bridged = bridgeDevanagariToCanonical(rawText.trim());
  let normalizedText = bridged;
  const corrections: string[] = [];

  if (bridged !== rawText.trim() && /[\u0900-\u097F]/.test(rawText)) {
    corrections.push('Devanagari → canonical');
  }

  for (const entry of TRADE_GLOSSARY) {
    if (entry.pattern.test(normalizedText)) {
      const before = normalizedText;
      normalizedText = normalizedText.replace(entry.pattern, entry.replacement);
      if (before.toLowerCase() !== normalizedText.toLowerCase() || entry.label.includes('recognized')) {
        if (!corrections.includes(entry.label)) {
          corrections.push(entry.label);
        }
      }
    }
  }

  return { normalizedText, corrections };
}

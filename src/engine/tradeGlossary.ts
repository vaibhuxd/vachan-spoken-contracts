/**
 * Indian Informal-Economy Trade Glossary & Accent Normalizer
 * Maps heavy regional phonetic ASR errors ("plai", "haardwer", "levar", "tarikh")
 * and regional words across Hindi, Marathi, Tamil, Telugu, Bengali, and Kannada
 * into canonical trade terms so extraction stays deterministic.
 */

export interface NormalizationResult {
  normalizedText: string;
  corrections: string[];
}

interface GlossaryEntry {
  pattern: RegExp;
  replacement: string;
  label: string;
}

const TRADE_GLOSSARY: GlossaryEntry[] = [
  { pattern: /\b(plai|ply|playwood|plaiwood|ply\s*wood)\b/gi, replacement: 'plywood', label: 'plai → plywood' },
  { pattern: /\b(haardwer|hardwear|hard\s*ware|hardwar)\b/gi, replacement: 'hardware', label: 'haardwer → hardware' },
  { pattern: /\b(lebar|levar|labor|laibar|majdoori|mazdoori)\b/gi, replacement: 'labour', label: 'lebar → labour' },
  { pattern: /\b(paalish|polesh|palish|varnish)\b/gi, replacement: 'polish', label: 'palish → polish' },
  { pattern: /\b(pent|pait|paints|rangai)\b/gi, replacement: 'paint', label: 'pent → paint' },
  { pattern: /\b(tarikh|tareek|tarik|taarikh)\b/gi, replacement: 'tareekh', label: 'tarikh → tareekh' },
  { pattern: /\b(udhar|oodhar|baaki|baki)\b/gi, replacement: 'udhaar', label: 'udhar → udhaar' },
  { pattern: /\b(maalik|malkin|gharmalik|owner)\b/gi, replacement: 'malik', label: 'maalik → malik' },
  { pattern: /\b(thekedaar|tekedar|mistri|karigar|carpenter|plumber|mason)\b/gi, replacement: 'contractor', label: 'mistri/thekedar → contractor' },
  { pattern: /\b(advans|advaans|bayana|bayaana|peshgi)\b/gi, replacement: 'advance', label: 'bayana/advans → advance' },
  { pattern: /\b(samaan|saaman|material|maaterial|maal)\b/gi, replacement: 'materials', label: 'samaan → materials' },
  { pattern: /\b(kichen|kichan|rasoi)\b/gi, replacement: 'kitchen', label: 'kichan → kitchen' },
  { pattern: /\b(wood\s*work|lakdi\s*ka\s*kaam|furniture\s*kaam)\b/gi, replacement: 'woodwork', label: 'lakdi ka kaam → woodwork' },
  { pattern: /\b(shamil|shaamil|included|andar\s*hi|sath\s*mein|saath\s*mein)\b/gi, replacement: 'shamil', label: 'included → shamil' },
  { pattern: /\b(alag|extra|bahar\s*se|excluded)\b/gi, replacement: 'alag', label: 'extra → alag' },
  { pattern: /\b(kiraya|bhaada|rent|deposit|sikyoriti)\b/gi, replacement: 'deposit', label: 'rent/sikyoriti → deposit' },
  { pattern: /\b(pyaaz|pyaz|kanda|onion|gehu|wheat|sabzi|mandi)\b/gi, replacement: '$1', label: 'mandi produce term recognized' },
];

export const GLOSSARY_KEYWORDS = [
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
];

export function normalizeIndianTradeSpeech(rawText: string): NormalizationResult {
  let normalizedText = rawText.trim();
  const corrections: string[] = [];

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

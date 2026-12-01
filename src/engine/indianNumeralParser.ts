/**
 * Indian Numeral & Code-Switched Currency Parser
 * Handles Hindi/Hinglish/English numbers ("byaalis hazaar", "chaalees hazaar",
 * "42k", "42,000", "forty-two thousand", "dedh lakh", "saade paanch hazaar"),
 * plus acoustic confusion pairs (40,000 vs 14,000, 50,000 vs 15,000, etc.).
 */

export interface ParsedAmount {
  value: number;
  rawMatch: string;
  confidence: number;
  ambiguousAlternative?: number;
  wordRepresentationHi: string;
}

const HINDI_UNITS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  cheh: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  baara: 12,
  terah: 13,
  chaudah: 14,
  chauda: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnees: 19,
  bees: 20,
  ikkees: 21,
  baais: 22,
  teis: 23,
  chaubees: 24,
  pachchees: 25,
  pachees: 25,
  pachis: 25,
  chhabbees: 26,
  sattais: 27,
  atthais: 28,
  untees: 29,
  tees: 30,
  paintees: 35,
  chaalees: 40,
  chalis: 40,
  ektaalis: 41,
  byaalis: 42,
  bayalis: 42,
  byalis: 42,
  pachas: 50,
  pachaas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
};

const ENGLISH_UNITS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/**
 * Common acoustic confusion pairs in noisy Indian workplaces:
 * "forty" vs "fourteen", "fifty" vs "fifteen", "chaalees" vs "chaudah", etc.
 */
const CONFUSION_MAP: Record<number, number> = {
  13000: 30000,
  30000: 13000,
  14000: 40000,
  40000: 14000,
  15000: 50000,
  50000: 15000,
  16000: 60000,
  60000: 16000,
  17000: 70000,
  70000: 17000,
  18000: 80000,
  80000: 18000,
  19000: 90000,
  90000: 19000,
};

export function numberToHinglishWords(num: number): string {
  if (num >= 100000) {
    const lakhs = num / 100000;
    return `${lakhs % 1 === 0 ? lakhs : lakhs.toFixed(1)} lakh`;
  }
  if (num >= 1000 && num % 1000 === 0) {
    const k = num / 1000;
    const revMap: Record<number, string> = {
      5: 'paanch hazaar',
      10: 'das hazaar',
      12: 'barah hazaar',
      13: 'terah hazaar',
      14: 'chaudah hazaar',
      15: 'pandrah hazaar',
      20: 'bees hazaar',
      25: 'pachchees hazaar',
      30: 'tees hazaar',
      40: 'chaalees hazaar',
      42: 'byaalis hazaar',
      45: 'paintaalis hazaar',
      50: 'pachaas hazaar',
      60: 'saath hazaar',
      80: 'assi hazaar',
    };
    return revMap[k] || `${k} hazaar`;
  }
  return `${num.toLocaleString('en-IN')} rupaye`;
}

export function formatInr(amount: number | null): string {
  if (amount === null || Number.isNaN(amount)) return 'Pending';
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function parseIndianAmounts(
  input: string,
  asrConfidence = 0.92
): ParsedAmount[] {
  const results: ParsedAmount[] = [];
  const lower = input.toLowerCase().replace(/₹|rs\.?|inr/gi, ' ');

  // 1. Fractional Hindi idioms: "dedh lakh" (1.5L), "dhai hazaar" (2500), "saade paanch hazaar" (5500)
  const idiomPatterns: Array<{ regex: RegExp; calc: (m: RegExpMatchArray) => number }> = [
    { regex: /\bdedh\s+lakh\b/g, calc: () => 150000 },
    { regex: /\bdhai\s+lakh\b/g, calc: () => 250000 },
    { regex: /\bdedh\s+haza?ar\b/g, calc: () => 1500 },
    { regex: /\bdhai\s+haza?ar\b/g, calc: () => 2500 },
    {
      regex: /\bsaade\s+([a-z]+)\s+haza?ar\b/g,
      calc: (m) => ((HINDI_UNITS[m[1]] || 0) + 0.5) * 1000,
    },
    {
      regex: /\bsaade\s+([a-z]+)\s+lakh\b/g,
      calc: (m) => ((HINDI_UNITS[m[1]] || 0) + 0.5) * 100000,
    },
  ];

  for (const p of idiomPatterns) {
    let m: RegExpExecArray | null;
    while ((m = p.regex.exec(lower)) !== null) {
      const value = Math.round(p.calc(m));
      if (value > 0) {
        results.push({
          value,
          rawMatch: m[0],
          confidence: asrConfidence,
          wordRepresentationHi: numberToHinglishWords(value),
        });
      }
    }
  }

  // 2. Hindi word + hazaar/lakh ("byaalis hazaar", "das hazaar", "do lakh")
  const hindiMultRegex = /\b([a-z]+)\s+(haza?ar|hajar|lakh|lac|sau)\b/g;
  let hm: RegExpExecArray | null;
  while ((hm = hindiMultRegex.exec(lower)) !== null) {
    const base = HINDI_UNITS[hm[1]];
    if (base !== undefined) {
      const unitWord = hm[2];
      const mult =
        unitWord.startsWith('lak') || unitWord === 'lac'
          ? 100000
          : unitWord === 'sau'
          ? 100
          : 1000;
      const value = base * mult;
      results.push({
        value,
        rawMatch: hm[0],
        confidence: asrConfidence,
        ambiguousAlternative: CONFUSION_MAP[value],
        wordRepresentationHi: numberToHinglishWords(value),
      });
    }
  }

  // 3. English spoken numbers ("forty-two thousand", "forty two thousand", "ten thousand")
  const engMultRegex =
    /\b(twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)?[\s-]*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+(thousand|lakh|lac|hundred)\b/g;
  let em: RegExpExecArray | null;
  while ((em = engMultRegex.exec(lower)) !== null) {
    const tens = em[1] ? ENGLISH_UNITS[em[1]] || 0 : 0;
    const ones = ENGLISH_UNITS[em[2]] || 0;
    const base = tens && ones < 10 ? tens + ones : tens || ones;
    const mult =
      em[3] === 'thousand' ? 1000 : em[3] === 'hundred' ? 100 : 100000;
    const value = base * mult;
    if (value > 0) {
      results.push({
        value,
        rawMatch: em[0],
        confidence: asrConfidence,
        ambiguousAlternative: CONFUSION_MAP[value],
        wordRepresentationHi: numberToHinglishWords(value),
      });
    }
  }

  // 4. Shorthand "42k", "10.5k", "1.5l", "42 hazaar", "10 thousand"
  const numMultRegex = /\b(\d+(?:\.\d+)?)\s*(k|haza?ar|hajar|thousand|lakh|lac)\b/g;
  let nm: RegExpExecArray | null;
  while ((nm = numMultRegex.exec(lower)) !== null) {
    const base = parseFloat(nm[1]);
    const mult = nm[2].startsWith('lak') || nm[2] === 'lac' ? 100000 : 1000;
    const value = Math.round(base * mult);
    if (value >= 100) {
      results.push({
        value,
        rawMatch: nm[0],
        confidence: asrConfidence,
        ambiguousAlternative: CONFUSION_MAP[value],
        wordRepresentationHi: numberToHinglishWords(value),
      });
    }
  }

  // 5. Formatted or raw digits ("42,000", "10000", "2,500", "500", or currency-tagged "₹200" / "150 rupees")
  const digitRegex = /\b(\d{1,2}(?:,\d{2,3})+|\d{2,7})\b/g;
  let dm: RegExpExecArray | null;
  while ((dm = digitRegex.exec(lower)) !== null) {
    const cleaned = dm[1].replace(/,/g, '');
    const value = parseInt(cleaned, 10);
    const matchIdx = dm.index;
    const around = lower.slice(Math.max(0, matchIdx - 18), Math.min(lower.length, matchIdx + dm[0].length + 18));
    const looksLikeDateOrCount =
      /\b(tareekh|tarikh|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|din|days?|weeks?|hafte|months?|mahine|bhk|bags?|kilos?|kg|pieces?)\b/i.test(
        around
      ) && value <= 200;
    const hasMoneyCue = /\b(rupees?|rupaye|bucks|inr|total|advance|deposit|rent|price|rate|cost|pay|paying|fee|for|mein)\b/i.test(around);

    if (
      !looksLikeDateOrCount &&
      !(value >= 2024 && value <= 2035) &&
      (value >= 250 || (value >= 50 && hasMoneyCue))
    ) {
      const alreadyPresent = results.some((r) => r.value === value);
      if (!alreadyPresent) {
        results.push({
          value,
          rawMatch: dm[0],
          confidence: asrConfidence,
          ambiguousAlternative: CONFUSION_MAP[value],
          wordRepresentationHi: numberToHinglishWords(value),
        });
      }
    }
  }

  return results;
}

export function getAcousticConfusionPair(amount: number): number | null {
  return CONFUSION_MAP[amount] ?? null;
}

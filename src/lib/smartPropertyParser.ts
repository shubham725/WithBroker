import {
  areas,
  columns,
  fingerprint,
  hasMinimumImportData,
  lead,
  normalizeDigits,
  sourceUrl,
  type Lead,
} from './importLeads';
import type { AdminPropertyRecord } from '../types/property';

export interface ParsedSmartImportResult {
  rows: Lead[];
  rawBlocks: number;
  warnings: string[];
}

export interface ParsedBulkResult {
  rows: Lead[];
  skippedEmpty: number;
  format: 'json' | 'csv' | 'xlsx' | 'xls' | 'text';
  warnings: string[];
}

export interface DuplicateMatchInfo {
  inBatch: boolean;
  inInbox: boolean;
  catalogMatchCode: string | null;
  reason: string | null;
}

export interface PortalShortcut {
  id: 'magicbricks' | '99acres' | 'housing' | 'nobroker';
  name: string;
  tagline: string;
  url: string;
}

export const FREE_DISCOVERY_AREAS = [...areas];

const PUNE_LOCALITIES: Array<{ canonical: string; aliases: string[] }> = [
  {
    canonical: 'Wadgaon Sheri',
    aliases: [
      'wadgaon sheri',
      'vadgaon sheri',
      'wadgaonsheri',
      'vadgaonsheri',
      'वडगांव शेरी',
      'वडगाव शेरी',
    ],
  },
  {
    canonical: 'Viman Nagar',
    aliases: ['viman nagar', 'vimannagar', 'विमान नगर', 'विमाननगर'],
  },
  {
    canonical: 'Kharadi',
    aliases: ['kharadi', 'खराडी', 'खराड़ी'],
  },
  {
    canonical: 'Chandan Nagar',
    aliases: [
      'chandan nagar',
      'chandannagar',
      'चंदन नगर',
      'चंदननगर',
    ],
  },
  {
    canonical: 'Lohegaon',
    aliases: ['lohegaon', 'lohgaon', 'लोहेगांव', 'लोहगांव'],
  },
  {
    canonical: 'Mundhwa',
    aliases: ['mundhwa', 'mundwa', 'मुंढवा', 'मुंधवा'],
  },
  {
    canonical: 'Kalyani Nagar',
    aliases: ['kalyani nagar', 'kalyaninagar', 'कल्याणी नगर'],
  },
  {
    canonical: 'Koregaon Park',
    aliases: ['koregaon park', 'kp', 'कोरेगांव पार्क'],
  },
  {
    canonical: 'Magarpatta',
    aliases: ['magarpatta', 'magarpatta city', 'मगरपट्टा'],
  },
  {
    canonical: 'Hadapsar',
    aliases: ['hadapsar', 'हडपसर'],
  },
  {
    canonical: 'Wagholi',
    aliases: ['wagholi', 'वाघोली'],
  },
  {
    canonical: 'Yerwada',
    aliases: ['yerwada', 'yerawada', 'येरवडा'],
  },
  {
    canonical: 'Dhanori',
    aliases: ['dhanori', 'धानोरी'],
  },
  {
    canonical: 'Tingre Nagar',
    aliases: ['tingre nagar', 'tingrenagar', 'टिंगरे नगर'],
  },
  {
    canonical: 'Hinjewadi',
    aliases: ['hinjewadi', 'hinjawadi', 'हिंजवडी'],
  },
  {
    canonical: 'Wakad',
    aliases: ['wakad', 'वाकड'],
  },
  {
    canonical: 'Baner',
    aliases: ['baner', 'बाणेर'],
  },
  {
    canonical: 'Balewadi',
    aliases: ['balewadi', 'बालेवाडी'],
  },
  {
    canonical: 'Aundh',
    aliases: ['aundh', 'औंध'],
  },
  {
    canonical: 'Kothrud',
    aliases: ['kothrud', 'कोथरूड'],
  },
  {
    canonical: 'Pimple Saudagar',
    aliases: ['pimple saudagar', 'पिंपळे सौदागर'],
  },
  {
    canonical: 'Bavdhan',
    aliases: ['bavdhan', 'बावधन'],
  },
  {
    canonical: 'Shivaji Nagar',
    aliases: ['shivaji nagar', 'shivajinagar', 'शिवाजीनगर'],
  },
  {
    canonical: 'Nagar Road',
    aliases: ['nagar road', 'नगर रोड'],
  },
];

const AMENITY_RULES: Array<{ label: string; patterns: RegExp[] }> = [
  { label: 'Lift', patterns: [/\blift\b/i, /\belevator\b/i, /लिफ्ट/] },
  {
    label: 'Covered Parking',
    patterns: [/\bcovered\s*(?:car\s*)?parking\b/i, /\bstilt\s*parking\b/i],
  },
  {
    label: 'Car Parking',
    patterns: [/\bcar\s*parking\b/i, /\b4\s*wheeler\s*parking\b/i],
  },
  {
    label: 'Bike Parking',
    patterns: [/\bbike\s*parking\b/i, /\b2\s*wheeler\s*parking\b/i],
  },
  {
    label: 'Parking',
    patterns: [/\bparking\b/i, /पार्किंग/],
  },
  {
    label: 'Power Backup',
    patterns: [/\bpower\s*backup\b/i, /\binverter\b/i, /\bdg\s*backup\b/i, /पावर\s*बैकअप/, /बिजली\s*बैकअप/],
  },
  {
    label: '24x7 Water',
    patterns: [/\b24\s*(?:x|\/|\*)\s*7\s*water\b/i, /\bwater\s*supply\b/i, /\bborewell\b/i, /\bpmc\s*water\b/i, /पानी/],
  },
  {
    label: 'Security',
    patterns: [/\bsecurity\b/i, /\bwatchman\b/i, /\bguard\b/i, /\bgated\s*society\b/i, /सुरक्षा/, /सिक्योरिटी/, /गार्ड/],
  },
  { label: 'CCTV', patterns: [/\bcctv\b/i, /सीसीटीवी/] },
  { label: 'Gym', patterns: [/\bgym\b/i, /\bfitness\b/i, /जिम/] },
  {
    label: 'Swimming Pool',
    patterns: [/\bswimming\s*pool\b/i, /\bpool\b/i, /स्विमिंग\s*पूल/],
  },
  { label: 'Clubhouse', patterns: [/\bclub\s*house\b/i, /\bclubhouse\b/i, /क्लब\s*हाउस/] },
  {
    label: 'Modular Kitchen',
    patterns: [/\bmodular\s*kitchen\b/i, /\bkitchen\s*trolley\b/i, /मॉड्यूलर\s*किचन/],
  },
  { label: 'Gas Pipeline', patterns: [/\bgas\s*pipeline\b/i, /\bmngl\b/i, /\bpiped\s*gas\b/i, /गैस\s*पाइपलाइन/] },
  { label: 'AC', patterns: [/\ba\/?c\b/i, /\bair\s*condition(?:ed|er)?\b/i, /एसी/] },
  { label: 'Fridge', patterns: [/\bfridge\b/i, /\brefrigerator\b/i, /फ्रिज/, /फ्रीज/] },
  {
    label: 'Washing Machine',
    patterns: [/\bwashing\s*machine\b/i, /वाशिंग\s*मशीन/, /वॉशिंग\s*मशीन/],
  },
  { label: 'WiFi', patterns: [/\bwifi\b/i, /\bwi-fi\b/i, /\bbroadband\b/i, /वाईफाई/] },
  { label: 'Geyser', patterns: [/\bgeyser\b/i, /\bhot\s*water\b/i, /गीजर/] },
  { label: 'Wardrobe', patterns: [/\bwardrobe\b/i, /\bcupboard\b/i, /\balmirah\b/i, /अलमारी/, /वार्डरोब/] },
  { label: 'Bed', patterns: [/\bdouble\s*bed\b/i, /\bbed\b/i, /बेड/] },
  { label: 'Sofa', patterns: [/\bsofa\b/i, /सोफा/] },
  { label: 'RO Water', patterns: [/\bro\b/i, /\bwater\s*purifier\b/i, /\baquaguard\b/i] },
  { label: 'Garden', patterns: [/\bgarden\b/i, /\bpark\b/i, /बगीचा/, /गार्डन/] },
  { label: 'Play Area', patterns: [/\bplay\s*area\b/i, /\bkids\s*area\b/i] },
];

export function parseIndianAmountToken(raw: string): number | null {
  const cleaned = normalizeDigits(raw)
    .toLowerCase()
    .replace(/₹|rs\.?|inr|\/-/gi, '')
    .replace(/,/g, '')
    .trim();
  const match = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(k|thousand|hajar|hazaar|हजार|हज़ार|l|lac|lacs|lakh|lakhs|लाख)?/i,
  );
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] || '').toLowerCase();
  if (
    unit === 'k' ||
    unit === 'thousand' ||
    unit === 'hajar' ||
    unit === 'hazaar' ||
    unit === 'हजार' ||
    unit === 'हज़ार'
  ) {
    return Math.round(num * 1000);
  }
  if (
    unit === 'l' ||
    unit === 'lac' ||
    unit === 'lacs' ||
    unit === 'lakh' ||
    unit === 'lakhs' ||
    unit === 'लाख'
  ) {
    return Math.round(num * 100000);
  }
  return Math.round(num);
}

function extractAmountForKeywords(
  text: string,
  keywords: RegExp[],
  minVal: number,
  maxVal: number,
): number | null {
  const normalized = normalizeDigits(text);
  const lines = normalized.split(/\r?\n|;/);

  for (const line of lines) {
    for (const kw of keywords) {
      const globalKw = new RegExp(
        kw.source,
        kw.flags.includes('g') ? kw.flags : `${kw.flags}g`,
      );
      for (const m of line.matchAll(globalKw)) {
        const idx = m.index ?? 0;
        const beforeContext = line.slice(Math.max(0, idx - 12), idx).toLowerCase();
        if (/\b(?:for|on|to)\s+$/.test(beforeContext)) {
          // e.g. "flat for rent in Sunita Park" — wait for an actual amount keyword match
          const immediateAfter = line.slice(idx + m[0].length, idx + m[0].length + 14);
          if (!/^\s*[:\-–=]?\s*(?:₹|rs\.?|inr|\d)/i.test(immediateAfter)) {
            continue;
          }
        }
        const after = line.slice(idx + m[0].length, idx + m[0].length + 48);
        const zeroCheck = after.match(
          /^\s*[:\-–=]?\s*(?:0\b|zero\b|nil\b|none\b|no\b|free\b|shunya\b|शून्य|नहीं)/i,
        );
        if (zeroCheck && minVal === 0) return 0;

        const amtMatch = after.match(
          /^\s*[:\-–=]?\s*(?:approx\.?|around|rs\.?|inr|₹)?\s*(\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|hajar|hazaar|हजार|हज़ार|l|lac|lacs|lakh|lakhs|लाख)?)/i,
        );
        if (amtMatch) {
          const val = parseIndianAmountToken(amtMatch[1]);
          if (val !== null && val >= minVal && val <= maxVal) return val;
        }

        const before = line.slice(Math.max(0, idx - 32), idx);
        const beforeMatch = before.match(
          /(\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|hajar|hazaar|हजार|हज़ार|l|lac|lacs|lakh|lakhs|लाख)?)\s*(?:rs\.?|inr|₹)?\s*[:\-–=]?\s*$/i,
        );
        if (beforeMatch) {
          const val = parseIndianAmountToken(beforeMatch[1]);
          if (val !== null && val >= minVal && val <= maxVal) return val;
        }
      }
    }
  }
  return null;
}

function extractMobileNumber(text: string): string {
  const normalized = normalizeDigits(text);
  const labeled = normalized.match(
    /(?:mobile|mob|phone|ph|whatsapp|wa|contact|call|sampark|number|no\.?|owner|malik|संपर्क|मोबाइल|फोन|नंबर|मालिक)\s*[:\-–=]?\s*(?:\+?91[\s.\-]?)?0?([6-9](?:[\s.\-]?\d){9})\b/i,
  );
  if (labeled) {
    const digits = labeled[1].replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits)) return digits;
  }

  const matches = normalized.matchAll(
    /(?:^|[^\d])(?:\+?91[\s.\-]?)?0?([6-9](?:[\s.\-]?\d){9})(?!\d)/g,
  );
  for (const m of matches) {
    const digits = m[1].replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits)) return digits;
  }
  return '';
}

function extractPropertyType(text: string): string {
  const norm = normalizeDigits(text);
  if (/\b3\s*[-]?\s*bhk\b/i.test(norm) || /\bthree\s*(?:bhk|bedroom)\b/i.test(norm) || /३\s*बीएचके|तीन\s*बीएचके/.test(text))
    return '3BHK';
  if (/\b2\s*[-]?\s*bhk\b/i.test(norm) || /\btwo\s*(?:bhk|bedroom)\b/i.test(norm) || /२\s*बीएचके|दो\s*बीएचके/.test(text))
    return '2BHK';
  if (/\b1\s*[-]?\s*bhk\b/i.test(norm) || /\bone\s*(?:bhk|bedroom)\b/i.test(norm) || /१\s*बीएचके|एक\s*बीएचके/.test(text))
    return '1BHK';
  if (
    /\b1\s*[-]?\s*rk\b/i.test(norm) ||
    /\b1\s*room\s*kitchen\b/i.test(norm) ||
    /\bstudio\b/i.test(norm) ||
    /१\s*आरके|वन\s*आरके/.test(text)
  )
    return '1RK';
  return '';
}

function extractFurnishing(text: string): string {
  if (
    /\b(?:fully\s*-?\s*furnished|full\s*furnished|well\s*furnished|complete\s*furnished)\b/i.test(
      text,
    ) ||
    /फुली\s*फर्निश्ड|पूरी\s*तरह\s*फर्निश्ड|संपूर्ण\s*फर्निश्ड/.test(text)
  )
    return 'Fully Furnished';
  if (
    /\b(?:semi\s*-?\s*furnished|semifurnished|partially\s*furnished|aadha\s*furnished|half\s*furnished)\b/i.test(
      text,
    ) ||
    /सेमी\s*फर्निश्ड|आधा\s*फर्निश्ड|अर्ध\s*फर्निश्ड/.test(text)
  )
    return 'Semi-Furnished';
  if (
    /\b(?:un\s*-?\s*furnished|non\s*-?\s*furnished|bare\s*shell|empty\s*flat|khali\s*flat)\b/i.test(
      text,
    ) ||
    /अनफर्निश्ड|बिना\s*फर्निचर/.test(text)
  )
    return 'Unfurnished';
  return '';
}

function extractLocation(text: string): string {
  const low = text.toLowerCase();
  for (const loc of PUNE_LOCALITIES) {
    for (const alias of loc.aliases) {
      if (/^[a-z0-9\s]+$/i.test(alias)) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(low)) {
          return loc.canonical;
        }
      } else if (text.includes(alias)) {
        return loc.canonical;
      }
    }
  }

  const labeled = text.match(
    /(?:^|\n)\s*(?:location|area|locality|address|place|jagah|ilaka|स्थान|लोकेशन|पता|इलाका)\s*[:\-–=]\s*([^\n,;]{2,80})/im,
  );
  if (labeled) {
    return labeled[1].trim().replace(/[.]+$/, '').slice(0, 120);
  }
  return '';
}

function cleanSocietyCandidate(raw: string): string {
  return raw
    .replace(/\b(?:pune|maharashtra|near|opp\.?|opposite|behind|next to)\b.*$/i, '')
    .replace(/[|•*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '')
    .slice(0, 120);
}

function extractSociety(text: string, location: string): string {
  const labeled = text.match(
    /(?:^|\n)\s*(?:society|soc|building|apartment|apt|project|tower|complex|residency|सोसायटी|सोसाइटी|बिल्डिंग)\s*(?:name)?\s*[:\-–=]\s*([^\n]{2,100})/im,
  );
  if (labeled) {
    const cleaned = cleanSocietyCandidate(labeled[1]);
    if (cleaned.length >= 2 && cleaned.toLowerCase() !== location.toLowerCase()) {
      return cleaned;
    }
  }

  const inPattern = text.match(
    /\b(?:in|at)\s+([A-Z][A-Za-z0-9'&\s-]{2,45}?(?:Park|Heights|Residency|Enclave|Vista|Greens|Towers?|County|Meadows|Plaza|Avenue|Nest|Arcade|Apartments|CHS|Society|Spaces|Terraces|Garden|Crest|Regency|Aura|Bliss|Palms))(?:\s*,|\s+near|\s+in|\s|$)/,
  );
  if (inPattern) {
    const cleaned = cleanSocietyCandidate(inPattern[1]);
    if (cleaned.length >= 3 && cleaned.toLowerCase() !== location.toLowerCase()) {
      return cleaned;
    }
  }
  return '';
}

function extractOwnerName(text: string): string {
  const labeled = text.match(
    /(?:^|[\n.;|•])\s*(?:owner(?:\s*name)?|contact(?:\s*person|\s*name)?|landlord|posted\s*by|name|malik|makan\s*malik|naam|sampark(?:\s*kare)?|मालिक(?:\s*का\s*नाम)?|नाम|संपर्क(?:\s*व्यक्ति)?)\s*[:\-–=]\s*([^\n.;|•]{2,80})/im,
  );
  if (labeled) {
    let candidate = normalizeDigits(labeled[1])
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/(?:\+?91[\s.\-]?)?0?[6-9](?:[\s.\-]?\d){9}/g, '')
      .replace(/\b(?:owner|broker|agent|sir|madam|ji|call|whatsapp|contact|mobile|ph|no)\b/gi, '')
      .replace(/[()\-–:,•|/]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (candidate.length >= 2 && !/^\d+$/.test(candidate)) {
      return candidate.slice(0, 80);
    }
  }
  return '';
}

function extractFloor(text: string): string {
  const norm = normalizeDigits(text);
  if (/\bground\s*floor\b/i.test(norm) || /ग्राउंड\s*फ्लोर/.test(text)) return 'Ground';
  const outOf = norm.match(/\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*floor\s*(?:out\s*of|of|\/)\s*(\d{1,2})\b/i);
  if (outOf) return `${outOf[1]}/${outOf[2]}`;
  const slash = norm.match(/\bfloor\s*[:\-–=]?\s*(\d{1,2}\s*\/\s*\d{1,2}|\d{1,2})\b/i);
  if (slash) return slash[1].replace(/\s+/g, '');
  const ordFloor = norm.match(/\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:floor|flr|manzil|manjil)\b/i);
  if (ordFloor) return ordFloor[1];
  const hindiFloor = text.match(/([0-9०-९]{1,2})\s*(?:वीं|वी|री|था|रा|सरा)?\s*मंजिल/);
  if (hindiFloor) return normalizeDigits(hindiFloor[1]);
  return '';
}

function extractCarpetArea(text: string): string {
  const norm = normalizeDigits(text);
  const m =
    norm.match(
      /(?:carpet\s*area|area|built\s*up|size|क्षेत्रफल)?\s*[:\-–=]?\s*(\d{3,4})\s*(?:(?:sq\.?\s*ft\.?|sqft|sft|sq\s*feet)\b|वर्ग\s*फुट|स्क्वायर\s*फीट)/i,
    ) ||
    norm.match(/(?:carpet\s*area|area|क्षेत्रफल)\s*[:\-–=]\s*(\d{3,4})\b/i);
  if (m) return m[1];
  return '';
}

function extractCount(text: string, patterns: RegExp[], maxVal: number): string {
  const norm = normalizeDigits(text);
  for (const pat of patterns) {
    const m = norm.match(pat);
    if (m) {
      const val = Number(m[1]);
      if (Number.isInteger(val) && val >= 0 && val <= maxVal) return String(val);
    }
  }
  return '';
}

function extractAvailability(text: string): string {
  if (
    /\b(?:immediate(?:ly)?|ready\s*to\s*move|available\s*now|turant|abhi\s*se|aaj\s*se)\b/i.test(
      text,
    ) ||
    /तुरंत|अभी\s*से|तैयार/.test(text)
  ) {
    return 'Immediate';
  }
  const nextMonth = text.match(/\bnext\s*month\b|अगले\s*महीने/i);
  if (nextMonth) return 'Next Month';

  const explicit = text.match(
    /(?:available(?:\s*from)?|possession(?:\s*from)?|shifting|khali\s*hoga|उपलब्ध|कब्जा)\s*[:\-–=]?\s*(?:from\s+)?([A-Za-z0-9\s,\-\/]{3,36})/i,
  );
  if (explicit) {
    const val = explicit[1]
      .split(/\n|[.;]/)[0]
      .replace(/\s+/g, ' ')
      .trim();
    if (val.length >= 3 && !/^(yes|available|hai|please)$/i.test(val)) {
      return val.slice(0, 60);
    }
  }

  const dateLike = text.match(
    /\bfrom\s+(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/i,
  );
  if (dateLike) return dateLike[1].trim();
  return '';
}

function extractAmenities(text: string): string {
  const found: string[] = [];
  for (const rule of AMENITY_RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      // Avoid redundant 'Parking' if specific parking already captured
      if (
        rule.label === 'Parking' &&
        (found.includes('Covered Parking') ||
          found.includes('Car Parking') ||
          found.includes('Bike Parking'))
      ) {
        continue;
      }
      found.push(rule.label);
    }
  }
  return found.slice(0, 12).join(', ');
}

function extractSinglePropertyFromBlock(block: string): Lead {
  const cleanText = block.trim();
  const urlMatch = cleanText.match(/https:\/\/[^\s<>)"']+/i);
  const source = urlMatch ? sourceUrl(urlMatch[0]) : '';

  const location = extractLocation(cleanText);
  const society = extractSociety(cleanText, location);
  const type = extractPropertyType(cleanText);
  const furnishing = extractFurnishing(cleanText);
  const mobile = extractMobileNumber(cleanText);
  const name = extractOwnerName(cleanText);
  const available = extractAvailability(cleanText);
  const floor = extractFloor(cleanText);
  const area = extractCarpetArea(cleanText);
  const amenities = extractAmenities(cleanText);

  let rentNum = extractAmountForKeywords(
    cleanText,
    [
      /\b(?:monthly\s*)?rent\b/i,
      /\bkiraya\b/i,
      /\bkiray\b/i,
      /\bbhada\b/i,
      /\bbhade\b/i,
      /किराया/,
      /भाड़ा/,
      /भाडे/,
    ],
    1000,
    500000,
  );
  if (rentNum === null) {
    const pm = normalizeDigits(cleanText).match(
      /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|hajar|हजार)?)\s*(?:\/-)?\s*(?:per\s*month|p\.?\s*m\.?|\/\s*m\b|monthly|mahina|महीना)/i,
    );
    if (pm) {
      const val = parseIndianAmountToken(pm[1]);
      if (val !== null && val >= 1000 && val <= 500000) rentNum = val;
    }
  }

  let depositNum = extractAmountForKeywords(
    cleanText,
    [
      /\bsecurity\s*deposit\b/i,
      /\bdeposit\b/i,
      /\bamanat\b/i,
      /\badvance\b/i,
      /डिपॉज़िट/,
      /डिपॉजिट/,
      /सिक्योरिटी/,
      /अमानत/,
    ],
    0,
    5000000,
  );
  if (depositNum === null) {
    if (
      /\b(?:no|zero|nil|0)\s*(?:security\s*)?deposit\b/i.test(cleanText) ||
      /बिना\s*डिपॉज़िट|बिना\s*डिपॉजिट|शून्य\s*डिपॉजिट/.test(cleanText)
    ) {
      depositNum = 0;
    } else if (rentNum !== null) {
      const monthsDep = normalizeDigits(cleanText).match(
        /\b(\d)\s*(?:months?|mahine|महीने)\s*(?:ka\s*)?(?:security\s*)?(?:deposit|डिपॉज़िट|डिपॉजिट)\b/i,
      );
      if (monthsDep) {
        depositNum = rentNum * Number(monthsDep[1]);
      }
    }
  }

  let brokerageNum: number | null = null;
  if (
    /\b(?:no\s*brokerage|zero\s*brokerage|0\s*brokerage|without\s*brokerage|direct\s*owner|bina\s*brokerage|no\s*dalali|zero\s*dalali|bina\s*dalali|owner\s*listing|no\s*broker)\b/i.test(
      cleanText,
    ) ||
    /बिना\s*ब्रोकरेज|बिना\s*दलाली|जीरो\s*ब्रोकरेज|शून्य\s*दलाली|नो\s*ब्रोकरेज/.test(
      cleanText,
    )
  ) {
    brokerageNum = 0;
  } else {
    brokerageNum = extractAmountForKeywords(
      cleanText,
      [/\bbrokerage\b/i, /\bbrok\.?\b/i, /\bdalali\b/i, /ब्रोकरेज/, /दलाली/],
      0,
      1000000,
    );
    if (brokerageNum === null && rentNum !== null) {
      if (
        /\b(?:1|one)\s*month\s*(?:rent\s*)?(?:brokerage|dalali)\b/i.test(cleanText) ||
        /\bbrokerage\s*[:\-–=]?\s*(?:1|one)\s*month\b/i.test(cleanText)
      ) {
        brokerageNum = rentNum;
      } else if (
        /\b(?:half\s*month|15\s*days?)\s*(?:brokerage|dalali)\b/i.test(cleanText) ||
        /\bbrokerage\s*[:\-–=]?\s*(?:half\s*month|15\s*days?)\b/i.test(cleanText)
      ) {
        brokerageNum = Math.round(rentNum / 2);
      }
    }
  }

  const baths = extractCount(
    cleanText,
    [
      /\b(\d{1,2})\s*(?:bath(?:room)?s?|washrooms?|toilets?)\b/i,
      /\bbath(?:room)?s?\s*[:\-–=]?\s*(\d{1,2})\b/i,
      /(\d{1,2})\s*(?:बाथरूम|टॉयलेट)/,
    ],
    10,
  );
  const balconies = extractCount(
    cleanText,
    [
      /\b(\d{1,2})\s*(?:balcon(?:y|ies)|gallery)\b/i,
      /\bbalcon(?:y|ies)\s*[:\-–=]?\s*(\d{1,2})\b/i,
      /(\d{1,2})\s*(?:बालकनी|गैलरी)/,
    ],
    10,
  );

  const posted = /\btoday\b|आज/i.test(cleanText)
    ? 'Today'
    : /\byesterday\b|कल/i.test(cleanText)
      ? 'Yesterday'
      : '';

  return lead({
    location,
    society,
    type,
    rent: rentNum !== null ? String(rentNum) : '',
    deposit: depositNum !== null ? String(depositNum) : '',
    furnishing,
    name,
    mobile,
    available,
    floor,
    area,
    baths,
    balconies,
    amenities,
    posted,
    source,
    brokerage: brokerageNum !== null ? String(brokerageNum) : '',
  });
}

function splitPropertyListings(input: string): string[] {
  const trimmed = input.trim();
  if (!trimmed) return [];

  // 1. Explicit horizontal separators (---, ===, ***)
  const explicitChunks = trimmed
    .split(/\r?\n\s*(?:[-=*_]{3,})\s*\r?\n/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (explicitChunks.length > 1) return explicitChunks;

  // 2. Numbered listing prefixes like "1) 2BHK..." or "Property 2:"
  const numberedChunks = trimmed
    .split(/(?:^|\r?\n)\s*(?=(?:\d{1,2}[.)]\s+|(?:property|flat|listing)\s*#?\s*\d{1,2}\s*[:.\-]))/i)
    .map((c) => c.trim())
    .filter(Boolean);
  if (
    numberedChunks.length > 1 &&
    numberedChunks.filter((c) => extractPropertyType(c) || /\brent\b|kiraya|किराया/i.test(c))
      .length >= 2
  ) {
    return numberedChunks;
  }

  // 3. Double-newline separated blocks only when multiple blocks look like independent listings
  const blankLineBlocks = trimmed
    .split(/\r?\n\s*\r?\n+/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (blankLineBlocks.length > 1) {
    const standaloneCount = blankLineBlocks.filter(
      (b) =>
        Boolean(extractPropertyType(b)) &&
        (/\b(?:rent|kiraya|bhada|₹|rs)\b|किराया|\d{2}\s*k\b/i.test(b) ||
          Boolean(extractMobileNumber(b))),
    ).length;
    if (standaloneCount >= 2) {
      return blankLineBlocks;
    }
  }

  return [trimmed];
}

export function parseSmartPropertyText(text: string): ParsedSmartImportResult {
  const blocks = splitPropertyListings(text).slice(0, 50);
  const warnings: string[] = [];
  const rows: Lead[] = [];

  for (const block of blocks) {
    const parsed = extractSinglePropertyFromBlock(block);
    if (hasMinimumImportData(parsed)) {
      rows.push(parsed);
    }
  }

  if (blocks.length > 0 && rows.length === 0) {
    warnings.push(
      'No property details recognized. Include flat type (e.g. 2BHK), Pune area, rent, or owner phone.',
    );
  }

  return { rows, rawBlocks: blocks.length, warnings };
}

const HEADER_ALIASES: Record<(typeof columns)[number], string[]> = {
  location: ['location', 'locality', 'area', 'sublocality', 'sub locality', 'city area', 'place'],
  society: ['society', 'society name', 'building', 'building name', 'apartment', 'project', 'complex'],
  type: ['type', 'flat type', 'property type', 'bhk', 'configuration', 'config'],
  rent: ['rent', 'monthly rent', 'rent amount', 'kiraya', 'monthly_rent'],
  deposit: ['deposit', 'security deposit', 'security', 'deposit amount', 'security_deposit'],
  furnishing: ['furnishing', 'furnishing status', 'furnished', 'furnish'],
  name: ['name', 'owner', 'owner name', 'submitter name', 'contact name', 'landlord', 'submitter_name'],
  mobile: ['mobile', 'phone', 'contact', 'mobile number', 'phone number', 'whatsapp', 'submitter mobile', 'submittermobile'],
  available: ['available', 'available from', 'availability', 'possession', 'available_from'],
  floor: ['floor', 'floor number', 'floor no', 'floor_number'],
  area: ['area', 'carpet area', 'carpet sqft', 'sqft', 'sq ft', 'size', 'carpet_area'],
  baths: ['baths', 'bathrooms', 'bathroom', 'washrooms'],
  balconies: ['balconies', 'balcony'],
  amenities: ['amenities', 'facilities', 'features'],
  posted: ['posted', 'posted on', 'date', 'posted date'],
  source: ['source', 'source url', 'url', 'link', 'listing url', 'original url'],
  brokerage: ['brokerage', 'brokerage amount', 'brokerage fees', 'dalali', 'brokerage_amount'],
};

function mapObjectKeysToLead(rawObj: Record<string, unknown>): Lead {
  const lowered = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rawObj)) {
    lowered.set(k.trim().toLowerCase().replace(/[_-]+/g, ' '), v);
  }

  const mapped: Record<string, unknown> = {};
  for (const col of columns) {
    if (rawObj[col] !== undefined && String(rawObj[col]).trim() !== '') {
      mapped[col] = rawObj[col];
      continue;
    }
    const aliases = HEADER_ALIASES[col];
    for (const alias of aliases) {
      if (lowered.has(alias) && String(lowered.get(alias) ?? '').trim() !== '') {
        mapped[col] = lowered.get(alias);
        break;
      }
    }
  }

  // Normalize amenities array if JSON passed string[]
  if (Array.isArray(mapped.amenities)) {
    mapped.amenities = mapped.amenities.map((v) => String(v).trim()).filter(Boolean).join(', ');
  }

  // Normalize common currency shorthand in bulk sheets (e.g. "24k", "Rs 24,000")
  for (const moneyKey of ['rent', 'deposit', 'brokerage'] as const) {
    const val = String(mapped[moneyKey] ?? '').trim();
    if (val && !/^\d+$/.test(val.replace(/[₹,\s]/g, ''))) {
      const parsed = parseIndianAmountToken(val);
      if (parsed !== null) mapped[moneyKey] = String(parsed);
    }
  }

  // If raw text/description exists, fill ONLY missing fields without inventing anything
  const fallbackText = String(
    rawObj.rawText ?? rawObj.message ?? rawObj.description ?? rawObj.fullDescription ?? '',
  ).trim();
  const baseLead = lead(mapped);
  if (fallbackText) {
    const extracted = extractSinglePropertyFromBlock(fallbackText);
    for (const col of columns) {
      if (!baseLead[col] && extracted[col]) {
        baseLead[col] = extracted[col];
      }
    }
  }
  return lead(baseLead);
}

export function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter =
    tabCount > commaCount && tabCount >= semiCount
      ? '\t'
      : semiCount > commaCount
        ? ';'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      // Ignore CR; handle LF
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

function tableToLeadRows(table: string[][]): { rows: Lead[]; skippedEmpty: number } {
  if (table.length < 2) return { rows: [], skippedEmpty: 0 };
  const headers = table[0];
  const rows: Lead[] = [];
  let skippedEmpty = 0;
  for (let r = 1; r < table.length && rows.length < 100; r += 1) {
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const h = headers[c]?.trim();
      if (h) record[h] = table[r][c] ?? '';
    }
    const mapped = mapObjectKeysToLead(record);
    if (hasMinimumImportData(mapped)) rows.push(mapped);
    else skippedEmpty += 1;
  }
  return { rows, skippedEmpty };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function inflateRawZipEntry(compressed: Uint8Array, method: number): Promise<Uint8Array> {
  if (method === 0) return compressed;
  if (method !== 8) {
    throw new Error(`Unsupported ZIP compression method (${method}) inside .xlsx file.`);
  }
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    await writer.write(copy);
    await writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }
  // Node.js fallback for unit tests / SSR
  const nodeZlibSpecifier = 'node:zlib';
  const nodeZlib = (await import(/* @vite-ignore */ nodeZlibSpecifier)) as {
    inflateRawSync(input: Uint8Array): Uint8Array;
  };
  return new Uint8Array(nodeZlib.inflateRawSync(compressed));
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

async function unzipXlsxEntries(bytes: Uint8Array): Promise<Map<string, string>> {
  // Locate End of Central Directory (PK\x05\x06)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .xlsx archive structure.');
  }

  const totalEntries = readUint16LE(bytes, eocdOffset + 10);
  const cdOffset = readUint32LE(bytes, eocdOffset + 16);
  const entries = new Map<string, string>();
  const decoder = new TextDecoder('utf-8');

  let cursor = cdOffset;
  for (let e = 0; e < totalEntries && cursor + 46 <= bytes.length; e += 1) {
    if (
      bytes[cursor] !== 0x50 ||
      bytes[cursor + 1] !== 0x4b ||
      bytes[cursor + 2] !== 0x01 ||
      bytes[cursor + 3] !== 0x02
    ) {
      break;
    }
    const method = readUint16LE(bytes, cursor + 10);
    const compSize = readUint32LE(bytes, cursor + 20);
    const nameLen = readUint16LE(bytes, cursor + 28);
    const extraLen = readUint16LE(bytes, cursor + 30);
    const commentLen = readUint16LE(bytes, cursor + 32);
    const localOffset = readUint32LE(bytes, cursor + 42);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    if (
      localOffset + 30 > bytes.length ||
      bytes[localOffset] !== 0x50 ||
      bytes[localOffset + 1] !== 0x4b
    ) {
      continue;
    }
    const localNameLen = readUint16LE(bytes, localOffset + 26);
    const localExtraLen = readUint16LE(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) continue;

    const raw = await inflateRawZipEntry(bytes.subarray(dataStart, dataEnd), method);
    entries.set(name, decoder.decode(raw));
  }
  return entries;
}

function parseSharedStringsXml(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siMatches = xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi);
  for (const si of siMatches) {
    const tParts: string[] = [];
    for (const t of si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)) {
      tParts.push(decodeXmlEntities(t[1]));
    }
    strings.push(tParts.join(''));
  }
  return strings;
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): string[][] {
  const table: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gi)) {
    const rowCells: string[] = [];
    let fallbackCol = 0;
    for (const cMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
      const attrs = cMatch[1];
      const body = cMatch[2];
      const rAttr = attrs.match(/\br="([^"]+)"/i)?.[1];
      const tAttr = attrs.match(/\bt="([^"]+)"/i)?.[1] || '';
      const colIdx = rAttr ? colRefToIndex(rAttr) : fallbackCol;
      fallbackCol = colIdx + 1;

      while (rowCells.length <= colIdx) rowCells.push('');

      let value = '';
      if (tAttr === 'inlineStr') {
        const parts: string[] = [];
        for (const t of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)) {
          parts.push(decodeXmlEntities(t[1]));
        }
        value = parts.join('');
      } else {
        const vRaw = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i)?.[1] ?? '';
        if (tAttr === 's') {
          const idx = Number(vRaw);
          value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (tAttr === 'b') {
          value = vRaw.trim() === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = decodeXmlEntities(vRaw);
        }
      }
      rowCells[colIdx] = value.trim();
    }
    if (rowCells.some((c) => c !== '')) table.push(rowCells);
  }
  return table;
}

export async function parseXlsxBytes(bytes: Uint8Array): Promise<string[][]> {
  const entries = await unzipXlsxEntries(bytes);
  const sharedStrings = parseSharedStringsXml(entries.get('xl/sharedStrings.xml'));
  const sheetKey =
    entries.has('xl/worksheets/sheet1.xml')
      ? 'xl/worksheets/sheet1.xml'
      : [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) {
    throw new Error('No worksheet found in .xlsx file.');
  }
  return parseWorksheetXml(entries.get(sheetKey)!, sharedStrings);
}

function parseHtmlOrXmlSpreadsheet(text: string): string[][] {
  if (/<Row\b/i.test(text) && /<Cell\b/i.test(text)) {
    const table: string[][] = [];
    for (const r of text.matchAll(/<Row\b[^>]*>([\s\S]*?)<\/Row>/gi)) {
      const cells: string[] = [];
      for (const c of r[1].matchAll(/<Cell\b([^>]*)>([\s\S]*?)<\/Cell>/gi)) {
        const idxAttr = c[1].match(/ss:Index="(\d+)"/i)?.[1];
        if (idxAttr) {
          const targetIdx = Math.max(0, Number(idxAttr) - 1);
          while (cells.length < targetIdx) cells.push('');
        }
        const data = c[2].match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i)?.[1] ?? '';
        cells.push(decodeXmlEntities(data.replace(/<[^>]+>/g, '')).trim());
      }
      if (cells.some(Boolean)) table.push(cells);
    }
    return table;
  }

  if (/<tr\b/i.test(text) && /<t[dh]\b/i.test(text)) {
    const table: string[][] = [];
    for (const tr of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells: string[] = [];
      for (const td of tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
        cells.push(decodeXmlEntities(td[1].replace(/<[^>]+>/g, '')).trim());
      }
      if (cells.some(Boolean)) table.push(cells);
    }
    return table;
  }
  return [];
}

export async function parseBulkPropertyFileContent(
  filename: string,
  bytes?: Uint8Array | ArrayBuffer,
  textContent?: string,
): Promise<ParsedBulkResult> {
  const lower = filename.trim().toLowerCase();
  const warnings: string[] = [];
  const u8 =
    bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : new Uint8Array();
  const text =
    textContent !== undefined
      ? textContent
      : u8.length > 0
        ? new TextDecoder('utf-8').decode(u8)
        : '';

  // 1. JSON
  if (lower.endsWith('.json') || (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls') && /^\s*[\[{]/.test(text))) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Invalid JSON file or syntax.');
    }
    const items = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? ((parsed as Record<string, unknown>).rows ??
            (parsed as Record<string, unknown>).listings ??
            (parsed as Record<string, unknown>).properties ??
            (parsed as Record<string, unknown>).data)
        : null;
    if (!Array.isArray(items)) {
      throw new Error('JSON must be an array of property objects (or { rows: [...] }).');
    }
    const rows: Lead[] = [];
    let skippedEmpty = 0;
    for (const entry of items.slice(0, 100)) {
      if (typeof entry === 'string') {
        const smart = parseSmartPropertyText(entry);
        rows.push(...smart.rows);
        if (!smart.rows.length) skippedEmpty += 1;
      } else if (entry && typeof entry === 'object') {
        const mapped = mapObjectKeysToLead(entry as Record<string, unknown>);
        if (hasMinimumImportData(mapped)) rows.push(mapped);
        else skippedEmpty += 1;
      } else {
        skippedEmpty += 1;
      }
    }
    return { rows, skippedEmpty, format: 'json', warnings };
  }

  // 2. Excel .xlsx (ZIP magic PK\x03\x04 or .xlsx extension)
  const isZipMagic = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
  if (lower.endsWith('.xlsx') || isZipMagic) {
    const table = await parseXlsxBytes(u8);
    const { rows, skippedEmpty } = tableToLeadRows(table);
    if (!rows.length) {
      warnings.push('No property rows found in Excel sheet. Ensure row 1 contains headers like location, type, rent, mobile.');
    }
    return { rows, skippedEmpty, format: 'xlsx', warnings };
  }

  // 3. Excel .xls (HTML/XML SpreadsheetML or BIFF8 check)
  if (lower.endsWith('.xls')) {
    const isOle2 =
      u8.length >= 4 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0;
    if (isOle2) {
      throw new Error(
        'Legacy binary .xls (97-2003) cannot be parsed offline. Save the file as .xlsx or .csv in Excel/Google Sheets and re-upload.',
      );
    }
    const htmlOrXmlTable = parseHtmlOrXmlSpreadsheet(text);
    const table = htmlOrXmlTable.length >= 2 ? htmlOrXmlTable : parseCsvRows(text);
    const { rows, skippedEmpty } = tableToLeadRows(table);
    return { rows, skippedEmpty, format: 'xls', warnings };
  }

  // 4. CSV / TSV
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || text.includes(',') || text.includes('\t')) {
    const table = parseCsvRows(text);
    if (table.length >= 2) {
      const { rows, skippedEmpty } = tableToLeadRows(table);
      if (rows.length > 0) {
        return { rows, skippedEmpty, format: 'csv', warnings };
      }
    }
  }

  // 5. Fallback plain text smart parser
  const smart = parseSmartPropertyText(text);
  return {
    rows: smart.rows,
    skippedEmpty: Math.max(0, smart.rawBlocks - smart.rows.length),
    format: 'text',
    warnings: smart.warnings,
  };
}

export function findCatalogDuplicate(
  candidate: Lead,
  properties: AdminPropertyRecord[],
): AdminPropertyRecord | null {
  const cSource = sourceUrl(candidate.source);
  const cRent = Number(candidate.rent || 0);
  const cSociety = candidate.society.trim().toLowerCase();

  return (
    properties.find((p) => {
      if (
        cSource &&
        p.additionalNotes &&
        p.additionalNotes.toLowerCase().includes(cSource.toLowerCase())
      ) {
        return true;
      }
      if (candidate.type && p.propertyType !== candidate.type) return false;
      if (cRent > 0 && Math.abs(p.monthlyRent - cRent) > 500) return false;
      if (candidate.mobile && p.submitterMobile === candidate.mobile) return true;
      if (
        cSociety &&
        p.societyName &&
        p.societyName.trim().toLowerCase() === cSociety &&
        (!candidate.location ||
          p.locality.toLowerCase().includes(candidate.location.toLowerCase()))
      ) {
        return true;
      }
      return false;
    }) ?? null
  );
}

export function classifyImportBatch(
  candidates: Lead[],
  inboxRows: Array<{ id: string; data: Lead }>,
  existingProperties: AdminPropertyRecord[],
): Array<{ lead: Lead; fingerprint: string; duplicate: DuplicateMatchInfo }> {
  const seenBatch = new Set<string>();
  const inboxFingerprints = new Set(inboxRows.map((r) => fingerprint(r.data)));

  return candidates.map((item) => {
    const fp = fingerprint(item);
    const inBatch = seenBatch.has(fp);
    seenBatch.add(fp);

    const inInbox = inboxFingerprints.has(fp);
    const catalogMatch = findCatalogDuplicate(item, existingProperties);
    const reason = inBatch
      ? 'Duplicate in current import batch'
      : inInbox
        ? 'Already queued in review inbox'
        : catalogMatch
          ? `Possible duplicate of ${catalogMatch.propertyCode}`
          : null;

    return {
      lead: item,
      fingerprint: fp,
      duplicate: {
        inBatch,
        inInbox,
        catalogMatchCode: catalogMatch?.propertyCode ?? null,
        reason,
      },
    };
  });
}

function areaSlug(area: string): string {
  return area.trim().toLowerCase().replace(/\s+/g, '-');
}

export function buildFreePortalShortcuts(
  area: string,
  flatType: 'ALL' | '1RK' | '1BHK' | '2BHK' | '3BHK' = 'ALL',
): PortalShortcut[] {
  const safeArea = FREE_DISCOVERY_AREAS.includes(area) ? area : FREE_DISCOVERY_AREAS[0];
  const slug = areaSlug(safeArea);
  const bhkPrefix = flatType === 'ALL' ? '' : `${flatType.toLowerCase()}-`;
  const mbBhk =
    flatType === '1BHK'
      ? '&bedrooms=11700'
      : flatType === '2BHK'
        ? '&bedrooms=11701'
        : flatType === '3BHK'
          ? '&bedrooms=11702'
          : '';
  const nbQuery =
    flatType === 'ALL'
      ? ''
      : `?type=${encodeURIComponent(flatType.replace('BHK', 'BHK').replace('1RK', 'RK1'))}`;

  return [
    {
      id: 'magicbricks',
      name: 'MagicBricks',
      tagline: `Owner & direct rental search in ${safeArea}`,
      url: `https://www.magicbricks.com/property-for-rent/residential-real-estate?proptype=Multistorey-Apartment,Builder-Floor-Apartment,Studio-Apartment&cityName=Pune&localityName=${encodeURIComponent(safeArea)}&postedBy=Owner${mbBhk}`,
    },
    {
      id: '99acres',
      name: '99acres',
      tagline: `Rental flats in ${safeArea}, Pune`,
      url: `https://www.99acres.com/${bhkPrefix}flats-for-rent-in-${slug}-pune-ffid`,
    },
    {
      id: 'housing',
      name: 'Housing.com',
      tagline: `Verified locality rentals in ${safeArea}`,
      url: `https://housing.com/rent/${bhkPrefix}flats-for-rent-in-${slug}-pune`,
    },
    {
      id: 'nobroker',
      name: 'NoBroker',
      tagline: `Owner-posted flats in ${safeArea}`,
      url: `https://www.nobroker.in/flats-for-rent-in-${slug}_pune${nbQuery}`,
    },
  ];
}

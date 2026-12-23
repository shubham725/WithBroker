/**
 * Pure, Node-safe SEO metadata, text sanitization, and locality normalization utilities.
 * Shared across SSR (`src/lib/propertyOg.ts`), client hydration (`src/utils/seoMetadata.ts`),
 * and UI display guards so metadata never leaks Plus Codes, coordinates, survey numbers,
 * internal IDs, or malformed short codes.
 */

const PLUS_CODE_GLOBAL_RE = /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\b/gi;
const GPS_COORD_GLOBAL_RE = /\b-?\d{1,2}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/g;
const SURVEY_NUMBER_RE = /\b(?:(?:survey|sr\.?|gat|plot|cts|hissa)\s*(?:no\.?|number)?|s\.\s*(?:no\.?|number)?|s\s+(?:no\.?|number))\s*[:#-]?\s*\d[\d/A-Za-z-]*(?:\s*,\s*\d[\d/]*)*/gi;
const SLASH_PLOT_CHAIN_RE = /\b\d+(?:\/\d+){2,}(?:\s*,\s*\d+(?:\/\d+){1,})*\b/g;
const PINCODE_RE = /\b41\d{4}\b/g;
const INTERNAL_CODE_RE = /\bWB-(?:RM-)?\d{3,10}\b/gi;
const MALFORMED_SHORT_LOCALITY_RE = /^(?:\d+[a-z]?|[a-z]\d?|[a-z]{1,2}|[a-z]{1,2}\s*[-/]\s*\d+)$/i;

export function isMalformedLocalityLabel(raw: string | null | undefined): boolean {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return true;
  if (cleaned.length < 3) return true;
  if (MALFORMED_SHORT_LOCALITY_RE.test(cleaned)) return true;
  // Require at least 3 ASCII letters overall to reject codes like "2b", "411014", "18.55,73.92"
  const letters = cleaned.replace(/[^a-zA-Z]/g, '');
  if (letters.length < 3) return true;
  // Reject tokens dominated by digits/slashes like "31/2/3/31"
  const digits = cleaned.replace(/[^0-9]/g, '');
  if (digits.length > 0 && digits.length >= letters.length) return true;
  return false;
}

/**
 * Strips Google Plus Codes, raw GPS coordinates, survey/plot numbers, internal listing IDs,
 * and excessive punctuation from user-entered address/locality text while keeping real area names.
 */
export function sanitizeSeoLocationText(raw: string | null | undefined): string {
  let text = String(raw || '').trim();
  if (!text) return '';

  text = text
    .replace(PLUS_CODE_GLOBAL_RE, ' ')
    .replace(GPS_COORD_GLOBAL_RE, ' ')
    .replace(SURVEY_NUMBER_RE, ' ')
    .replace(SLASH_PLOT_CHAIN_RE, ' ')
    .replace(INTERNAL_CODE_RE, ' ')
    .replace(PINCODE_RE, ' ')
    .replace(/\bMaharashtra\b/gi, ' ')
    .replace(/\bIndia\b/gi, ' ')
    .replace(/[|•·]+/g, ', ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.\-–—]+|[\s,.\-–—]+$/g, '')
    .trim();

  // Deduplicate repeated comma-separated segments (case-insensitive) including repeated "Pune"
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(part);
  }

  return deduped
    .join(', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.\-–—]+|[\s,.\-–—]+$/g, '')
    .trim();
}

/**
 * Extracts a concise, clean primary locality label (e.g. "Kharadi, Pune") from a verbose address.
 */
export function extractCleanPrimaryLocality(
  locality: string | null | undefined,
  subLocality?: string | null
): string {
  const cleanedFull = sanitizeSeoLocationText(locality);
  const candidates = [cleanedFull, sanitizeSeoLocationText(subLocality)].filter(Boolean);

  for (const cand of candidates) {
    const segments = cand
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !/^pune$/i.test(s) && !isMalformedLocalityLabel(s));

    // Prefer a clean Pune area segment rather than long "Near ..." or "Flat/Building ..." prefixes
    const areaSeg =
      segments.find(
        (s) =>
          s.length <= 36 &&
          !/^(near|opp\.?|opposite|behind|beside|next to|flat\s*no|shop|room|floor|wing)\b/i.test(s)
      ) ||
      segments.find((s) => s.length <= 36) ||
      segments[0];

    if (areaSeg) {
      return areaSeg.toLowerCase().includes('pune') ? areaSeg : `${areaSeg}, Pune`;
    }
  }

  return 'Pune';
}

export function truncateAtWordBoundary(text: string, maxLen: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 4) return clean.slice(0, maxLen);

  const slice = clean.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:\-–—·•]+$/, '')}…`;
}

/**
 * Normalizes a brand-suffixed SEO title to avoid duplicate "| WithBroker" suffixes
 * and keeps editorial length concise (default target 65 chars).
 */
export function buildSeoTitleWithBrand(
  rawBase: string,
  brand = 'WithBroker',
  maxLen = 65
): string {
  const stripped = String(rawBase || '')
    .replace(/\s*\|\s*WithBroker(?:\s+Pune)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const suffix = ` | ${brand}`;
  if (!stripped) return `${brand} Pune`;
  if (stripped.length + suffix.length <= maxLen) {
    return `${stripped}${suffix}`;
  }
  const available = maxLen - suffix.length;
  if (available < 18) return truncateAtWordBoundary(stripped, maxLen);
  return `${truncateAtWordBoundary(stripped, available).replace(/…$/, '').replace(/[\s,;:\-–—·•]+$/, '')}${suffix}`;
}

export function formatInrCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Ask Rent';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export interface SmartPropertyMetaInput {
  title: string;
  propertyType: string;
  locality: string;
  subLocality?: string;
  monthlyRent: number;
  securityDeposit?: number | null;
  furnishing: string;
  availabilityLabel?: string;
  workflowStatus?: string;
  shortDescription?: string;
  fullDescription?: string;
}

/**
 * Generates concise, natural, unique title & meta description for any property listing.
 * Targets ~50–65 chars for titles and ~140–160 chars for descriptions without Paid AI calls.
 */
export function buildSmartPropertyMeta(input: SmartPropertyMetaInput): {
  title: string;
  description: string;
  cleanLocality: string;
  cleanTitle: string;
  imageAlt: string;
} {
  const cleanLocality = extractCleanPrimaryLocality(input.locality, input.subLocality);
  const localityShort = cleanLocality.replace(/,\s*Pune$/i, '').trim() || 'Pune';
  const rentText = formatInrCompact(input.monthlyRent);
  const isRented =
    input.workflowStatus === 'Rented' || input.availabilityLabel === 'Rented Out';
  const statusTag = isRented ? '[Rented] ' : '';

  const sanitizedTitle = sanitizeSeoLocationText(input.title)
    .replace(/\bfor\s+rent\b/gi, '')
    .replace(/\bin\s+pune\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const bhk = (input.propertyType || 'Flat').trim();
  const baseTitle = `${statusTag}${bhk} Flat for Rent in ${cleanLocality} – ${rentText}`;
  let title = buildSeoTitleWithBrand(baseTitle, 'WithBroker', 65);

  // If rent+locality is very long, try dropping ", Pune" or shortening suffix gracefully
  if (title.length > 65) {
    title = buildSeoTitleWithBrand(
      `${statusTag}${bhk} for Rent in ${localityShort} – ${rentText}`,
      'WithBroker',
      65
    );
  }

  const rawDescSource = sanitizeSeoLocationText(
    input.shortDescription || input.fullDescription || ''
  );
  const depositPart =
    typeof input.securityDeposit === 'number' && input.securityDeposit > 0
      ? `Deposit ${formatInrCompact(input.securityDeposit)}.`
      : '';
  const leadParts = [
    `${input.furnishing || ''} ${bhk} flat for rent in ${cleanLocality} at ${rentText}/month.`.replace(
      /\s{2,}/g,
      ' '
    ),
    depositPart,
  ]
    .filter(Boolean)
    .join(' ');

  const remainingBudget = 160 - leadParts.length - 1;
  const tail =
    remainingBudget >= 28 && rawDescSource
      ? truncateAtWordBoundary(rawDescSource, remainingBudget)
      : remainingBudget >= 28
        ? isRented
          ? 'View details & ask for similar Pune flats.'
          : 'View photos, specs & enquire on WithBroker.'
        : '';

  const description = truncateAtWordBoundary(
    [leadParts, tail].filter(Boolean).join(' '),
    160
  );

  const cleanTitle =
    sanitizedTitle && sanitizedTitle.length <= 54 && !isMalformedLocalityLabel(sanitizedTitle)
      ? sanitizedTitle
      : `${bhk} Flat in ${localityShort}`;

  const imageAlt = `${input.furnishing ? `${input.furnishing} ` : ''}${bhk} flat for rent in ${cleanLocality}`;

  return {
    title,
    description,
    cleanLocality,
    cleanTitle,
    imageAlt,
  };
}

export interface SmartRoommateMetaInput {
  roomType: string;
  flatOccupancy?: string;
  location: string;
  publicBuildingName?: string;
  rent: number;
  deposit?: number;
  furnishing: string;
  preferredGender: string;
  peopleRequired: number;
  status?: string;
  description?: string;
}

export function buildSmartRoommateMeta(input: SmartRoommateMetaInput): {
  title: string;
  description: string;
  cleanLocality: string;
  headline: string;
  imageAlt: string;
} {
  const cleanLocality = extractCleanPrimaryLocality(input.location, input.publicBuildingName);
  const localityShort = cleanLocality.replace(/,\s*Pune$/i, '').trim() || 'Pune';
  const count = Math.max(1, input.peopleRequired || 1);
  const genderLabel =
    input.preferredGender === 'Any' ? 'Roommate' : `${input.preferredGender} Roommate`;
  const countLabel = `${count} ${genderLabel}${count > 1 ? 's' : ''}`;
  const isFilled = input.status === 'Fulfilled';
  const rentText = formatInrCompact(input.rent);
  const headline = `${countLabel} Needed · ${input.roomType}`;

  const title = buildSeoTitleWithBrand(
    `${isFilled ? '[Filled] ' : ''}${input.preferredGender === 'Any' ? '' : `${input.preferredGender} `}Roommate in ${localityShort} (${input.roomType}) – ${rentText}`,
    'WithBroker',
    65
  );

  const rawDesc = sanitizeSeoLocationText(input.description || '');
  const lead = [
    `${countLabel} needed for ${input.furnishing} ${input.roomType} in ${cleanLocality} at ${rentText}/person.`,
    typeof input.deposit === 'number' && input.deposit > 0
      ? `Deposit ${formatInrCompact(input.deposit)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  const rem = 160 - lead.length - 1;
  const tail =
    rem >= 24 && rawDesc
      ? truncateAtWordBoundary(rawDesc, rem)
      : rem >= 24
        ? 'View details & connect on WithBroker Pune.'
        : '';

  return {
    title,
    description: truncateAtWordBoundary([lead, tail].filter(Boolean).join(' '), 160),
    cleanLocality,
    headline,
    imageAlt: `${headline} in ${cleanLocality}`,
  };
}

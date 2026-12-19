export type PosterAspectRatio = '4:5' | '1:1';
export type PosterThemeKey = 'purple' | 'midnight' | 'light';

export interface PosterDimensions {
  width: number;
  height: number;
}

export const POSTER_DIMENSIONS: Record<PosterAspectRatio, PosterDimensions> = {
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
};

export interface PosterThemePalette {
  id: PosterThemeKey;
  label: string;
  backgroundTop: string;
  backgroundBottom: string;
  cardBackground: string;
  cardBorder: string;
  accentPrimary: string;
  accentSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  badgeBackground: string;
  badgeText: string;
  ctaBackground: string;
  ctaText: string;
  chipBackground: string;
  chipBorder: string;
  chipText: string;
  scrimTop: string;
  scrimBottom: string;
  logoPlateBackground: string;
  logoPlateBorder: string;
}

export const POSTER_THEMES: Record<PosterThemeKey, PosterThemePalette> = {
  purple: {
    id: 'purple',
    label: 'Royal Purple',
    backgroundTop: '#5b21b6',
    backgroundBottom: '#1e1038',
    cardBackground: 'rgba(255, 255, 255, 0.96)',
    cardBorder: 'rgba(139, 92, 246, 0.28)',
    accentPrimary: '#6d28d9',
    accentSecondary: '#c4b5fd',
    textPrimary: '#171026',
    textSecondary: '#4c3f63',
    textMuted: '#6f6285',
    badgeBackground: '#6d28d9',
    badgeText: '#ffffff',
    ctaBackground: '#6d28d9',
    ctaText: '#ffffff',
    chipBackground: '#f5f0ff',
    chipBorder: '#ddd6fe',
    chipText: '#4c1d95',
    scrimTop: 'rgba(20, 9, 41, 0.56)',
    scrimBottom: 'rgba(20, 9, 41, 0.72)',
    logoPlateBackground: 'rgba(255, 255, 255, 0.96)',
    logoPlateBorder: 'rgba(255, 255, 255, 0.7)',
  },
  midnight: {
    id: 'midnight',
    label: 'Deep Plum',
    backgroundTop: '#160d29',
    backgroundBottom: '#2d1552',
    cardBackground: 'rgba(22, 13, 41, 0.94)',
    cardBorder: 'rgba(196, 181, 253, 0.28)',
    accentPrimary: '#a78bfa',
    accentSecondary: '#e9d5ff',
    textPrimary: '#ffffff',
    textSecondary: '#e4ddf5',
    textMuted: '#b9aad6',
    badgeBackground: '#7c3aed',
    badgeText: '#ffffff',
    ctaBackground: '#7c3aed',
    ctaText: '#ffffff',
    chipBackground: 'rgba(167, 139, 250, 0.16)',
    chipBorder: 'rgba(196, 181, 253, 0.34)',
    chipText: '#f3e8ff',
    scrimTop: 'rgba(10, 5, 22, 0.65)',
    scrimBottom: 'rgba(14, 7, 29, 0.85)',
    logoPlateBackground: 'rgba(255, 255, 255, 0.96)',
    logoPlateBorder: 'rgba(196, 181, 253, 0.38)',
  },
  light: {
    id: 'light',
    label: 'Clean White',
    backgroundTop: '#f8f5ff',
    backgroundBottom: '#ffffff',
    cardBackground: '#ffffff',
    cardBorder: '#e5dcf7',
    accentPrimary: '#6d28d9',
    accentSecondary: '#4c1d95',
    textPrimary: '#171026',
    textSecondary: '#473c5d',
    textMuted: '#6f6485',
    badgeBackground: '#171026',
    badgeText: '#ffffff',
    ctaBackground: '#171026',
    ctaText: '#ffffff',
    chipBackground: '#f6f2ff',
    chipBorder: '#e2d7fa',
    chipText: '#4c1d95',
    scrimTop: 'rgba(23, 16, 38, 0.42)',
    scrimBottom: 'rgba(23, 16, 38, 0.56)',
    logoPlateBackground: 'rgba(255, 255, 255, 0.98)',
    logoPlateBorder: '#e5dcf7',
  },
};

export const WITHBROKER_POSTER_LOGO_PATH = '/assets/aistudio/withbroker-logo.png';
export const WITHBROKER_BRAND_DOMAIN = 'withbrokers.in';
export const WITHBROKER_ENQUIRY_PHONE = '+91 9834626078';

export interface PosterListingInput {
  id: string;
  code: string;
  title: string;
  propertyType?: string;
  locality: string;
  city?: string;
  monthlyRent: number;
  deposit?: number;
  furnishing?: string;
  availability?: string;
  roomType?: string;
  imageUrl?: string;
  category?: 'room' | 'property';
}

export interface PosterSpecOverrides {
  aspectRatio?: PosterAspectRatio;
  theme?: PosterThemeKey;
  headline?: string;
  subheadline?: string;
  badgeText?: string;
  photoUrl?: string;
  ctaText?: string;
  brandDomain?: string;
}

export interface PosterSpec {
  aspectRatio: PosterAspectRatio;
  dimensions: PosterDimensions;
  theme: PosterThemePalette;
  logoPath: string;
  photoUrl: string;
  propertyCode: string;
  propertyType: string;
  headline: string;
  subheadline: string;
  badgeText: string;
  monthlyRentLabel: string;
  depositLabel: string;
  locationLabel: string;
  furnishingLabel: string;
  availabilityLabel: string;
  highlights: string[];
  brandDomain: string;
  ctaText: string;
  enquiryPhone: string;
  filename: string;
}

function formatInrAmount(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

function cleanText(value?: string | null): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildPosterFilename(listingCode: string, aspectRatio: PosterAspectRatio): string {
  const safeCode = cleanText(listingCode || 'listing')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'listing';
  const ratioSlug = aspectRatio === '1:1' ? '1080x1080' : '1080x1350';
  return `withbroker-${safeCode}-${ratioSlug}.jpg`;
}

/**
 * Pure, deterministic specification builder for WithBroker Instagram JPEG posters.
 * Uses only real listing fields and never invents missing details.
 */
export function buildPosterSpec(
  listing: PosterListingInput,
  overrides: PosterSpecOverrides = {},
): PosterSpec {
  const aspectRatio: PosterAspectRatio = overrides.aspectRatio === '1:1' ? '1:1' : '4:5';
  const themeKey: PosterThemeKey =
    overrides.theme && overrides.theme in POSTER_THEMES ? overrides.theme : 'purple';

  const locality = cleanText(listing.locality);
  const city = cleanText(listing.city);
  const locationLabel = [locality, city].filter(Boolean).join(', ');

  const propertyType = cleanText(listing.propertyType) || cleanText(listing.roomType);
  const furnishingLabel = cleanText(listing.furnishing);
  const availabilityLabel = cleanText(listing.availability);

  const monthlyRentLabel =
    Number.isFinite(listing.monthlyRent) && listing.monthlyRent > 0
      ? `${formatInrAmount(listing.monthlyRent)} / month`
      : '';

  const depositLabel =
    typeof listing.deposit === 'number' && Number.isFinite(listing.deposit) && listing.deposit > 0
      ? `Deposit: ${formatInrAmount(listing.deposit)}`
      : '';

  const propertyCode = cleanText(listing.code);
  const headline = cleanText(overrides.headline) || cleanText(listing.title);
  const defaultSubheadline = [propertyType, locationLabel].filter(Boolean).join(' • ');
  const subheadline = cleanText(overrides.subheadline) || defaultSubheadline;
  const badgeText =
    cleanText(overrides.badgeText) ||
    (listing.category === 'room' ? 'VERIFIED ROOM' : 'AVAILABLE FOR RENT');

  const highlights: string[] = [];
  if (propertyType) highlights.push(propertyType);
  if (furnishingLabel) highlights.push(furnishingLabel);
  if (availabilityLabel) highlights.push(availabilityLabel);

  const brandDomain = cleanText(overrides.brandDomain) || WITHBROKER_BRAND_DOMAIN;
  const ctaText = cleanText(overrides.ctaText) || `Enquire: ${WITHBROKER_ENQUIRY_PHONE}`;

  return {
    aspectRatio,
    dimensions: POSTER_DIMENSIONS[aspectRatio],
    theme: POSTER_THEMES[themeKey],
    logoPath: WITHBROKER_POSTER_LOGO_PATH,
    photoUrl: cleanText(overrides.photoUrl) || cleanText(listing.imageUrl),
    propertyCode,
    propertyType,
    headline,
    subheadline,
    badgeText,
    monthlyRentLabel,
    depositLabel,
    locationLabel,
    furnishingLabel,
    availabilityLabel,
    highlights,
    brandDomain,
    ctaText,
    enquiryPhone: WITHBROKER_ENQUIRY_PHONE,
    filename: buildPosterFilename(propertyCode || listing.id, aspectRatio),
  };
}

/**
 * Deterministic word wrapper for Canvas text rendering.
 * Keeps output bounded to maxLines and appends an ellipsis if truncated.
 */
export function wrapTextLines(
  text: string,
  maxCharsPerLine: number,
  maxLines: number,
): string[] {
  const normalized = cleanText(text);
  if (!normalized || maxLines <= 0 || maxCharsPerLine <= 0) return [];

  const words = normalized.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] =
          last.length > maxCharsPerLine - 1
            ? `${last.slice(0, Math.max(1, maxCharsPerLine - 1)).trimEnd()}…`
            : `${last.trimEnd()}…`;
        return lines;
      }
      current = word;
    } else {
      lines.push(
        word.length > maxCharsPerLine
          ? `${word.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
          : word,
      );
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export type PosterAspectRatio = '4:5' | '1:1';

/** Legacy DB-compatible theme key (zero DB migration required). */
export type PosterThemeKey = 'purple' | 'midnight' | 'light';

/** Six studio-grade visual poster templates. */
export type PosterTemplateId =
  | 'royal_purple'
  | 'luxury_black_gold'
  | 'minimal_clean_white'
  | 'modern_real_estate'
  | 'bold_rent_highlight'
  | 'roommate_special';

export type RentHighlightStyle = 'solid' | 'outlined' | 'minimal';

export interface PosterFieldVisibility {
  showDeposit: boolean;
  showPropertyType: boolean;
  showFurnishing: boolean;
  showLocation: boolean;
  showListingId: boolean;
  showAvailability: boolean;
  showBrokerage: boolean;
  showContact: boolean;
}

export const DEFAULT_POSTER_FIELD_VISIBILITY: PosterFieldVisibility = {
  showDeposit: true,
  showPropertyType: true,
  showFurnishing: true,
  showLocation: true,
  showListingId: true,
  showAvailability: false,
  showBrokerage: false,
  showContact: true,
};

export interface PosterDimensions {
  width: number;
  height: number;
}

export const POSTER_DIMENSIONS: Record<PosterAspectRatio, PosterDimensions> = {
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
};

export interface BrandColorPreset {
  id: string;
  label: string;
  primary: string;
  primaryDark: string;
  soft: string;
  textOnPrimary: string;
}

export const POSTER_BRAND_COLOR_PRESETS: BrandColorPreset[] = [
  {
    id: 'royal',
    label: 'Royal Purple',
    primary: '#6B1CD4',
    primaryDark: '#471091',
    soft: '#F4EEFE',
    textOnPrimary: '#FFFFFF',
  },
  {
    id: 'gold',
    label: 'Champagne Gold',
    primary: '#C9A227',
    primaryDark: '#8F6F11',
    soft: '#FBF6E6',
    textOnPrimary: '#14110B',
  },
  {
    id: 'indigo',
    label: 'Deep Indigo',
    primary: '#312E81',
    primaryDark: '#1E1B4B',
    soft: '#EEF2FF',
    textOnPrimary: '#FFFFFF',
  },
  {
    id: 'emerald',
    label: 'Forest Emerald',
    primary: '#0F6B4E',
    primaryDark: '#0A4734',
    soft: '#ECFDF5',
    textOnPrimary: '#FFFFFF',
  },
  {
    id: 'slate',
    label: 'Charcoal Slate',
    primary: '#1E293B',
    primaryDark: '#0F172A',
    soft: '#F1F5F9',
    textOnPrimary: '#FFFFFF',
  },
  {
    id: 'plum',
    label: 'Velvet Plum',
    primary: '#701A75',
    primaryDark: '#4A044E',
    soft: '#FDF4FF',
    textOnPrimary: '#FFFFFF',
  },
];

export interface PosterTemplateDefinition {
  id: PosterTemplateId;
  name: string;
  shortLabel: string;
  description: string;
  dbTheme: PosterThemeKey;
  defaultAccentColor: string;
  defaultRentStyle: RentHighlightStyle;
  previewGradient: [string, string];
  previewAccent: string;
  recommendedFor: 'all' | 'property' | 'roommate';
}

export const POSTER_TEMPLATES: PosterTemplateDefinition[] = [
  {
    id: 'royal_purple',
    name: 'Royal Purple',
    shortLabel: 'Royal Purple',
    description: 'Premium WithBroker signature layout',
    dbTheme: 'purple',
    defaultAccentColor: '#6B1CD4',
    defaultRentStyle: 'solid',
    previewGradient: ['#5412AD', '#1B0B36'],
    previewAccent: '#C4B5FD',
    recommendedFor: 'all',
  },
  {
    id: 'luxury_black_gold',
    name: 'Luxury Black & Gold',
    shortLabel: 'Black & Gold',
    description: 'Editorial onyx frame with champagne gold',
    dbTheme: 'midnight',
    defaultAccentColor: '#C9A227',
    defaultRentStyle: 'outlined',
    previewGradient: ['#161311', '#090807'],
    previewAccent: '#D4AF37',
    recommendedFor: 'property',
  },
  {
    id: 'minimal_clean_white',
    name: 'Minimal Clean White',
    shortLabel: 'Clean White',
    description: 'Swiss architectural gallery aesthetic',
    dbTheme: 'light',
    defaultAccentColor: '#6B1CD4',
    defaultRentStyle: 'minimal',
    previewGradient: ['#FFFFFF', '#F3EFFA'],
    previewAccent: '#6B1CD4',
    recommendedFor: 'all',
  },
  {
    id: 'modern_real_estate',
    name: 'Modern Real Estate',
    shortLabel: 'Modern Split',
    description: 'Magazine photo with floating spec ribbon',
    dbTheme: 'light',
    defaultAccentColor: '#1E293B',
    defaultRentStyle: 'solid',
    previewGradient: ['#1E293B', '#0F172A'],
    previewAccent: '#38BDF8',
    recommendedFor: 'property',
  },
  {
    id: 'bold_rent_highlight',
    name: 'Bold Rent Highlight',
    shortLabel: 'Bold Rent',
    description: 'Full-bleed photo with oversized rent hero',
    dbTheme: 'purple',
    defaultAccentColor: '#6B1CD4',
    defaultRentStyle: 'solid',
    previewGradient: ['#23113E', '#0E071B'],
    previewAccent: '#A78BFA',
    recommendedFor: 'all',
  },
  {
    id: 'roommate_special',
    name: 'Roommate & Flatmate Special',
    shortLabel: 'Roommate',
    description: 'Warm editorial card for shared flats',
    dbTheme: 'midnight',
    defaultAccentColor: '#701A75',
    defaultRentStyle: 'solid',
    previewGradient: ['#4A044E', '#1E0B2D'],
    previewAccent: '#F0ABFC',
    recommendedFor: 'roommate',
  },
];

export function getPosterTemplateById(id?: string | null): PosterTemplateDefinition {
  return POSTER_TEMPLATES.find((t) => t.id === id) || POSTER_TEMPLATES[0];
}

export function mapDbThemeToDefaultTemplate(
  dbTheme?: PosterThemeKey | null,
  listingKind?: 'property' | 'roommate' | 'room'
): PosterTemplateId {
  if (listingKind === 'roommate' || listingKind === 'room') return 'roommate_special';
  if (dbTheme === 'midnight') return 'luxury_black_gold';
  if (dbTheme === 'light') return 'minimal_clean_white';
  return 'royal_purple';
}

export interface PosterDesignConfig {
  templateId: PosterTemplateId;
  brandColor: string;
  rentHighlightStyle: RentHighlightStyle;
  fieldVisibility: PosterFieldVisibility;
}

const VALID_RENT_STYLES = new Set<RentHighlightStyle>(['solid', 'outlined', 'minimal']);

/**
 * Validates and normalizes a persisted poster design object without throwing.
 * Returns null if the input does not specify one of the 6 known template IDs.
 */
export function normalizePosterDesignConfig(input: unknown): PosterDesignConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const matchedTemplate = POSTER_TEMPLATES.find((t) => t.id === raw.templateId);
  if (!matchedTemplate) return null;

  const rawColor = typeof raw.brandColor === 'string' ? raw.brandColor.trim() : '';
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(rawColor)
    ? rawColor.toUpperCase()
    : matchedTemplate.defaultAccentColor;

  const rentHighlightStyle: RentHighlightStyle =
    typeof raw.rentHighlightStyle === 'string' &&
    VALID_RENT_STYLES.has(raw.rentHighlightStyle as RentHighlightStyle)
      ? (raw.rentHighlightStyle as RentHighlightStyle)
      : matchedTemplate.defaultRentStyle;

  const rawVis =
    raw.fieldVisibility && typeof raw.fieldVisibility === 'object' && !Array.isArray(raw.fieldVisibility)
      ? (raw.fieldVisibility as Record<string, unknown>)
      : {};

  const pickBool = (key: keyof PosterFieldVisibility): boolean =>
    typeof rawVis[key] === 'boolean'
      ? (rawVis[key] as boolean)
      : DEFAULT_POSTER_FIELD_VISIBILITY[key];

  return {
    templateId: matchedTemplate.id,
    brandColor,
    rentHighlightStyle,
    fieldVisibility: {
      showDeposit: pickBool('showDeposit'),
      showPropertyType: pickBool('showPropertyType'),
      showFurnishing: pickBool('showFurnishing'),
      showLocation: pickBool('showLocation'),
      showListingId: pickBool('showListingId'),
      showAvailability: pickBool('showAvailability'),
      showBrokerage: pickBool('showBrokerage'),
      showContact: pickBool('showContact'),
    },
  };
}

export interface RestorablePostInput {
  listingKind?: 'property' | 'roommate' | 'room';
  posterTheme?: PosterThemeKey | null;
  posterAspect?: PosterAspectRatio | null;
  posterHeadline?: string | null;
  posterSubheadline?: string | null;
  posterBadgeText?: string | null;
  imageUrl?: string | null;
  posterDesign?: PosterDesignConfig | null;
}

export interface ResolvedPosterDesignState {
  templateId: PosterTemplateId;
  brandColor: string;
  rentHighlightStyle: RentHighlightStyle;
  fieldVisibility: PosterFieldVisibility;
  aspectRatio: PosterAspectRatio;
  posterHeadline: string;
  posterSubheadline: string;
  posterBadgeText: string;
  imageUrl: string;
  usedLegacyFallback: boolean;
}

/**
 * Pure helper that restores the exact original poster design from a saved draft
 * or published post, falling back cleanly to legacy DB posterTheme defaults when
 * posterDesign is absent (backward compatibility).
 */
export function resolveRestoredPosterDesign(
  post: RestorablePostInput
): ResolvedPosterDesignState {
  const normalizedDesign = normalizePosterDesignConfig(post.posterDesign);
  const fallbackTemplate = getPosterTemplateById(
    mapDbThemeToDefaultTemplate(post.posterTheme, post.listingKind)
  );

  if (normalizedDesign) {
    return {
      templateId: normalizedDesign.templateId,
      brandColor: normalizedDesign.brandColor,
      rentHighlightStyle: normalizedDesign.rentHighlightStyle,
      fieldVisibility: { ...normalizedDesign.fieldVisibility },
      aspectRatio: post.posterAspect === '1:1' ? '1:1' : '4:5',
      posterHeadline: typeof post.posterHeadline === 'string' ? post.posterHeadline : '',
      posterSubheadline: typeof post.posterSubheadline === 'string' ? post.posterSubheadline : '',
      posterBadgeText: typeof post.posterBadgeText === 'string' ? post.posterBadgeText : '',
      imageUrl: typeof post.imageUrl === 'string' ? post.imageUrl : '',
      usedLegacyFallback: false,
    };
  }

  return {
    templateId: fallbackTemplate.id,
    brandColor: fallbackTemplate.defaultAccentColor,
    rentHighlightStyle: fallbackTemplate.defaultRentStyle,
    fieldVisibility: { ...DEFAULT_POSTER_FIELD_VISIBILITY },
    aspectRatio: post.posterAspect === '1:1' ? '1:1' : '4:5',
    posterHeadline: typeof post.posterHeadline === 'string' ? post.posterHeadline : '',
    posterSubheadline: typeof post.posterSubheadline === 'string' ? post.posterSubheadline : '',
    posterBadgeText: typeof post.posterBadgeText === 'string' ? post.posterBadgeText : '',
    imageUrl: typeof post.imageUrl === 'string' ? post.imageUrl : '',
    usedLegacyFallback: true,
  };
}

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
    backgroundTop: '#4E14A1',
    backgroundBottom: '#1B0C34',
    cardBackground: '#FFFFFF',
    cardBorder: 'rgba(139, 92, 246, 0.28)',
    accentPrimary: '#6B1CD4',
    accentSecondary: '#C4B5FD',
    textPrimary: '#161024',
    textSecondary: '#4B3E61',
    textMuted: '#6D6082',
    badgeBackground: '#6B1CD4',
    badgeText: '#FFFFFF',
    ctaBackground: '#6B1CD4',
    ctaText: '#FFFFFF',
    chipBackground: '#F6F2FF',
    chipBorder: '#E2D8FA',
    chipText: '#4C1D95',
    scrimTop: 'rgba(18, 8, 38, 0.48)',
    scrimBottom: 'rgba(18, 8, 38, 0.68)',
    logoPlateBackground: 'rgba(255, 255, 255, 0.97)',
    logoPlateBorder: 'rgba(255, 255, 255, 0.8)',
  },
  midnight: {
    id: 'midnight',
    label: 'Luxury Black & Gold',
    backgroundTop: '#14110F',
    backgroundBottom: '#090807',
    cardBackground: '#151210',
    cardBorder: 'rgba(212, 175, 55, 0.48)',
    accentPrimary: '#D4AF37',
    accentSecondary: '#F3DF9B',
    textPrimary: '#FAF7F0',
    textSecondary: '#DDD5C4',
    textMuted: '#ABA08A',
    badgeBackground: '#D4AF37',
    badgeText: '#14110B',
    ctaBackground: '#D4AF37',
    ctaText: '#14110B',
    chipBackground: 'rgba(212, 175, 55, 0.12)',
    chipBorder: 'rgba(212, 175, 55, 0.36)',
    chipText: '#F3DF9B',
    scrimTop: 'rgba(8, 7, 6, 0.56)',
    scrimBottom: 'rgba(8, 7, 6, 0.80)',
    logoPlateBackground: 'rgba(255, 255, 255, 0.97)',
    logoPlateBorder: 'rgba(212, 175, 55, 0.55)',
  },
  light: {
    id: 'light',
    label: 'Minimal Clean White',
    backgroundTop: '#F9F7FC',
    backgroundBottom: '#FFFFFF',
    cardBackground: '#FFFFFF',
    cardBorder: '#E7E0F4',
    accentPrimary: '#6B1CD4',
    accentSecondary: '#471091',
    textPrimary: '#151021',
    textSecondary: '#493F5E',
    textMuted: '#6D6282',
    badgeBackground: '#151021',
    badgeText: '#FFFFFF',
    ctaBackground: '#151021',
    ctaText: '#FFFFFF',
    chipBackground: '#F7F4FC',
    chipBorder: '#E7E0F4',
    chipText: '#3A2368',
    scrimTop: 'rgba(20, 14, 34, 0.32)',
    scrimBottom: 'rgba(20, 14, 34, 0.52)',
    logoPlateBackground: '#FFFFFF',
    logoPlateBorder: '#E7E0F4',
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
  brokerageLabel?: string;
  roomType?: string;
  imageUrl?: string;
  category?: 'room' | 'property';
}

export interface PosterSpecOverrides {
  aspectRatio?: PosterAspectRatio;
  theme?: PosterThemeKey;
  templateId?: PosterTemplateId;
  brandColor?: string;
  rentHighlightStyle?: RentHighlightStyle;
  fields?: Partial<PosterFieldVisibility>;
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
  templateId: PosterTemplateId;
  template: PosterTemplateDefinition;
  theme: PosterThemePalette;
  accentColor: string;
  accentTextColor: string;
  accentSoftColor: string;
  rentHighlightStyle: RentHighlightStyle;
  fields: PosterFieldVisibility;
  logoPath: string;
  photoUrl: string;
  propertyCode: string;
  propertyType: string;
  headline: string;
  subheadline: string;
  badgeText: string;
  monthlyRentAmountLabel: string;
  monthlyRentLabel: string;
  depositAmountLabel: string;
  depositLabel: string;
  locationLabel: string;
  furnishingLabel: string;
  availabilityLabel: string;
  brokerageLabel: string;
  highlights: string[];
  brandDomain: string;
  ctaText: string;
  enquiryPhone: string;
  isRoommate: boolean;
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

function isValidHexColor(color?: string | null): color is string {
  return Boolean(color && /^#[0-9a-fA-F]{6}$/.test(color.trim()));
}

/** Returns high-contrast foreground text (#FFFFFF or #14110B) for any hex fill. */
export function getContrastTextColor(hexColor: string): string {
  if (!isValidHexColor(hexColor)) return '#FFFFFF';
  const r = parseInt(hexColor.slice(1, 3), 16) / 255;
  const g = parseInt(hexColor.slice(3, 5), 16) / 255;
  const b = parseInt(hexColor.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.28 ? '#14110B' : '#FFFFFF';
}

export function hexToRgba(hexColor: string, alpha: number): string {
  if (!isValidHexColor(hexColor)) return `rgba(107, 28, 212, ${alpha})`;
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Formats ISO or standard date strings cleanly as "15 Dec 2026".
 * Preserves natural labels like "Immediate" without inventing dates.
 */
export function formatNaturalPosterDate(raw?: string | null): string {
  const cleaned = cleanText(raw);
  if (!cleaned) return '';
  if (/^immediate(ly)?$/i.test(cleaned)) return 'Immediate';
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    const parsed = new Date(cleaned.length === 10 ? `${cleaned}T00:00:00Z` : cleaned);
    if (!Number.isNaN(parsed.getTime())) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${parsed.getUTCDate()} ${months[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
    }
  }
  const fallbackParsed = new Date(cleaned);
  if (!Number.isNaN(fallbackParsed.getTime()) && /\d{4}/.test(cleaned)) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${fallbackParsed.getDate()} ${months[fallbackParsed.getMonth()]} ${fallbackParsed.getFullYear()}`;
  }
  return cleaned;
}

/**
 * Produces a concise, non-repetitive display title for posters by stripping
 * trailing duplicate locality strings like "in Warje, Pune" or "– Warje".
 */
export function buildShortPosterHeadline(rawTitle: string, locality: string): string {
  let title = cleanText(rawTitle);
  if (!title) return '';
  const loc = cleanText(locality);
  if (loc) {
    const escapedLoc = loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const trailingLocPattern = new RegExp(`\\s*(?:in|at|near|[-–—|·,])\\s*${escapedLoc}(?:\\s*,\\s*Pune)?\\s*$`, 'i');
    const stripped = title.replace(trailingLocPattern, '').trim();
    if (stripped.length >= 4) {
      title = stripped;
    }
  }
  // Remove redundant trailing ", Pune" if already shown in location row
  const withoutPune = title.replace(/\s*,\s*Pune\s*$/i, '').trim();
  if (withoutPune.length >= 4) {
    title = withoutPune;
  }
  return title;
}

export function buildPosterFilename(
  listingCode: string,
  aspectRatio: PosterAspectRatio,
  templateId?: PosterTemplateId
): string {
  const safeCode =
    cleanText(listingCode || 'listing')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'listing';
  const ratioSlug = aspectRatio === '1:1' ? '1080x1080' : '1080x1350';
  const tplSlug = templateId ? `-${templateId.replace(/_/g, '-')}` : '';
  return `withbroker-${safeCode}${tplSlug}-${ratioSlug}.jpg`;
}

/**
 * Pure, deterministic specification builder for all 6 WithBroker Instagram JPEG poster templates.
 * Uses only real listing fields and never invents missing details.
 */
export function buildPosterSpec(
  listing: PosterListingInput,
  overrides: PosterSpecOverrides = {},
): PosterSpec {
  const aspectRatio: PosterAspectRatio = overrides.aspectRatio === '1:1' ? '1:1' : '4:5';
  const isRoommate = listing.category === 'room';

  const templateId: PosterTemplateId = overrides.templateId
    ? getPosterTemplateById(overrides.templateId).id
    : overrides.theme
      ? mapDbThemeToDefaultTemplate(overrides.theme, listing.category)
      : isRoommate
        ? 'roommate_special'
        : 'royal_purple';

  const template = getPosterTemplateById(templateId);
  const baseTheme = POSTER_THEMES[template.dbTheme];

  const accentColor = isValidHexColor(overrides.brandColor)
    ? overrides.brandColor.trim().toUpperCase()
    : template.defaultAccentColor;
  const accentTextColor = getContrastTextColor(accentColor);
  const accentSoftColor = hexToRgba(accentColor, template.dbTheme === 'midnight' ? 0.16 : 0.10);

  const rentHighlightStyle: RentHighlightStyle =
    overrides.rentHighlightStyle || template.defaultRentStyle;

  const fields: PosterFieldVisibility = {
    ...DEFAULT_POSTER_FIELD_VISIBILITY,
    ...(overrides.fields || {}),
  };

  const locality = cleanText(listing.locality);
  const city = cleanText(listing.city);
  const locationParts: string[] = [];
  if (locality) locationParts.push(locality);
  if (city && !locality.toLowerCase().includes(city.toLowerCase())) {
    locationParts.push(city);
  }
  const locationLabel = locationParts.join(', ');

  const propertyType = cleanText(listing.propertyType) || cleanText(listing.roomType);
  const furnishingLabel = cleanText(listing.furnishing);
  const availabilityLabel = formatNaturalPosterDate(listing.availability);
  const brokerageLabel = cleanText(listing.brokerageLabel);

  const hasRent = Number.isFinite(listing.monthlyRent) && listing.monthlyRent > 0;
  const monthlyRentAmountLabel = hasRent ? formatInrAmount(listing.monthlyRent) : '';
  const monthlyRentLabel = hasRent ? `${monthlyRentAmountLabel} / month` : '';

  const hasDeposit =
    typeof listing.deposit === 'number' && Number.isFinite(listing.deposit) && listing.deposit > 0;
  const depositAmountLabel = hasDeposit ? formatInrAmount(listing.deposit as number) : '';
  const depositLabel = hasDeposit ? `Deposit: ${depositAmountLabel}` : '';

  const propertyCode = cleanText(listing.code);
  const headline =
    cleanText(overrides.headline) || buildShortPosterHeadline(listing.title, locality);
  const defaultSubheadline = [
    fields.showPropertyType ? propertyType : '',
    fields.showLocation ? locationLabel : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const subheadline = cleanText(overrides.subheadline) || defaultSubheadline;
  const badgeText =
    cleanText(overrides.badgeText) ||
    (isRoommate ? 'FLATMATES / SHARED' : 'FOR RENT');

  const highlights: string[] = [];
  if (fields.showPropertyType && propertyType) highlights.push(propertyType);
  if (fields.showFurnishing && furnishingLabel) highlights.push(furnishingLabel);
  if (fields.showAvailability && availabilityLabel) highlights.push(`From ${availabilityLabel}`);
  if (fields.showBrokerage && brokerageLabel) highlights.push(brokerageLabel);

  const brandDomain = cleanText(overrides.brandDomain) || WITHBROKER_BRAND_DOMAIN;
  const ctaText = cleanText(overrides.ctaText) || WITHBROKER_ENQUIRY_PHONE;

  return {
    aspectRatio,
    dimensions: POSTER_DIMENSIONS[aspectRatio],
    templateId,
    template,
    theme: baseTheme,
    accentColor,
    accentTextColor,
    accentSoftColor,
    rentHighlightStyle,
    fields,
    logoPath: WITHBROKER_POSTER_LOGO_PATH,
    photoUrl: cleanText(overrides.photoUrl) || cleanText(listing.imageUrl),
    propertyCode,
    propertyType,
    headline,
    subheadline,
    badgeText,
    monthlyRentAmountLabel,
    monthlyRentLabel,
    depositAmountLabel,
    depositLabel,
    locationLabel,
    furnishingLabel,
    availabilityLabel,
    brokerageLabel,
    highlights,
    brandDomain,
    ctaText,
    enquiryPhone: WITHBROKER_ENQUIRY_PHONE,
    isRoommate,
    filename: buildPosterFilename(propertyCode || listing.id, aspectRatio, templateId),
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

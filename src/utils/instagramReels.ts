import type { InstagramPostType as BasePostType } from './instagramCarousel.ts';

export type InstagramExtendedPostType = BasePostType | 'reel';

export type ReelTemplateId =
  | 'royal_purple'
  | 'luxury_black_gold'
  | 'modern_minimal'
  | 'bold_property_showcase'
  | 'roommate_flatmate';

export type ReelDurationSec = 15 | 20 | 30;
export type ReelTransitionSpeed = 'slow' | 'normal' | 'fast';
export type ReelTransitionStyle = 'crossfade' | 'slide' | 'zoom';
export type ReelMusicTrackId =
  | 'none'
  | 'upbeat_modern'
  | 'luxury_ambient'
  | 'minimal_lofi'
  | 'warm_pulse';

export type ReelSceneKind = 'hook' | 'photo' | 'details' | 'cta';

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;
export const REEL_FPS = 30;
export const REEL_MIN_DURATION_SEC = 3;
export const REEL_MAX_DURATION_SEC = 900; // Meta Graph API max 15 min
export const REEL_MAX_FILE_BYTES = 300 * 1024 * 1024; // Meta Graph API max 300 MB
export const REEL_MAX_PHOTOS = 10;
export const REEL_DURATION_OPTIONS: readonly ReelDurationSec[] = [15, 20, 30];

/** Instagram Reels 9:16 UI safe zone margins on a 1080×1920 canvas. */
export const REEL_SAFE_ZONE = {
  top: 220,
  bottom: 400,
  left: 68,
  right: 128,
} as const;

export interface ReelTemplatePalette {
  bgPrimary: string;
  bgSecondary: string;
  surface: string;
  surfaceBorder: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textSecondary: string;
  badgeBg: string;
  badgeText: string;
  rentBg: string;
  rentText: string;
  isLight: boolean;
}

export interface ReelTemplateDefinition {
  id: ReelTemplateId;
  name: string;
  shortLabel: string;
  description: string;
  defaultTransition: ReelTransitionStyle;
  defaultMusic: ReelMusicTrackId;
  recommendedFor: 'all' | 'property' | 'roommate';
  palette: ReelTemplatePalette;
}

export const REEL_TEMPLATES: ReelTemplateDefinition[] = [
  {
    id: 'royal_purple',
    name: 'Royal Purple',
    shortLabel: 'Royal Purple',
    description: 'WithBroker signature violet motion frame with crisp gold highlights',
    defaultTransition: 'crossfade',
    defaultMusic: 'upbeat_modern',
    recommendedFor: 'all',
    palette: {
      bgPrimary: '#1E0A3C',
      bgSecondary: '#4B12A1',
      surface: 'rgba(19, 8, 38, 0.78)',
      surfaceBorder: 'rgba(196, 181, 253, 0.35)',
      accent: '#C4B5FD',
      accentSoft: 'rgba(107, 28, 212, 0.45)',
      textPrimary: '#FFFFFF',
      textSecondary: '#E9D5FF',
      badgeBg: '#6B1CD4',
      badgeText: '#FFFFFF',
      rentBg: '#FFFFFF',
      rentText: '#3B0764',
      isLight: false,
    },
  },
  {
    id: 'luxury_black_gold',
    name: 'Luxury Black & Gold',
    shortLabel: 'Black & Gold',
    description: 'Onyx editorial showcase with champagne gold framing and serif type',
    defaultTransition: 'zoom',
    defaultMusic: 'luxury_ambient',
    recommendedFor: 'property',
    palette: {
      bgPrimary: '#0B0907',
      bgSecondary: '#1C1610',
      surface: 'rgba(14, 11, 8, 0.82)',
      surfaceBorder: 'rgba(212, 175, 55, 0.52)',
      accent: '#D4AF37',
      accentSoft: 'rgba(212, 175, 55, 0.18)',
      textPrimary: '#FAF6EE',
      textSecondary: '#E2D4B3',
      badgeBg: '#D4AF37',
      badgeText: '#14110B',
      rentBg: 'rgba(20, 17, 11, 0.92)',
      rentText: '#F3D27A',
      isLight: false,
    },
  },
  {
    id: 'modern_minimal',
    name: 'Modern Minimal',
    shortLabel: 'Minimal',
    description: 'Clean architectural light layout with refined slate & indigo accents',
    defaultTransition: 'crossfade',
    defaultMusic: 'minimal_lofi',
    recommendedFor: 'all',
    palette: {
      bgPrimary: '#F7F5FC',
      bgSecondary: '#ECE8F6',
      surface: 'rgba(255, 255, 255, 0.92)',
      surfaceBorder: 'rgba(24, 18, 43, 0.12)',
      accent: '#6B1CD4',
      accentSoft: 'rgba(107, 28, 212, 0.1)',
      textPrimary: '#18122B',
      textSecondary: '#514B66',
      badgeBg: '#18122B',
      badgeText: '#FFFFFF',
      rentBg: '#6B1CD4',
      rentText: '#FFFFFF',
      isLight: true,
    },
  },
  {
    id: 'bold_property_showcase',
    name: 'Bold Property Showcase',
    shortLabel: 'Bold Showcase',
    description: 'High-impact dynamic slides engineered to highlight monthly rent fast',
    defaultTransition: 'slide',
    defaultMusic: 'upbeat_modern',
    recommendedFor: 'property',
    palette: {
      bgPrimary: '#0F172A',
      bgSecondary: '#1E293B',
      surface: 'rgba(15, 23, 42, 0.84)',
      surfaceBorder: 'rgba(56, 189, 248, 0.4)',
      accent: '#38BDF8',
      accentSoft: 'rgba(56, 189, 248, 0.18)',
      textPrimary: '#F8FAFC',
      textSecondary: '#CBD5E1',
      badgeBg: '#38BDF8',
      badgeText: '#0B1220',
      rentBg: '#FACC15',
      rentText: '#0F172A',
      isLight: false,
    },
  },
  {
    id: 'roommate_flatmate',
    name: 'Roommate & Flatmate',
    shortLabel: 'Roommate',
    description: 'Warm, approachable split-rent layout tailored for Pune flatmates',
    defaultTransition: 'slide',
    defaultMusic: 'warm_pulse',
    recommendedFor: 'roommate',
    palette: {
      bgPrimary: '#2A0E38',
      bgSecondary: '#581C87',
      surface: 'rgba(34, 12, 46, 0.82)',
      surfaceBorder: 'rgba(240, 171, 252, 0.42)',
      accent: '#F0ABFC',
      accentSoft: 'rgba(240, 171, 252, 0.2)',
      textPrimary: '#FFFFFF',
      textSecondary: '#F5D0FE',
      badgeBg: '#E879F9',
      badgeText: '#2A0E38',
      rentBg: '#FFFFFF',
      rentText: '#581C87',
      isLight: false,
    },
  },
];

export interface ReelMusicTrackDefinition {
  id: ReelMusicTrackId;
  label: string;
  mood: string;
  bpm: number;
  license: string;
}

export const REEL_MUSIC_TRACKS: ReelMusicTrackDefinition[] = [
  {
    id: 'none',
    label: 'Silent Video (No Audio)',
    mood: 'Add trending audio natively in Instagram',
    bpm: 0,
    license: 'No audio track',
  },
  {
    id: 'upbeat_modern',
    label: 'Upbeat Modern Keys',
    mood: 'Bright, energetic property tour',
    bpm: 112,
    license: 'Original procedural synth (royalty-free commercial use)',
  },
  {
    id: 'luxury_ambient',
    label: 'Luxury Warm Ambient',
    mood: 'Calm, upscale editorial pads',
    bpm: 84,
    license: 'Original procedural synth (royalty-free commercial use)',
  },
  {
    id: 'minimal_lofi',
    label: 'Minimal Lo-Fi Pulse',
    mood: 'Relaxed, modern apartment vibe',
    bpm: 92,
    license: 'Original procedural synth (royalty-free commercial use)',
  },
  {
    id: 'warm_pulse',
    label: 'Warm Flatmate Groove',
    mood: 'Friendly, welcoming acoustic pulse',
    bpm: 104,
    license: 'Original procedural synth (royalty-free commercial use)',
  },
];

export interface ReelScene {
  id: string;
  kind: ReelSceneKind;
  title: string;
  subtitle: string;
  photoUrl?: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  panDirection: 'in' | 'out' | 'left' | 'right';
}

export interface ReelConfig {
  templateId: ReelTemplateId;
  durationSec: ReelDurationSec;
  fps: number;
  width: number;
  height: number;
  transitionSpeed: ReelTransitionSpeed;
  transitionStyle: ReelTransitionStyle;
  musicTrackId: ReelMusicTrackId;
  musicVolume: number; // 0..1
  muted: boolean;
  openingHook: string;
  ctaText: string;
  selectedPhotos: string[];
  showSafeZones?: boolean;
  publicVideoUrl?: string | null;
  coverUrl?: string | null;
  estimatedSizeBytes?: number;
  r2ObjectKey?: string | null;
  r2UploadedAt?: string | null;
  r2CleanedUpAt?: string | null;
  r2FileSizeBytes?: number | null;
}

export function isValidReelObjectKeySyntax(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('..')) return false;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (!/^[a-zA-Z0-9._/-]+\.mp4$/i.test(trimmed)) return false;
  if (trimmed.includes('//')) return false;
  return true;
}

export function getReelTemplateById(id: unknown): ReelTemplateDefinition {
  const match = REEL_TEMPLATES.find((t) => t.id === id);
  return match || REEL_TEMPLATES[0];
}

export function getReelTransitionDurationSec(speed: ReelTransitionSpeed): number {
  switch (speed) {
    case 'slow':
      return 0.75;
    case 'fast':
      return 0.3;
    default:
      return 0.5;
  }
}

export function getDefaultOpeningHook(input: {
  kind: 'property' | 'roommate';
  propertyType?: string;
  locality?: string;
  monthlyRent?: number;
}): string {
  const locality = (input.locality || 'Pune').trim();
  const type = (input.propertyType || (input.kind === 'roommate' ? 'Shared Room' : 'Flat')).trim();
  if (input.kind === 'roommate') {
    return `Looking for a flatmate in ${locality}?`;
  }
  return `Verified ${type} in ${locality}`;
}

export function getDefaultCtaText(listingCode?: string): string {
  const cleanCode = (listingCode || '').trim();
  return cleanCode
    ? `DM or WhatsApp "${cleanCode}" for visit`
    : 'DM or WhatsApp WithBroker to schedule a visit';
}

export function buildReelTimeline(params: {
  durationSec: ReelDurationSec;
  photos: string[];
  openingHook: string;
  listingTitle: string;
  locality: string;
  ctaText: string;
  subtitle?: string;
}): ReelScene[] {
  const total = REEL_DURATION_OPTIONS.includes(params.durationSec) ? params.durationSec : 15;
  const uniquePhotos = Array.from(
    new Set(
      (params.photos || [])
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, REEL_MAX_PHOTOS);

  // Reserve clean, readable timing for Hook, Details Card, and Closing CTA
  const hookSec = total === 15 ? 2.4 : total === 20 ? 2.8 : 3.2;
  const detailsSec = total === 15 ? 2.8 : total === 20 ? 3.4 : 4.2;
  const ctaSec = total === 15 ? 2.6 : total === 20 ? 3.0 : 3.6;

  const photoPoolSec = Math.max(2, Number((total - hookSec - detailsSec - ctaSec).toFixed(2)));
  const photoCount = Math.max(1, uniquePhotos.length);
  const perPhotoSec = photoPoolSec / photoCount;
  const panCycle: Array<'in' | 'out' | 'left' | 'right'> = ['in', 'left', 'out', 'right'];

  const scenes: ReelScene[] = [];
  let cursor = 0;

  const pushScene = (scene: Omit<ReelScene, 'startSec' | 'endSec'>) => {
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + scene.durationSec).toFixed(3));
    scenes.push({
      ...scene,
      startSec,
      endSec,
    });
    cursor += scene.durationSec;
  };

  pushScene({
    id: 'scene-hook',
    kind: 'hook',
    title: params.openingHook.trim() || params.listingTitle.trim() || 'Featured Pune Rental',
    subtitle: params.locality.trim() || 'Pune',
    photoUrl: uniquePhotos[0],
    durationSec: hookSec,
    panDirection: 'in',
  });

  if (uniquePhotos.length === 0) {
    pushScene({
      id: 'scene-photo-placeholder',
      kind: 'photo',
      title: params.listingTitle.trim() || 'Verified Listing',
      subtitle: params.subtitle?.trim() || params.locality.trim() || 'Pune',
      durationSec: photoPoolSec,
      panDirection: 'in',
    });
  } else {
    uniquePhotos.forEach((photoUrl, idx) => {
      pushScene({
        id: `scene-photo-${idx + 1}`,
        kind: 'photo',
        title: params.listingTitle.trim() || `View ${idx + 1}`,
        subtitle: `Photo ${idx + 1} of ${uniquePhotos.length}`,
        photoUrl,
        durationSec: Number(perPhotoSec.toFixed(3)),
        panDirection: panCycle[idx % panCycle.length],
      });
    });
  }

  pushScene({
    id: 'scene-details',
    kind: 'details',
    title: 'Key Highlights',
    subtitle: params.locality.trim() || 'Pune',
    photoUrl: uniquePhotos[uniquePhotos.length > 1 ? 1 : 0],
    durationSec: detailsSec,
    panDirection: 'out',
  });

  // Snap last scene cleanly to exact total duration so zero floating-point drift occurs
  const remaining = Math.max(0.5, Number((total - cursor).toFixed(3)));
  pushScene({
    id: 'scene-cta',
    kind: 'cta',
    title: params.ctaText.trim() || 'Book a Visit Today',
    subtitle: 'www.withbrokers.in',
    photoUrl: uniquePhotos[0],
    durationSec: remaining,
    panDirection: 'in',
  });

  return scenes;
}

export function reorderReelPhotos(
  photos: string[],
  fromIndex: number,
  toIndex: number
): string[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= photos.length ||
    toIndex >= photos.length
  ) {
    return [...photos];
  }
  const next = [...photos];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function estimateReelMp4Bytes(
  durationSec: ReelDurationSec,
  hasAudio: boolean
): number {
  const videoBitrateBps = 4_200_000; // ~4.2 Mbps H.264 1080×1920 crisp mobile target
  const audioBitrateBps = hasAudio ? 128_000 : 0; // 128 kbps AAC stereo
  const totalBits = (videoBitrateBps + audioBitrateBps) * durationSec;
  return Math.round((totalBits / 8) * 1.04); // +4% MP4 container overhead
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validatePublicReelVideoUrl(raw: unknown): {
  valid: boolean;
  url: string | null;
  reason?: string;
} {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { valid: false, url: null, reason: 'Public HTTPS MP4 video URL is required.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 2000) {
    return { valid: false, url: null, reason: 'Video URL is too long.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: null, reason: 'Video URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, url: null, reason: 'Meta Reels requires a public HTTPS video URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { valid: false, url: null, reason: 'Video URL must be publicly reachable over HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, url: null, reason: 'Video URL must not contain embedded credentials.' };
  }
  return { valid: true, url: parsed.toString() };
}

export function sanitizeReelConfig(raw: unknown): ReelConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const template = getReelTemplateById(obj.templateId);
  const rawDuration = Number(obj.durationSec);
  const durationSec: ReelDurationSec =
    rawDuration === 20 ? 20 : rawDuration === 30 ? 30 : 15;

  const transitionSpeed: ReelTransitionSpeed =
    obj.transitionSpeed === 'slow' || obj.transitionSpeed === 'fast'
      ? obj.transitionSpeed
      : 'normal';

  const transitionStyle: ReelTransitionStyle =
    obj.transitionStyle === 'crossfade' ||
    obj.transitionStyle === 'slide' ||
    obj.transitionStyle === 'zoom'
      ? obj.transitionStyle
      : template.defaultTransition;

  const validMusicIds = new Set(REEL_MUSIC_TRACKS.map((m) => m.id));
  const musicTrackId: ReelMusicTrackId =
    typeof obj.musicTrackId === 'string' && validMusicIds.has(obj.musicTrackId as ReelMusicTrackId)
      ? (obj.musicTrackId as ReelMusicTrackId)
      : template.defaultMusic;

  const rawVol = Number(obj.musicVolume);
  const musicVolume = Number.isFinite(rawVol) ? Math.max(0, Math.min(1, rawVol)) : 0.45;
  const muted = Boolean(obj.muted) || musicTrackId === 'none';

  const openingHook =
    typeof obj.openingHook === 'string' ? obj.openingHook.trim().slice(0, 90) : '';
  const ctaText = typeof obj.ctaText === 'string' ? obj.ctaText.trim().slice(0, 90) : '';

  const selectedPhotos = Array.isArray(obj.selectedPhotos)
    ? Array.from(
        new Set(
          obj.selectedPhotos
            .filter((u): u is string => typeof u === 'string')
            .map((u) => u.trim().slice(0, 1000))
            .filter(Boolean)
        )
      ).slice(0, REEL_MAX_PHOTOS)
    : [];

  let publicVideoUrl: string | null = null;
  if (typeof obj.publicVideoUrl === 'string' && obj.publicVideoUrl.trim()) {
    const check = validatePublicReelVideoUrl(obj.publicVideoUrl);
    if (check.valid) publicVideoUrl = check.url;
  }

  let coverUrl: string | null = null;
  if (typeof obj.coverUrl === 'string' && obj.coverUrl.trim()) {
    const check = validatePublicReelVideoUrl(obj.coverUrl);
    if (check.valid) coverUrl = check.url;
  }

  const r2ObjectKey = isValidReelObjectKeySyntax(obj.r2ObjectKey)
    ? obj.r2ObjectKey.trim()
    : null;
  const parseIso = (v: unknown): string | null => {
    if (typeof v !== 'string' || !v.trim()) return null;
    const ts = Date.parse(v);
    return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
  };
  const r2UploadedAt = parseIso(obj.r2UploadedAt);
  const r2CleanedUpAt = parseIso(obj.r2CleanedUpAt);
  const rawR2Size = Number(obj.r2FileSizeBytes);
  const r2FileSizeBytes =
    Number.isFinite(rawR2Size) && rawR2Size > 0 && rawR2Size <= REEL_MAX_FILE_BYTES
      ? Math.round(rawR2Size)
      : null;

  return {
    templateId: template.id,
    durationSec,
    fps: REEL_FPS,
    width: REEL_WIDTH,
    height: REEL_HEIGHT,
    transitionSpeed,
    transitionStyle,
    musicTrackId,
    musicVolume,
    muted,
    openingHook,
    ctaText,
    selectedPhotos,
    showSafeZones: Boolean(obj.showSafeZones),
    publicVideoUrl,
    coverUrl,
    estimatedSizeBytes: estimateReelMp4Bytes(durationSec, !muted),
    r2ObjectKey,
    r2UploadedAt,
    r2CleanedUpAt,
    r2FileSizeBytes,
  };
}

export function buildReelMp4Filename(
  listingCode: string,
  templateId: ReelTemplateId,
  durationSec: ReelDurationSec,
  ext: 'mp4' | 'webm' = 'mp4'
): string {
  const safeCode = (listingCode || 'withbroker')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'withbroker';
  return `${safeCode}-reel-${templateId}-${durationSec}s.${ext}`;
}

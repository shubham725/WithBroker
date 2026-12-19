import type { PosterAspectRatio, PosterTemplateId } from './instagramPosterSpec.ts';

export type InstagramPostType = 'single' | 'carousel';
export type CarouselSlideKind = 'cover' | 'photo' | 'contact';

export const MIN_CAROUSEL_SLIDES = 2;
export const MAX_CAROUSEL_SLIDES = 10;
export const NEON_FREE_TIER_LIMIT_MB = 512;
export const AVG_CAROUSEL_SLIDE_BYTES = 260_000; // ~260 KB optimized JPEG estimate

export interface CarouselSlideItem {
  id: string;
  kind: CarouselSlideKind;
  photoUrl?: string;
  label?: string;
}

export interface CarouselConfig {
  slides: CarouselSlideItem[];
  includeContactSlide: boolean;
  slideCount?: number;
  posterIds?: string[];
  posterUrls?: string[];
  childContainerIds?: string[];
}

function cleanSlideUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 1000);
}

function makePhotoSlideId(photoUrl: string, index: number): string {
  let hash = 0;
  for (let i = 0; i < photoUrl.length; i += 1) {
    hash = (hash * 31 + photoUrl.charCodeAt(i)) >>> 0;
  }
  return `photo-${hash.toString(36)}-${index + 1}`;
}

/**
 * Builds the default ordered carousel slides for a listing:
 * 1. Premium WithBroker Cover Poster (first slide by default)
 * 2. All unique original property photographs
 * 3. Optional final branded Contact & Enquiry slide
 * Always bounded to MAX_CAROUSEL_SLIDES (10).
 */
export function buildDefaultCarouselSlides(
  photos: string[],
  options: { includeContactSlide?: boolean; maxSlides?: number } = {}
): CarouselSlideItem[] {
  const includeContact = options.includeContactSlide ?? true;
  const maxSlides = Math.max(
    MIN_CAROUSEL_SLIDES,
    Math.min(MAX_CAROUSEL_SLIDES, options.maxSlides ?? MAX_CAROUSEL_SLIDES)
  );

  const slides: CarouselSlideItem[] = [
    { id: 'cover', kind: 'cover', label: 'Cover Poster' },
  ];

  const reservedForContact = includeContact ? 1 : 0;
  const maxPhotoCount = Math.max(0, maxSlides - 1 - reservedForContact);

  const seen = new Set<string>();
  let photoIdx = 0;
  for (const rawUrl of Array.isArray(photos) ? photos : []) {
    const clean = cleanSlideUrl(rawUrl);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    if (slides.length >= 1 + maxPhotoCount) break;
    photoIdx += 1;
    slides.push({
      id: makePhotoSlideId(clean, photoIdx - 1),
      kind: 'photo',
      photoUrl: clean,
      label: `Photo ${photoIdx}`,
    });
  }

  if (includeContact && slides.length < maxSlides) {
    slides.push({ id: 'contact', kind: 'contact', label: 'Contact & Enquiry' });
  }

  return slides;
}

export function moveCarouselSlide(
  slides: CarouselSlideItem[],
  fromIndex: number,
  toIndex: number
): CarouselSlideItem[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= slides.length ||
    toIndex >= slides.length
  ) {
    return [...slides];
  }
  const next = [...slides];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function removeCarouselSlide(
  slides: CarouselSlideItem[],
  slideId: string
): CarouselSlideItem[] {
  return slides.filter((slide) => slide.id !== slideId);
}

export function addPhotoSlideToCarousel(
  slides: CarouselSlideItem[],
  photoUrl: string
): { slides: CarouselSlideItem[]; added: boolean; reason?: string } {
  const clean = cleanSlideUrl(photoUrl);
  if (!clean) {
    return { slides, added: false, reason: 'Invalid photo URL.' };
  }
  if (slides.some((s) => s.kind === 'photo' && s.photoUrl === clean)) {
    return { slides, added: false, reason: 'This photo is already in the carousel.' };
  }
  if (slides.length >= MAX_CAROUSEL_SLIDES) {
    return {
      slides,
      added: false,
      reason: `Instagram carousels allow at most ${MAX_CAROUSEL_SLIDES} slides.`,
    };
  }
  const next = [...slides];
  const existingPhotoCount = next.filter((s) => s.kind === 'photo').length;
  const newSlide: CarouselSlideItem = {
    id: makePhotoSlideId(clean, Date.now() % 100000),
    kind: 'photo',
    photoUrl: clean,
    label: `Photo ${existingPhotoCount + 1}`,
  };
  // Insert before the final contact slide if one exists
  const contactIdx = next.findIndex((s) => s.kind === 'contact');
  if (contactIdx === next.length - 1 && contactIdx >= 0) {
    next.splice(contactIdx, 0, newSlide);
  } else {
    next.push(newSlide);
  }
  return { slides: next, added: true };
}

export function setCarouselCoverSlide(
  slides: CarouselSlideItem[],
  includeCover: boolean
): { slides: CarouselSlideItem[]; changed: boolean; reason?: string } {
  const hasCover = slides.some((s) => s.kind === 'cover');
  if (!includeCover) {
    if (!hasCover) return { slides, changed: false };
    return { slides: slides.filter((s) => s.kind !== 'cover'), changed: true };
  }
  if (hasCover) return { slides, changed: false };
  if (slides.length >= MAX_CAROUSEL_SLIDES) {
    return {
      slides,
      changed: false,
      reason: `Remove one slide first to stay within the ${MAX_CAROUSEL_SLIDES}-slide Instagram limit.`,
    };
  }
  return {
    slides: [{ id: 'cover', kind: 'cover', label: 'Cover Poster' }, ...slides],
    changed: true,
  };
}

export function setCarouselContactSlide(
  slides: CarouselSlideItem[],
  includeContact: boolean
): { slides: CarouselSlideItem[]; changed: boolean; reason?: string } {
  const hasContact = slides.some((s) => s.kind === 'contact');
  if (!includeContact) {
    if (!hasContact) return { slides, changed: false };
    return { slides: slides.filter((s) => s.kind !== 'contact'), changed: true };
  }
  if (hasContact) return { slides, changed: false };
  if (slides.length >= MAX_CAROUSEL_SLIDES) {
    return {
      slides,
      changed: false,
      reason: `Remove one slide first to add the branded contact slide (max ${MAX_CAROUSEL_SLIDES} slides).`,
    };
  }
  return {
    slides: [...slides, { id: 'contact', kind: 'contact', label: 'Contact & Enquiry' }],
    changed: true,
  };
}

export function validateCarouselSlides(
  slides: CarouselSlideItem[] | null | undefined
): { ok: boolean; error?: string; slideCount: number } {
  const list = Array.isArray(slides) ? slides : [];
  if (list.length < MIN_CAROUSEL_SLIDES) {
    return {
      ok: false,
      error: `Add at least ${MIN_CAROUSEL_SLIDES} slides to publish an Instagram carousel.`,
      slideCount: list.length,
    };
  }
  if (list.length > MAX_CAROUSEL_SLIDES) {
    return {
      ok: false,
      error: `Instagram carousels support at most ${MAX_CAROUSEL_SLIDES} slides per post.`,
      slideCount: list.length,
    };
  }
  for (let i = 0; i < list.length; i += 1) {
    const slide = list[i];
    if (!slide || (slide.kind !== 'cover' && slide.kind !== 'photo' && slide.kind !== 'contact')) {
      return {
        ok: false,
        error: `Slide ${i + 1} has an invalid type.`,
        slideCount: list.length,
      };
    }
    if (slide.kind === 'photo' && !cleanSlideUrl(slide.photoUrl)) {
      return {
        ok: false,
        error: `Slide ${i + 1} is missing a valid property photo URL.`,
        slideCount: list.length,
      };
    }
  }
  return { ok: true, slideCount: list.length };
}

export function sanitizeCarouselConfig(input: unknown): CarouselConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const rawSlides = Array.isArray(raw.slides) ? raw.slides : [];
  const slides: CarouselSlideItem[] = [];
  const seenIds = new Set<string>();
  let seenCover = false;
  let seenContact = false;

  for (let i = 0; i < rawSlides.length && slides.length < MAX_CAROUSEL_SLIDES; i += 1) {
    const entry = rawSlides[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const kind = item.kind;
    if (kind !== 'cover' && kind !== 'photo' && kind !== 'contact') continue;
    if (kind === 'cover') {
      if (seenCover) continue;
      seenCover = true;
    }
    if (kind === 'contact') {
      if (seenContact) continue;
      seenContact = true;
    }
    const photoUrl = kind === 'photo' ? cleanSlideUrl(item.photoUrl) : undefined;
    if (kind === 'photo' && !photoUrl) continue;

    let id =
      typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(item.id.trim())
        ? item.id.trim()
        : kind === 'photo'
          ? makePhotoSlideId(photoUrl || '', i)
          : kind;
    if (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 60)
        : undefined;

    slides.push({
      id,
      kind,
      ...(photoUrl ? { photoUrl } : {}),
      ...(label ? { label } : {}),
    });
  }

  const posterIds = Array.isArray(raw.posterIds)
    ? raw.posterIds
        .filter((id): id is string => typeof id === 'string' && /^[a-f0-9-]{16,64}$/i.test(id.trim()))
        .map((id) => id.trim())
        .slice(0, MAX_CAROUSEL_SLIDES)
    : undefined;

  const posterUrls = Array.isArray(raw.posterUrls)
    ? raw.posterUrls
        .filter((url): url is string => typeof url === 'string' && url.trim().startsWith('https://'))
        .map((url) => url.trim().slice(0, 500))
        .slice(0, MAX_CAROUSEL_SLIDES)
    : undefined;

  const childContainerIds = Array.isArray(raw.childContainerIds)
    ? raw.childContainerIds
        .filter((cid): cid is string => typeof cid === 'string' && cid.trim().length > 0)
        .map((cid) => cid.trim().slice(0, 120))
        .slice(0, MAX_CAROUSEL_SLIDES)
    : undefined;

  return {
    slides,
    includeContactSlide:
      typeof raw.includeContactSlide === 'boolean'
        ? raw.includeContactSlide
        : slides.some((s) => s.kind === 'contact'),
    slideCount: slides.length,
    ...(posterIds && posterIds.length > 0 ? { posterIds } : {}),
    ...(posterUrls && posterUrls.length > 0 ? { posterUrls } : {}),
    ...(childContainerIds && childContainerIds.length > 0 ? { childContainerIds } : {}),
  };
}

export function buildCarouselSlideFilename(
  listingCode: string,
  aspectRatio: PosterAspectRatio,
  slideIndex: number,
  slideKind: CarouselSlideKind,
  templateId?: PosterTemplateId
): string {
  const safeCode =
    String(listingCode || 'listing')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'listing';
  const ratioSlug = aspectRatio === '1:1' ? '1080x1080' : '1080x1350';
  const idx = String(Math.max(1, slideIndex + 1)).padStart(2, '0');
  const tplSlug = slideKind === 'cover' && templateId ? `-${templateId.replace(/_/g, '-')}` : '';
  return `withbroker-${safeCode}-slide-${idx}-${slideKind}${tplSlug}-${ratioSlug}.jpg`;
}

export function estimateCarouselStorageBytes(
  slideCount: number,
  avgSlideBytes = AVG_CAROUSEL_SLIDE_BYTES
): { estimatedBytes: number; estimatedMb: string; neonLimitMb: number } {
  const safeCount = Math.max(0, Math.min(MAX_CAROUSEL_SLIDES, Math.round(slideCount)));
  const estimatedBytes = safeCount * avgSlideBytes;
  return {
    estimatedBytes,
    estimatedMb: (estimatedBytes / (1024 * 1024)).toFixed(2),
    neonLimitMb: NEON_FREE_TIER_LIMIT_MB,
  };
}

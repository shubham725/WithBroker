import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { WITHBROKER_LOGO_URL } from '../data/properties';
import { resolveFirestorePhotoUrl } from '../lib/firestoreRepo';
import { formatINR } from './propertyLogic';
import { synthesizeReelAudioBuffer } from './instagramReelAudio';
import {
  REEL_FPS,
  REEL_HEIGHT,
  REEL_SAFE_ZONE,
  REEL_WIDTH,
  buildReelMp4Filename,
  buildReelTimeline,
  getReelTemplateById,
  getReelTransitionDurationSec,
  type ReelConfig,
  type ReelScene,
  type ReelTemplateDefinition,
} from './instagramReels';

export interface ReelListingData {
  kind: 'property' | 'roommate';
  code: string;
  title: string;
  propertyType?: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  furnishing: string;
  availableFrom?: string;
  brokerageStatus?: string;
  highlights: string[];
  images: string[];
  contactPhone?: string;
  website?: string;
}

export interface ReelEncoderCapabilities {
  webCodecsMp4Video: boolean;
  webCodecsAacAudio: boolean;
  mediaRecorderFallback: boolean;
  preferredMimeType: string | null;
  recommendedFormat: 'mp4' | 'webm' | 'unsupported';
  summary: string;
}

export interface ReelRenderProgress {
  stage: 'loading_assets' | 'synthesizing_audio' | 'encoding_frames' | 'finalizing' | 'done';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  elapsedMs: number;
  message: string;
}

export interface RenderedReelResult {
  blob: Blob;
  objectUrl: string;
  filename: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  sizeBytes: number;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  renderTimeMs: number;
  videoCodec: string;
  audioCodec: string;
  hasAudio: boolean;
  engine: 'webcodecs_mediabunny' | 'mediarecorder_fallback';
}

const SANS_STACK = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
const SERIF_STACK = '"Georgia", "Times New Roman", serif';
const DEFAULT_PHONE = '+91 9834626078';
const DEFAULT_WEBSITE = 'www.withbrokers.in';

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else if (!line) {
      lines.push(word);
      line = '';
    } else {
      lines.push(line);
      line = word;
    }
    if (lines.length === maxLines) {
      break;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[lines.length - 1] || '';
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trim();
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function drawImageCoverKenBurns(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  progress: number,
  panDirection: ReelScene['panDirection']
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const p = easeInOutQuad(progress);
  const scale =
    panDirection === 'in'
      ? 1.02 + 0.1 * p
      : panDirection === 'out'
        ? 1.12 - 0.1 * p
        : 1.09;

  const targetRatio = dw / dh;
  const sourceRatio = iw / ih;
  let baseW = iw;
  let baseH = ih;
  if (sourceRatio > targetRatio) {
    baseW = ih * targetRatio;
  } else {
    baseH = iw / targetRatio;
  }

  const sw = baseW / scale;
  const sh = baseH / scale;
  const slackX = Math.max(0, iw - sw);
  const slackY = Math.max(0, ih - sh);

  let sx = slackX / 2;
  const sy = slackY / 2;
  if (panDirection === 'left') {
    sx = slackX * (0.2 + 0.6 * p);
  } else if (panDirection === 'right') {
    sx = slackX * (0.8 - 0.6 * p);
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawBrandPlaceholder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tpl: ReelTemplateDefinition
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, tpl.palette.bgPrimary);
  grad.addColorStop(1, tpl.palette.bgSecondary);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const timer = window.setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function fetchImageAsObjectUrl(
  rawUrl: string,
  authToken?: string | null
): Promise<{ img: HTMLImageElement; objectUrl?: string } | null> {
  const resolved = (await resolveFirestorePhotoUrl(rawUrl).catch(() => rawUrl)) || rawUrl;
  if (!resolved) return null;

  // Try direct CORS load first (fast for same-origin and CORS-enabled assets)
  const direct = await loadHtmlImage(resolved);
  if (direct) {
    return { img: direct };
  }

  // Fallback through existing authenticated SSRF-safe server image proxy
  if (authToken && /^https?:\/\//i.test(resolved)) {
    try {
      const resp = await fetch(`/api/instagram/source-image?url=${encodeURIComponent(resolved)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (resp.ok) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        const proxied = await loadHtmlImage(objectUrl);
        if (proxied) return { img: proxied, objectUrl };
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      // Ignore proxy errors and return null
    }
  }
  return null;
}

export async function preloadReelAssets(params: {
  photos: string[];
  authToken?: string | null;
}): Promise<{
  imagesByUrl: Map<string, HTMLImageElement>;
  logoImage: HTMLImageElement | null;
  cleanup: () => void;
}> {
  const imagesByUrl = new Map<string, HTMLImageElement>();
  const objectUrls: string[] = [];

  const unique = Array.from(new Set(params.photos.filter(Boolean)));
  const [logoLoaded, ...photoResults] = await Promise.all([
    fetchImageAsObjectUrl(WITHBROKER_LOGO_URL, params.authToken),
    ...unique.map((url) => fetchImageAsObjectUrl(url, params.authToken)),
  ]);

  if (logoLoaded?.objectUrl) objectUrls.push(logoLoaded.objectUrl);
  unique.forEach((url, idx) => {
    const res = photoResults[idx];
    if (res) {
      imagesByUrl.set(url, res.img);
      if (res.objectUrl) objectUrls.push(res.objectUrl);
    }
  });

  return {
    imagesByUrl,
    logoImage: logoLoaded?.img || null,
    cleanup: () => {
      for (const u of objectUrls) {
        URL.revokeObjectURL(u);
      }
    },
  };
}

function drawTemplateBackgroundAndFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tpl: ReelTemplateDefinition,
  sceneProgress: number,
  img: HTMLImageElement | null,
  panDirection: ReelScene['panDirection'],
  dimOverlay: number
) {
  drawBrandPlaceholder(ctx, w, h, tpl);

  if (img) {
    if (tpl.id === 'modern_minimal') {
      // Crisp framed gallery window on minimal light canvas
      const padX = 56;
      const topY = REEL_SAFE_ZONE.top + 86;
      const frameW = w - padX * 2;
      const frameH = 980;
      ctx.save();
      drawRoundedRect(ctx, padX, topY, frameW, frameH, 36);
      ctx.clip();
      drawImageCoverKenBurns(ctx, img, padX, topY, frameW, frameH, sceneProgress, panDirection);
      ctx.restore();
      ctx.strokeStyle = 'rgba(24, 18, 43, 0.1)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, padX, topY, frameW, frameH, 36);
      ctx.stroke();
    } else {
      ctx.save();
      drawImageCoverKenBurns(ctx, img, 0, 0, w, h, sceneProgress, panDirection);
      ctx.restore();
    }
  }

  // Atmospheric gradient scrim so typography inside safe zone is ultra-legible
  if (tpl.id !== 'modern_minimal') {
    const topScrim = ctx.createLinearGradient(0, 0, 0, 540);
    topScrim.addColorStop(0, `rgba(10, 8, 18, ${Math.min(0.82, 0.55 + dimOverlay * 0.25)})`);
    topScrim.addColorStop(1, 'rgba(10, 8, 18, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, w, 540);

    const botScrim = ctx.createLinearGradient(0, h - 980, 0, h);
    botScrim.addColorStop(0, 'rgba(10, 8, 18, 0)');
    botScrim.addColorStop(0.45, `rgba(10, 8, 18, ${Math.min(0.84, 0.58 + dimOverlay * 0.26)})`);
    botScrim.addColorStop(1, `rgba(10, 8, 18, ${Math.min(0.95, 0.88 + dimOverlay * 0.08)})`);
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, h - 980, w, 980);

    if (dimOverlay > 0) {
      ctx.fillStyle =
        tpl.id === 'luxury_black_gold'
          ? `rgba(11, 9, 7, ${dimOverlay * 0.72})`
          : tpl.id === 'royal_purple'
            ? `rgba(28, 9, 56, ${dimOverlay * 0.68})`
            : tpl.id === 'roommate_flatmate'
              ? `rgba(42, 14, 56, ${dimOverlay * 0.68})`
              : `rgba(15, 23, 42, ${dimOverlay * 0.72})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Template-specific signature architectural accents
  if (tpl.id === 'luxury_black_gold') {
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(42, 42, w - 84, h - 84);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(56, 56, w - 112, h - 112);
    ctx.restore();
  } else if (tpl.id === 'roommate_flatmate') {
    ctx.fillStyle = tpl.palette.accent;
    ctx.fillRect(0, 0, 18, h);
  } else if (tpl.id === 'bold_property_showcase') {
    ctx.save();
    ctx.fillStyle = tpl.palette.accent;
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = tpl.palette.rentBg;
    ctx.fillRect(0, h - 14, w, 14);
    ctx.restore();
  }
}

function drawTopBrandBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  tpl: ReelTemplateDefinition,
  logo: HTMLImageElement | null,
  listing: ReelListingData,
  enterAlpha: number
) {
  const safeLeft = REEL_SAFE_ZONE.left;
  const safeTop = REEL_SAFE_ZONE.top;
  const usableW = w - safeLeft - REEL_SAFE_ZONE.right;

  ctx.save();
  ctx.globalAlpha = enterAlpha;

  // Brand lockup chip
  drawRoundedRect(ctx, safeLeft, safeTop, 286, 66, 33);
  ctx.fillStyle = tpl.palette.isLight ? '#FFFFFF' : 'rgba(15, 10, 28, 0.72)';
  ctx.fill();
  ctx.strokeStyle = tpl.palette.surfaceBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (logo) {
    ctx.save();
    drawRoundedRect(ctx, safeLeft + 12, safeTop + 11, 44, 44, 12);
    ctx.clip();
    ctx.drawImage(logo, safeLeft + 12, safeTop + 11, 44, 44);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, safeLeft + 12, safeTop + 11, 44, 44, 12);
    ctx.fillStyle = '#6B1CD4';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 22px ${SANS_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('W', safeLeft + 34, safeTop + 34);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tpl.palette.isLight ? '#18122B' : '#FFFFFF';
  ctx.font = `800 24px ${SANS_STACK}`;
  ctx.fillText('WithBroker', safeLeft + 68, safeTop + 26);
  ctx.fillStyle = tpl.palette.accent;
  ctx.font = `600 14px ${SANS_STACK}`;
  ctx.fillText('VERIFIED PUNE RENTALS', safeLeft + 68, safeTop + 47);

  // Listing ID badge aligned inside safe zone
  if (listing.code) {
    const codeText = listing.code.toUpperCase();
    ctx.font = `700 20px ${SANS_STACK}`;
    const pillW = Math.min(220, Math.max(128, ctx.measureText(codeText).width + 38));
    const pillX = safeLeft + usableW - pillW;
    drawRoundedRect(ctx, pillX, safeTop + 12, pillW, 42, 12);
    ctx.fillStyle = tpl.palette.badgeBg;
    ctx.fill();
    ctx.fillStyle = tpl.palette.badgeText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeText, pillX + pillW / 2, safeTop + 33);
  }

  ctx.restore();
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tpl: ReelTemplateDefinition,
  scene: ReelScene,
  localTime: number,
  listing: ReelListingData,
  logo: HTMLImageElement | null,
  img: HTMLImageElement | null
) {
  const progress = Math.max(0, Math.min(1, localTime / Math.max(0.01, scene.durationSec)));
  const enter = easeOutCubic(Math.min(1, localTime / 0.45));
  const exitAlpha =
    scene.durationSec - localTime < 0.25
      ? Math.max(0, (scene.durationSec - localTime) / 0.25)
      : 1;
  const alpha = Math.min(1, enter * (0.25 + 0.75 * exitAlpha));

  const dimAmount =
    scene.kind === 'hook' ? 0.35 : scene.kind === 'details' ? 0.78 : scene.kind === 'cta' ? 0.72 : 0.14;

  drawTemplateBackgroundAndFrame(
    ctx,
    w,
    h,
    tpl,
    progress,
    img,
    scene.panDirection,
    dimAmount
  );

  drawTopBrandBar(ctx, w, tpl, logo, listing, Math.min(1, enter + 0.15));

  const safeLeft = REEL_SAFE_ZONE.left;
  const usableW = w - safeLeft - REEL_SAFE_ZONE.right;
  const safeBottom = h - REEL_SAFE_ZONE.bottom;
  const headingFont = tpl.id === 'luxury_black_gold' ? SERIF_STACK : SANS_STACK;

  if (scene.kind === 'hook') {
    const slideY = (1 - enter) * 56;
    const baseY = safeBottom - 360 + slideY;
    ctx.save();
    ctx.globalAlpha = alpha;

    // Kind pill
    const eyebrow =
      listing.kind === 'roommate'
        ? 'FLATMATE REQUIREMENT'
        : listing.propertyType
          ? `${listing.propertyType.toUpperCase()} FOR RENT`
          : 'AVAILABLE FOR RENT';
    ctx.font = `800 22px ${SANS_STACK}`;
    const ew = Math.min(usableW, ctx.measureText(eyebrow).width + 44);
    drawRoundedRect(ctx, safeLeft, baseY - 68, ew, 48, 24);
    ctx.fillStyle = tpl.palette.badgeBg;
    ctx.fill();
    ctx.fillStyle = tpl.palette.badgeText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(eyebrow, safeLeft + 22, baseY - 44);

    // Hero Hook Headline
    ctx.fillStyle = tpl.palette.textPrimary;
    ctx.font = `800 68px ${headingFont}`;
    ctx.textBaseline = 'top';
    const hookLines = wrapText(ctx, scene.title, usableW, 3);
    hookLines.forEach((ln, idx) => {
      ctx.fillText(ln, safeLeft, baseY + idx * 78);
    });

    // Animated rent pop badge
    const rentScale = 0.88 + 0.12 * easeOutBack(Math.min(1, Math.max(0, (localTime - 0.18) / 0.45)));
    const rentY = baseY + hookLines.length * 78 + 34;
    if (listing.monthlyRent > 0) {
      const rentLabel = `${formatINR(listing.monthlyRent)} / month`;
      ctx.save();
      ctx.translate(safeLeft + 220, rentY + 46);
      ctx.scale(rentScale, rentScale);
      ctx.translate(-(safeLeft + 220), -(rentY + 46));
      ctx.font = `800 44px ${SANS_STACK}`;
      const rw = Math.min(usableW, Math.max(330, ctx.measureText(rentLabel).width + 64));
      drawRoundedRect(ctx, safeLeft, rentY, rw, 92, 22);
      ctx.fillStyle = tpl.palette.rentBg;
      ctx.fill();
      if (tpl.id === 'luxury_black_gold') {
        ctx.strokeStyle = tpl.palette.accent;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = tpl.palette.rentText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(rentLabel, safeLeft + 32, rentY + 47);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  if (scene.kind === 'photo') {
    const slideY = (1 - enter) * 34;
    const cardH = 190;
    const cardY = safeBottom - cardH + slideY;

    ctx.save();
    ctx.globalAlpha = alpha;
    drawRoundedRect(ctx, safeLeft, cardY, usableW, cardH, 28);
    ctx.fillStyle = tpl.palette.surface;
    ctx.fill();
    ctx.strokeStyle = tpl.palette.surfaceBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Accent bar inside card
    drawRoundedRect(ctx, safeLeft + 24, cardY + 26, 8, cardH - 52, 4);
    ctx.fillStyle = tpl.palette.accent;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = tpl.palette.accent;
    ctx.font = `700 20px ${SANS_STACK}`;
    ctx.fillText(scene.subtitle.toUpperCase(), safeLeft + 52, cardY + 28);

    ctx.fillStyle = tpl.palette.textPrimary;
    ctx.font = `700 34px ${headingFont}`;
    const titleLines = wrapText(ctx, listing.title || scene.title, usableW - 88, 1);
    ctx.fillText(titleLines[0] || scene.title, safeLeft + 52, cardY + 62);

    const metaParts: string[] = [];
    if (listing.monthlyRent > 0) metaParts.push(`${formatINR(listing.monthlyRent)}/mo`);
    if (listing.locality) metaParts.push(listing.locality);
    if (listing.furnishing) metaParts.push(listing.furnishing);

    ctx.fillStyle = tpl.palette.textSecondary;
    ctx.font = `600 24px ${SANS_STACK}`;
    const metaLines = wrapText(ctx, metaParts.join('  •  '), usableW - 88, 1);
    ctx.fillText(metaLines[0] || '', safeLeft + 52, cardY + 118);
    ctx.restore();
    return;
  }

  if (scene.kind === 'details') {
    const startY = REEL_SAFE_ZONE.top + 150;
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = tpl.palette.accent;
    ctx.font = `800 24px ${SANS_STACK}`;
    ctx.fillText('VERIFIED PROPERTY DETAILS', safeLeft, startY);

    ctx.fillStyle = tpl.palette.textPrimary;
    ctx.font = `800 54px ${headingFont}`;
    ctx.fillText(listing.locality ? `Life in ${listing.locality}` : 'Key Highlights', safeLeft, startY + 38);

    // Structured fact rows (only real verified fields!)
    const facts: Array<{ label: string; value: string }> = [];
    if (listing.monthlyRent > 0) {
      facts.push({ label: 'Monthly Rent', value: `${formatINR(listing.monthlyRent)} / mo` });
    }
    if (typeof listing.deposit === 'number' && listing.deposit > 0) {
      facts.push({ label: 'Security Deposit', value: formatINR(listing.deposit) });
    }
    if (listing.propertyType) {
      facts.push({ label: 'Configuration', value: listing.propertyType });
    }
    if (listing.furnishing) {
      facts.push({ label: 'Furnishing', value: listing.furnishing });
    }
    if (listing.availableFrom) {
      facts.push({ label: 'Available From', value: listing.availableFrom });
    }
    if (listing.brokerageStatus) {
      facts.push({ label: 'Brokerage', value: listing.brokerageStatus });
    }

    const rowY0 = startY + 132;
    const rowH = 98;
    const rowGap = 18;
    facts.slice(0, 5).forEach((fact, idx) => {
      const rowEnter = easeOutCubic(Math.min(1, Math.max(0, (localTime - idx * 0.08) / 0.35)));
      const ry = rowY0 + idx * (rowH + rowGap) + (1 - rowEnter) * 28;
      ctx.save();
      ctx.globalAlpha = alpha * rowEnter;
      drawRoundedRect(ctx, safeLeft, ry, usableW, rowH, 22);
      ctx.fillStyle = tpl.palette.surface;
      ctx.fill();
      ctx.strokeStyle = tpl.palette.surfaceBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = tpl.palette.textSecondary;
      ctx.font = `600 22px ${SANS_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fact.label, safeLeft + 32, ry + rowH / 2);

      ctx.fillStyle = tpl.palette.textPrimary;
      ctx.font = `800 28px ${SANS_STACK}`;
      ctx.textAlign = 'right';
      const valLine = wrapText(ctx, fact.value, usableW * 0.56, 1)[0] || fact.value;
      ctx.fillText(valLine, safeLeft + usableW - 32, ry + rowH / 2);
      ctx.restore();
    });

    // Verified amenities chips (if present)
    const amenities = (listing.highlights || []).map((h) => h.trim()).filter(Boolean).slice(0, 4);
    if (amenities.length > 0) {
      const chipTop = rowY0 + Math.min(5, facts.length) * (rowH + rowGap) + 28;
      ctx.fillStyle = tpl.palette.accent;
      ctx.font = `700 20px ${SANS_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('VERIFIED AMENITIES', safeLeft, chipTop);

      let cx = safeLeft;
      let cy = chipTop + 36;
      ctx.font = `600 22px ${SANS_STACK}`;
      for (const item of amenities) {
        const label = `✓ ${item}`;
        const cw = Math.min(usableW, ctx.measureText(label).width + 36);
        if (cx + cw > safeLeft + usableW && cx > safeLeft) {
          cx = safeLeft;
          cy += 62;
        }
        drawRoundedRect(ctx, cx, cy, cw, 48, 24);
        ctx.fillStyle = tpl.palette.accentSoft;
        ctx.fill();
        ctx.strokeStyle = tpl.palette.surfaceBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = tpl.palette.textPrimary;
        ctx.textBaseline = 'middle';
        ctx.fillText(wrapText(ctx, label, cw - 24, 1)[0] || label, cx + 18, cy + 24);
        cx += cw + 12;
      }
    }

    ctx.restore();
    return;
  }

  // Closing CTA scene
  const centerY = h / 2 - 140;
  const pop = 0.92 + 0.08 * easeOutBack(Math.min(1, localTime / 0.5));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(safeLeft + usableW / 2, centerY + 180);
  ctx.scale(pop, pop);
  ctx.translate(-(safeLeft + usableW / 2), -(centerY + 180));

  drawRoundedRect(ctx, safeLeft, centerY, usableW, 520, 36);
  ctx.fillStyle = tpl.palette.surface;
  ctx.fill();
  ctx.strokeStyle = tpl.palette.surfaceBorder;
  ctx.lineWidth = 3;
  ctx.stroke();

  if (logo) {
    ctx.save();
    drawRoundedRect(ctx, safeLeft + usableW / 2 - 48, centerY + 46, 96, 96, 24);
    ctx.clip();
    ctx.drawImage(logo, safeLeft + usableW / 2 - 48, centerY + 46, 96, 96);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = tpl.palette.accent;
  ctx.font = `800 22px ${SANS_STACK}`;
  ctx.fillText('SCHEDULE A VISIT TODAY', safeLeft + usableW / 2, centerY + 166);

  ctx.fillStyle = tpl.palette.textPrimary;
  ctx.font = `800 46px ${headingFont}`;
  const ctaLines = wrapText(ctx, scene.title, usableW - 96, 2);
  ctaLines.forEach((ln, idx) => {
    ctx.fillText(ln, safeLeft + usableW / 2, centerY + 210 + idx * 56);
  });

  // Contact pill
  const phone = listing.contactPhone || DEFAULT_PHONE;
  const website = listing.website || DEFAULT_WEBSITE;
  drawRoundedRect(ctx, safeLeft + 60, centerY + 354, usableW - 120, 74, 37);
  ctx.fillStyle = tpl.palette.rentBg;
  ctx.fill();
  ctx.fillStyle = tpl.palette.rentText;
  ctx.font = `800 32px ${SANS_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(phone, safeLeft + usableW / 2, centerY + 392);

  ctx.fillStyle = tpl.palette.textSecondary;
  ctx.font = `700 24px ${SANS_STACK}`;
  ctx.fillText(website, safeLeft + usableW / 2, centerY + 458);

  ctx.restore();
}

function drawSafeZoneOverlay(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.fillRect(0, 0, w, REEL_SAFE_ZONE.top);
  ctx.fillRect(0, h - REEL_SAFE_ZONE.bottom, w, REEL_SAFE_ZONE.bottom);
  ctx.fillRect(0, REEL_SAFE_ZONE.top, REEL_SAFE_ZONE.left, h - REEL_SAFE_ZONE.top - REEL_SAFE_ZONE.bottom);
  ctx.fillRect(
    w - REEL_SAFE_ZONE.right,
    REEL_SAFE_ZONE.top,
    REEL_SAFE_ZONE.right,
    h - REEL_SAFE_ZONE.top - REEL_SAFE_ZONE.bottom
  );

  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(
    REEL_SAFE_ZONE.left,
    REEL_SAFE_ZONE.top,
    w - REEL_SAFE_ZONE.left - REEL_SAFE_ZONE.right,
    h - REEL_SAFE_ZONE.top - REEL_SAFE_ZONE.bottom
  );

  ctx.setLineDash([]);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 22px ${SANS_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText('INSTAGRAM REELS SAFE AREA', w / 2, REEL_SAFE_ZONE.top + 34);
  ctx.restore();
}

export function drawReelFrameAtTime(params: {
  canvas: HTMLCanvasElement;
  timeSec: number;
  config: ReelConfig;
  listing: ReelListingData;
  scenes: ReelScene[];
  imagesByUrl: Map<string, HTMLImageElement>;
  logoImage: HTMLImageElement | null;
  includeSafeZones?: boolean;
}) {
  const { canvas, config, listing, scenes, imagesByUrl, logoImage } = params;
  const w = REEL_WIDTH;
  const h = REEL_HEIGHT;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx || scenes.length === 0) return;

  const tpl = getReelTemplateById(config.templateId);
  const clampedTime = Math.max(0, Math.min(config.durationSec - 0.001, params.timeSec));

  let activeIdx = scenes.findIndex((s) => clampedTime >= s.startSec && clampedTime < s.endSec);
  if (activeIdx < 0) activeIdx = scenes.length - 1;
  const active = scenes[activeIdx];
  const localTime = clampedTime - active.startSec;
  const transDur = getReelTransitionDurationSec(config.transitionSpeed);

  const activeImg = active.photoUrl ? imagesByUrl.get(active.photoUrl) || null : null;

  // Render transition from previous scene if inside transition window
  if (activeIdx > 0 && localTime < transDur) {
    const prev = scenes[activeIdx - 1];
    const prevImg = prev.photoUrl ? imagesByUrl.get(prev.photoUrl) || null : null;
    const t = easeInOutQuad(localTime / transDur);

    if (config.transitionStyle === 'slide') {
      ctx.save();
      ctx.translate(-w * t, 0);
      drawSceneContent(ctx, w, h, tpl, prev, prev.durationSec - 0.01, listing, logoImage, prevImg);
      ctx.restore();

      ctx.save();
      ctx.translate(w * (1 - t), 0);
      drawSceneContent(ctx, w, h, tpl, active, localTime, listing, logoImage, activeImg);
      ctx.restore();
    } else if (config.transitionStyle === 'zoom') {
      drawSceneContent(ctx, w, h, tpl, prev, prev.durationSec - 0.01, listing, logoImage, prevImg);
      ctx.save();
      ctx.globalAlpha = t;
      const s = 1.08 - 0.08 * t;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.translate(-w / 2, -h / 2);
      drawSceneContent(ctx, w, h, tpl, active, localTime, listing, logoImage, activeImg);
      ctx.restore();
    } else {
      // Smooth crossfade
      drawSceneContent(ctx, w, h, tpl, prev, prev.durationSec - 0.01, listing, logoImage, prevImg);
      ctx.save();
      ctx.globalAlpha = t;
      drawSceneContent(ctx, w, h, tpl, active, localTime, listing, logoImage, activeImg);
      ctx.restore();
    }
  } else {
    drawSceneContent(ctx, w, h, tpl, active, localTime, listing, logoImage, activeImg);
  }

  // Subtle progress bar along the very bottom inside Reels chrome boundary
  const progressRatio = clampedTime / Math.max(0.01, config.durationSec);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(REEL_SAFE_ZONE.left, h - 180, w - REEL_SAFE_ZONE.left - REEL_SAFE_ZONE.right, 6);
  ctx.fillStyle = tpl.palette.accent;
  ctx.fillRect(
    REEL_SAFE_ZONE.left,
    h - 180,
    (w - REEL_SAFE_ZONE.left - REEL_SAFE_ZONE.right) * progressRatio,
    6
  );

  if (params.includeSafeZones) {
    drawSafeZoneOverlay(ctx, w, h);
  }
}

export async function detectReelEncoderCapabilities(): Promise<ReelEncoderCapabilities> {
  const hasWebCodecs = typeof window !== 'undefined' && 'VideoEncoder' in window;
  let webCodecsMp4Video = false;
  let webCodecsAacAudio = false;

  if (hasWebCodecs) {
    try {
      webCodecsMp4Video = await canEncodeVideo('avc', {
        width: REEL_WIDTH,
        height: REEL_HEIGHT,
        bitrate: 4_200_000,
      });
    } catch {
      webCodecsMp4Video = false;
    }
    try {
      webCodecsAacAudio = await canEncodeAudio('aac', {
        numberOfChannels: 2,
        sampleRate: 48_000,
        bitrate: 128_000,
      });
    } catch {
      webCodecsAacAudio = false;
    }
  }

  let preferredMimeType: string | null = null;
  const mediaRecorderFallback =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  if (mediaRecorderFallback) {
    const candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    preferredMimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || null;
  }

  if (webCodecsMp4Video) {
    return {
      webCodecsMp4Video: true,
      webCodecsAacAudio,
      mediaRecorderFallback,
      preferredMimeType: 'video/mp4',
      recommendedFormat: 'mp4',
      summary: webCodecsAacAudio
        ? 'Hardware/WebCodecs H.264 + AAC MP4 (Instagram-ready faststart)'
        : 'WebCodecs H.264 MP4 (silent export; AAC encoder unavailable in this browser)',
    };
  }

  if (mediaRecorderFallback && preferredMimeType) {
    const isMp4 = preferredMimeType.startsWith('video/mp4');
    return {
      webCodecsMp4Video: false,
      webCodecsAacAudio: false,
      mediaRecorderFallback: true,
      preferredMimeType,
      recommendedFormat: isMp4 ? 'mp4' : 'webm',
      summary: isMp4
        ? 'MediaRecorder MP4 fallback (use Chrome/Edge/Safari for fastest H.264+AAC WebCodecs)'
        : 'MediaRecorder WebM fallback (convert or use Chrome/Edge/Safari for direct Instagram MP4)',
    };
  }

  return {
    webCodecsMp4Video: false,
    webCodecsAacAudio: false,
    mediaRecorderFallback: false,
    preferredMimeType: null,
    recommendedFormat: 'unsupported',
    summary: 'Browser does not support local video encoding. Use latest Chrome, Edge, or Safari.',
  };
}

/**
 * Generates an Instagram-ready 1080×1920 30 FPS vertical Reel directly in the browser.
 * Primary path: WebCodecs (H.264 + optional AAC) + mediabunny FastStart MP4.
 * Fallback path: MediaRecorder (clearly reporting actual container/codec).
 */
export async function renderPropertyReelVideo(params: {
  config: ReelConfig;
  listing: ReelListingData;
  authToken?: string | null;
  signal?: AbortSignal;
  onProgress?: (progress: ReelRenderProgress) => void;
}): Promise<RenderedReelResult> {
  const startTime = performance.now();
  const { config, listing, authToken, signal, onProgress } = params;
  const totalFrames = Math.round(config.durationSec * REEL_FPS);

  const report = (
    stage: ReelRenderProgress['stage'],
    currentFrame: number,
    percent: number,
    message: string
  ) => {
    onProgress?.({
      stage,
      percent: Math.max(0, Math.min(100, Math.round(percent))),
      currentFrame,
      totalFrames,
      elapsedMs: Math.round(performance.now() - startTime),
      message,
    });
  };

  report('loading_assets', 0, 2, 'Loading original property photographs and WithBroker logo…');
  const activePhotos = config.selectedPhotos.length > 0 ? config.selectedPhotos : listing.images;
  const assets = await preloadReelAssets({ photos: activePhotos, authToken });

  const scenes = buildReelTimeline({
    durationSec: config.durationSec,
    photos: activePhotos,
    openingHook: config.openingHook,
    listingTitle: listing.title,
    locality: listing.locality,
    ctaText: config.ctaText,
  });

  const canvas = document.createElement('canvas');
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;

  try {
    if (signal?.aborted) throw new Error('Reel rendering cancelled.');
    const caps = await detectReelEncoderCapabilities();

    // Synthesize royalty-free commercial-use background audio when enabled
    let audioBuffer: AudioBuffer | null = null;
    const wantsAudio = !config.muted && config.musicTrackId !== 'none' && config.musicVolume > 0.001;
    if (wantsAudio) {
      report('synthesizing_audio', 0, 6, 'Synthesizing royalty-free background music…');
      audioBuffer = await synthesizeReelAudioBuffer({
        trackId: config.musicTrackId,
        durationSec: config.durationSec,
        volume: config.musicVolume,
      });
    }

    if (caps.webCodecsMp4Video) {
      const includeAudio = Boolean(audioBuffer && caps.webCodecsAacAudio);
      const output = new Output({
        format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new BufferTarget(),
      });

      const videoSource = new CanvasSource(canvas, {
        codec: 'avc',
        bitrate: 4_200_000,
        keyFrameInterval: 2,
      });
      output.addVideoTrack(videoSource, { frameRate: REEL_FPS });

      let audioSource: AudioBufferSource | null = null;
      if (includeAudio && audioBuffer) {
        audioSource = new AudioBufferSource({
          codec: 'aac',
          bitrate: 128_000,
        });
        output.addAudioTrack(audioSource);
      }

      await output.start();

      if (audioSource && audioBuffer) {
        await audioSource.add(audioBuffer);
        audioSource.close();
      }

      const frameDuration = 1 / REEL_FPS;
      for (let i = 0; i < totalFrames; i += 1) {
        if (signal?.aborted) {
          await output.cancel();
          throw new Error('Reel rendering cancelled.');
        }

        const timeSec = i / REEL_FPS;
        drawReelFrameAtTime({
          canvas,
          timeSec,
          config,
          listing,
          scenes,
          imagesByUrl: assets.imagesByUrl,
          logoImage: assets.logoImage,
          includeSafeZones: false,
        });

        await videoSource.add(timeSec, frameDuration, { keyFrame: i % (REEL_FPS * 2) === 0 });

        if (i % 6 === 0 || i === totalFrames - 1) {
          const pct = 10 + ((i + 1) / totalFrames) * 84;
          report(
            'encoding_frames',
            i + 1,
            pct,
            `Encoding frame ${i + 1} / ${totalFrames} (1080×1920 H.264)…`
          );
          // Yield to keep UI responsive and smooth
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }

      videoSource.close();
      report('finalizing', totalFrames, 96, 'Finalizing faststart MP4 container…');
      await output.finalize();

      const rawBuffer = output.target.buffer;
      if (!rawBuffer || rawBuffer.byteLength === 0) {
        throw new Error('MP4 encoder returned an empty video file.');
      }
      const blob = new Blob([rawBuffer], { type: 'video/mp4' });
      const filename = buildReelMp4Filename(listing.code, config.templateId, config.durationSec, 'mp4');
      const result: RenderedReelResult = {
        blob,
        objectUrl: URL.createObjectURL(blob),
        filename,
        mimeType: 'video/mp4',
        extension: 'mp4',
        sizeBytes: blob.size,
        width: REEL_WIDTH,
        height: REEL_HEIGHT,
        fps: REEL_FPS,
        durationSec: config.durationSec,
        renderTimeMs: Math.round(performance.now() - startTime),
        videoCodec: 'H.264 (AVC)',
        audioCodec: includeAudio ? 'AAC (48 kHz stereo, 128 kbps)' : 'None (Silent)',
        hasAudio: includeAudio,
        engine: 'webcodecs_mediabunny',
      };
      report('done', totalFrames, 100, 'MP4 Reel ready to download!');
      return result;
    }

    // Fallback: MediaRecorder real-time capture
    if (!caps.mediaRecorderFallback || !caps.preferredMimeType) {
      throw new Error(
        'This browser does not support client-side MP4/WebM video rendering. Please use Chrome, Edge, or Safari.'
      );
    }

    const mimeType = caps.preferredMimeType;
    const isMp4 = mimeType.startsWith('video/mp4');
    const stream = canvas.captureStream(REEL_FPS);

    let recorderAudioCtx: AudioContext | null = null;
    let recorderAudioNode: AudioBufferSourceNode | null = null;
    if (audioBuffer) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          recorderAudioCtx = new AudioCtx();
          const dest = recorderAudioCtx.createMediaStreamDestination();
          recorderAudioNode = recorderAudioCtx.createBufferSource();
          recorderAudioNode.buffer = audioBuffer;
          recorderAudioNode.connect(dest);
          dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        }
      } catch {
        // Proceed silently if audio stream capture isn't supported
      }
    }

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 4_200_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onerror = () => reject(new Error('MediaRecorder failed during video capture.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });

    recorder.start(250);
    recorderAudioNode?.start(0);
    const captureStart = performance.now();

    while (true) {
      if (signal?.aborted) {
        recorder.stop();
        recorderAudioNode?.stop();
        await recorderAudioCtx?.close().catch(() => undefined);
        throw new Error('Reel rendering cancelled.');
      }
      const elapsedSec = (performance.now() - captureStart) / 1000;
      if (elapsedSec >= config.durationSec) break;
      drawReelFrameAtTime({
        canvas,
        timeSec: elapsedSec,
        config,
        listing,
        scenes,
        imagesByUrl: assets.imagesByUrl,
        logoImage: assets.logoImage,
        includeSafeZones: false,
      });
      const frameEst = Math.min(totalFrames, Math.round(elapsedSec * REEL_FPS));
      report(
        'encoding_frames',
        frameEst,
        10 + (elapsedSec / config.durationSec) * 85,
        `Recording ${elapsedSec.toFixed(1)}s / ${config.durationSec}s (MediaRecorder fallback)…`
      );
      await new Promise((r) => window.requestAnimationFrame(r));
    }

    report('finalizing', totalFrames, 97, 'Finalizing recorded video…');
    recorder.stop();
    try {
      recorderAudioNode?.stop();
    } catch {
      // Ignore already stopped
    }
    const blob = await donePromise;
    await recorderAudioCtx?.close().catch(() => undefined);
    stream.getTracks().forEach((t) => t.stop());

    const ext: 'mp4' | 'webm' = isMp4 ? 'mp4' : 'webm';
    const filename = buildReelMp4Filename(listing.code, config.templateId, config.durationSec, ext);
    const result: RenderedReelResult = {
      blob,
      objectUrl: URL.createObjectURL(blob),
      filename,
      mimeType,
      extension: ext,
      sizeBytes: blob.size,
      width: REEL_WIDTH,
      height: REEL_HEIGHT,
      fps: REEL_FPS,
      durationSec: config.durationSec,
      renderTimeMs: Math.round(performance.now() - startTime),
      videoCodec: isMp4 ? 'H.264 (MediaRecorder)' : 'VP9/VP8 (WebM fallback)',
      audioCodec: recorderAudioNode ? 'Recorded Audio' : 'None (Silent)',
      hasAudio: Boolean(recorderAudioNode),
      engine: 'mediarecorder_fallback',
    };
    report('done', totalFrames, 100, `Reel exported (${ext.toUpperCase()})!`);
    return result;
  } finally {
    assets.cleanup();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

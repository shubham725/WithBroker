import { resolveFirestorePhotoUrl } from '../lib/firestoreRepo';
import type { PosterSpec } from './instagramPosterSpec';

export interface RenderedInstagramPoster {
  blob: Blob;
  base64: string;
  width: number;
  height: number;
  sizeBytes: number;
  quality: number;
  filename: string;
  objectUrl: string;
}

const MAX_POSTER_BYTES = 2 * 1024 * 1024;
const QUALITY_LADDER = [0.9, 0.82, 0.72, 0.64];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const targetRatio = dw / dh;
  const sourceRatio = iw / ih;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (sourceRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const scale = Math.min(dw / iw, dh / ih);
  const w = iw * scale;
  const h = ih * scale;
  const x = dx + (dw - w) / 2;
  const y = dy + (dh - h) / 2;
  ctx.drawImage(img, x, y, w, h);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let line = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      line = testLine;
      continue;
    }

    if (line) {
      lines.push(line);
      if (lines.length === maxLines) {
        let truncated = lines[maxLines - 1];
        while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
          truncated = truncated.slice(0, -1).trimEnd();
        }
        lines[maxLines - 1] = `${truncated}…`;
        return lines;
      }
      line = word;
    } else {
      let truncated = word;
      while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
        truncated = truncated.slice(0, -1);
      }
      lines.push(`${truncated}…`);
      if (lines.length === maxLines) return lines;
      line = '';
    }
  }

  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  return lines;
}

function loadHtmlImage(src: string, withCors = true): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to load image: ${src}`));
    img.src = src;
  });
}

function isSameOriginUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('data:') || url.startsWith('blob:')) return true;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

async function loadSafeCanvasImage(
  rawUrl: string,
  authToken?: string | null,
): Promise<HTMLImageElement | null> {
  if (!rawUrl) return null;

  let resolved = rawUrl.trim();
  if (resolved.startsWith('fbphoto://')) {
    const dataUrl = await resolveFirestorePhotoUrl(resolved).catch(() => null);
    if (dataUrl) {
      resolved = dataUrl;
    } else {
      const photoId = resolved.slice('fbphoto://'.length).trim();
      resolved = photoId ? `/api/property-image/${encodeURIComponent(photoId)}` : '';
    }
  }
  if (!resolved) return null;

  if (isSameOriginUrl(resolved)) {
    try {
      return await loadHtmlImage(resolved, true);
    } catch {
      return null;
    }
  }

  // Try direct CORS fetch first for public HTTPS CDNs that permit it.
  try {
    return await loadHtmlImage(resolved, true);
  } catch {
    // Fall through to admin-authenticated SSRF-safe image proxy so canvas is never tainted.
  }

  if (!authToken || !/^https:\/\//i.test(resolved)) {
    return null;
  }

  let objectUrl = '';
  try {
    const res = await fetch(
      `/api/instagram/source-image?url=${encodeURIComponent(resolved)}`,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    objectUrl = URL.createObjectURL(blob);
    const img = await loadHtmlImage(objectUrl, false);
    URL.revokeObjectURL(objectUrl);
    return img;
  } catch {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    return null;
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode JPEG poster.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read poster JPEG bytes.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Renders a crisp 1080×1350 (4:5) or 1080×1080 (1:1) JPEG poster entirely in the browser
 * using HTML5 Canvas — zero paid image generation APIs or external rendering services.
 */
export async function renderInstagramPosterJpeg(
  spec: PosterSpec,
  options: { authToken?: string | null } = {},
): Promise<RenderedInstagramPoster> {
  if (typeof document === 'undefined') {
    throw new Error('Poster rendering requires a browser canvas context.');
  }

  const { width, height } = spec.dimensions;
  const isSquare = height === width;
  const theme = spec.theme;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for poster generation.');
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system sans-serif font stack.
    }
  }

  const fontStack = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
  const [logoImg, photoImg] = await Promise.all([
    loadSafeCanvasImage(spec.logoPath, options.authToken),
    spec.photoUrl ? loadSafeCanvasImage(spec.photoUrl, options.authToken) : Promise.resolve(null),
  ]);

  // 1. Background gradient
  const bgGradient = ctx.createLinearGradient(0, 0, width, height);
  bgGradient.addColorStop(0, theme.backgroundTop);
  bgGradient.addColorStop(1, theme.backgroundBottom);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative glow orbs for depth
  ctx.save();
  const orb = ctx.createRadialGradient(width * 0.88, height * 0.12, 20, width * 0.88, height * 0.12, 420);
  orb.addColorStop(0, theme.id === 'light' ? 'rgba(124, 58, 237, 0.12)' : 'rgba(196, 181, 253, 0.22)');
  orb.addColorStop(1, 'rgba(196, 181, 253, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  const pad = 48;
  const cardX = pad;
  const cardW = width - pad * 2;
  const photoTop = pad;
  const photoHeight = isSquare ? 535 : 745;

  // 2. Hero Property Photograph Frame
  ctx.save();
  drawRoundedRect(ctx, cardX, photoTop, cardW, photoHeight, 32);
  ctx.clip();

  if (photoImg) {
    drawImageCover(ctx, photoImg, cardX, photoTop, cardW, photoHeight);
  } else {
    const phGrad = ctx.createLinearGradient(cardX, photoTop, cardX + cardW, photoTop + photoHeight);
    phGrad.addColorStop(0, '#4c1d95');
    phGrad.addColorStop(1, '#241145');
    ctx.fillStyle = phGrad;
    ctx.fillRect(cardX, photoTop, cardW, photoHeight);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = `700 30px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WITHBROKER VERIFIED LISTING', cardX + cardW / 2, photoTop + photoHeight / 2);
    ctx.textAlign = 'left';
  }

  // Top & bottom contrast scrims
  const topScrim = ctx.createLinearGradient(0, photoTop, 0, photoTop + 170);
  topScrim.addColorStop(0, theme.scrimTop);
  topScrim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(cardX, photoTop, cardW, 170);

  const botScrim = ctx.createLinearGradient(0, photoTop + photoHeight - 170, 0, photoTop + photoHeight);
  botScrim.addColorStop(0, 'rgba(0,0,0,0)');
  botScrim.addColorStop(1, theme.scrimBottom);
  ctx.fillStyle = botScrim;
  ctx.fillRect(cardX, photoTop + photoHeight - 170, cardW, 170);

  // Badge pill top-left
  if (spec.badgeText) {
    ctx.font = `800 20px ${fontStack}`;
    const badgeW = Math.min(cardW - 280, ctx.measureText(spec.badgeText).width + 44);
    const badgeX = cardX + 28;
    const badgeY = photoTop + 28;
    const badgeH = 48;
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
    ctx.fillStyle = theme.badgeBackground;
    ctx.fill();
    ctx.fillStyle = theme.badgeText;
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.badgeText, badgeX + 22, badgeY + badgeH / 2 + 1);
  }

  // WithBroker Logo plate top-right
  const logoPlateW = 200;
  const logoPlateH = 62;
  const logoPlateX = cardX + cardW - logoPlateW - 28;
  const logoPlateY = photoTop + 24;
  drawRoundedRect(ctx, logoPlateX, logoPlateY, logoPlateW, logoPlateH, 16);
  ctx.fillStyle = theme.logoPlateBackground;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.logoPlateBorder;
  ctx.stroke();

  if (logoImg) {
    drawImageContain(ctx, logoImg, logoPlateX + 14, logoPlateY + 8, logoPlateW - 28, logoPlateH - 16);
  } else {
    ctx.fillStyle = '#4c1d95';
    ctx.font = `900 22px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WithBroker', logoPlateX + logoPlateW / 2, logoPlateY + logoPlateH / 2);
    ctx.textAlign = 'left';
  }

  // Listing Reference Code bottom-left over photo
  if (spec.propertyCode) {
    const codeLabel = `ID: ${spec.propertyCode}`;
    ctx.font = `800 22px ${fontStack}`;
    const codeW = ctx.measureText(codeLabel).width + 40;
    const codeX = cardX + 28;
    const codeY = photoTop + photoHeight - 72;
    drawRoundedRect(ctx, codeX, codeY, codeW, 44, 12);
    ctx.fillStyle = 'rgba(20, 12, 38, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f5f3ff';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeLabel, codeX + 20, codeY + 23);
  }

  // Brand domain bottom-right over photo
  ctx.font = `700 21px ${fontStack}`;
  const domW = ctx.measureText(spec.brandDomain).width + 36;
  const domX = cardX + cardW - domW - 28;
  const domY = photoTop + photoHeight - 72;
  drawRoundedRect(ctx, domX, domY, domW, 44, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.fillStyle = '#3b0764';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.brandDomain, domX + 18, domY + 23);

  ctx.restore();

  // Photo frame border
  drawRoundedRect(ctx, cardX, photoTop, cardW, photoHeight, 32);
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.id === 'light' ? '#e5dcf7' : 'rgba(255,255,255,0.22)';
  ctx.stroke();

  // 3. Property Details Card
  const panelTop = photoTop + photoHeight + 24;
  const panelH = height - panelTop - pad;
  const innerPad = 36;
  const innerX = cardX + innerPad;
  const innerW = cardW - innerPad * 2;

  ctx.save();
  drawRoundedRect(ctx, cardX, panelTop, cardW, panelH, 32);
  ctx.fillStyle = theme.cardBackground;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.cardBorder;
  ctx.stroke();

  let cursorY = panelTop + (isSquare ? 34 : 40);

  // Location eyebrow
  if (spec.locationLabel) {
    ctx.fillStyle = theme.accentPrimary;
    ctx.font = `800 21px ${fontStack}`;
    ctx.textBaseline = 'top';
    const locText = spec.locationLabel.toUpperCase();
    const locLines = wrapCanvasText(ctx, locText, innerW, 1);
    ctx.fillText(locLines[0] || locText, innerX, cursorY);
    cursorY += isSquare ? 34 : 38;
  }

  // Main Headline
  ctx.fillStyle = theme.textPrimary;
  const titleFontSize = isSquare ? 38 : 44;
  ctx.font = `900 ${titleFontSize}px ${fontStack}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(ctx, spec.headline || 'Verified Property', innerW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, innerX, cursorY);
    cursorY += isSquare ? 46 : 54;
  }

  // Rent + Deposit Row
  cursorY += isSquare ? 10 : 18;
  const rentBoxH = isSquare ? 82 : 98;
  drawRoundedRect(ctx, innerX, cursorY, innerW, rentBoxH, 20);
  ctx.fillStyle = theme.chipBackground;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.chipBorder;
  ctx.stroke();

  if (spec.monthlyRentLabel) {
    ctx.fillStyle = theme.textMuted;
    ctx.font = `700 16px ${fontStack}`;
    ctx.fillText('MONTHLY RENT', innerX + 24, cursorY + (isSquare ? 13 : 16));

    ctx.fillStyle = theme.accentPrimary;
    ctx.font = `900 ${isSquare ? 34 : 40}px ${fontStack}`;
    ctx.fillText(spec.monthlyRentLabel, innerX + 24, cursorY + (isSquare ? 34 : 40));
  }

  if (spec.depositLabel) {
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.textMuted;
    ctx.font = `700 16px ${fontStack}`;
    ctx.fillText('SECURITY DEPOSIT', innerX + innerW - 24, cursorY + (isSquare ? 13 : 16));

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `800 ${isSquare ? 24 : 28}px ${fontStack}`;
    ctx.fillText(
      spec.depositLabel.replace(/^Deposit:\s*/i, ''),
      innerX + innerW - 24,
      cursorY + (isSquare ? 40 : 48),
    );
    ctx.textAlign = 'left';
  }

  cursorY += rentBoxH + (isSquare ? 18 : 26);

  // Chips: Property Type, Furnishing, Availability
  const chips = [
    spec.propertyType,
    spec.furnishingLabel,
    spec.availabilityLabel,
  ].filter(Boolean);

  if (chips.length > 0) {
    ctx.font = `700 ${isSquare ? 19 : 21}px ${fontStack}`;
    let chipX = innerX;
    const chipH = isSquare ? 42 : 48;
    const chipGap = 12;

    for (const label of chips) {
      const chipW = Math.min(innerW, ctx.measureText(label).width + 36);
      if (chipX + chipW > innerX + innerW) {
        if (isSquare) break;
        chipX = innerX;
        cursorY += chipH + 12;
      }
      drawRoundedRect(ctx, chipX, cursorY, chipW, chipH, 14);
      ctx.fillStyle = theme.chipBackground;
      ctx.fill();
      ctx.strokeStyle = theme.chipBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.chipText;
      ctx.textBaseline = 'middle';
      ctx.fillText(label, chipX + 18, cursorY + chipH / 2 + 1);
      chipX += chipW + chipGap;
    }
    ctx.textBaseline = 'top';
  }

  // Bottom CTA Bar pinned cleanly to bottom of details panel
  const ctaH = isSquare ? 72 : 82;
  const ctaY = panelTop + panelH - ctaH - (isSquare ? 28 : 34);
  drawRoundedRect(ctx, innerX, ctaY, innerW, ctaH, 20);
  ctx.fillStyle = theme.ctaBackground;
  ctx.fill();

  ctx.fillStyle = theme.ctaText;
  ctx.font = `800 ${isSquare ? 23 : 26}px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.ctaText, innerX + 28, ctaY + ctaH / 2 + 1);

  ctx.textAlign = 'right';
  ctx.font = `700 ${isSquare ? 20 : 22}px ${fontStack}`;
  ctx.fillStyle = theme.id === 'light' ? '#ddd6fe' : 'rgba(255,255,255,0.92)';
  ctx.fillText(spec.brandDomain, innerX + innerW - 28, ctaY + ctaH / 2 + 1);
  ctx.textAlign = 'left';

  ctx.restore();

  // Encode JPEG with adaptive quality ladder keeping size well under 2 MB.
  let chosenBlob: Blob | null = null;
  let chosenQuality = QUALITY_LADDER[0];
  for (const quality of QUALITY_LADDER) {
    const blob = await canvasToJpegBlob(canvas, quality);
    chosenBlob = blob;
    chosenQuality = quality;
    if (blob.size <= MAX_POSTER_BYTES) {
      break;
    }
  }

  if (!chosenBlob) {
    throw new Error('Could not generate JPEG poster.');
  }

  const base64 = await blobToBase64(chosenBlob);
  return {
    blob: chosenBlob,
    base64,
    width,
    height,
    sizeBytes: chosenBlob.size,
    quality: chosenQuality,
    filename: spec.filename,
    objectUrl: URL.createObjectURL(chosenBlob),
  };
}

export function downloadPosterBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

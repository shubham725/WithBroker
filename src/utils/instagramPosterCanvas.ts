import { resolveFirestorePhotoUrl } from '../lib/firestoreRepo';
import {
  buildCarouselSlideFilename,
  type CarouselSlideItem,
} from './instagramCarousel';
import { hexToRgba, type PosterSpec } from './instagramPosterSpec';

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

const MAX_POSTER_BYTES = 2_350_000; // Stay comfortably under Neon 2.5 MB CHECK constraint
const MAX_CAROUSEL_SLIDE_BYTES = 650_000; // Keep 2-10 slide carousels lightweight on Neon Free Tier
const HD_QUALITY_LADDER = [0.95, 0.9, 0.84, 0.76, 0.68];
const CAROUSEL_QUALITY_LADDER = [0.86, 0.8, 0.74, 0.68, 0.6];

const SANS_STACK = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
const SERIF_STACK = '"Georgia", "Times New Roman", serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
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
  dh: number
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
  dh: number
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

function drawPlaceholderPhoto(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  spec: PosterSpec
) {
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  if (spec.templateId === 'luxury_black_gold') {
    grad.addColorStop(0, '#231D16');
    grad.addColorStop(1, '#0D0B09');
  } else if (spec.templateId === 'minimal_clean_white') {
    grad.addColorStop(0, '#EDE7F6');
    grad.addColorStop(1, '#DDD2F2');
  } else {
    grad.addColorStop(0, hexToRgba(spec.accentColor, 0.85));
    grad.addColorStop(1, '#1B0C34');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.strokeStyle = spec.templateId === 'minimal_clean_white' ? 'rgba(107,28,212,0.18)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 48, y + 48, w - 96, h - 96);
  ctx.fillStyle = spec.templateId === 'minimal_clean_white' ? '#4C1D95' : 'rgba(255,255,255,0.86)';
  ctx.font = `700 24px ${SANS_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WITHBROKER VERIFIED PROPERTY', x + w / 2, y + h / 2);
  ctx.restore();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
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

function drawLogoMark(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  plateBg: string,
  plateBorder: string | null,
  radius = 12
) {
  if (plateBg !== 'transparent') {
    drawRoundedRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = plateBg;
    ctx.fill();
    if (plateBorder) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = plateBorder;
      ctx.stroke();
    }
  }
  if (logoImg) {
    drawImageContain(ctx, logoImg, x + 12, y + 6, w - 24, h - 12);
  } else {
    ctx.save();
    ctx.fillStyle = '#4C1D95';
    ctx.font = `900 22px ${SANS_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WithBroker', x + w / 2, y + h / 2 + 1);
    ctx.restore();
  }
}

interface SpecItem {
  label: string;
  value: string;
}

function buildSpecItems(spec: PosterSpec, options?: { excludeLocation?: boolean }): SpecItem[] {
  const items: SpecItem[] = [];
  if (spec.fields.showDeposit && spec.depositAmountLabel) {
    items.push({ label: 'DEPOSIT', value: spec.depositAmountLabel });
  }
  if (spec.fields.showPropertyType && spec.propertyType) {
    items.push({ label: spec.isRoommate ? 'ROOM TYPE' : 'TYPE', value: spec.propertyType });
  }
  if (spec.fields.showFurnishing && spec.furnishingLabel) {
    items.push({ label: 'FURNISHING', value: spec.furnishingLabel });
  }
  if (!options?.excludeLocation && spec.fields.showLocation && spec.locationLabel) {
    items.push({ label: 'LOCATION', value: spec.locationLabel });
  }
  if (spec.fields.showAvailability && spec.availabilityLabel) {
    items.push({ label: 'AVAILABLE', value: spec.availabilityLabel });
  }
  if (spec.fields.showBrokerage && spec.brokerageLabel) {
    items.push({ label: 'BROKERAGE', value: spec.brokerageLabel });
  }
  return items.slice(0, 4);
}

function drawRentBlock(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  x: number,
  y: number,
  options: {
    size: number;
    maxWidth: number;
    darkSurface?: boolean;
    align?: 'left' | 'right';
    fontFamily?: string;
    labelText?: string;
  }
): { width: number; height: number } {
  if (!spec.monthlyRentAmountLabel) return { width: 0, height: 0 };

  const align = options.align || 'left';
  const fontFamily = options.fontFamily || SANS_STACK;
  const amount = spec.monthlyRentAmountLabel;
  const suffix = '/mo';
  const label = options.labelText ?? 'MONTHLY RENT';

  ctx.save();
  const basePad = spec.rentHighlightStyle === 'solid' ? 44 : spec.rentHighlightStyle === 'outlined' ? 40 : 0;
  let fittedSize = options.size;
  let amountW = 0;
  let suffixSize = Math.round(fittedSize * 0.44);
  let suffixW = 0;
  while (fittedSize >= 22) {
    ctx.font = `900 ${fittedSize}px ${fontFamily}`;
    amountW = ctx.measureText(amount).width;
    suffixSize = Math.round(fittedSize * 0.44);
    ctx.font = `600 ${suffixSize}px ${SANS_STACK}`;
    suffixW = ctx.measureText(suffix).width + 6;
    if (amountW + suffixW + basePad <= options.maxWidth) break;
    fittedSize -= 2;
  }
  const contentW = Math.min(options.maxWidth, amountW + suffixW);
  const drawSize = fittedSize;

  if (spec.rentHighlightStyle === 'solid') {
    const padX = 24;
    const padY = 14;
    const labelGap = label ? 24 : 0;
    const boxW = Math.min(options.maxWidth, contentW + padX * 2);
    const boxH = drawSize + padY * 2 + labelGap;
    const bx = align === 'right' ? x - boxW : x;
    drawRoundedRect(ctx, bx, y, boxW, boxH, 16);
    ctx.fillStyle = spec.accentColor;
    ctx.fill();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let textY = y + padY;
    if (label) {
      ctx.fillStyle = hexToRgba(spec.accentTextColor, 0.92);
      ctx.font = `700 15px ${SANS_STACK}`;
      ctx.fillText(label, bx + padX, textY);
      textY += labelGap;
    }
    ctx.fillStyle = spec.accentTextColor;
    ctx.font = `900 ${drawSize}px ${fontFamily}`;
    ctx.fillText(amount, bx + padX, textY);
    ctx.fillStyle = hexToRgba(spec.accentTextColor, 0.9);
    ctx.font = `600 ${suffixSize}px ${SANS_STACK}`;
    ctx.fillText(suffix, bx + padX + amountW + 6, textY + drawSize - suffixSize - 4);
    ctx.restore();
    return { width: boxW, height: boxH };
  }

  if (spec.rentHighlightStyle === 'outlined') {
    const padX = 22;
    const padY = 13;
    const labelGap = label ? 24 : 0;
    const boxW = Math.min(options.maxWidth, contentW + padX * 2);
    const boxH = drawSize + padY * 2 + labelGap;
    const bx = align === 'right' ? x - boxW : x;
    drawRoundedRect(ctx, bx, y, boxW, boxH, 14);
    ctx.fillStyle = options.darkSurface ? 'rgba(255,255,255,0.04)' : hexToRgba(spec.accentColor, 0.05);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = spec.accentColor;
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let textY = y + padY;
    if (label) {
      ctx.fillStyle = options.darkSurface ? '#CBC0A8' : '#645A7A';
      ctx.font = `700 15px ${SANS_STACK}`;
      ctx.fillText(label, bx + padX, textY);
      textY += labelGap;
    }
    ctx.fillStyle = spec.accentColor;
    ctx.font = `900 ${drawSize}px ${fontFamily}`;
    ctx.fillText(amount, bx + padX, textY);
    ctx.fillStyle = options.darkSurface ? '#E6DEC9' : '#493F5E';
    ctx.font = `600 ${suffixSize}px ${SANS_STACK}`;
    ctx.fillText(suffix, bx + padX + amountW + 6, textY + drawSize - suffixSize - 4);
    ctx.restore();
    return { width: boxW, height: boxH };
  }

  // Minimal typographic style
  const labelGap = label ? 25 : 0;
  const drawX = align === 'right' ? x - contentW : x;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  let textY = y;
  if (label) {
    ctx.fillStyle = options.darkSurface ? 'rgba(255,255,255,0.78)' : '#645A7A';
    ctx.font = `700 15px ${SANS_STACK}`;
    ctx.fillText(label, drawX, textY);
    textY += labelGap;
  }
  ctx.fillStyle = options.darkSurface ? '#FFFFFF' : spec.accentColor;
  ctx.font = `900 ${drawSize}px ${fontFamily}`;
  ctx.fillText(amount, drawX, textY);
  ctx.fillStyle = options.darkSurface ? 'rgba(255,255,255,0.86)' : '#5B516E';
  ctx.font = `600 ${suffixSize}px ${SANS_STACK}`;
  ctx.fillText(suffix, drawX + amountW + 6, textY + drawSize - suffixSize - 4);
  ctx.restore();
  return { width: contentW, height: drawSize + labelGap + 4 };
}

function drawSpecsRow(
  ctx: CanvasRenderingContext2D,
  items: SpecItem[],
  x: number,
  y: number,
  w: number,
  options: {
    labelColor: string;
    valueColor: string;
    dividerColor: string;
    columns?: number;
    rowGap?: number;
    valueSize?: number;
  }
) {
  if (items.length === 0) return;
  const cols = options.columns || items.length;
  const colW = w / cols;
  const valueSize = options.valueSize || 23;
  const rowGap = options.rowGap || 62;

  ctx.save();
  items.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ix = x + col * colW;
    const iy = y + row * rowGap;

    if (col > 0) {
      ctx.beginPath();
      ctx.moveTo(ix, iy + 2);
      ctx.lineTo(ix, iy + 52);
      ctx.strokeStyle = options.dividerColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const tx = col > 0 ? ix + 20 : ix;
    const maxTextW = colW - (col > 0 ? 30 : 16);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = options.labelColor;
    ctx.font = `700 15px ${SANS_STACK}`;
    ctx.fillText(item.label, tx, iy);

    ctx.fillStyle = options.valueColor;
    ctx.font = `800 ${valueSize}px ${SANS_STACK}`;
    const lines = wrapCanvasText(ctx, item.value, maxTextW, 1);
    ctx.fillText(lines[0] || item.value, tx, iy + 25);
  });
  ctx.restore();
}

function drawFooterStrip(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  x: number,
  y: number,
  w: number,
  options: {
    textColor: string;
    mutedColor: string;
    dividerColor: string;
    accentColor: string;
  }
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.strokeStyle = options.dividerColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const textY = y + 32;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (spec.fields.showContact) {
    ctx.fillStyle = options.mutedColor;
    ctx.font = `700 14px ${SANS_STACK}`;
    ctx.fillText('CALL / WHATSAPP', x, textY - 12);
    ctx.fillStyle = options.textColor;
    ctx.font = `800 25px ${SANS_STACK}`;
    ctx.fillText(spec.ctaText, x, textY + 14);
  } else if (spec.fields.showListingId && spec.propertyCode) {
    ctx.fillStyle = options.mutedColor;
    ctx.font = `700 14px ${SANS_STACK}`;
    ctx.fillText('LISTING ID', x, textY - 12);
    ctx.fillStyle = options.textColor;
    ctx.font = `800 25px ${SANS_STACK}`;
    ctx.fillText(spec.propertyCode, x, textY + 14);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = options.accentColor;
  ctx.font = `800 25px ${SANS_STACK}`;
  ctx.fillText(spec.brandDomain, x + w, textY + 3);
  ctx.restore();
}

/* ---------------- TEMPLATE 1: ROYAL PURPLE ---------------- */
function renderRoyalPurpleTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, spec.accentColor);
  bg.addColorStop(0.55, '#300E67');
  bg.addColorStop(1, '#140826');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural light glow
  const glow = ctx.createRadialGradient(width * 0.9, height * 0.08, 10, width * 0.9, height * 0.08, 420);
  glow.addColorStop(0, 'rgba(255,255,255,0.18)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const pad = 40;
  const cardW = width - pad * 2;
  const photoH = isSquare ? 610 : 845;

  // Large rounded hero photo
  ctx.save();
  drawRoundedRect(ctx, pad, pad, cardW, photoH, 28);
  ctx.clip();
  if (photoImg) drawImageCover(ctx, photoImg, pad, pad, cardW, photoH);
  else drawPlaceholderPhoto(ctx, pad, pad, cardW, photoH, spec);

  // Gentle top scrim only for crisp header legibility
  const topScrim = ctx.createLinearGradient(0, pad, 0, pad + 130);
  topScrim.addColorStop(0, 'rgba(18,8,38,0.42)');
  topScrim.addColorStop(1, 'rgba(18,8,38,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(pad, pad, cardW, 130);
  ctx.restore();

  drawLogoMark(ctx, logoImg, pad + 24, pad + 24, 190, 56, 'rgba(255,255,255,0.97)', null, 12);

  if (spec.fields.showListingId && spec.propertyCode) {
    ctx.font = `800 18px ${SANS_STACK}`;
    const idText = `ID: ${spec.propertyCode}`;
    const idW = ctx.measureText(idText).width + 32;
    drawRoundedRect(ctx, pad + cardW - idW - 24, pad + 30, idW, 42, 10);
    ctx.fillStyle = 'rgba(18,8,38,0.82)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(idText, pad + cardW - idW - 8, pad + 52);
  }

  // Lower white editorial card
  const panelY = pad + photoH + 20;
  const panelH = height - panelY - pad;
  drawRoundedRect(ctx, pad, panelY, cardW, panelH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const innerX = pad + 38;
  const innerW = cardW - 76;
  let y = panelY + (isSquare ? 30 : 38);

  // Location eyebrow + Rent block aligned on top baseline
  if (spec.fields.showLocation && spec.locationLabel) {
    ctx.fillStyle = spec.accentColor;
    ctx.font = `800 18px ${SANS_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(spec.locationLabel.toUpperCase(), innerX, y + 2);
  }

  const rentWidthReserve = spec.monthlyRentAmountLabel ? 310 : 0;
  const rentBox = drawRentBlock(ctx, spec, innerX + innerW, y - 4, {
    size: isSquare ? 36 : 42,
    maxWidth: 320,
    align: 'right',
    labelText: 'MONTHLY RENT',
  });

  // Short clean property headline
  ctx.fillStyle = '#161024';
  ctx.font = `900 ${isSquare ? 34 : 40}px ${SANS_STACK}`;
  ctx.textBaseline = 'top';
  const headlineY = spec.fields.showLocation && spec.locationLabel ? y + 32 : y + 4;
  const titleLines = wrapCanvasText(ctx, spec.headline || 'Verified Property', innerW - rentWidthReserve - 16, 2);
  let ly = headlineY;
  for (const line of titleLines) {
    ctx.fillText(line, innerX, ly);
    ly += isSquare ? 42 : 49;
  }

  const specsY = Math.max(ly + (isSquare ? 18 : 26), y + rentBox.height + (isSquare ? 18 : 24));
  const specItems = buildSpecItems(spec, { excludeLocation: true });
  drawSpecsRow(ctx, specItems, innerX, specsY, innerW, {
    labelColor: '#7A6D91',
    valueColor: '#161024',
    dividerColor: '#E8E1F4',
    columns: Math.max(1, specItems.length),
    valueSize: specItems.length >= 4 ? (isSquare ? 20 : 22) : (isSquare ? 22 : 26),
  });

  drawFooterStrip(ctx, spec, innerX, panelY + panelH - 86, innerW, {
    textColor: '#161024',
    mutedColor: '#7A6D91',
    dividerColor: '#EAE3F5',
    accentColor: spec.accentColor,
  });
}

/* ---------------- TEMPLATE 2: LUXURY BLACK & GOLD ---------------- */
function renderLuxuryBlackGoldTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;
  const gold = spec.accentColor === '#6B1CD4' ? '#D4AF37' : spec.accentColor;
  const specWithGold = { ...spec, accentColor: gold };

  ctx.fillStyle = '#0C0A09';
  ctx.fillRect(0, 0, width, height);

  // Thin editorial hairline gold frame
  ctx.strokeStyle = hexToRgba(gold, 0.55);
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, width - 52, height - 52);

  const innerX = 56;
  const innerW = width - 112;

  // Top masthead
  drawLogoMark(ctx, logoImg, innerX, 50, 178, 52, 'rgba(255,255,255,0.96)', hexToRgba(gold, 0.6), 8);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = gold;
  ctx.font = `700 17px ${SANS_STACK}`;
  const rightMeta =
    spec.fields.showListingId && spec.propertyCode
      ? `${spec.badgeText || 'EXCLUSIVE'}  ·  ${spec.propertyCode}`
      : spec.badgeText || 'EXCLUSIVE RESIDENCE';
  ctx.fillText(rightMeta.toUpperCase(), innerX + innerW, 76);
  ctx.textAlign = 'left';

  // Large crisp hero photo framed with subtle gold border
  const photoY = 122;
  const photoH = isSquare ? 565 : 795;
  ctx.save();
  ctx.fillStyle = '#191614';
  ctx.fillRect(innerX, photoY, innerW, photoH);
  if (photoImg) drawImageCover(ctx, photoImg, innerX, photoY, innerW, photoH);
  else drawPlaceholderPhoto(ctx, innerX, photoY, innerW, photoH, specWithGold);
  ctx.restore();
  ctx.strokeStyle = hexToRgba(gold, 0.5);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(innerX, photoY, innerW, photoH);

  let y = photoY + photoH + (isSquare ? 28 : 38);

  // Serif title + Gold Rent pairing
  if (spec.fields.showLocation && spec.locationLabel) {
    ctx.fillStyle = gold;
    ctx.font = `700 17px ${SANS_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(spec.locationLabel.toUpperCase(), innerX, y);
    y += 30;
  }

  const rentReserve = spec.monthlyRentAmountLabel ? 310 : 0;
  const rentBox = drawRentBlock(ctx, specWithGold, innerX + innerW, y - 8, {
    size: isSquare ? 36 : 44,
    maxWidth: 320,
    darkSurface: true,
    align: 'right',
    fontFamily: SERIF_STACK,
    labelText: 'MONTHLY RENT',
  });

  ctx.fillStyle = '#FAF6EE';
  ctx.font = `700 ${isSquare ? 34 : 42}px ${SERIF_STACK}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(ctx, spec.headline || 'Verified Residence', innerW - rentReserve - 18, 2);
  for (const line of titleLines) {
    ctx.fillText(line, innerX, y);
    y += isSquare ? 44 : 52;
  }

  const rentBoxTop = photoY + photoH + (isSquare ? 28 : 38) + (spec.fields.showLocation && spec.locationLabel ? 30 : 0) - 8;
  const specsY = Math.max(
    y + (isSquare ? 22 : 28),
    rentBox.height > 0 ? rentBoxTop + rentBox.height + (isSquare ? 24 : 28) : y + 22
  );
  const specItems = buildSpecItems(spec, { excludeLocation: true });
  if (specItems.length > 0) {
    ctx.beginPath();
    ctx.moveTo(innerX, specsY - 18);
    ctx.lineTo(innerX + innerW, specsY - 18);
    ctx.strokeStyle = hexToRgba(gold, 0.28);
    ctx.lineWidth = 1.2;
    ctx.stroke();

    drawSpecsRow(ctx, specItems, innerX, specsY, innerW, {
      labelColor: hexToRgba(gold, 0.92),
      valueColor: '#F5EFE2',
      dividerColor: hexToRgba(gold, 0.32),
      columns: Math.max(1, specItems.length),
      valueSize: specItems.length >= 4 ? (isSquare ? 20 : 22) : (isSquare ? 22 : 25),
    });
  }

  drawFooterStrip(ctx, specWithGold, innerX, height - 118, innerW, {
    textColor: '#FAF6EE',
    mutedColor: '#C5B89D',
    dividerColor: hexToRgba(gold, 0.35),
    accentColor: gold,
  });
}

/* ---------------- TEMPLATE 3: MINIMAL CLEAN WHITE ---------------- */
function renderMinimalCleanWhiteTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Thin top accent bar
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(0, 0, width, 10);

  const innerX = 56;
  const innerW = width - 112;

  // Clean Swiss Masthead (logo left, listing ID right)
  drawLogoMark(ctx, logoImg, innerX, 42, 186, 54, 'transparent', null, 0);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  if (spec.fields.showListingId && spec.propertyCode) {
    ctx.fillStyle = '#756C85';
    ctx.font = `700 18px ${SANS_STACK}`;
    ctx.fillText(`REF · ${spec.propertyCode}`, innerX + innerW, 69);
  }
  ctx.textAlign = 'left';

  // Crisp framed photograph with ZERO overlaid clutter
  const photoY = 114;
  const photoH = isSquare ? 595 : 825;
  ctx.save();
  drawRoundedRect(ctx, innerX, photoY, innerW, photoH, 20);
  ctx.clip();
  if (photoImg) drawImageCover(ctx, photoImg, innerX, photoY, innerW, photoH);
  else drawPlaceholderPhoto(ctx, innerX, photoY, innerW, photoH, spec);
  ctx.restore();
  drawRoundedRect(ctx, innerX, photoY, innerW, photoH, 20);
  ctx.strokeStyle = '#E8E2F2';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let y = photoY + photoH + (isSquare ? 30 : 40);

  // Left: Location + Headline | Right: Prominent Rent
  if (spec.fields.showLocation && spec.locationLabel) {
    ctx.fillStyle = spec.accentColor;
    ctx.font = `800 17px ${SANS_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(spec.locationLabel.toUpperCase(), innerX, y);
  }

  const rentReserve = spec.monthlyRentAmountLabel ? 310 : 0;
  drawRentBlock(ctx, spec, innerX + innerW, y - 4, {
    size: isSquare ? 38 : 44,
    maxWidth: 320,
    align: 'right',
    labelText: 'MONTHLY RENT',
  });

  ctx.fillStyle = '#151021';
  ctx.font = `800 ${isSquare ? 34 : 40}px ${SANS_STACK}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(
    ctx,
    spec.headline || 'Verified Flat',
    innerW - rentReserve - 20,
    2
  );
  let ly = spec.fields.showLocation && spec.locationLabel ? y + 30 : y;
  for (const line of titleLines) {
    ctx.fillText(line, innerX, ly);
    ly += isSquare ? 42 : 48;
  }

  const specsY = Math.max(ly + (isSquare ? 22 : 28), photoY + photoH + (isSquare ? 126 : 158));
  const specItems = buildSpecItems(spec, { excludeLocation: true });
  drawSpecsRow(ctx, specItems, innerX, specsY, innerW, {
    labelColor: '#7B718E',
    valueColor: '#151021',
    dividerColor: '#EAE5F3',
    columns: Math.max(1, specItems.length),
    valueSize: specItems.length >= 4 ? (isSquare ? 20 : 22) : (isSquare ? 22 : 26),
  });

  drawFooterStrip(ctx, spec, innerX, height - 108, innerW, {
    textColor: '#151021',
    mutedColor: '#7B718E',
    dividerColor: '#ECE7F4',
    accentColor: spec.accentColor,
  });
}

/* ---------------- TEMPLATE 4: MODERN REAL ESTATE ---------------- */
function renderModernRealEstateTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;

  ctx.fillStyle = '#F7F8FC';
  ctx.fillRect(0, 0, width, height);

  // Full-bleed architectural hero photo
  const photoH = isSquare ? 610 : 830;
  ctx.save();
  if (photoImg) drawImageCover(ctx, photoImg, 0, 0, width, photoH);
  else drawPlaceholderPhoto(ctx, 0, 0, width, photoH, spec);
  const scrim = ctx.createLinearGradient(0, 0, 0, 150);
  scrim.addColorStop(0, 'rgba(15,23,42,0.52)');
  scrim.addColorStop(1, 'rgba(15,23,42,0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, 150);
  ctx.restore();

  drawLogoMark(ctx, logoImg, 48, 38, 186, 54, 'rgba(255,255,255,0.97)', null, 12);

  if (spec.fields.showListingId && spec.propertyCode) {
    ctx.font = `800 18px ${SANS_STACK}`;
    const label = spec.propertyCode;
    const lw = ctx.measureText(label).width + 32;
    drawRoundedRect(ctx, width - lw - 48, 44, lw, 42, 10);
    ctx.fillStyle = spec.accentColor;
    ctx.fill();
    ctx.fillStyle = spec.accentTextColor;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, width - lw - 32, 66);
  }

  // Overlapping white magazine spec ribbon
  const ribbonX = 44;
  const ribbonW = width - 88;
  const ribbonH = isSquare ? 118 : 134;
  const ribbonY = photoH - ribbonH / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, ribbonX, ribbonY, ribbonW, ribbonH, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Rent on left of ribbon
  const rentW = 310;
  drawRentBlock(ctx, spec, ribbonX + 26, ribbonY + (isSquare ? 18 : 22), {
    size: isSquare ? 36 : 42,
    maxWidth: rentW,
    labelText: 'MONTHLY RENT',
  });

  // Specs on right of ribbon
  const ribbonSpecs = buildSpecItems(spec, { excludeLocation: true }).slice(0, 2);
  if (ribbonSpecs.length > 0) {
    drawSpecsRow(
      ctx,
      ribbonSpecs,
      ribbonX + rentW + 58,
      ribbonY + (isSquare ? 34 : 42),
      ribbonW - rentW - 84,
      {
        labelColor: '#64748B',
        valueColor: '#0F172A',
        dividerColor: '#E2E8F0',
        columns: ribbonSpecs.length,
        valueSize: isSquare ? 22 : 24,
      }
    );
  }

  // Editorial bottom section
  const innerX = 56;
  const innerW = width - 112;
  let y = ribbonY + ribbonH + (isSquare ? 34 : 48);

  if (spec.fields.showLocation && spec.locationLabel) {
    ctx.fillStyle = spec.accentColor;
    ctx.font = `800 19px ${SANS_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(spec.locationLabel.toUpperCase(), innerX, y);
    y += 32;
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = `900 ${isSquare ? 36 : 44}px ${SANS_STACK}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(ctx, spec.headline || 'Modern Residence', innerW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, innerX, y);
    y += isSquare ? 44 : 54;
  }

  // Remaining specs cleanly anchored below headline (zero empty void, zero duplication)
  const extraSpecs = buildSpecItems(spec, { excludeLocation: true }).slice(2);
  if (extraSpecs.length > 0) {
    drawSpecsRow(ctx, extraSpecs, innerX, y + (isSquare ? 14 : 22), innerW, {
      labelColor: '#64748B',
      valueColor: '#0F172A',
      dividerColor: '#CBD5E1',
      columns: extraSpecs.length,
      valueSize: isSquare ? 21 : 24,
    });
  }

  // Sleek dark slate bottom contact bar
  const barH = isSquare ? 88 : 98;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(0, height - barH, width, 5);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (spec.fields.showContact) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 14px ${SANS_STACK}`;
    ctx.fillText('CALL / WHATSAPP', innerX, height - barH / 2 - 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 25px ${SANS_STACK}`;
    ctx.fillText(spec.ctaText, innerX, height - barH / 2 + 13);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 25px ${SANS_STACK}`;
  ctx.fillText(spec.brandDomain, innerX + innerW, height - barH / 2 + 2);
  ctx.textAlign = 'left';
}

/* ---------------- TEMPLATE 5: BOLD RENT HIGHLIGHT ---------------- */
function renderBoldRentHighlightTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;

  // Full-bleed edge-to-edge photo
  ctx.save();
  if (photoImg) drawImageCover(ctx, photoImg, 0, 0, width, height);
  else drawPlaceholderPhoto(ctx, 0, 0, width, height, spec);
  ctx.restore();

  // Balanced editorial top & bottom vignettes keeping the photo bright in the center
  const topVignette = ctx.createLinearGradient(0, 0, 0, 210);
  topVignette.addColorStop(0, 'rgba(12, 6, 24, 0.62)');
  topVignette.addColorStop(1, 'rgba(12, 6, 24, 0)');
  ctx.fillStyle = topVignette;
  ctx.fillRect(0, 0, width, 210);

  const botVignette = ctx.createLinearGradient(0, height * 0.42, 0, height);
  botVignette.addColorStop(0, 'rgba(12, 6, 24, 0)');
  botVignette.addColorStop(0.55, 'rgba(12, 6, 24, 0.78)');
  botVignette.addColorStop(1, 'rgba(10, 5, 20, 0.96)');
  ctx.fillStyle = botVignette;
  ctx.fillRect(0, height * 0.42, width, height * 0.58);

  const innerX = 56;
  const innerW = width - 112;

  // Top bar: Logo left, Listing ID right
  drawLogoMark(ctx, logoImg, innerX, 46, 188, 56, 'rgba(255,255,255,0.96)', null, 12);
  if (spec.fields.showListingId && spec.propertyCode) {
    ctx.font = `800 18px ${SANS_STACK}`;
    const txt = `ID: ${spec.propertyCode}`;
    const tw = ctx.measureText(txt).width + 32;
    drawRoundedRect(ctx, width - tw - innerX, 52, tw, 44, 10);
    ctx.fillStyle = 'rgba(14,7,27,0.78)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, width - tw - innerX + 16, 75);
  }

  // Lower architectural hero content
  const bottomBarH = 92;
  const specRowY = height - bottomBarH - (isSquare ? 78 : 88);
  const specItems = buildSpecItems(spec);
  const rentY = specRowY - (isSquare ? 228 : 265);

  drawRentBlock(ctx, spec, innerX, rentY, {
    size: isSquare ? 58 : 70,
    maxWidth: innerW,
    darkSurface: true,
    labelText: spec.fields.showPropertyType && spec.propertyType
      ? `${spec.propertyType.toUpperCase()} · MONTHLY RENT`
      : 'MONTHLY RENT',
  });

  const titleY = rentY + (isSquare ? 116 : 138);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${isSquare ? 36 : 44}px ${SANS_STACK}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(ctx, spec.headline || 'Verified Property', innerW, 2);
  let ly = titleY;
  for (const line of titleLines) {
    ctx.fillText(line, innerX, ly);
    ly += isSquare ? 44 : 52;
  }

  drawSpecsRow(ctx, specItems, innerX, specRowY, innerW, {
    labelColor: 'rgba(255,255,255,0.68)',
    valueColor: '#FFFFFF',
    dividerColor: 'rgba(255,255,255,0.24)',
    columns: Math.max(1, specItems.length),
    valueSize: isSquare ? 20 : 23,
  });

  drawFooterStrip(ctx, spec, innerX, height - bottomBarH - 8, innerW, {
    textColor: '#FFFFFF',
    mutedColor: 'rgba(255,255,255,0.78)',
    dividerColor: 'rgba(255,255,255,0.24)',
    accentColor: '#FFFFFF',
  });
}

/* ---------------- TEMPLATE 6: ROOMMATE & FLATMATE SPECIAL ---------------- */
function renderRoommateSpecialTemplate(
  ctx: CanvasRenderingContext2D,
  spec: PosterSpec,
  logoImg: HTMLImageElement | null,
  photoImg: HTMLImageElement | null
) {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;
  const accent = spec.accentColor;

  // Soft warm plum-tinted editorial canvas
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#FDF8FF');
  bg.addColorStop(1, '#F1E8FA');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative side ribbon
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, height);

  const innerX = 56;
  const innerW = width - 104;

  // Top header row: Logo left, Flatmate label right
  drawLogoMark(ctx, logoImg, innerX, 42, 182, 52, '#FFFFFF', '#E6DBF2', 12);
  ctx.font = `800 17px ${SANS_STACK}`;
  const label = (spec.badgeText || 'ROOMMATE / FLATMATE').toUpperCase();
  const lw = Math.min(360, ctx.measureText(label).width + 36);
  drawRoundedRect(ctx, innerX + innerW - lw, 48, lw, 40, 10);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = spec.accentTextColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, innerX + innerW - lw / 2, 69);
  ctx.textAlign = 'left';

  // Framed large shared-room photo
  const photoY = 112;
  const photoH = isSquare ? 545 : 775;
  ctx.save();
  drawRoundedRect(ctx, innerX, photoY, innerW, photoH, 24);
  ctx.clip();
  if (photoImg) drawImageCover(ctx, photoImg, innerX, photoY, innerW, photoH);
  else drawPlaceholderPhoto(ctx, innerX, photoY, innerW, photoH, spec);
  ctx.restore();

  if (spec.fields.showListingId && spec.propertyCode) {
    ctx.font = `800 17px ${SANS_STACK}`;
    const codeTxt = `ID: ${spec.propertyCode}`;
    const cw = ctx.measureText(codeTxt).width + 30;
    drawRoundedRect(ctx, innerX + 20, photoY + photoH - 58, cw, 38, 10);
    ctx.fillStyle = 'rgba(20, 10, 32, 0.84)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeTxt, innerX + 35, photoY + photoH - 38);
  }

  // Details card beneath photo
  const cardY = photoY + photoH + 22;
  const cardH = height - cardY - 40;
  drawRoundedRect(ctx, innerX, cardY, innerW, cardH, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E4D8F2';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cx = innerX + 32;
  const cw = innerW - 64;
  let y = cardY + (isSquare ? 26 : 34);

  if (spec.fields.showLocation && spec.locationLabel) {
    ctx.fillStyle = accent;
    ctx.font = `800 17px ${SANS_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(spec.locationLabel.toUpperCase(), cx, y);
  }

  const rentReserve = spec.monthlyRentAmountLabel ? 300 : 0;
  drawRentBlock(ctx, spec, cx + cw, y - 4, {
    size: isSquare ? 34 : 40,
    maxWidth: 310,
    align: 'right',
    labelText: 'RENT / MONTH',
  });

  ctx.fillStyle = '#1E112D';
  ctx.font = `900 ${isSquare ? 32 : 38}px ${SANS_STACK}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(
    ctx,
    spec.headline || 'Shared Flat Available',
    cw - rentReserve - 16,
    2
  );
  let ly = spec.fields.showLocation && spec.locationLabel ? y + 28 : y;
  for (const line of titleLines) {
    ctx.fillText(line, cx, ly);
    ly += isSquare ? 40 : 46;
  }

  const specsY = Math.max(ly + (isSquare ? 18 : 26), cardY + (isSquare ? 128 : 154));
  const specItems = buildSpecItems(spec, { excludeLocation: true });
  drawSpecsRow(ctx, specItems, cx, specsY, cw, {
    labelColor: '#7C6991',
    valueColor: '#1E112D',
    dividerColor: '#E9DFF4',
    columns: Math.max(1, specItems.length),
    valueSize: specItems.length >= 4 ? (isSquare ? 20 : 21) : (isSquare ? 21 : 24),
  });

  drawFooterStrip(ctx, spec, cx, cardY + cardH - 82, cw, {
    textColor: '#1E112D',
    mutedColor: '#7C6991',
    dividerColor: '#ECE3F5',
    accentColor: accent,
  });
}

function loadHtmlImage(src: string, withCors = true): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) img.crossOrigin = 'anonymous';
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
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

const imageMemoryCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadSafeCanvasImage(
  rawUrl: string,
  authToken?: string | null
): Promise<HTMLImageElement | null> {
  if (!rawUrl) return Promise.resolve(null);
  const cacheKey = rawUrl.trim();
  const cached = imageMemoryCache.get(cacheKey);
  if (cached) return cached;

  const promise = (async (): Promise<HTMLImageElement | null> => {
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

    try {
      return await loadHtmlImage(resolved, true);
    } catch {
      // Fallback to admin-authenticated SSRF-safe proxy so Canvas is never tainted.
    }

    if (!authToken || !/^https:\/\//i.test(resolved)) {
      return null;
    }

    let objectUrl = '';
    try {
      const res = await fetch(`/api/instagram/source-image?url=${encodeURIComponent(resolved)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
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
  })();

  // Only keep successful loads in memory cache long-term
  imageMemoryCache.set(cacheKey, promise);
  promise.then((img) => {
    if (!img) imageMemoryCache.delete(cacheKey);
  });
  return promise;
}

/**
 * Draws the exact selected poster template onto any HTML5 <canvas>.
 * Shared identically by Live CRM Preview, Download HD JPEG, and Publish Now
 * to guarantee 100% visual parity.
 */
export async function drawInstagramPosterToCanvas(
  canvas: HTMLCanvasElement,
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<void> {
  const { width, height } = spec.dimensions;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for poster generation.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system font stack
    }
  }

  const [logoImg, photoImg] = await Promise.all([
    loadSafeCanvasImage(spec.logoPath, options.authToken),
    spec.photoUrl ? loadSafeCanvasImage(spec.photoUrl, options.authToken) : Promise.resolve(null),
  ]);

  ctx.clearRect(0, 0, width, height);

  switch (spec.templateId) {
    case 'luxury_black_gold':
      renderLuxuryBlackGoldTemplate(ctx, spec, logoImg, photoImg);
      break;
    case 'minimal_clean_white':
      renderMinimalCleanWhiteTemplate(ctx, spec, logoImg, photoImg);
      break;
    case 'modern_real_estate':
      renderModernRealEstateTemplate(ctx, spec, logoImg, photoImg);
      break;
    case 'bold_rent_highlight':
      renderBoldRentHighlightTemplate(ctx, spec, logoImg, photoImg);
      break;
    case 'roommate_special':
      renderRoommateSpecialTemplate(ctx, spec, logoImg, photoImg);
      break;
    case 'royal_purple':
    default:
      renderRoyalPurpleTemplate(ctx, spec, logoImg, photoImg);
      break;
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
      quality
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
 * Renders an HD 1080×1350 (4:5) or 1080×1080 (1:1) JPEG poster entirely in-browser
 * using HTML5 Canvas — zero paid APIs or external rendering services.
 */
export async function renderInstagramPosterJpeg(
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<RenderedInstagramPoster> {
  if (typeof document === 'undefined') {
    throw new Error('Poster rendering requires a browser canvas context.');
  }

  const canvas = document.createElement('canvas');
  await drawInstagramPosterToCanvas(canvas, spec, options);

  let chosenBlob: Blob | null = null;
  let chosenQuality = HD_QUALITY_LADDER[0];
  for (const quality of HD_QUALITY_LADDER) {
    const blob = await canvasToJpegBlob(canvas, quality);
    chosenBlob = blob;
    chosenQuality = quality;
    if (blob.size <= MAX_POSTER_BYTES) break;
  }

  if (!chosenBlob) {
    throw new Error('Could not generate JPEG poster.');
  }

  const base64 = await blobToBase64(chosenBlob);
  return {
    blob: chosenBlob,
    base64,
    width: spec.dimensions.width,
    height: spec.dimensions.height,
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

/**
 * Renders an ORIGINAL property photograph at consistent carousel aspect ratio
 * (1080×1350 or 1080×1080) with zero AI modifications, zero filters, and zero text overlays.
 */
export async function drawOriginalPhotoSlideToCanvas(
  canvas: HTMLCanvasElement,
  photoUrl: string,
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<boolean> {
  const { width, height } = spec.dimensions;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for carousel photo slide.');
  }

  ctx.clearRect(0, 0, width, height);
  const photoImg = photoUrl ? await loadSafeCanvasImage(photoUrl, options.authToken) : null;
  if (!photoImg) {
    drawPlaceholderPhoto(ctx, 0, 0, width, height, spec);
    return false;
  }

  // Neutral dark matte background for instant paint, then crisp edge-to-edge cover crop
  ctx.fillStyle = '#0F0B18';
  ctx.fillRect(0, 0, width, height);
  drawImageCover(ctx, photoImg, 0, 0, width, height);
  return true;
}

/**
 * Renders the optional final branded WithBroker Contact & Enquiry slide matching
 * the exact selected poster template palette and custom brand color.
 */
export async function drawContactSlideToCanvas(
  canvas: HTMLCanvasElement,
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<void> {
  const { width, height } = spec.dimensions;
  const isSquare = width === height;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for contact slide.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Fallback system font stack
    }
  }

  const logoImg = await loadSafeCanvasImage(spec.logoPath, options.authToken);
  ctx.clearRect(0, 0, width, height);

  const isLuxury = spec.templateId === 'luxury_black_gold';
  const isLight = spec.templateId === 'minimal_clean_white';
  const isModern = spec.templateId === 'modern_real_estate';
  const isRoommate = spec.templateId === 'roommate_special';
  const accent = isLuxury && spec.accentColor === '#6B1CD4' ? '#D4AF37' : spec.accentColor;

  if (isLuxury) {
    ctx.fillStyle = '#0C0A09';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = hexToRgba(accent, 0.58);
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, width - 64, height - 64);
  } else if (isLight) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, width, 12);
    ctx.strokeStyle = '#E8E2F2';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(40, 44, width - 80, height - 84);
  } else if (isModern) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, width, 10);
    const glow = ctx.createRadialGradient(width * 0.82, height * 0.16, 10, width * 0.82, height * 0.16, 480);
    glow.addColorStop(0, hexToRgba(accent, 0.35));
    glow.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  } else if (isRoommate) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#FDF8FF');
    bg.addColorStop(1, '#EFE5FA');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 16, height);
  } else {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, accent);
    bg.addColorStop(0.55, '#2E0D64');
    bg.addColorStop(1, '#140826');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * 0.2, height * 0.12, 20, width * 0.2, height * 0.12, 460);
    glow.addColorStop(0, 'rgba(255,255,255,0.20)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  const darkSurface = !isLight && !isRoommate;
  const textPrimary = darkSurface ? '#FFFFFF' : '#18122B';
  const textMuted = darkSurface ? (isLuxury ? '#CEC2A8' : 'rgba(255,255,255,0.78)') : '#645E78';
  const cardBg = darkSurface ? (isLuxury ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.09)') : '#F7F4FC';
  const cardBorder = darkSurface
    ? isLuxury
      ? hexToRgba(accent, 0.42)
      : 'rgba(255,255,255,0.18)'
    : '#E4DAF3';

  const padX = 86;
  const innerW = width - padX * 2;
  const centerX = width / 2;

  // Brand logo centered at top
  const logoW = 240;
  const logoH = 68;
  drawLogoMark(
    ctx,
    logoImg,
    centerX - logoW / 2,
    isSquare ? 78 : 126,
    logoW,
    logoH,
    isLight ? 'transparent' : 'rgba(255,255,255,0.97)',
    isLuxury ? hexToRgba(accent, 0.55) : null,
    14
  );

  // Eyebrow
  let y = isSquare ? 205 : 272;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = isLuxury ? accent : darkSurface ? '#DDD6FE' : accent;
  ctx.font = `800 18px ${SANS_STACK}`;
  ctx.fillText(spec.isRoommate ? 'FIND YOUR NEXT FLAT' : 'BOOK A PROPERTY VISIT', centerX, y);

  // Primary CTA Headline
  y += 42;
  ctx.fillStyle = textPrimary;
  ctx.font = `900 ${isSquare ? 54 : 62}px ${isLuxury ? SERIF_STACK : SANS_STACK}`;
  const headlineLines = wrapCanvasText(
    ctx,
    spec.isRoommate ? 'Interested in this Room?' : 'Interested in this Home?',
    innerW,
    2
  );
  for (const line of headlineLines) {
    ctx.fillText(line, centerX, y);
    y += isSquare ? 66 : 76;
  }

  // Subcopy
  y += 12;
  ctx.fillStyle = textMuted;
  ctx.font = `500 26px ${SANS_STACK}`;
  const subCopy = wrapCanvasText(
    ctx,
    'Call or WhatsApp WithBroker directly to schedule a viewing or get more details.',
    innerW - 40,
    2
  );
  for (const line of subCopy) {
    ctx.fillText(line, centerX, y);
    y += 38;
  }

  // Contact Card
  const cardY = y + (isSquare ? 42 : 68);
  const cardH = isSquare ? 290 : 340;
  drawRoundedRect(ctx, padX, cardY, innerW, cardH, 28);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = cardBorder;
  ctx.stroke();

  let cy = cardY + (isSquare ? 44 : 58);
  ctx.fillStyle = textMuted;
  ctx.font = `700 17px ${SANS_STACK}`;
  ctx.fillText('CALL / WHATSAPP ENQUIRY', centerX, cy);

  cy += 38;
  ctx.fillStyle = textPrimary;
  ctx.font = `900 ${isSquare ? 48 : 54}px ${SANS_STACK}`;
  ctx.fillText(spec.enquiryPhone, centerX, cy);

  // Subtle horizontal rule
  cy += isSquare ? 82 : 98;
  ctx.beginPath();
  ctx.moveTo(padX + 64, cy);
  ctx.lineTo(width - padX - 64, cy);
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Listing ID + Rent summary row
  cy += isSquare ? 28 : 34;
  const metaParts: string[] = [];
  if (spec.propertyCode) metaParts.push(`ID: ${spec.propertyCode}`);
  if (spec.monthlyRentAmountLabel) metaParts.push(`${spec.monthlyRentAmountLabel}/mo`);
  if (spec.locationLabel) metaParts.push(spec.locationLabel);
  ctx.fillStyle = darkSurface ? (isLuxury ? accent : '#FFFFFF') : accent;
  ctx.font = `800 24px ${SANS_STACK}`;
  const metaLines = wrapCanvasText(ctx, metaParts.join('  ·  '), innerW - 80, 1);
  if (metaLines[0]) {
    ctx.fillText(metaLines[0], centerX, cy);
  }

  // Website CTA pill button
  const btnW = 360;
  const btnH = 74;
  const btnY = cardY + cardH + (isSquare ? 48 : 74);
  drawRoundedRect(ctx, centerX - btnW / 2, btnY, btnW, btnH, 18);
  ctx.fillStyle = isLight || isRoommate ? accent : isLuxury ? accent : '#FFFFFF';
  ctx.fill();
  ctx.fillStyle =
    isLight || isRoommate || isLuxury
      ? isLuxury
        ? '#14110B'
        : spec.accentTextColor
      : '#2E0D64';
  ctx.font = `800 28px ${SANS_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.brandDomain, centerX, btnY + btnH / 2 + 1);

  // Footer micro-line
  ctx.fillStyle = textMuted;
  ctx.font = `600 19px ${SANS_STACK}`;
  ctx.textBaseline = 'bottom';
  ctx.fillText('Save & share with someone searching in Pune', centerX, height - (isSquare ? 52 : 84));
}

/**
 * Shared canvas renderer for any slide in a carousel (cover poster, original photo, or contact slide).
 * Guarantees 100% parity between live swipeable preview, individual download, and Meta publishing.
 */
export async function drawCarouselSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: CarouselSlideItem,
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<void> {
  if (slide.kind === 'cover') {
    await drawInstagramPosterToCanvas(canvas, spec, options);
    return;
  }
  if (slide.kind === 'contact') {
    await drawContactSlideToCanvas(canvas, spec, options);
    return;
  }
  await drawOriginalPhotoSlideToCanvas(canvas, slide.photoUrl || '', spec, options);
}

/**
 * Renders any carousel slide to an optimized JPEG sized for fast uploads
 * and low Neon Free Tier storage usage (~150-650 KB per slide).
 */
export async function renderCarouselSlideJpeg(
  slide: CarouselSlideItem,
  slideIndex: number,
  spec: PosterSpec,
  options: { authToken?: string | null } = {}
): Promise<RenderedInstagramPoster> {
  if (typeof document === 'undefined') {
    throw new Error('Carousel slide rendering requires a browser canvas context.');
  }

  const canvas = document.createElement('canvas');
  await drawCarouselSlideToCanvas(canvas, slide, spec, options);

  let chosenBlob: Blob | null = null;
  let chosenQuality = CAROUSEL_QUALITY_LADDER[0];
  for (const quality of CAROUSEL_QUALITY_LADDER) {
    const blob = await canvasToJpegBlob(canvas, quality);
    chosenBlob = blob;
    chosenQuality = quality;
    if (blob.size <= MAX_CAROUSEL_SLIDE_BYTES) break;
  }

  if (!chosenBlob) {
    throw new Error(`Could not generate JPEG for slide ${slideIndex + 1}.`);
  }

  const base64 = await blobToBase64(chosenBlob);
  return {
    blob: chosenBlob,
    base64,
    width: spec.dimensions.width,
    height: spec.dimensions.height,
    sizeBytes: chosenBlob.size,
    quality: chosenQuality,
    filename: buildCarouselSlideFilename(
      spec.propertyCode || 'listing',
      spec.aspectRatio,
      slideIndex,
      slide.kind,
      spec.templateId
    ),
    objectUrl: URL.createObjectURL(chosenBlob),
  };
}

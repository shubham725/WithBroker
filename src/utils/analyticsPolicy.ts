/**
 * Pure, Node-safe privacy & consent helpers for WithBroker analytics and GTM dataLayer.
 * Enforces opt-in consent (`unset` is NOT granted), PII scrubbing, and bounded event deduplication.
 */

export type AnalyticsConsentState = 'accepted' | 'opted_out' | 'unset';

export const ANALYTICS_DEDUP_WINDOW_MS = 800;
export const ANALYTICS_DEDUP_MAX_KEYS = 50;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+?\d[\d\s\-()]{7,}\d)/g;
const SENSITIVE_KEY_RE = /(phone|mobile|whatsapp|email|name|address|message|note|desc|token|secret|password|uid|user)/i;

const dedupCache = new Map<string, number>();

export function shouldSendAnalyticsForConsent(
  consent: AnalyticsConsentState,
  bypassConsentCheck = false
): boolean {
  if (bypassConsentCheck) return true;
  return consent === 'accepted';
}

export function isAdminAnalyticsPath(pagePath: string): boolean {
  return String(pagePath || '').trim().toLowerCase().startsWith('/admin');
}

export function scrubPiiText(raw: string | undefined, maxLen: number): string {
  const cleaned = String(raw || '')
    .replace(EMAIL_RE, '[redacted]')
    .replace(PHONE_RE, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen);
}

export interface RawAnalyticsExtras {
  pagePath?: string;
  propertyCode?: string;
  locality?: string;
  propertyType?: string;
  searchQuery?: string;
  budgetBucket?: string;
  channel?: string;
}

export function sanitizeAnalyticsExtras(extras: RawAnalyticsExtras) {
  return {
    pagePath: String(extras.pagePath || '').trim().slice(0, 200),
    propertyCode: scrubPiiText(extras.propertyCode, 32),
    locality: scrubPiiText(extras.locality, 100),
    propertyType: scrubPiiText(extras.propertyType, 32),
    searchQuery: scrubPiiText(extras.searchQuery, 160),
    budgetBucket: scrubPiiText(extras.budgetBucket, 48),
    channel: scrubPiiText(extras.channel, 40),
  };
}

export function sanitizeDataLayerPayload(
  payload: Record<string, string | number | boolean | null | undefined>
): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(payload)) {
    if (val === undefined || val === null) continue;
    if (SENSITIVE_KEY_RE.test(key)) continue;
    if (typeof val === 'string') {
      safe[key] = scrubPiiText(val, 120);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      safe[key] = val;
    } else if (typeof val === 'boolean') {
      safe[key] = val;
    }
  }
  return safe;
}

export function isDuplicateAnalyticsEvent(
  fingerprint: string,
  nowMs = Date.now(),
  windowMs = ANALYTICS_DEDUP_WINDOW_MS
): boolean {
  const prev = dedupCache.get(fingerprint);
  if (typeof prev === 'number' && nowMs - prev < windowMs) {
    return true;
  }

  dedupCache.delete(fingerprint);
  dedupCache.set(fingerprint, nowMs);

  // Keep map strictly bounded (oldest entries evicted first)
  if (dedupCache.size > ANALYTICS_DEDUP_MAX_KEYS) {
    const oldestKey = dedupCache.keys().next().value;
    if (typeof oldestKey === 'string') {
      dedupCache.delete(oldestKey);
    }
  }
  return false;
}

export function resetAnalyticsDedupForTest(): void {
  dedupCache.clear();
}

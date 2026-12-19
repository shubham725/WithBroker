import {
  appendAttributionRefToWhatsAppUrl,
  parseAttributionFromUrl,
  type ParsedCampaignAttribution,
} from './instagramAnalytics';

const SESSION_KEY_ATTR = 'wb_ig_attr_v1';
const SESSION_KEY_ID = 'wb_ig_sess_v1';

function getOrCreateClientSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY_ID);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(SESSION_KEY_ID, id);
    return id;
  } catch {
    return `${Date.now().toString(36)}_anon`;
  }
}

export function getActiveInstagramAttribution(): ParsedCampaignAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromUrl = parseAttributionFromUrl(window.location.href);
    if (fromUrl) {
      window.sessionStorage.setItem(SESSION_KEY_ATTR, JSON.stringify(fromUrl));
      return fromUrl;
    }
    const raw = window.sessionStorage.getItem(SESSION_KEY_ATTR);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ParsedCampaignAttribution;
    if (parsed && parsed.utmSource === 'instagram' && parsed.utmCampaign) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function sendAttributionBeacon(payload: {
  eventType: 'website_visit' | 'whatsapp_click';
  attribution: ParsedCampaignAttribution;
  listingCode?: string | null;
}): void {
  try {
    const body = JSON.stringify({
      eventType: payload.eventType,
      sessionId: getOrCreateClientSessionId(),
      utmSource: payload.attribution.utmSource,
      utmMedium: payload.attribution.utmMedium,
      utmCampaign: payload.attribution.utmCampaign,
      utmContent: payload.attribution.utmContent,
      listingCode: payload.listingCode || payload.attribution.listingCode || null,
      igMediaId: payload.attribution.igMediaId,
      landingPath: payload.attribution.landingPath,
    });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/instagram/attribution', blob);
      return;
    }
    void fetch('/api/instagram/attribution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Non-blocking attribution tracking
  }
}

/**
 * Captures valid Instagram campaign UTM parameters (sessionStorage only; zero PII/IP/cookies)
 * and records a single deduplicated website_visit event.
 */
export function captureInstagramVisitIfAttributed(): ParsedCampaignAttribution | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = parseAttributionFromUrl(window.location.href);
  if (!fromUrl) return null;
  try {
    window.sessionStorage.setItem(SESSION_KEY_ATTR, JSON.stringify(fromUrl));
  } catch {
    // Ignore storage quota errors
  }
  sendAttributionBeacon({ eventType: 'website_visit', attribution: fromUrl });
  return fromUrl;
}

/**
 * Decorates a wa.me enquiry URL with a subtle campaign reference when the current session
 * originated from an attributable Instagram link, without counting the click as a confirmed enquiry.
 */
export function decorateWhatsAppUrlWithAttribution(waUrl: string, listingCode?: string | null): string {
  const attr = getActiveInstagramAttribution();
  if (!attr) return waUrl;
  return appendAttributionRefToWhatsAppUrl(waUrl, {
    utmCampaign: attr.utmCampaign,
    listingCode: listingCode || attr.listingCode,
  });
}

/**
 * Fires a non-blocking `whatsapp_click` event (distinct from confirmed CRM enquiries!)
 * ONLY when an attributable Instagram campaign session is active.
 */
export function trackInstagramWhatsAppClick(listingCode?: string | null): void {
  const attr = getActiveInstagramAttribution();
  if (!attr) return;
  sendAttributionBeacon({
    eventType: 'whatsapp_click',
    attribution: attr,
    listingCode: listingCode || attr.listingCode || null,
  });
}

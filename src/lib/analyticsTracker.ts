import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { CrmAnalyticsEventName } from '../types/crm';
import {
  type AnalyticsConsentState,
  type RawAnalyticsExtras,
  isAdminAnalyticsPath,
  isDuplicateAnalyticsEvent,
  resetAnalyticsDedupForTest,
  sanitizeAnalyticsExtras,
  sanitizeDataLayerPayload,
  shouldSendAnalyticsForConsent,
} from '../utils/analyticsPolicy';
import { db } from './firebase';

const CONSENT_KEY = 'wb_analytics_consent';
const SESSION_KEY = 'wb_anon_sid';
const UTM_KEY = 'wb_session_utm';

export type { AnalyticsConsentState };

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export interface StoredUtmParams {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  utmTerm: string;
}

const EMPTY_UTM: StoredUtmParams = {
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
  utmContent: '',
  utmTerm: '',
};

function updateGtagConsent(state: 'accepted' | 'opted_out'): void {
  if (typeof window === 'undefined') return;
  const analyticsStorage = state === 'accepted' ? 'granted' : 'denied';
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('consent', 'update', {
        analytics_storage: analyticsStorage,
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    } else if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push([
        'consent',
        'update',
        {
          analytics_storage: analyticsStorage,
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
        },
      ]);
    }
  } catch {
    // Non-blocking
  }
}

export function getAnalyticsConsent(): AnalyticsConsentState {
  if (typeof window === 'undefined') return 'unset';
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (raw === 'accepted' || raw === 'opted_out') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'unset';
}

export function syncConsentModeOnLoad(): void {
  const consent = getAnalyticsConsent();
  if (consent === 'accepted') {
    updateGtagConsent('accepted');
  } else {
    updateGtagConsent('opted_out');
  }
}

export function setAnalyticsConsent(state: 'accepted' | 'opted_out'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_KEY, state);
    if (state === 'opted_out') {
      window.sessionStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(UTM_KEY);
      resetAnalyticsDedupForTest();
    }
  } catch {
    // Ignore storage errors
  }
  updateGtagConsent(state);
  if (state === 'accepted') {
    void trackAnalyticsEvent('consent_updated', { channel: 'accepted' }, true);
  }
}

/**
 * Pushes a semantic conversion event to `window.dataLayer` strictly when consent === 'accepted'.
 * Never includes PII, phone numbers, emails, names, or sensitive free-text fields.
 */
export function pushDataLayerEvent(
  eventName: string,
  payload: Record<string, string | number | boolean | null | undefined> = {}
): void {
  if (typeof window === 'undefined') return;
  if (isAdminAnalyticsPath(window.location.pathname || '/')) return;
  if (!shouldSendAnalyticsForConsent(getAnalyticsConsent(), false)) return;

  try {
    if (!Array.isArray(window.dataLayer)) {
      window.dataLayer = [];
    }
    const safePayload = sanitizeDataLayerPayload(payload);
    window.dataLayer.push({
      event: String(eventName || '').trim().slice(0, 64),
      ...safePayload,
    });
  } catch {
    // Non-blocking
  }
}

function getOrCreateSessionId(): { sessionId: string; isNew: boolean } {
  if (typeof window === 'undefined') return { sessionId: 'ssr_session', isNew: false };
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 6) {
      return { sessionId: existing, isNew: false };
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : Math.random().toString(36).slice(2, 16);
    const sid = `s_${Date.now().toString(36)}_${rand}`.slice(0, 60);
    window.sessionStorage.setItem(SESSION_KEY, sid);
    return { sessionId: sid, isNew: true };
  } catch {
    return { sessionId: `s_${Date.now().toString(36)}`, isNew: false };
  }
}

export function captureAndGetUtmParams(): StoredUtmParams {
  if (typeof window === 'undefined') return EMPTY_UTM;
  if (!shouldSendAnalyticsForConsent(getAnalyticsConsent(), false)) return EMPTY_UTM;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl: StoredUtmParams = {
      utmSource: (params.get('utm_source') || '').trim().slice(0, 80),
      utmMedium: (params.get('utm_medium') || '').trim().slice(0, 80),
      utmCampaign: (params.get('utm_campaign') || '').trim().slice(0, 100),
      utmContent: (params.get('utm_content') || '').trim().slice(0, 100),
      utmTerm: (params.get('utm_term') || '').trim().slice(0, 100),
    };
    const hasUrlUtm = Object.values(fromUrl).some(Boolean);
    if (hasUrlUtm) {
      window.sessionStorage.setItem(UTM_KEY, JSON.stringify(fromUrl));
      return fromUrl;
    }
    const cached = window.sessionStorage.getItem(UTM_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as Partial<StoredUtmParams>;
      return { ...EMPTY_UTM, ...parsed };
    }
  } catch {
    // Ignore storage/URL parsing errors
  }
  return EMPTY_UTM;
}

function detectDeviceCategory(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth || 1024;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function detectBrowserCategory(): string {
  if (typeof navigator === 'undefined') return 'Other';
  const ua = navigator.userAgent || '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua)) return 'Opera';
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  return 'Other';
}

function extractReferrerDomain(): string {
  if (typeof document === 'undefined' || !document.referrer) return '';
  try {
    const url = new URL(document.referrer);
    if (typeof window !== 'undefined' && url.hostname === window.location.hostname) {
      return '';
    }
    return url.hostname.slice(0, 120);
  } catch {
    return '';
  }
}

export type AnalyticsEventExtras = RawAnalyticsExtras;

/**
 * Privacy-conscious first-party analytics writer.
 * - Never collects PII (no names, phones, emails, GPS, or browser fingerprints)
 * - Strictly opt-in: `unset` and `opted_out` do NOT send events
 * - Deduplicates rapid identical events within 800ms using a bounded Map
 * - Keeps Firestore eventName strictly inside CRM_ANALYTICS_EVENT_NAMES (rules validated)
 */
export async function trackAnalyticsEvent(
  eventName: CrmAnalyticsEventName,
  extras: AnalyticsEventExtras = {},
  bypassConsentCheck = false
): Promise<void> {
  if (typeof window === 'undefined') return;
  const sanitized = sanitizeAnalyticsExtras(extras);
  const currentPath = (sanitized.pagePath || window.location.pathname || '/').slice(0, 200);
  if (isAdminAnalyticsPath(currentPath)) return;

  const consent = getAnalyticsConsent();
  if (!shouldSendAnalyticsForConsent(consent, bypassConsentCheck)) {
    return;
  }

  const fingerprint = `${eventName}|${currentPath}|${sanitized.propertyCode}|${sanitized.locality}|${sanitized.channel}|${sanitized.searchQuery}`;
  const now = Date.now();
  if (isDuplicateAnalyticsEvent(fingerprint, now)) {
    return;
  }

  const { sessionId, isNew } = getOrCreateSessionId();
  const utm = captureAndGetUtmParams();
  const basePayload = {
    sessionId,
    pagePath: currentPath || '/',
    referrerDomain: extractReferrerDomain(),
    deviceCategory: detectDeviceCategory(),
    browserCategory: detectBrowserCategory(),
    utmSource: utm.utmSource,
    utmMedium: utm.utmMedium,
    utmCampaign: utm.utmCampaign,
    utmContent: utm.utmContent,
    utmTerm: utm.utmTerm,
    propertyCode: sanitized.propertyCode,
    locality: sanitized.locality,
    propertyType: sanitized.propertyType,
    searchQuery: sanitized.searchQuery,
    budgetBucket: sanitized.budgetBucket,
    channel: sanitized.channel,
    createdAt: serverTimestamp(),
  };

  try {
    if (isNew && eventName !== 'session_start') {
      const startId = `ev-${now}-s${Math.random().toString(36).slice(2, 8)}`;
      void setDoc(doc(db, 'crm_analytics_events', startId), {
        ...basePayload,
        eventName: 'session_start',
      }).catch(() => {});
    }

    const eventId = `ev-${now}-${Math.random().toString(36).slice(2, 10)}`;
    await setDoc(doc(db, 'crm_analytics_events', eventId), {
      ...basePayload,
      eventName,
    });
  } catch {
    // Non-blocking: never break public UX if offline or blocked by ad-blocker
  }
}

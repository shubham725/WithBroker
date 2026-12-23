import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HOMEPAGE_SEO_DESCRIPTION,
  HOMEPAGE_SEO_TITLE,
  INSTAGRAM_URL,
  SAMPLE_PROPERTIES,
  SITE_NAME,
  WHATSAPP_COMMUNITY_URL,
  WITHBROKER_LOGO_URL,
} from '../data/properties.ts';
import { BASELINE_ROOMMATE_LISTINGS } from '../data/roommates.ts';
import {
  ABOUT_PAGE_META,
  CONTACT_PAGE_META,
  CORE_PUNE_TARGET_AREA_SLUGS,
  DATA_DELETION_PAGE_META,
  FAQ_PAGE_META,
  OFFICIAL_FAQ_ITEMS,
  PRIVACY_POLICY_PAGE_META,
  PUNE_SEO_AREAS,
  SEO_CATEGORY_PAGES,
  SEO_GUIDES,
  TERMS_PAGE_META,
  buildLocationSeoCopy,
  extractPropertyCodeFromSlug,
  extractRoommateCodeFromSlug,
  propertyMatchesSeoArea,
  resolveSeoLandingRoute,
  roommateMatchesSeoArea,
} from '../data/seoCatalog.ts';
import type { FurnishingStatus, PropertyListing, PropertyType } from '../types/property.ts';
import type {
  PreferredGender,
  PublicRoommateListing,
  RoommateFurnishing,
  RoommateRoomType,
} from '../types/roommate.ts';
import {
  buildSmartPropertyMeta,
  buildSmartRoommateMeta,
  extractCleanPrimaryLocality,
  sanitizeSeoLocationText,
  truncateAtWordBoundary,
} from '../utils/seoText.ts';

export const FIRESTORE_TOTAL_BUDGET_MS = 5500;
export const FIRESTORE_PER_ATTEMPT_TIMEOUT_MS = 2500;
const FIRESTORE_MIN_RETRY_REMAINING_MS = 900;

export function createRequestDeadline(budgetMs = FIRESTORE_TOTAL_BUDGET_MS): number {
  return Date.now() + budgetMs;
}

function getRemainingBudgetMs(deadlineMs: number): number {
  return deadlineMs - Date.now();
}

function computeAttemptTimeoutMs(deadlineMs: number, maxPerAttemptMs: number): number {
  const remaining = getRemainingBudgetMs(deadlineMs);
  if (remaining <= 0) return 0;
  return Math.max(1, Math.min(maxPerAttemptMs, remaining));
}

export function logSsrEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, string | number | boolean | null | undefined> = {}
): void {
  const safeFields: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    safeFields[k] = typeof v === 'string' ? v.slice(0, 220) : v;
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    scope: 'withbroker-ssr',
    level,
    event,
    ...safeFields,
  });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

const DEFAULT_FIREBASE_PROJECT_ID = 'arcane-fort-qvc14';
const DEFAULT_FIREBASE_DATABASE_ID = 'ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c';
const __MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

interface RuntimeFirebaseConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

let cachedFirebaseConfig: RuntimeFirebaseConfig | null = null;
let cachedBuiltSpaHtml: string | null = null;

function resolveWorkspaceCandidatePaths(relativeFile: string): string[] {
  return [
    path.resolve(process.cwd(), relativeFile),
    path.resolve(process.cwd(), '..', relativeFile),
    path.resolve(process.cwd(), '..', '..', relativeFile),
    path.resolve(__MODULE_DIR, '..', '..', relativeFile),
    path.resolve(__MODULE_DIR, '..', '..', '..', relativeFile),
    path.resolve(__MODULE_DIR, '..', relativeFile),
  ];
}

function loadFirebaseConfig(): RuntimeFirebaseConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const candidates = resolveWorkspaceCandidatePaths('firebase-applet-config.json');
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<RuntimeFirebaseConfig>;
        cachedFirebaseConfig = {
          projectId: parsed.projectId || DEFAULT_FIREBASE_PROJECT_ID,
          firestoreDatabaseId: parsed.firestoreDatabaseId || DEFAULT_FIREBASE_DATABASE_ID,
          apiKey: parsed.apiKey || '',
        };
        return cachedFirebaseConfig;
      }
    } catch {
      // Try next candidate
    }
  }
  cachedFirebaseConfig = {
    projectId: DEFAULT_FIREBASE_PROJECT_ID,
    firestoreDatabaseId: DEFAULT_FIREBASE_DATABASE_ID,
    apiKey: '',
  };
  return cachedFirebaseConfig;
}

const PHOTO_PREFIX = 'fbphoto://';
const VALID_ID_RE = /^[A-Za-z0-9_-]{3,48}$/;
const VALID_PHOTO_ID_RE = /^[A-Za-z0-9_-]{4,128}$/;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DEFAULT_CANONICAL_ORIGIN = 'https://www.withbrokers.in';

/**
 * Builds the canonical Schema.org Organization + WebSite entity graph for WithBroker Pune
 * (`https://www.withbrokers.in/`), connecting official Instagram (`@with_broker`) and WhatsApp
 * channels via `sameAs` so Google Search and AI Overviews disambiguate the brand cleanly.
 */
export function buildCoreEntityGraph(): Array<Record<string, unknown>> {
  const logoUrl = `${DEFAULT_CANONICAL_ORIGIN}${WITHBROKER_LOGO_URL}`;
  return [
    {
      '@type': 'Organization',
      '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization`,
      name: 'WithBroker',
      alternateName: [SITE_NAME, 'withbrokers.in'],
      slogan: 'RENT • SEARCH • CONNECT',
      description:
        'WithBroker Pune (www.withbrokers.in) is a Pune, Maharashtra property rental and roommate discovery platform helping tenants, students, working professionals, and flat owners connect for 1RK, 1BHK, 2BHK, and 3BHK rental properties and shared flats.',
      url: `${DEFAULT_CANONICAL_ORIGIN}/`,
      logo: {
        '@type': 'ImageObject',
        '@id': `${DEFAULT_CANONICAL_ORIGIN}/#logo`,
        url: logoUrl,
        contentUrl: logoUrl,
        caption: 'WithBroker Pune Official Logo',
      },
      image: logoUrl,
      telephone: '+91-9834626078',
      contactPoint: [
        {
          '@type': 'ContactPoint',
          telephone: '+91-9834626078',
          contactType: 'customer support',
          areaServed: 'IN',
          availableLanguage: ['English', 'Hindi', 'Marathi'],
        },
      ],
      areaServed: {
        '@type': 'City',
        name: 'Pune',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Pune',
          addressRegion: 'Maharashtra',
          addressCountry: 'IN',
        },
      },
      sameAs: [INSTAGRAM_URL, WHATSAPP_COMMUNITY_URL],
    },
    {
      '@type': 'WebSite',
      '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website`,
      name: SITE_NAME,
      alternateName: ['WithBroker', 'withbrokers.in'],
      url: `${DEFAULT_CANONICAL_ORIGIN}/`,
      inLanguage: 'en-IN',
      publisher: {
        '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization`,
      },
      description: HOMEPAGE_SEO_DESCRIPTION,
    },
  ];
}

export interface OgPropertyData {
  propertyCode: string;
  title: string;
  propertyType: string;
  locality: string;
  subLocality: string;
  monthlyRent: number;
  securityDeposit?: number | null;
  brokerageStatus?: string;
  brokerageAmount?: number;
  furnishing: string;
  availabilityLabel: string;
  workflowStatus: string;
  shortDescription: string;
  fullDescription: string;
  facilities?: string[];
  availableFrom?: string;
  suitableFor?: string;
  parking?: string;
  firstImage: string;
  updatedAtVersion: string;
}

export interface OgRoommateData {
  listingCode: string;
  roomType: string;
  flatOccupancy: string;
  location: string;
  publicBuildingName: string;
  rent: number;
  deposit: number;
  furnishing: string;
  preferredGender: string;
  peopleRequired: number;
  urgent: boolean;
  status: string;
  description: string;
  firstImage: string;
  updatedAtVersion: string;
}

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  updateTime?: string;
}

function getString(fields: Record<string, FirestoreRestValue>, key: string): string {
  return typeof fields[key]?.stringValue === 'string' ? fields[key].stringValue! : '';
}

function getNumber(fields: Record<string, FirestoreRestValue>, key: string): number {
  const f = fields[key];
  if (!f) return 0;
  if (typeof f.doubleValue === 'number') return f.doubleValue;
  if (typeof f.integerValue === 'string') return Number(f.integerValue) || 0;
  return 0;
}

function getBoolean(fields: Record<string, FirestoreRestValue>, key: string): boolean {
  return fields[key]?.booleanValue === true;
}

function getStringArray(fields: Record<string, FirestoreRestValue>, key: string): string[] {
  const values = fields[key]?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}

function getTimestampVersion(
  fields: Record<string, FirestoreRestValue>,
  fallbackIso?: string
): string {
  const raw = fields.updatedAt?.timestampValue || fallbackIso || '';
  if (!raw) return '';
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? String(Math.floor(ts / 1000)) : '';
}

function buildFirestoreDocUrl(collectionName: string, docId: string): string {
  const cfg = loadFirebaseConfig();
  const projectId = encodeURIComponent(cfg.projectId);
  const databaseId = encodeURIComponent(cfg.firestoreDatabaseId || '(default)');
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/${collectionName}/${encodeURIComponent(docId)}${keyParam}`;
}

export type LookupResult<T> =
  | { status: 'found'; data: T }
  | { status: 'not_found' }
  | { status: 'error'; reason: string };

export interface FirestoreErrorPayload {
  code?: number;
  status?: string;
  message?: string;
  reasons: string[];
}

export interface ActiveSeoInventory {
  properties: PropertyListing[];
  roommates: PublicRoommateListing[];
  source: 'firestore' | 'fallback';
}

const ACTIVE_BASELINE_PROPERTY_CODES = new Set([
  'WB-1001',
  'WB-1002',
  'WB-1003',
  'WB-1005',
  'WB-1008',
]);

const COLLECTION_HEALTH_TTL_MS = 60_000;
const healthyCollectionUntilMs = new Map<string, number>();

const INVENTORY_CACHE_TTL_MS = 60_000;
let cachedSeoInventory: { expiresAt: number; data: ActiveSeoInventory } | null = null;

export function resetSsrCachesForTest(): void {
  healthyCollectionUntilMs.clear();
  cachedSeoInventory = null;
}

function buildFirestoreRunQueryUrl(): string {
  const cfg = loadFirebaseConfig();
  const projectId = encodeURIComponent(cfg.projectId);
  const databaseId = encodeURIComponent(cfg.firestoreDatabaseId || '(default)');
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents:runQuery${keyParam}`;
}

export async function parseFirestoreErrorResponse(res: Response): Promise<FirestoreErrorPayload> {
  const reasons: string[] = [];
  try {
    const raw = await res.text();
    if (!raw) return { reasons };
    const parsed = JSON.parse(raw) as {
      error?: {
        code?: number;
        status?: string;
        message?: string;
        details?: Array<{ reason?: string }>;
      };
    };
    const err = parsed?.error;
    if (Array.isArray(err?.details)) {
      for (const detail of err.details) {
        if (typeof detail?.reason === 'string' && detail.reason.trim()) {
          reasons.push(detail.reason.trim());
        }
      }
    }
    return {
      code: typeof err?.code === 'number' ? err.code : undefined,
      status: typeof err?.status === 'string' ? err.status : undefined,
      message: typeof err?.message === 'string' ? err.message : undefined,
      reasons,
    };
  } catch {
    return { reasons };
  }
}

const SYSTEMIC_403_REASONS = new Set([
  'SERVICE_DISABLED',
  'API_KEY_INVALID',
  'API_KEY_SERVICE_BLOCKED',
  'BILLING_DISABLED',
  'RESOURCE_EXHAUSTED',
  'SECURITY_POLICY_VIOLATED',
  'CONSUMER_INVALID',
  'CONSUMER_SUSPENDED',
]);

/**
 * Classifies a failed Firestore REST lookup (`403` or `404`) so confirmed missing/private
 * documents return `not_found` (HTTP 404), whereas missing databases, disabled APIs,
 * billing/quota errors, or systemic permission outages return `error` (HTTP 503).
 */
export function classifyFirestoreLookupFailure(
  httpStatus: number,
  payload: FirestoreErrorPayload | null,
  collectionHealthy: boolean
): 'not_found' | 'error' {
  const msg = (payload?.message || '').toLowerCase();
  const statusStr = (payload?.status || '').toUpperCase();
  const reasons = payload?.reasons || [];

  if (httpStatus === 404) {
    if (
      /database\s+.+\s+does\s+not\s+exist|project\s+.+\s+does\s+not\s+exist|parent\s+resource/i.test(
        msg
      ) ||
      reasons.some((r) => r === 'DATABASE_NOT_FOUND' || r === 'PROJECT_NOT_FOUND')
    ) {
      return 'error';
    }
    return 'not_found';
  }

  if (httpStatus === 403) {
    if (
      reasons.some((r) => SYSTEMIC_403_REASONS.has(r)) ||
      (statusStr && statusStr !== 'PERMISSION_DENIED') ||
      /service.*disabled|api\s*key|billing|quota|app\s*check|has\s+not\s+been\s+used\s+in\s+project|caller\s+does\s+not\s+have\s+permission/i.test(
        msg
      )
    ) {
      return 'error';
    }
    return collectionHealthy ? 'not_found' : 'error';
  }

  return 'error';
}

/**
 * Probes public collection list permissions (`limit: 1`) when a document GET returns HTTP 403.
 * Positive checks are cached for 60s; failures are never cached.
 * (`property_photos` restricts `list` to admin, so photo 403 checks verify `public_properties` list health.)
 */
export async function verifyPublicCollectionHealthy(
  collectionName: string,
  deadlineMs = createRequestDeadline()
): Promise<boolean> {
  const probeCollection =
    collectionName === 'public_roommates' ? 'public_roommates' : 'public_properties';
  const now = Date.now();
  const cachedUntil = healthyCollectionUntilMs.get(probeCollection) || 0;
  if (cachedUntil > now) {
    return true;
  }

  const attemptTimeoutMs = computeAttemptTimeoutMs(deadlineMs, FIRESTORE_PER_ATTEMPT_TIMEOUT_MS);
  if (attemptTimeoutMs < 200) {
    logSsrEvent('warn', 'collection_health_skipped_budget', {
      collection: probeCollection,
      remainingMs: getRemainingBudgetMs(deadlineMs),
    });
    return false;
  }

  const structuredQuery =
    probeCollection === 'public_roommates'
      ? {
          select: { fields: [{ fieldPath: '__name__' }] },
          from: [{ collectionId: 'public_roommates' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'Active' },
            },
          },
          limit: 1,
        }
      : {
          select: { fields: [{ fieldPath: '__name__' }] },
          from: [{ collectionId: 'public_properties' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'workflowStatus' },
              op: 'EQUAL',
              value: { stringValue: 'Available' },
            },
          },
          limit: 1,
        };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), attemptTimeoutMs);
  try {
    const res = await fetch(buildFirestoreRunQueryUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ structuredQuery }),
      signal: controller.signal,
    });
    if (!res.ok) {
      logSsrEvent('warn', 'collection_health_failed', {
        collection: probeCollection,
        status: res.status,
      });
      return false;
    }
    const parsed = (await res.json()) as unknown;
    if (Array.isArray(parsed)) {
      healthyCollectionUntilMs.set(probeCollection, Date.now() + COLLECTION_HEALTH_TTL_MS);
      return true;
    }
    return false;
  } catch (err) {
    logSsrEvent('warn', 'collection_health_error', {
      collection: probeCollection,
      reason: err instanceof Error ? err.name : 'network_error',
    });
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFirestoreDocumentWithStatus(
  collectionName: string,
  docId: string,
  deadlineMs = createRequestDeadline()
): Promise<LookupResult<FirestoreRestDoc>> {
  const url = buildFirestoreDocUrl(collectionName, docId);
  let lastReason = 'Firestore request failed';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptTimeoutMs = computeAttemptTimeoutMs(deadlineMs, FIRESTORE_PER_ATTEMPT_TIMEOUT_MS);
    if (attemptTimeoutMs < 200) {
      return { status: 'error', reason: 'Firestore request deadline exceeded' };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), attemptTimeoutMs);
    const startMs = Date.now();
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (res.status === 404 || res.status === 403) {
        const payload = await parseFirestoreErrorResponse(res);
        if (res.status === 404) {
          const outcome = classifyFirestoreLookupFailure(404, payload, true);
          if (outcome === 'error') {
            logSsrEvent('error', 'firestore_config_404', {
              collection: collectionName,
              durationMs: Date.now() - startMs,
              reason: payload.reasons.join(',') || 'database_or_project_not_found',
            });
            return {
              status: 'error',
              reason: payload.message || 'Configured Firestore database or project was not found.',
            };
          }
          return { status: 'not_found' };
        }

        const quickCheck = classifyFirestoreLookupFailure(403, payload, true);
        if (quickCheck === 'error') {
          logSsrEvent('error', 'firestore_systemic_403', {
            collection: collectionName,
            durationMs: Date.now() - startMs,
            statusStr: payload.status || '',
            reason: payload.reasons.join(',') || 'systemic_403',
          });
          return {
            status: 'error',
            reason: payload.message || 'Firestore API or billing configuration denied access.',
          };
        }

        const collectionHealthy = await verifyPublicCollectionHealthy(collectionName, deadlineMs);
        if (classifyFirestoreLookupFailure(403, payload, collectionHealthy) === 'not_found') {
          return { status: 'not_found' };
        }
        logSsrEvent('error', 'firestore_collection_unhealthy', {
          collection: collectionName,
          durationMs: Date.now() - startMs,
        });
        return {
          status: 'error',
          reason:
            payload.message ||
            `Firestore public collection health check failed for ${collectionName}.`,
        };
      }

      if (res.ok) {
        const data = (await res.json()) as FirestoreRestDoc;
        if (!data?.fields) {
          return { status: 'not_found' };
        }
        return { status: 'found', data };
      }

      lastReason = `Firestore HTTP ${res.status}`;
      logSsrEvent('warn', 'firestore_non_ok', {
        collection: collectionName,
        status: res.status,
        attempt: attempt + 1,
        durationMs: Date.now() - startMs,
      });
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return { status: 'error', reason: lastReason };
      }
    } catch (err) {
      const errName = err instanceof Error ? err.name : 'Error';
      lastReason = errName === 'AbortError' ? 'Firestore request timed out' : err instanceof Error ? err.message : 'Network error';
      logSsrEvent('warn', 'firestore_fetch_exception', {
        collection: collectionName,
        attempt: attempt + 1,
        durationMs: Date.now() - startMs,
        errorType: errName,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (attempt === 0 && getRemainingBudgetMs(deadlineMs) >= FIRESTORE_MIN_RETRY_REMAINING_MS) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    } else {
      break;
    }
  }

  return { status: 'error', reason: lastReason };
}

function mapFirestoreDocToOg(docId: string, docData: FirestoreRestDoc): OgPropertyData | null {
  const fields = docData.fields || {};
  const workflowStatus = getString(fields, 'workflowStatus') || 'Available';
  if (workflowStatus !== 'Available' && workflowStatus !== 'Rented') {
    return null;
  }

  const images = getStringArray(fields, 'images');
  const locality = getString(fields, 'locality') || 'Pune';
  const subLocality = getString(fields, 'subLocality') || locality;
  const depositField = fields.securityDeposit;
  const securityDeposit =
    depositField && depositField.nullValue === undefined
      ? Math.round(getNumber(fields, 'securityDeposit'))
      : null;

  return {
    propertyCode: getString(fields, 'propertyCode') || docId,
    title: getString(fields, 'title') || 'Rental Flat in Pune',
    propertyType: getString(fields, 'propertyType') || 'Flat',
    locality,
    subLocality,
    monthlyRent: Math.round(getNumber(fields, 'monthlyRent')),
    securityDeposit,
    brokerageStatus: getString(fields, 'brokerageStatus') || '',
    brokerageAmount: Math.round(getNumber(fields, 'brokerageAmount')),
    furnishing: getString(fields, 'furnishing') || 'Unfurnished',
    availabilityLabel:
      getString(fields, 'availabilityLabel') ||
      (workflowStatus === 'Rented' ? 'Rented Out' : 'Available'),
    workflowStatus,
    shortDescription: getString(fields, 'shortDescription'),
    fullDescription: getString(fields, 'fullDescription'),
    facilities: getStringArray(fields, 'facilities'),
    availableFrom: getString(fields, 'availableFrom'),
    suitableFor: getString(fields, 'suitableFor'),
    parking: getString(fields, 'parking'),
    firstImage: images[0] || '',
    updatedAtVersion: getTimestampVersion(fields, docData.updateTime),
  };
}

function findSampleFallback(rawId: string): OgPropertyData | null {
  const lower = rawId.toLowerCase();
  const matched = SAMPLE_PROPERTIES.find(
    (p) =>
      p.listingStatus === 'active' &&
      (p.propertyCode.toLowerCase() === lower || p.id.toLowerCase() === lower)
  );
  if (!matched) return null;
  const workflowStatus = matched.availabilityLabel === 'Rented Out' ? 'Rented' : 'Available';
  return {
    propertyCode: matched.propertyCode,
    title: matched.title,
    propertyType: matched.propertyType,
    locality: matched.locality,
    subLocality: matched.subLocality,
    monthlyRent: matched.monthlyRent,
    securityDeposit: matched.securityDeposit,
    brokerageStatus: matched.brokerageStatus,
    brokerageAmount: matched.brokerageAmount,
    furnishing: matched.furnishing,
    availabilityLabel: matched.availabilityLabel,
    workflowStatus,
    shortDescription: matched.shortDescription,
    fullDescription: matched.fullDescription,
    facilities: matched.facilities,
    availableFrom: matched.availableFrom,
    suitableFor: matched.suitableFor,
    parking: matched.parking,
    firstImage: matched.images[0] || '',
    updatedAtVersion: '',
  };
}

/**
 * Fetches an approved public property strictly from `/public_properties` (zero PII, zero Pending/Rejected)
 * and distinguishes missing properties (`not_found` -> 404) from Firestore failures (`error` -> 503).
 */
export async function fetchPublicPropertyForOgWithStatus(
  rawId: string,
  deadlineMs = createRequestDeadline()
): Promise<LookupResult<OgPropertyData>> {
  const extracted = extractPropertyCodeFromSlug(rawId);
  if (!VALID_ID_RE.test(extracted)) {
    return { status: 'not_found' };
  }

  const sampleMatch = findSampleFallback(extracted);
  const lookupCode =
    sampleMatch && sampleMatch.propertyCode !== extracted ? sampleMatch.propertyCode : extracted;

  const directResult = await fetchFirestoreDocumentWithStatus(
    'public_properties',
    lookupCode,
    deadlineMs
  );
  if (directResult.status === 'found') {
    const mapped = mapFirestoreDocToOg(lookupCode, directResult.data);
    if (mapped) {
      return { status: 'found', data: mapped };
    }
    return { status: 'not_found' };
  }

  if (directResult.status === 'not_found') {
    return { status: 'not_found' };
  }

  // Fallback to verified baseline active sample listings only if Firestore is temporarily unreachable
  if (sampleMatch && ACTIVE_BASELINE_PROPERTY_CODES.has(sampleMatch.propertyCode.toUpperCase())) {
    return { status: 'found', data: sampleMatch };
  }

  return directResult;
}

/**
 * Fetches an approved public property strictly from `/public_properties` (zero PII, zero Pending/Rejected).
 * Supports both canonical codes (`/property/WB-1001`) and descriptive slugs (`/property/1bhk-flat-wadgaon-sheri-WB-1001`).
 */
export async function fetchPublicPropertyForOg(rawId: string): Promise<OgPropertyData | null> {
  const result = await fetchPublicPropertyForOgWithStatus(rawId);
  return result.status === 'found' ? result.data : null;
}

function mapFirestoreRoommateToOg(
  docId: string,
  docData: FirestoreRestDoc
): OgRoommateData | null {
  const fields = docData.fields || {};
  const status = getString(fields, 'status') || 'Active';
  if (status !== 'Active' && status !== 'Fulfilled') {
    return null;
  }

  const images = getStringArray(fields, 'images');
  return {
    listingCode: getString(fields, 'listingCode') || docId,
    roomType: getString(fields, 'roomType') || 'Room',
    flatOccupancy: getString(fields, 'flatOccupancy') || 'Pre-Occupied Flat',
    location: getString(fields, 'location') || 'Pune',
    publicBuildingName: getString(fields, 'publicBuildingName'),
    rent: Math.round(getNumber(fields, 'rent')),
    deposit: Math.round(getNumber(fields, 'deposit')),
    furnishing: getString(fields, 'furnishing') || 'Semi-Furnished',
    preferredGender: getString(fields, 'preferredGender') || 'Any',
    peopleRequired: Math.max(1, Math.round(getNumber(fields, 'peopleRequired') || 1)),
    urgent: getBoolean(fields, 'urgent'),
    status,
    description: getString(fields, 'description'),
    firstImage: images[0] || '',
    updatedAtVersion: getTimestampVersion(fields, docData.updateTime),
  };
}

function findBaselineRoommateFallback(rawCode: string): OgRoommateData | null {
  const lower = rawCode.toLowerCase();
  const matched = BASELINE_ROOMMATE_LISTINGS.find(
    (r) => r.listingCode.toLowerCase() === lower || r.id.toLowerCase() === lower
  );
  if (!matched) return null;
  return {
    listingCode: matched.listingCode,
    roomType: matched.roomType,
    flatOccupancy: matched.flatOccupancy || 'Pre-Occupied Flat',
    location: matched.location,
    publicBuildingName: matched.publicBuildingName || '',
    rent: matched.rent,
    deposit: matched.deposit,
    furnishing: matched.furnishing,
    preferredGender: matched.preferredGender,
    peopleRequired: matched.peopleRequired,
    urgent: Boolean(matched.urgent),
    status: matched.status,
    description: matched.description,
    firstImage: matched.images[0] || '',
    updatedAtVersion: '',
  };
}

/**
 * Fetches an approved public roommate vacancy strictly from `/public_roommates` (zero PII)
 * and distinguishes missing codes (`not_found` -> 404) from Firestore failures (`error` -> 503).
 */
export async function fetchPublicRoommateForOgWithStatus(
  rawCode: string,
  deadlineMs = createRequestDeadline()
): Promise<LookupResult<OgRoommateData>> {
  const extracted = extractRoommateCodeFromSlug(rawCode);
  if (!VALID_ID_RE.test(extracted)) {
    return { status: 'not_found' };
  }

  const normalized = extracted.toUpperCase();
  let directResult = await fetchFirestoreDocumentWithStatus(
    'public_roommates',
    normalized,
    deadlineMs
  );
  if (directResult.status === 'not_found' && normalized !== extracted) {
    directResult = await fetchFirestoreDocumentWithStatus(
      'public_roommates',
      extracted,
      deadlineMs
    );
  }

  if (directResult.status === 'found') {
    const mapped = mapFirestoreRoommateToOg(normalized, directResult.data);
    if (mapped) {
      return { status: 'found', data: mapped };
    }
    return { status: 'not_found' };
  }

  // WB-RM-1001 is a published baseline vacancy included in sitemap.xml & client catalog
  const baseline = findBaselineRoommateFallback(extracted);
  if (baseline) {
    return { status: 'found', data: baseline };
  }

  return directResult;
}

/**
 * Fetches an approved public roommate vacancy strictly from `/public_roommates` (zero PII)
 * with fallback to baseline Pune roommate listings.
 */
export async function fetchPublicRoommateForOg(rawCode: string): Promise<OgRoommateData | null> {
  const result = await fetchPublicRoommateForOgWithStatus(rawCode);
  return result.status === 'found' ? result.data : null;
}

/**
 * Fetches raw image bytes for a public approved photo (`isPublic === true`) stored in Firestore `/property_photos`,
 * distinguishing missing/private photos (`not_found` -> 404) from backend errors (`error` -> 503).
 */
export async function fetchPublicPhotoBytesWithStatus(
  rawPhotoId: string,
  deadlineMs = createRequestDeadline()
): Promise<LookupResult<{ buffer: Buffer; mimeType: string }>> {
  const photoId = String(rawPhotoId || '').trim();
  if (!VALID_PHOTO_ID_RE.test(photoId)) {
    return { status: 'not_found' };
  }

  const docResult = await fetchFirestoreDocumentWithStatus('property_photos', photoId, deadlineMs);
  if (docResult.status === 'not_found') {
    return { status: 'not_found' };
  }
  if (docResult.status === 'error') {
    return docResult;
  }

  const fields = docResult.data.fields;
  if (!fields || !getBoolean(fields, 'isPublic')) {
    return { status: 'not_found' };
  }

  const dataUrl = getString(fields, 'dataUrl');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return { status: 'not_found' };

  const mimeType = match[1];
  if (!ALLOWED_MIME_TYPES.has(mimeType)) return { status: 'not_found' };

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return { status: 'not_found' };
  }

  return { status: 'found', data: { buffer, mimeType } };
}

/**
 * Fetches raw image bytes for a public approved photo (`isPublic === true`) stored in Firestore `/property_photos`.
 */
export async function fetchPublicPhotoBytes(
  rawPhotoId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const result = await fetchPublicPhotoBytesWithStatus(rawPhotoId);
  return result.status === 'found' ? result.data : null;
}

/**
 * Returns true if the request arrived on a preview/non-canonical Vercel host
 * (`*.vercel.app`) that must not be indexed by search engines.
 */
export function isNonCanonicalVercelHost(
  headers: Record<string, string | string[] | undefined>
): boolean {
  const rawHost =
    (Array.isArray(headers['x-forwarded-host'])
      ? headers['x-forwarded-host'][0]
      : headers['x-forwarded-host']) ||
    (Array.isArray(headers.host) ? headers.host[0] : headers.host) ||
    '';

  const cleanHost = rawHost.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
  if (!cleanHost) return false;
  if (cleanHost.endsWith('.vercel.app')) return true;
  if (
    cleanHost === 'www.withbrokers.in' ||
    cleanHost === 'withbrokers.in' ||
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1' ||
    cleanHost === '0.0.0.0'
  ) {
    return false;
  }
  return true;
}

/**
 * Safely determines the public origin (`https://domain.com`) from incoming request headers
 * with strict hostname validation to avoid host-header injection.
 */
export function resolveRequestOrigin(
  headers: Record<string, string | string[] | undefined>,
  fallbackOrigin = DEFAULT_CANONICAL_ORIGIN
): string {
  const rawHost =
    (Array.isArray(headers['x-forwarded-host'])
      ? headers['x-forwarded-host'][0]
      : headers['x-forwarded-host']) ||
    (Array.isArray(headers.host) ? headers.host[0] : headers.host) ||
    '';

  const cleanHost = rawHost.split(',')[0].trim();
  if (!cleanHost || !/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(cleanHost)) {
    return fallbackOrigin.replace(/\/+$/, '');
  }

  const rawProto = Array.isArray(headers['x-forwarded-proto'])
    ? headers['x-forwarded-proto'][0]
    : headers['x-forwarded-proto'];
  const protoCandidate = (rawProto || '').split(',')[0].trim().toLowerCase();
  const isLocal =
    cleanHost.startsWith('localhost') ||
    cleanHost.startsWith('127.0.0.1') ||
    cleanHost.startsWith('0.0.0.0');

  const proto =
    protoCandidate === 'http' || protoCandidate === 'https'
      ? protoCandidate
      : isLocal
        ? 'http'
        : 'https';

  return `${proto}://${cleanHost}`;
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatInrPlain(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function stripExistingSeoHeadTags(baseHtml: string): string {
  return baseHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*name=["']description["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*name=["']robots["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*property=["']og:[^"']+["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*name=["']twitter:[^"']+["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
}

function replaceSsrRootContent(html: string, semanticMainHtml: string): string {
  const marked = `<!--ssr-outlet-start-->${semanticMainHtml}<!--ssr-outlet-end-->`;
  let updated = html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');

  if (/<!--ssr-outlet-start-->[\s\S]*?<!--ssr-outlet-end-->/i.test(updated)) {
    return updated.replace(/<!--ssr-outlet-start-->[\s\S]*?<!--ssr-outlet-end-->/i, marked);
  }
  if (/<div\s+id=["']root["']\s*>\s*<\/div>/i.test(updated)) {
    return updated.replace(
      /<div\s+id=["']root["']\s*>\s*<\/div>/i,
      `<div id="root">${marked}</div>`
    );
  }
  return updated;
}

export function resolveAbsoluteShareImageUrl(
  firstImage: string,
  origin: string,
  version = ''
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const vQuery = version ? `?v=${encodeURIComponent(version)}` : '';

  if (!firstImage) {
    return `${cleanOrigin}/assets/properties/flat-1/photo-1.jpeg`;
  }
  if (firstImage.startsWith(PHOTO_PREFIX)) {
    const photoId = firstImage.slice(PHOTO_PREFIX.length).trim();
    if (VALID_PHOTO_ID_RE.test(photoId)) {
      return `${cleanOrigin}/api/property-image/${encodeURIComponent(photoId)}${vQuery}`;
    }
    return `${cleanOrigin}/assets/properties/flat-1/photo-1.jpeg`;
  }
  if (firstImage.startsWith('https://')) {
    return firstImage;
  }
  if (firstImage.startsWith('/')) {
    return `${cleanOrigin}${firstImage}${vQuery}`;
  }
  return `${cleanOrigin}/${firstImage}${vQuery}`;
}

export function buildPropertyOgMetadata(property: OgPropertyData, origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const isRented =
    property.workflowStatus === 'Rented' || property.availabilityLabel === 'Rented Out';

  const smart = buildSmartPropertyMeta({
    title: property.title,
    propertyType: property.propertyType,
    locality: property.locality,
    subLocality: property.subLocality,
    monthlyRent: property.monthlyRent,
    securityDeposit: property.securityDeposit ?? null,
    furnishing: property.furnishing,
    availabilityLabel: property.availabilityLabel,
    workflowStatus: property.workflowStatus,
    shortDescription: property.shortDescription,
    fullDescription: property.fullDescription,
  });

  const ogTitle = smart.title;
  const ogDescription = smart.description;
  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}/property/${encodeURIComponent(property.propertyCode)}`;
  const imageUrl = resolveAbsoluteShareImageUrl(
    property.firstImage,
    cleanOrigin || DEFAULT_CANONICAL_ORIGIN,
    property.updatedAtVersion
  );

  const matchedArea = PUNE_SEO_AREAS.find((area) =>
    propertyMatchesSeoArea(
      {
        id: property.propertyCode,
        propertyCode: property.propertyCode,
        title: property.title,
        propertyType: property.propertyType as PropertyType,
        locality: property.locality,
        subLocality: property.subLocality,
        localitySlug: '',
        publicAreaNote: '',
        coordinates: { lat: 18.55, lng: 73.92 },
        monthlyRent: property.monthlyRent,
        securityDeposit: property.securityDeposit ?? null,
        brokerageStatus: (property.brokerageStatus || 'Applicable') as PropertyListing['brokerageStatus'],
        brokerageAmount: property.brokerageAmount || 0,
        furnishing: property.furnishing as FurnishingStatus,
        bathroomType: '',
        parking: property.parking || '',
        waterAvailability: '',
        liftAvailability: '',
        suitableFor: (property.suitableFor || 'Family / Bachelors') as PropertyListing['suitableFor'],
        availableFrom: property.availableFrom || '',
        availabilityLabel: property.availabilityLabel as PropertyListing['availabilityLabel'],
        listingStatus: 'active',
        isDemoListing: false,
        shortDescription: property.shortDescription,
        fullDescription: property.fullDescription,
        additionalNotes: '',
        facilities: property.facilities || [],
        images: [],
      },
      area
    )
  );

  const crumbItems: Array<Record<string, unknown>> = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
    {
      '@type': 'ListItem',
      position: 2,
      name: 'Flats for Rent in Pune',
      item: `${DEFAULT_CANONICAL_ORIGIN}/flats-for-rent-in-pune`,
    },
  ];
  if (matchedArea) {
    crumbItems.push({
      '@type': 'ListItem',
      position: 3,
      name: `${matchedArea.name}, Pune`,
      item: `${DEFAULT_CANONICAL_ORIGIN}/flats-for-rent-in-${matchedArea.slug}-pune`,
    });
  }
  crumbItems.push({
    '@type': 'ListItem',
    position: crumbItems.length + 1,
    name: smart.cleanTitle,
    item: canonicalUrl,
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildCoreEntityGraph(),
      {
        '@type': 'RealEstateListing',
        name: smart.cleanTitle,
        description: ogDescription,
        image: imageUrl,
        url: canonicalUrl,
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        publisher: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
        mainEntity: {
          '@type': 'Apartment',
          name: smart.cleanTitle,
          description: ogDescription,
          image: imageUrl,
          address: {
            '@type': 'PostalAddress',
            streetAddress: smart.cleanLocality,
            addressLocality: 'Pune',
            addressRegion: 'Maharashtra',
            addressCountry: 'IN',
          },
        },
        offers: {
          '@type': 'Offer',
          price: String(property.monthlyRent),
          priceCurrency: 'INR',
          availability: isRented
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbItems,
      },
    ],
  };

  return {
    titleTag: ogTitle,
    ogTitle,
    ogDescription,
    ogImage: imageUrl,
    ogImageAlt: smart.imageAlt,
    cleanLocality: smart.cleanLocality,
    cleanTitle: smart.cleanTitle,
    matchedAreaSlug: matchedArea?.slug || '',
    matchedAreaName: matchedArea?.name || '',
    ogUrl: canonicalUrl,
    robotsContent: isRented ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    jsonLdString: safeJsonLd(jsonLd),
  };
}

/**
 * Injects dynamic property Open Graph, Twitter Card, Canonical URL, Robots, and Schema.org JSON-LD tags
 * directly into the initial HTML `<head>` and renders rich escaped semantic `#root` HTML for crawlers.
 */
export function injectPropertyOgIntoHtml(
  baseHtml: string,
  property: OgPropertyData,
  origin: string,
  options?: { relatedProperties?: PropertyListing[] }
): string {
  const meta = buildPropertyOgMetadata(property, origin);

  const ogBlock = [
    `<title>${escapeHtmlAttr(meta.titleTag)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(meta.robotsContent)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`,
    `<script type="application/ld+json">${meta.jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${ogBlock}`);
  } else {
    html = `${ogBlock}\n${html}`;
  }

  const areaCrumb = meta.matchedAreaSlug
    ? ` / <a href="/flats-for-rent-in-${escapeHtmlAttr(meta.matchedAreaSlug)}-pune">${escapeHtmlAttr(meta.matchedAreaName)}</a>`
    : '';
  const safeDesc = sanitizeSeoLocationText(property.fullDescription || property.shortDescription || '');
  const depositLabel =
    typeof property.securityDeposit === 'number' && property.securityDeposit > 0
      ? formatInrPlain(property.securityDeposit)
      : 'Ask on inquiry';
  const brokerageLabel =
    property.brokerageStatus === 'No Brokerage'
      ? 'Zero Brokerage'
      : property.brokerageAmount && property.brokerageAmount > 0
        ? formatInrPlain(property.brokerageAmount)
        : property.brokerageStatus || 'Check on inquiry';

  const specItems = [
    `<li><strong>Monthly Rent:</strong> ${escapeHtmlAttr(formatInrPlain(property.monthlyRent))}/month</li>`,
    `<li><strong>Security Deposit:</strong> ${escapeHtmlAttr(depositLabel)}</li>`,
    `<li><strong>Brokerage:</strong> ${escapeHtmlAttr(brokerageLabel)}</li>`,
    `<li><strong>Property Type:</strong> ${escapeHtmlAttr(property.propertyType)}</li>`,
    `<li><strong>Furnishing:</strong> ${escapeHtmlAttr(property.furnishing)}</li>`,
    `<li><strong>Locality:</strong> ${escapeHtmlAttr(meta.cleanLocality)}</li>`,
    `<li><strong>Status:</strong> ${escapeHtmlAttr(property.availabilityLabel)}</li>`,
    ...(property.availableFrom
      ? [`<li><strong>Available From:</strong> ${escapeHtmlAttr(property.availableFrom)}</li>`]
      : []),
    ...(property.suitableFor
      ? [`<li><strong>Suitable For:</strong> ${escapeHtmlAttr(property.suitableFor)}</li>`]
      : []),
    ...(property.parking
      ? [`<li><strong>Parking:</strong> ${escapeHtmlAttr(property.parking)}</li>`]
      : []),
  ].join('');

  const facilitiesHtml =
    Array.isArray(property.facilities) && property.facilities.length > 0
      ? `<section><h2>Facilities &amp; Amenities</h2><ul>${property.facilities
          .slice(0, 16)
          .map((f) => `<li>${escapeHtmlAttr(f)}</li>`)
          .join('')}</ul></section>`
      : '';

  const relatedList = (options?.relatedProperties || [])
    .filter((p) => p.propertyCode !== property.propertyCode && p.availabilityLabel !== 'Rented Out')
    .slice(0, 4);
  const relatedHtml =
    relatedList.length > 0
      ? `<section><h2>Similar Rental Flats in Pune</h2><ul>${relatedList
          .map(
            (rel) =>
              `<li><a href="/property/${encodeURIComponent(rel.propertyCode)}">${escapeHtmlAttr(
                truncateAtWordBoundary(rel.title, 70)
              )}</a> — ${escapeHtmlAttr(formatInrPlain(rel.monthlyRent))}/month · ${escapeHtmlAttr(
                extractCleanPrimaryLocality(rel.locality, rel.subLocality)
              )}</li>`
          )
          .join('')}</ul></section>`
      : '';

  const localityLinkHtml = meta.matchedAreaSlug
    ? `<a href="/flats-for-rent-in-${escapeHtmlAttr(meta.matchedAreaSlug)}-pune">More flats in ${escapeHtmlAttr(meta.matchedAreaName)}</a> · `
    : '';

  const ssrMainBody = `<main style="max-width:860px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/flats-for-rent-in-pune">Flats for Rent in Pune</a>${areaCrumb} / ${escapeHtmlAttr(meta.cleanTitle)}</nav>
        <h1>${escapeHtmlAttr(meta.cleanTitle)} — ${escapeHtmlAttr(meta.cleanLocality)}</h1>
        <p>${escapeHtmlAttr(meta.ogDescription)}</p>
        <img src="${escapeHtmlAttr(meta.ogImage)}" alt="${escapeHtmlAttr(meta.ogImageAlt)}" loading="eager" style="max-width:100%;height:auto;border-radius:12px;" />
        <section><h2>Property Highlights</h2><ul>${specItems}</ul></section>
        ${safeDesc ? `<section><h2>About This Rental Property</h2><p>${escapeHtmlAttr(truncateAtWordBoundary(safeDesc, 900))}</p></section>` : ''}
        ${facilitiesHtml}
        ${relatedHtml}
        <p>${localityLinkHtml}<a href="/flats-for-rent-in-pune">All Flats for Rent in Pune</a> · <a href="/roommates-in-pune">Roommates in Pune</a> · <a href="/owner-add-property">List Your Property Free</a> · <a href="/contact">Contact WithBroker</a></p>
      </main>`;

  return replaceSsrRootContent(html, ssrMainBody);
}

export function buildRoommateOgMetadata(roommate: OgRoommateData, origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const isFilled = roommate.status === 'Fulfilled';
  const smart = buildSmartRoommateMeta({
    roomType: roommate.roomType,
    flatOccupancy: roommate.flatOccupancy,
    location: roommate.location,
    publicBuildingName: roommate.publicBuildingName,
    rent: roommate.rent,
    deposit: roommate.deposit,
    furnishing: roommate.furnishing,
    preferredGender: roommate.preferredGender,
    peopleRequired: roommate.peopleRequired,
    status: roommate.status,
    description: roommate.description,
  });

  const ogTitle = smart.title;
  const ogDescription = smart.description;
  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}/roommate/${encodeURIComponent(roommate.listingCode)}`;
  const imageUrl = resolveAbsoluteShareImageUrl(
    roommate.firstImage,
    cleanOrigin || DEFAULT_CANONICAL_ORIGIN,
    roommate.updatedAtVersion
  );

  const matchedArea = PUNE_SEO_AREAS.find((area) =>
    roommateMatchesSeoArea(
      {
        id: roommate.listingCode,
        listingCode: roommate.listingCode,
        userId: 'public',
        listingType: 'have_room',
        flatOccupancy: (roommate.flatOccupancy as PublicRoommateListing['flatOccupancy']) || 'Pre-Occupied Flat',
        posterFirstName: 'Resident',
        gender: 'Prefer not to say',
        age: null,
        occupation: 'Working Professional',
        roomType: roommate.roomType as RoommateRoomType,
        location: roommate.location,
        localitySlug: '',
        publicBuildingName: roommate.publicBuildingName || null,
        showExactAddress: false,
        showPublicContact: false,
        publicWhatsappNumber: null,
        rent: roommate.rent,
        deposit: roommate.deposit,
        brokerage: 0,
        furnishing: roommate.furnishing as RoommateFurnishing,
        availableFrom: '',
        existingRoommates: 1,
        peopleRequired: roommate.peopleRequired,
        preferredGender: roommate.preferredGender as PreferredGender,
        preferredOccupation: 'Any',
        preferredAgeRange: null,
        foodPreference: null,
        smokingPreference: null,
        description: roommate.description,
        images: [],
        status: roommate.status as PublicRoommateListing['status'],
        createdAt: '',
        approvedAt: null,
        updatedAt: '',
        expiresAt: '',
      },
      area
    )
  );

  const crumbItems: Array<Record<string, unknown>> = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
    {
      '@type': 'ListItem',
      position: 2,
      name: 'Roommates in Pune',
      item: `${DEFAULT_CANONICAL_ORIGIN}/roommates-in-pune`,
    },
  ];
  if (matchedArea) {
    crumbItems.push({
      '@type': 'ListItem',
      position: 3,
      name: `Roommates in ${matchedArea.name}`,
      item: `${DEFAULT_CANONICAL_ORIGIN}/roommates-in-${matchedArea.slug}-pune`,
    });
  }
  crumbItems.push({
    '@type': 'ListItem',
    position: crumbItems.length + 1,
    name: `${smart.headline} in ${smart.cleanLocality}`,
    item: canonicalUrl,
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildCoreEntityGraph(),
      {
        '@type': 'Accommodation',
        name: `${smart.headline} in ${smart.cleanLocality}`,
        description: ogDescription,
        image: imageUrl,
        url: canonicalUrl,
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        address: {
          '@type': 'PostalAddress',
          streetAddress: smart.cleanLocality,
          addressLocality: 'Pune',
          addressRegion: 'Maharashtra',
          addressCountry: 'IN',
        },
        offers: {
          '@type': 'Offer',
          price: String(roommate.rent),
          priceCurrency: 'INR',
          availability: isFilled
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbItems,
      },
    ],
  };

  return {
    titleTag: ogTitle,
    ogTitle,
    ogDescription,
    ogImage: imageUrl,
    ogImageAlt: smart.imageAlt,
    cleanLocality: smart.cleanLocality,
    headline: smart.headline,
    matchedAreaSlug: matchedArea?.slug || '',
    matchedAreaName: matchedArea?.name || '',
    ogUrl: canonicalUrl,
    robotsContent: isFilled ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    jsonLdString: safeJsonLd(jsonLd),
  };
}

export function injectRoommateOgIntoHtml(
  baseHtml: string,
  roommate: OgRoommateData,
  origin: string,
  options?: { relatedRoommates?: PublicRoommateListing[] }
): string {
  const meta = buildRoommateOgMetadata(roommate, origin);

  const ogBlock = [
    `<title>${escapeHtmlAttr(meta.titleTag)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(meta.robotsContent)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`,
    `<script type="application/ld+json">${meta.jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${ogBlock}`);
  } else {
    html = `${ogBlock}\n${html}`;
  }

  const areaCrumb = meta.matchedAreaSlug
    ? ` / <a href="/roommates-in-${escapeHtmlAttr(meta.matchedAreaSlug)}-pune">${escapeHtmlAttr(meta.matchedAreaName)}</a>`
    : '';
  const safeDesc = sanitizeSeoLocationText(roommate.description || '');
  const relatedList = (options?.relatedRoommates || [])
    .filter((r) => r.listingCode !== roommate.listingCode && r.status === 'Active')
    .slice(0, 4);
  const relatedHtml =
    relatedList.length > 0
      ? `<section><h2>Similar Roommate Vacancies in Pune</h2><ul>${relatedList
          .map(
            (rel) =>
              `<li><a href="/roommate/${encodeURIComponent(rel.listingCode)}">${escapeHtmlAttr(
                `${rel.peopleRequired} ${rel.preferredGender === 'Any' ? 'Roommate' : `${rel.preferredGender} Roommate`} Needed (${rel.roomType})`
              )}</a> — ${escapeHtmlAttr(formatInrPlain(rel.rent))}/person · ${escapeHtmlAttr(
                extractCleanPrimaryLocality(rel.location, rel.publicBuildingName)
              )}</li>`
          )
          .join('')}</ul></section>`
      : '';

  const ssrMainBody = `<main style="max-width:860px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/roommates-in-pune">Roommates in Pune</a>${areaCrumb} / ${escapeHtmlAttr(roommate.listingCode)}</nav>
        <h1>${escapeHtmlAttr(meta.headline)} in ${escapeHtmlAttr(meta.cleanLocality)}</h1>
        <p>${escapeHtmlAttr(meta.ogDescription)}</p>
        <img src="${escapeHtmlAttr(meta.ogImage)}" alt="${escapeHtmlAttr(meta.ogImageAlt)}" loading="eager" style="max-width:100%;height:auto;border-radius:12px;" />
        <section><h2>Roommate Vacancy Details</h2><ul>
          <li><strong>Rent per Person:</strong> ${escapeHtmlAttr(formatInrPlain(roommate.rent))}/month</li>
          <li><strong>Deposit per Person:</strong> ${escapeHtmlAttr(roommate.deposit > 0 ? formatInrPlain(roommate.deposit) : 'Ask / Negotiable')}</li>
          <li><strong>Room Type:</strong> ${escapeHtmlAttr(roommate.roomType)}</li>
          <li><strong>Flat Type:</strong> ${escapeHtmlAttr(roommate.flatOccupancy)}</li>
          <li><strong>Furnishing:</strong> ${escapeHtmlAttr(roommate.furnishing)}</li>
          <li><strong>Preference:</strong> ${escapeHtmlAttr(roommate.preferredGender)}</li>
          <li><strong>Locality:</strong> ${escapeHtmlAttr(meta.cleanLocality)}</li>
        </ul></section>
        ${safeDesc ? `<section><h2>About This Shared Flat</h2><p>${escapeHtmlAttr(truncateAtWordBoundary(safeDesc, 900))}</p></section>` : ''}
        ${relatedHtml}
        <p>${meta.matchedAreaSlug ? `<a href="/flats-for-rent-in-${escapeHtmlAttr(meta.matchedAreaSlug)}-pune">Flats in ${escapeHtmlAttr(meta.matchedAreaName)}</a> · ` : ''}<a href="/roommates-in-pune">All Roommates in Pune</a> · <a href="/post-roommate-requirement-pune">Post Roommate Vacancy Free</a> · <a href="/contact">Contact WithBroker</a></p>
      </main>`;

  return replaceSsrRootContent(html, ssrMainBody);
}

export interface SeoLandingInjectOptions {
  matchedProperties?: PropertyListing[];
  matchedRoommates?: PublicRoommateListing[];
  isIndexable?: boolean;
}

/**
 * Injects complete SSR SEO metadata, Open Graph/Twitter cards, Schema.org JSON-LD
 * (BreadcrumbList, FAQPage, Article / CollectionPage), and semantic `#root` content
 * for all Pune SEO landing pages (20 areas, category/owner hubs, About/Contact/FAQ, and guides).
 */
export function injectSeoLandingIntoHtml(
  baseHtml: string,
  pathname: string,
  origin: string,
  options?: SeoLandingInjectOptions
): string | null {
  const match = resolveSeoLandingRoute(pathname);
  if (!match) return null;

  const cleanOrigin = origin.replace(/\/+$/, '');
  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}${match.canonicalPath}`;
  const ogImage = `${cleanOrigin || DEFAULT_CANONICAL_ORIGIN}/assets/properties/flat-1/photo-1.jpeg`;

  let title = HOMEPAGE_SEO_TITLE;
  let description = HOMEPAGE_SEO_DESCRIPTION;
  let ogType: 'website' | 'article' = 'website';
  let h1 = 'Flats for Rent in Pune';
  let intro = description;
  let extraBodyHtml = '';
  let faqs: Array<{ question: string; answer: string }> = [];
  let extraLinks: Array<{ href: string; label: string }> = [];
  const graph: Array<Record<string, unknown>> = [...buildCoreEntityGraph()];

  if (match.type === 'about') {
    title = ABOUT_PAGE_META.title;
    description = ABOUT_PAGE_META.description;
    h1 = ABOUT_PAGE_META.h1;
    intro = ABOUT_PAGE_META.intro;
    extraBodyHtml = ABOUT_PAGE_META.sections
      .map(
        (s) =>
          `<section><h2>${escapeHtmlAttr(s.heading)}</h2>${s.paragraphs
            .map((p) => `<p>${escapeHtmlAttr(p)}</p>`)
            .join('')}${
            s.bullets
              ? `<ul>${s.bullets.map((b) => `<li>${escapeHtmlAttr(b)}</li>`).join('')}</ul>`
              : ''
          }</section>`
      )
      .join('');
    extraLinks = [
      { href: '/contact', label: 'Contact WithBroker Pune' },
      { href: '/faq', label: 'Frequently Asked Questions' },
      ...CORE_PUNE_TARGET_AREA_SLUGS.map((slug) => {
        const area = PUNE_SEO_AREAS.find((a) => a.slug === slug);
        return {
          href: `/flats-for-rent-in-${slug}-pune`,
          label: `Flats for Rent in ${area?.name || slug}, Pune`,
        };
      }),
    ];
    graph.push(
      {
        '@type': 'AboutPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        mainEntity: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'About WithBroker Pune', item: canonicalUrl },
        ],
      }
    );
  } else if (match.type === 'contact') {
    title = CONTACT_PAGE_META.title;
    description = CONTACT_PAGE_META.description;
    h1 = CONTACT_PAGE_META.h1;
    intro = CONTACT_PAGE_META.intro;
    extraBodyHtml = `<section><h2>Official Contact Channels</h2><ul><li>WhatsApp Helpdesk: +91 9834626078</li><li>Location: Pune, Maharashtra, India</li><li>Official Website: <a href="https://www.withbrokers.in/">https://www.withbrokers.in/</a></li><li>Official Instagram: <a href="${escapeHtmlAttr(INSTAGRAM_URL)}">@with_broker</a></li><li>WhatsApp Rental Community: <a href="${escapeHtmlAttr(WHATSAPP_COMMUNITY_URL)}">Join WithBroker Pune Group</a></li></ul></section>`;
    extraLinks = [
      { href: '/about', label: 'About WithBroker Pune' },
      { href: '/faq', label: 'Frequently Asked Questions' },
      { href: '/flats-for-rent-in-pune', label: 'Flats for Rent in Pune' },
      { href: '/roommates-in-pune', label: 'Roommates in Pune' },
      { href: '/list-your-property-in-pune', label: 'List Your Property Free' },
    ];
    graph.push(
      {
        '@type': 'ContactPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        mainEntity: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Contact Us', item: canonicalUrl },
        ],
      }
    );
  } else if (match.type === 'faq') {
    title = FAQ_PAGE_META.title;
    description = FAQ_PAGE_META.description;
    h1 = FAQ_PAGE_META.h1;
    intro = FAQ_PAGE_META.intro;
    faqs = OFFICIAL_FAQ_ITEMS;
    extraLinks = [
      { href: '/about', label: 'About WithBroker Pune' },
      { href: '/contact', label: 'Contact WithBroker Pune' },
      { href: '/flats-for-rent-in-pune', label: 'Flats for Rent in Pune' },
      { href: '/roommates-in-pune', label: 'Roommates in Pune' },
      { href: '/guides', label: 'Pune Rental Guides' },
    ];
    graph.push(
      {
        '@type': 'WebPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'FAQ', item: canonicalUrl },
        ],
      }
    );
  } else if (
    match.type === 'privacy-policy' ||
    match.type === 'terms' ||
    match.type === 'data-deletion'
  ) {
    const legalMeta =
      match.type === 'privacy-policy'
        ? PRIVACY_POLICY_PAGE_META
        : match.type === 'terms'
          ? TERMS_PAGE_META
          : DATA_DELETION_PAGE_META;
    const crumbLabel =
      match.type === 'privacy-policy'
        ? 'Privacy Policy'
        : match.type === 'terms'
          ? 'Terms of Service'
          : 'Data Deletion Instructions';
    title = legalMeta.title;
    description = legalMeta.description;
    h1 = legalMeta.h1;
    intro = legalMeta.intro;
    extraBodyHtml = `<p><em>${escapeHtmlAttr(legalMeta.effectiveLabel)}</em></p>${legalMeta.sections
      .map(
        (s) =>
          `<section id="${escapeHtmlAttr(s.id)}"><h2>${escapeHtmlAttr(s.heading)}</h2>${s.paragraphs
            .map((p) => `<p>${escapeHtmlAttr(p)}</p>`)
            .join('')}${
            s.bullets
              ? `<ul>${s.bullets.map((b) => `<li>${escapeHtmlAttr(b)}</li>`).join('')}</ul>`
              : ''
          }</section>`
      )
      .join('')}`;
    extraLinks = [
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/terms', label: 'Terms of Service' },
      { href: '/data-deletion', label: 'User Data Deletion Instructions' },
      { href: '/contact', label: 'Contact WithBroker Pune' },
      { href: '/about', label: 'About WithBroker Pune' },
    ].filter((l) => l.href !== match.canonicalPath);
    graph.push(
      {
        '@type': 'WebPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        publisher: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: crumbLabel, item: canonicalUrl },
        ],
      }
    );
  } else if (match.type === 'location') {
    const copy = buildLocationSeoCopy(match.area, match.variant);
    title = copy.title;
    description = copy.description;
    h1 = copy.h1;
    intro = `${match.area.intro} ${match.area.commuteNote}`;
    faqs = match.area.faqs;

    const isRoommateVariant = match.variant === 'roommates' || match.variant === 'shared-room';
    const isSecondaryVariant = match.variant === 'rooms' || match.variant === 'shared-room';
    const matchedProps = options?.matchedProperties || [];
    const matchedRms = options?.matchedRoommates || [];
    const landmarkLine = match.area.landmarks.length
      ? `Key landmarks: ${match.area.landmarks.join(', ')} (${match.area.zone}).`
      : `Zone: ${match.area.zone}.`;

    const inventorySectionHtml = (() => {
      if (isRoommateVariant && matchedRms.length > 0) {
        const rents = matchedRms.map((r) => r.rent).filter((v) => v > 0);
        const minRent = rents.length ? formatInrPlain(Math.min(...rents)) : '';
        const maxRent = rents.length ? formatInrPlain(Math.max(...rents)) : '';
        const rangeText =
          minRent && maxRent ? (minRent === maxRent ? minRent : `${minRent}–${maxRent}`) : '';
        const itemsHtml = matchedRms
          .slice(0, 8)
          .map(
            (rm) =>
              `<li><a href="/roommate/${encodeURIComponent(rm.listingCode)}">${escapeHtmlAttr(
                `${rm.peopleRequired} ${rm.preferredGender === 'Any' ? 'Roommate' : `${rm.preferredGender} Roommate`} Required (${rm.roomType}) in ${rm.location}`
              )}</a> — ${escapeHtmlAttr(formatInrPlain(rm.rent))}/person · ${escapeHtmlAttr(rm.furnishing)}</li>`
          )
          .join('');
        return `<section><h2>Active Roommate Vacancies in ${escapeHtmlAttr(match.area.name)} (${matchedRms.length} Live)</h2><p>${escapeHtmlAttr(landmarkLine)}${rangeText ? ` Per-person rent ranges from ${escapeHtmlAttr(rangeText)}/month.` : ''}</p><ul>${itemsHtml}</ul></section>`;
      }
      if (!isRoommateVariant && matchedProps.length > 0) {
        const rents = matchedProps.map((p) => p.monthlyRent).filter((v) => v > 0);
        const minRent = rents.length ? formatInrPlain(Math.min(...rents)) : '';
        const maxRent = rents.length ? formatInrPlain(Math.max(...rents)) : '';
        const rangeText =
          minRent && maxRent ? (minRent === maxRent ? minRent : `${minRent}–${maxRent}`) : '';
        const typesAvailable = Array.from(new Set(matchedProps.map((p) => p.propertyType))).join(', ');
        const itemsHtml = matchedProps
          .slice(0, 8)
          .map(
            (prop) =>
              `<li><a href="/property/${encodeURIComponent(prop.propertyCode)}">${escapeHtmlAttr(
                `${prop.title} (${prop.propertyType})`
              )}</a> — ${escapeHtmlAttr(formatInrPlain(prop.monthlyRent))}/month · ${escapeHtmlAttr(prop.furnishing)}</li>`
          )
          .join('');
        return `<section><h2>Available Rental Properties in ${escapeHtmlAttr(match.area.name)} (${matchedProps.length} Live)</h2><p>${escapeHtmlAttr(landmarkLine)} Available configurations: ${escapeHtmlAttr(typesAvailable)}.${rangeText ? ` Monthly rent ranges from ${escapeHtmlAttr(rangeText)}.` : ''}</p><ul>${itemsHtml}</ul></section>`;
      }
      return `<section><h2>${escapeHtmlAttr(match.area.name)} Locality Guide</h2><p>${escapeHtmlAttr(landmarkLine)}</p><p>No live ${isRoommateVariant ? 'roommate vacancies' : 'rental properties'} are currently open in ${escapeHtmlAttr(match.area.name)}. Browse nearby Pune hubs below or <a href="/owner-add-property">list your property free</a>.</p></section>`;
    })();

    extraBodyHtml = inventorySectionHtml;

    const parentPath = isRoommateVariant ? '/roommates-in-pune' : '/flats-for-rent-in-pune';
    const parentLabel = isRoommateVariant ? 'Roommates in Pune' : 'Flats for Rent in Pune';

    extraLinks = [
      ...(isSecondaryVariant || isRoommateVariant
        ? [{ href: `/flats-for-rent-in-${match.area.slug}-pune`, label: `Flats in ${match.area.name}` }]
        : []),
      ...(!isRoommateVariant
        ? [{ href: `/roommates-in-${match.area.slug}-pune`, label: `Roommates in ${match.area.name}` }]
        : []),
      { href: '/flats-for-rent-in-pune', label: 'All Flats for Rent in Pune' },
      { href: '/1bhk-flats-for-rent-in-pune', label: '1BHK Flats in Pune' },
      { href: '/2bhk-flats-for-rent-in-pune', label: '2BHK Flats in Pune' },
      { href: '/rooms-for-rent-in-pune', label: 'Rooms & 1RK in Pune' },
      { href: '/roommates-in-pune', label: 'All Roommates in Pune' },
      { href: '/owner-add-property', label: 'List Your Property Free' },
      ...match.area.nearbySlugs.slice(0, 4).map((slug) => {
        const nearby = PUNE_SEO_AREAS.find((a) => a.slug === slug);
        return {
          href: `/flats-for-rent-in-${slug}-pune`,
          label: `Flats in ${nearby?.name || slug}, Pune`,
        };
      }),
    ];

    graph.push(
      {
        '@type': 'CollectionPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        about: {
          '@type': 'Place',
          name: `${match.area.name}, Pune, Maharashtra, India`,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: parentLabel,
            item: `${DEFAULT_CANONICAL_ORIGIN}${parentPath}`,
          },
          { '@type': 'ListItem', position: 3, name: h1, item: canonicalUrl },
        ],
      }
    );
  } else if (match.type === 'category') {
    title = match.category.title;
    description = match.category.description;
    h1 = match.category.h1;
    intro = match.category.intro;
    faqs = match.category.faqs;

    const allProps = options?.matchedProperties || [];
    const allRms = options?.matchedRoommates || [];
    if (match.category.kind === 'roommates' || match.category.kind === 'post-roommate') {
      if (allRms.length > 0) {
        const rents = allRms.map((r) => r.rent).filter((v) => v > 0);
        const rangeText = rents.length
          ? `${formatInrPlain(Math.min(...rents))}–${formatInrPlain(Math.max(...rents))}`
          : '';
        extraBodyHtml = `<section><h2>Active Roommate Vacancies in Pune (${allRms.length} Live)</h2>${
          rangeText ? `<p>Per-person rent ranges from ${escapeHtmlAttr(rangeText)}/month across active Pune listings.</p>` : ''
        }<ul>${allRms
          .slice(0, 12)
          .map(
            (rm) =>
              `<li><a href="/roommate/${encodeURIComponent(rm.listingCode)}">${escapeHtmlAttr(
                `${rm.peopleRequired} ${rm.preferredGender === 'Any' ? 'Roommate' : `${rm.preferredGender} Roommate`} Needed (${rm.roomType})`
              )}</a> — ${escapeHtmlAttr(formatInrPlain(rm.rent))}/person · ${escapeHtmlAttr(
                extractCleanPrimaryLocality(rm.location, rm.publicBuildingName)
              )}</li>`
          )
          .join('')}</ul><p><a href="/post-roommate-requirement-pune">Post your roommate vacancy free</a></p></section>`;
      }
    } else if (match.category.kind === 'flats' || match.category.kind === 'owner') {
      const filteredProps = match.category.filterPropertyType
        ? allProps.filter((p) => p.propertyType === match.category.filterPropertyType)
        : allProps;
      if (filteredProps.length > 0) {
        const rents = filteredProps.map((p) => p.monthlyRent).filter((v) => v > 0);
        const rangeText = rents.length
          ? `${formatInrPlain(Math.min(...rents))}–${formatInrPlain(Math.max(...rents))}`
          : '';
        extraBodyHtml = `<section><h2>Live ${escapeHtmlAttr(match.category.filterPropertyType || 'Rental')} Properties in Pune (${filteredProps.length} Active)</h2>${
          rangeText ? `<p>Monthly rent across active listings ranges from ${escapeHtmlAttr(rangeText)}.</p>` : ''
        }<ul>${filteredProps
          .slice(0, 12)
          .map(
            (prop) =>
              `<li><a href="/property/${encodeURIComponent(prop.propertyCode)}">${escapeHtmlAttr(
                truncateAtWordBoundary(prop.title, 70)
              )}</a> — ${escapeHtmlAttr(formatInrPlain(prop.monthlyRent))}/month · ${escapeHtmlAttr(
                extractCleanPrimaryLocality(prop.locality, prop.subLocality)
              )}</li>`
          )
          .join('')}</ul><p><a href="/owner-add-property">Property owners can list free on WithBroker</a></p></section>`;
      }
    }

    const populatedAreaLinks =
      allProps.length > 0
        ? PUNE_SEO_AREAS.filter((a) => allProps.some((p) => propertyMatchesSeoArea(p, a)))
            .slice(0, 6)
            .map((a) => ({
              href: `/flats-for-rent-in-${a.slug}-pune`,
              label: `Flats in ${a.name}, Pune`,
            }))
        : [];

    extraLinks = [
      ...match.category.relatedPaths.map((p) => {
        const cat = SEO_CATEGORY_PAGES.find((c) => c.path === p);
        return { href: p, label: cat?.h1 || p };
      }),
      ...populatedAreaLinks,
      { href: '/guides', label: 'Pune Rental Guides' },
    ];

    graph.push(
      {
        '@type':
          match.category.kind === 'owner' || match.category.kind === 'post-roommate'
            ? 'WebPage'
            : 'CollectionPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: h1, item: canonicalUrl },
        ],
      }
    );
  } else if (match.type === 'guide') {
    ogType = 'article';
    title = match.guide.seoTitle;
    description = match.guide.description;
    h1 = match.guide.title;
    intro = match.guide.intro;
    faqs = match.guide.faqs;

    const guideSectionsHtml = match.guide.sections
      .map(
        (s) =>
          `<section><h2>${escapeHtmlAttr(s.heading)}</h2>${s.paragraphs
            .map((p) => `<p>${escapeHtmlAttr(p)}</p>`)
            .join('')}${
            s.bullets && s.bullets.length > 0
              ? `<ul>${s.bullets.map((b) => `<li>${escapeHtmlAttr(b)}</li>`).join('')}</ul>`
              : ''
          }</section>`
      )
      .join('');

    const matchingGuideProps = (options?.matchedProperties || []).slice(0, 5);
    const guideListingsHtml =
      matchingGuideProps.length > 0
        ? `<section><h2>Active Pune Rental Listings to Explore</h2><ul>${matchingGuideProps
            .map(
              (p) =>
                `<li><a href="/property/${encodeURIComponent(p.propertyCode)}">${escapeHtmlAttr(
                  truncateAtWordBoundary(p.title, 70)
                )}</a> — ${escapeHtmlAttr(formatInrPlain(p.monthlyRent))}/month · ${escapeHtmlAttr(
                  extractCleanPrimaryLocality(p.locality, p.subLocality)
                )}</li>`
            )
            .join('')}</ul></section>`
        : '';

    extraBodyHtml = `<p><em>${escapeHtmlAttr(match.guide.readTime)} · Updated ${escapeHtmlAttr(match.guide.updatedAt)}</em></p>${guideSectionsHtml}${guideListingsHtml}`;

    extraLinks = [
      { href: '/guides', label: 'All Pune Rental Guides' },
      ...match.guide.relatedAreaSlugs.map((slug) => {
        const area = PUNE_SEO_AREAS.find((a) => a.slug === slug);
        return {
          href: `/flats-for-rent-in-${slug}-pune`,
          label: `Flats in ${area?.name || slug}`,
        };
      }),
      ...match.guide.relatedCategoryPaths.slice(0, 4).map((p) => {
        const cat = SEO_CATEGORY_PAGES.find((c) => c.path === p);
        return { href: p, label: cat?.h1 || p };
      }),
    ];

    graph.push(
      {
        '@type': 'Article',
        headline: match.guide.title,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        dateModified: match.guide.updatedAt,
        datePublished: match.guide.updatedAt,
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        author: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
        publisher: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
        image: ogImage,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Pune Rental Guides',
            item: `${DEFAULT_CANONICAL_ORIGIN}/guides`,
          },
          { '@type': 'ListItem', position: 3, name: match.guide.title, item: canonicalUrl },
        ],
      }
    );
  } else {
    title = `Pune Rental & Roommate Guides | ${SITE_NAME}`;
    description =
      'Practical tenant, flatmate, and owner guides for renting 1RK, 1BHK & 2BHK flats and finding roommates across Pune on WithBroker Pune.';
    h1 = 'Pune Rental & Roommate Guides';
    intro = description;
    extraBodyHtml = `<section><h2>All Guides</h2><ul>${SEO_GUIDES.map(
      (g) =>
        `<li><a href="${escapeHtmlAttr(g.path)}"><strong>${escapeHtmlAttr(g.title)}</strong></a> — ${escapeHtmlAttr(g.readTime)}<br />${escapeHtmlAttr(g.description)}</li>`
    ).join('')}</ul></section>`;
    extraLinks = [
      { href: '/flats-for-rent-in-pune', label: 'Flats for Rent in Pune' },
      { href: '/roommates-in-pune', label: 'Roommates in Pune' },
      { href: '/owner-add-property', label: 'List Your Property Free' },
    ];

    graph.push(
      {
        '@type': 'CollectionPage',
        name: h1,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: h1, item: canonicalUrl },
        ],
      }
    );
  }

  if (faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
      mainEntity: faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  const jsonLdString = safeJsonLd({
    '@context': 'https://schema.org',
    '@graph': graph,
  });

  let robotsDirective = 'index, follow, max-image-preview:large';
  if (match.type === 'location') {
    if (match.variant === 'rooms' || match.variant === 'shared-room') {
      robotsDirective = 'noindex, follow';
    } else if (typeof options?.isIndexable === 'boolean') {
      robotsDirective = options.isIndexable
        ? 'index, follow, max-image-preview:large'
        : 'noindex, follow';
    } else if (match.variant === 'flats' && options?.matchedProperties) {
      robotsDirective =
        options.matchedProperties.length > 0
          ? 'index, follow, max-image-preview:large'
          : 'noindex, follow';
    } else if (match.variant === 'roommates' && options?.matchedRoommates) {
      robotsDirective =
        options.matchedRoommates.length > 0
          ? 'index, follow, max-image-preview:large'
          : 'noindex, follow';
    }
  }

  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(robotsDirective)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(h1)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(h1)}" />`,
    `<script type="application/ld+json">${jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
  } else {
    html = `${headTags}\n${html}`;
  }

  const linksHtml = extraLinks
    .map((l) => `<li><a href="${escapeHtmlAttr(l.href)}">${escapeHtmlAttr(l.label)}</a></li>`)
    .join('');

  const faqHtml =
    faqs.length > 0
      ? `<section><h2>Frequently Asked Questions</h2>${faqs
          .map(
            (f) =>
              `<h3>${escapeHtmlAttr(f.question)}</h3><p>${escapeHtmlAttr(f.answer)}</p>`
          )
          .join('')}</section>`
      : '';

  const ssrMainBody = `<main style="max-width:860px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / ${escapeHtmlAttr(h1)}</nav>
        <h1>${escapeHtmlAttr(h1)}</h1>
        <p>${escapeHtmlAttr(intro)}</p>
        ${extraBodyHtml}
        ${faqHtml}
        ${linksHtml ? `<section><h2>Related Pune Rental Pages</h2><ul>${linksHtml}</ul></section>` : ''}
      </main>`;

  return replaceSsrRootContent(html, ssrMainBody);
}

/**
 * Fetches live active properties & roommates from Firestore (cached 60s) so locality SSR pages
 * can index only populated primary pages and embed genuine area-specific rental data.
 */
export async function fetchActiveSeoInventory(
  deadlineMs = createRequestDeadline()
): Promise<ActiveSeoInventory> {
  const now = Date.now();
  if (cachedSeoInventory && cachedSeoInventory.expiresAt > now) {
    return cachedSeoInventory.data;
  }

  const runQuery = async (collection: string, structuredQuery: Record<string, unknown>) => {
    const attemptTimeoutMs = computeAttemptTimeoutMs(deadlineMs, FIRESTORE_PER_ATTEMPT_TIMEOUT_MS);
    if (attemptTimeoutMs < 200) {
      logSsrEvent('warn', 'inventory_query_skipped_budget', {
        collection,
        remainingMs: getRemainingBudgetMs(deadlineMs),
      });
      return null;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), attemptTimeoutMs);
    try {
      const res = await fetch(buildFirestoreRunQueryUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ structuredQuery }),
        signal: controller.signal,
      });
      if (!res.ok) {
        logSsrEvent('warn', 'inventory_query_non_ok', {
          collection,
          status: res.status,
        });
        return null;
      }
      const json = (await res.json()) as unknown;
      return Array.isArray(json)
        ? (json as Array<{ document?: FirestoreRestDoc }>)
        : null;
    } catch (err) {
      logSsrEvent('warn', 'inventory_query_error', {
        collection,
        errorType: err instanceof Error ? err.name : 'network_error',
      });
      return null;
    } finally {
      clearTimeout(timeout);
    }
  };

  const [propRows, rmRows] = await Promise.all([
    runQuery('public_properties', {
      select: {
        fields: [
          { fieldPath: 'propertyCode' },
          { fieldPath: 'title' },
          { fieldPath: 'propertyType' },
          { fieldPath: 'locality' },
          { fieldPath: 'subLocality' },
          { fieldPath: 'localitySlug' },
          { fieldPath: 'publicAreaNote' },
          { fieldPath: 'monthlyRent' },
          { fieldPath: 'furnishing' },
          { fieldPath: 'availabilityLabel' },
          { fieldPath: 'workflowStatus' },
        ],
      },
      from: [{ collectionId: 'public_properties' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'workflowStatus' },
          op: 'EQUAL',
          value: { stringValue: 'Available' },
        },
      },
      limit: 500,
    }),
    runQuery('public_roommates', {
      select: {
        fields: [
          { fieldPath: 'listingCode' },
          { fieldPath: 'roomType' },
          { fieldPath: 'flatOccupancy' },
          { fieldPath: 'location' },
          { fieldPath: 'localitySlug' },
          { fieldPath: 'publicBuildingName' },
          { fieldPath: 'rent' },
          { fieldPath: 'preferredGender' },
          { fieldPath: 'peopleRequired' },
          { fieldPath: 'furnishing' },
          { fieldPath: 'description' },
          { fieldPath: 'status' },
          { fieldPath: 'expiresAt' },
        ],
      },
      from: [{ collectionId: 'public_roommates' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'Active' },
        },
      },
      limit: 500,
    }),
  ]);

  if (!propRows && !rmRows) {
    return {
      properties: SAMPLE_PROPERTIES.filter(
        (p) => p.listingStatus === 'active' && p.availabilityLabel !== 'Rented Out'
      ),
      roommates: BASELINE_ROOMMATE_LISTINGS.filter((r) => r.status === 'Active'),
      source: 'fallback',
    };
  }

  const properties: PropertyListing[] = [];
  if (propRows) {
    for (const row of propRows) {
      const doc = row.document;
      if (!doc?.fields) continue;
      const fields = doc.fields;
      const workflowStatus = getString(fields, 'workflowStatus');
      const availabilityLabel = getString(fields, 'availabilityLabel') || 'Available';
      if (workflowStatus !== 'Available' || availabilityLabel === 'Rented Out') continue;
      const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
      const propertyCode = getString(fields, 'propertyCode') || fallbackId;
      if (!VALID_ID_RE.test(propertyCode)) continue;
      properties.push({
        id: propertyCode,
        propertyCode,
        title: getString(fields, 'title') || 'Rental Flat in Pune',
        propertyType: (getString(fields, 'propertyType') || '1BHK') as PropertyType,
        locality: getString(fields, 'locality') || 'Pune',
        subLocality: getString(fields, 'subLocality'),
        localitySlug: getString(fields, 'localitySlug'),
        publicAreaNote: getString(fields, 'publicAreaNote'),
        coordinates: { lat: 18.55, lng: 73.92 },
        monthlyRent: Math.round(getNumber(fields, 'monthlyRent')),
        securityDeposit: null,
        brokerageStatus: 'Applicable',
        brokerageAmount: 0,
        furnishing: (getString(fields, 'furnishing') || 'Semi-Furnished') as FurnishingStatus,
        bathroomType: '',
        parking: '',
        waterAvailability: '',
        liftAvailability: '',
        suitableFor: 'Family / Bachelors',
        availableFrom: 'Immediate',
        availabilityLabel: 'Available',
        listingStatus: 'active',
        workflowStatus: 'Available',
        isDemoListing: false,
        shortDescription: '',
        fullDescription: '',
        additionalNotes: '',
        facilities: [],
        images: [],
      });
    }
  } else {
    properties.push(
      ...SAMPLE_PROPERTIES.filter(
        (p) => p.listingStatus === 'active' && p.availabilityLabel !== 'Rented Out'
      )
    );
  }

  const roommateMap = new Map<string, PublicRoommateListing>();
  for (const baseRm of BASELINE_ROOMMATE_LISTINGS) {
    if (baseRm.status === 'Active') {
      roommateMap.set(baseRm.listingCode, baseRm);
    }
  }
  if (rmRows) {
    for (const row of rmRows) {
      const doc = row.document;
      if (!doc?.fields) continue;
      const fields = doc.fields;
      if (getString(fields, 'status') !== 'Active') continue;
      const expiresIso = fields.expiresAt?.timestampValue || getString(fields, 'expiresAt');
      if (expiresIso) {
        const expMs = Date.parse(expiresIso);
        if (Number.isFinite(expMs) && expMs <= now) continue;
      }
      const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
      const listingCode = getString(fields, 'listingCode') || fallbackId;
      if (!VALID_ID_RE.test(listingCode)) continue;
      roommateMap.set(listingCode, {
        id: listingCode,
        listingCode,
        userId: 'public',
        listingType: 'have_room',
        flatOccupancy:
          (getString(fields, 'flatOccupancy') as PublicRoommateListing['flatOccupancy']) ||
          'Pre-Occupied Flat',
        posterFirstName: 'Resident',
        gender: 'Prefer not to say',
        age: null,
        occupation: 'Working Professional',
        roomType: (getString(fields, 'roomType') || 'Room') as RoommateRoomType,
        location: getString(fields, 'location') || 'Pune',
        localitySlug: getString(fields, 'localitySlug'),
        publicBuildingName: getString(fields, 'publicBuildingName') || null,
        showExactAddress: false,
        showPublicContact: false,
        publicWhatsappNumber: null,
        rent: Math.round(getNumber(fields, 'rent')),
        deposit: 0,
        brokerage: 0,
        furnishing: (getString(fields, 'furnishing') || 'Semi-Furnished') as RoommateFurnishing,
        availableFrom: '',
        existingRoommates: 1,
        peopleRequired: Math.max(1, Math.round(getNumber(fields, 'peopleRequired') || 1)),
        preferredGender: (getString(fields, 'preferredGender') || 'Any') as PreferredGender,
        preferredOccupation: 'Any',
        preferredAgeRange: null,
        foodPreference: null,
        smokingPreference: null,
        description: getString(fields, 'description'),
        images: [],
        status: 'Active',
        createdAt: '',
        approvedAt: null,
        updatedAt: '',
        expiresAt: expiresIso || '',
      });
    }
  }

  const data: ActiveSeoInventory = {
    properties,
    roommates: Array.from(roommateMap.values()),
    source: 'firestore',
  };
  cachedSeoInventory = {
    expiresAt: now + INVENTORY_CACHE_TTL_MS,
    data,
  };
  return data;
}

/**
 * Renders any SEO landing page with live Pune inventory injected so locality pages
 * only index when active properties/roommates exist and duplicate sub-variants stay noindex.
 */
export async function renderSeoLandingHtmlWithLiveInventory(
  baseHtml: string,
  pathname: string,
  origin: string,
  deadlineMs = createRequestDeadline()
): Promise<string | null> {
  const match = resolveSeoLandingRoute(pathname);
  if (!match) return null;

  if (
    match.type === 'about' ||
    match.type === 'contact' ||
    match.type === 'faq' ||
    match.type === 'privacy-policy' ||
    match.type === 'terms' ||
    match.type === 'data-deletion' ||
    match.type === 'guides-index'
  ) {
    return injectSeoLandingIntoHtml(baseHtml, pathname, origin);
  }

  const inventory = await fetchActiveSeoInventory(deadlineMs);

  if (match.type === 'location') {
    const matchedProperties = inventory.properties.filter((p) =>
      propertyMatchesSeoArea(p, match.area)
    );
    const matchedRoommates = inventory.roommates.filter((r) =>
      roommateMatchesSeoArea(r, match.area)
    );
    const isIndexable =
      match.variant === 'flats'
        ? matchedProperties.length > 0
        : match.variant === 'roommates'
          ? matchedRoommates.length > 0
          : false;

    return injectSeoLandingIntoHtml(baseHtml, pathname, origin, {
      matchedProperties,
      matchedRoommates,
      isIndexable,
    });
  }

  if (match.type === 'category') {
    return injectSeoLandingIntoHtml(baseHtml, pathname, origin, {
      matchedProperties: inventory.properties,
      matchedRoommates: inventory.roommates,
    });
  }

  // Guide pages receive relevant properties from the guide's related areas (or active Pune catalog)
  const guideAreaProps = inventory.properties.filter((p) =>
    match.guide.relatedAreaSlugs.some((slug) => {
      const area = PUNE_SEO_AREAS.find((a) => a.slug === slug);
      return area ? propertyMatchesSeoArea(p, area) : false;
    })
  );
  return injectSeoLandingIntoHtml(baseHtml, pathname, origin, {
    matchedProperties: guideAreaProps.length > 0 ? guideAreaProps : inventory.properties,
    matchedRoommates: inventory.roommates,
  });
}

/**
 * Injects `noindex, nofollow` tags for private/admin/utility routes (`/admin`, `/my-roommates`).
 */
export function injectNoIndexIntoHtml(
  baseHtml: string,
  title: string,
  description: string
): string {
  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="robots" content="noindex, nofollow" />`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
  } else {
    html = `${headTags}\n${html}`;
  }
  return html;
}

/**
 * Injects self-referencing canonical, Open Graph, Twitter Card, and Schema.org metadata
 * for the public `/owner-add-property` submission page so SSR HTML matches client-side metadata.
 */
export function injectOwnerFormIntoHtml(baseHtml: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const title = 'Add Your Rental Property Free in Pune | WithBroker';
  const description =
    'Flat owners in Pune can submit their 1RK, 1BHK, 2BHK, or 3BHK rental property for free on WithBroker — fast submission with no login required.';
  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}/owner-add-property`;
  const ogImage = `${cleanOrigin || DEFAULT_CANONICAL_ORIGIN}/assets/properties/flat-1/photo-1.jpeg`;

  const jsonLdString = safeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      ...buildCoreEntityGraph(),
      {
        '@type': 'WebPage',
        name: title,
        description,
        url: canonicalUrl,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${DEFAULT_CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Add Your Rental Property', item: canonicalUrl },
        ],
      },
    ],
  });

  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="List your rental flat free on WithBroker Pune" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta name="twitter:image:alt" content="List your rental flat free on WithBroker Pune" />`,
    `<script type="application/ld+json">${jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
  } else {
    html = `${headTags}\n${html}`;
  }

  const ssrMainBody = `<main style="max-width:860px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / Add Your Rental Property</nav>
        <h1>Add Your Rental Property Free in Pune</h1>
        <p>${escapeHtmlAttr(description)}</p>
        <section><h2>How Free Property Listing Works</h2><ol>
          <li>Enter property configuration (1RK, 1BHK, 2BHK, or 3BHK), locality, rent, deposit, and furnishing status.</li>
          <li>Upload genuine flat photos and optional walkthrough video.</li>
          <li>Submit with zero login required. WithBroker reviews every listing before it goes live on www.withbrokers.in.</li>
        </ol></section>
        <section><h2>Why Pune Owners List With WithBroker</h2><ul>
          <li>Free listing submission for residential owners across Pune.</li>
          <li>Privacy-conscious publishing: owner contact numbers are never displayed publicly on listing pages.</li>
          <li>Dedicated shareable property URLs for WhatsApp and social sharing.</li>
        </ul></section>
        <section><h2>Owner Submission FAQ</h2>
          <h3>Do I need to create an account to list my flat?</h3><p>No login is required to submit a rental property using this form.</p>
          <h3>Are my personal phone numbers made public?</h3><p>No. Public listing pages never expose owner phone numbers or private email addresses.</p>
        </section>
        <p><a href="/list-your-property-in-pune">Learn how listing works</a> · <a href="/flats-for-rent-in-pune">Browse Pune flats</a> · <a href="/guides">Pune Rental Guides</a> · <a href="/contact">Contact Us</a></p>
      </main>`;

  return replaceSsrRootContent(html, ssrMainBody);
}

const KNOWN_SPA_UTILITY_HUBS: Record<
  string,
  { canonicalPath: string; robots: string; title: string; h1: string; description: string }
> = {
  '/': {
    canonicalPath: '/',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    title: HOMEPAGE_SEO_TITLE,
    h1: 'Flats for Rent in Pune | Rooms & Roommates | WithBroker Pune',
    description: HOMEPAGE_SEO_DESCRIPTION,
  },
  '/flats': {
    canonicalPath: '/flats-for-rent-in-pune',
    robots: 'noindex, follow',
    title: 'Flats for Rent in Pune | WithBroker Pune',
    h1: 'Flats for Rent in Pune',
    description: HOMEPAGE_SEO_DESCRIPTION,
  },
  '/areas': {
    canonicalPath: '/flats-for-rent-in-pune',
    robots: 'noindex, follow',
    title: 'Pune Rental Localities | WithBroker Pune',
    h1: 'Explore Pune Rental Localities',
    description: HOMEPAGE_SEO_DESCRIPTION,
  },
  '/roommates': {
    canonicalPath: '/roommates-in-pune',
    robots: 'noindex, follow',
    title: 'Roommates & Flatmates in Pune | WithBroker Pune',
    h1: 'Roommates & Flatmates in Pune',
    description: 'Find verified roommates and shared flats across Pune on WithBroker Pune.',
  },
  '/find-roommate': {
    canonicalPath: '/roommates-in-pune',
    robots: 'noindex, follow',
    title: 'Find a Roommate in Pune | WithBroker Pune',
    h1: 'Find a Roommate in Pune',
    description: 'Find verified roommates and shared flats across Pune on WithBroker Pune.',
  },
  '/add-property': {
    canonicalPath: '/list-your-property-in-pune',
    robots: 'noindex, follow',
    title: 'Add Rental Property in Pune | WithBroker Pune',
    h1: 'List Your Rental Property in Pune',
    description: 'Submit your 1RK, 1BHK, 2BHK, or 3BHK rental property on WithBroker Pune.',
  },
  '/post-roommate': {
    canonicalPath: '/post-roommate-requirement-pune',
    robots: 'noindex, follow',
    title: 'Post Roommate Vacancy in Pune | WithBroker Pune',
    h1: 'Post a Roommate Requirement in Pune',
    description: 'Post your shared room or flatmate vacancy in Pune for free on WithBroker Pune.',
  },
};

/**
 * Injects clean metadata and SSR content for `/` and known SPA utility paths (`/flats`, `/roommates`, etc.),
 * returning `null` for unknown URLs so callers return a real HTTP 404.
 */
export function injectSpaRouteIntoHtml(
  baseHtml: string,
  pathname: string,
  origin: string,
  inventory?: ActiveSeoInventory
): string | null {
  const cleanPath = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  const cfg = KNOWN_SPA_UTILITY_HUBS[cleanPath];
  if (!cfg) return null;

  const cleanOrigin = origin.replace(/\/+$/, '');
  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}${cfg.canonicalPath}`;
  const ogImage = `${cleanOrigin || DEFAULT_CANONICAL_ORIGIN}/assets/properties/flat-1/photo-1.jpeg`;

  const headTags = [
    `<title>${escapeHtmlAttr(cfg.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(cfg.description)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(cfg.robots)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(cfg.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(cfg.description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(cfg.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(cfg.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
  } else {
    html = `${headTags}\n${html}`;
  }

  let dynamicHomeSections = '';
  if (cleanPath === '/' && inventory) {
    const populatedAreas = PUNE_SEO_AREAS.filter((area) =>
      inventory.properties.some((p) => propertyMatchesSeoArea(p, area))
    );
    const featuredProps = inventory.properties.slice(0, 6);
    const featuredRms = inventory.roommates.slice(0, 4);

    if (featuredProps.length > 0) {
      dynamicHomeSections += `<section><h2>Active Rental Flats in Pune</h2><ul>${featuredProps
        .map(
          (p) =>
            `<li><a href="/property/${encodeURIComponent(p.propertyCode)}">${escapeHtmlAttr(
              truncateAtWordBoundary(p.title, 70)
            )}</a> — ${escapeHtmlAttr(formatInrPlain(p.monthlyRent))}/month · ${escapeHtmlAttr(
              extractCleanPrimaryLocality(p.locality, p.subLocality)
            )}</li>`
        )
        .join('')}</ul></section>`;
    }
    if (populatedAreas.length > 0) {
      dynamicHomeSections += `<section><h2>Popular Pune Localities with Live Flats</h2><ul>${populatedAreas
        .slice(0, 12)
        .map(
          (a) =>
            `<li><a href="/flats-for-rent-in-${escapeHtmlAttr(a.slug)}-pune">Flats for Rent in ${escapeHtmlAttr(a.name)}, Pune</a></li>`
        )
        .join('')}</ul></section>`;
    }
    if (featuredRms.length > 0) {
      dynamicHomeSections += `<section><h2>Active Roommate Vacancies in Pune</h2><ul>${featuredRms
        .map(
          (rm) =>
            `<li><a href="/roommate/${encodeURIComponent(rm.listingCode)}">${escapeHtmlAttr(
              `${rm.peopleRequired} ${rm.preferredGender === 'Any' ? 'Roommate' : `${rm.preferredGender} Roommate`} Needed (${rm.roomType})`
            )}</a> — ${escapeHtmlAttr(formatInrPlain(rm.rent))}/person · ${escapeHtmlAttr(
              extractCleanPrimaryLocality(rm.location, rm.publicBuildingName)
            )}</li>`
        )
        .join('')}</ul></section>`;
    }
  }

  const ssrMainBody = `<main style="max-width:860px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <h1>${escapeHtmlAttr(cfg.h1)}</h1>
        <p>${escapeHtmlAttr(cfg.description)}</p>
        ${dynamicHomeSections}
        <section><h2>Explore Pune Rental Categories</h2><p><a href="/flats-for-rent-in-pune">Flats for Rent in Pune</a> · <a href="/1bhk-flats-for-rent-in-pune">1BHK Flats</a> · <a href="/2bhk-flats-for-rent-in-pune">2BHK Flats</a> · <a href="/rooms-for-rent-in-pune">Rooms &amp; 1RK</a> · <a href="/roommates-in-pune">Roommates in Pune</a> · <a href="/owner-add-property">List Property Free</a> · <a href="/guides">Pune Rental Guides</a> · <a href="/about">About</a> · <a href="/contact">Contact</a></p></section>
      </main>`;

  return replaceSsrRootContent(html, ssrMainBody);
}

/**
 * Generates an HTTP 404 HTML response with `noindex, nofollow` and NO homepage canonical tag
 * (never emits meta refresh redirects or masks missing pages with fake 200 homepage metadata).
 */
export function buildNotFoundHtml(
  baseHtml: string | null,
  _origin: string,
  requestedLabel = 'This page'
): string {
  const title = 'Listing or Page Not Found (404) | WithBroker Pune';
  const description =
    'The requested rental property, roommate listing, or page could not be found on WithBroker Pune.';

  const ssrMainBody = `<main style="max-width:760px;margin:3rem auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#140A29;line-height:1.6;">
        <h1>404 — Page Not Found</h1>
        <p>${escapeHtmlAttr(requestedLabel)} is no longer available or does not exist on WithBroker Pune.</p>
        <p><a href="/flats-for-rent-in-pune">Browse Flats for Rent in Pune</a> · <a href="/roommates-in-pune">Browse Roommates in Pune</a> · <a href="/">Go to WithBroker Pune Home</a></p>
      </main>`;

  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="robots" content="noindex, nofollow" />`,
  ].join('\n    ');

  if (baseHtml) {
    let html = stripExistingSeoHeadTags(baseHtml);
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${headTags}`);
    } else {
      html = `${headTags}\n${html}`;
    }
    return replaceSsrRootContent(html, ssrMainBody);
  }

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${headTags}
  </head>
  <body class="bg-[#F9F7FD] text-[#140A29]">
    <div id="root">${ssrMainBody}</div>
  </body>
</html>`;
}

/**
 * Fallback HTML when `dist/index.html` cannot be read from disk in a serverless runtime:
 * serves complete Open Graph metadata, JSON-LD, canonical URL, and semantic #root HTML.
 */
export function buildStandalonePropertyFallbackHtml(
  property: OgPropertyData | null,
  origin: string,
  propertyId: string
): string {
  if (!property) {
    return buildNotFoundHtml(null, origin, `Property ${propertyId || ''}`.trim());
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  const meta = buildPropertyOgMetadata(property, cleanOrigin);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlAttr(meta.titleTag)}</title>
    <meta name="description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta name="robots" content="${escapeHtmlAttr(meta.robotsContent)}" />
    <link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:locale" content="en_IN" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <meta property="og:description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtmlAttr(property.title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta name="twitter:image:alt" content="${escapeHtmlAttr(property.title)}" />
    <script type="application/ld+json">${meta.jsonLdString}</script>
  </head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#140A29;">
    <div id="root"><main style="max-width:780px;margin:2rem auto;padding:1rem;">
      <h1>${escapeHtmlAttr(property.title)}</h1>
      <p>${escapeHtmlAttr(meta.ogDescription)}</p>
      <p><a href="${escapeHtmlAttr(meta.ogUrl)}">View listing details on WithBroker Pune</a> · <a href="/flats-for-rent-in-pune">Explore more Pune rental flats</a></p>
    </main></div>
  </body>
</html>`;
}

export function buildStandaloneRoommateFallbackHtml(
  roommate: OgRoommateData | null,
  origin: string,
  roommateCode: string
): string {
  if (!roommate) {
    return buildNotFoundHtml(null, origin, `Roommate listing ${roommateCode || ''}`.trim());
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  const meta = buildRoommateOgMetadata(roommate, cleanOrigin);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlAttr(meta.titleTag)}</title>
    <meta name="description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta name="robots" content="${escapeHtmlAttr(meta.robotsContent)}" />
    <link rel="canonical" href="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:locale" content="en_IN" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <meta property="og:description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />
    <meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />
    <meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.ogTitle)}" />
    <script type="application/ld+json">${meta.jsonLdString}</script>
  </head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#140A29;">
    <div id="root"><main style="max-width:780px;margin:2rem auto;padding:1rem;">
      <h1>${escapeHtmlAttr(meta.ogTitle)}</h1>
      <p>${escapeHtmlAttr(meta.ogDescription)}</p>
      <p><a href="${escapeHtmlAttr(meta.ogUrl)}">View roommate listing on WithBroker Pune</a> · <a href="/roommates-in-pune">Explore more roommates in Pune</a></p>
    </main></div>
  </body>
</html>`;
}

/**
 * Resolves the production built `dist/index.html` from bundled lambda files or edge fallback fetch.
 * Rejects dev `index.html` referencing `/src/main.tsx` so production SSR never emits broken script tags.
 */
export async function getProductionSpaHtml(
  origin: string,
  deadlineMs = createRequestDeadline()
): Promise<string | null> {
  if (cachedBuiltSpaHtml) return cachedBuiltSpaHtml;

  const diskCandidates = resolveWorkspaceCandidatePaths(path.join('dist', 'index.html'));
  for (const candidate of diskCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const content = fs.readFileSync(candidate, 'utf8');
        if (content.includes('<div id="root">') && !content.includes('/src/main.tsx')) {
          cachedBuiltSpaHtml = content;
          return content;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  const fetchTargets = Array.from(
    new Set(
      [
        cleanOrigin.startsWith('https://') ? `${cleanOrigin}/index.html` : '',
        `${DEFAULT_CANONICAL_ORIGIN}/index.html`,
      ].filter(Boolean)
    )
  );

  for (const targetUrl of fetchTargets) {
    const attemptTimeoutMs = computeAttemptTimeoutMs(deadlineMs, FIRESTORE_PER_ATTEMPT_TIMEOUT_MS);
    if (attemptTimeoutMs < 200) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), attemptTimeoutMs);
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        headers: { Accept: 'text/html' },
        signal: controller.signal,
      });
      if (res.ok) {
        const text = await res.text();
        if (text.includes('<div id="root">') && !text.includes('/src/main.tsx')) {
          cachedBuiltSpaHtml = text;
          return text;
        }
      }
    } catch {
      // Try next target
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}

/**
 * Reads the built SPA `dist/index.html` safely when available on disk.
 */
export function readBuiltIndexHtml(): string | null {
  const candidates = [
    ...resolveWorkspaceCandidatePaths(path.join('dist', 'index.html')),
    path.resolve(process.cwd(), 'index.html'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const content = fs.readFileSync(candidate, 'utf8');
        if (content.includes('<div id="root">')) {
          return content;
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

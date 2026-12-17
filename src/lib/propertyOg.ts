import fs from 'node:fs';
import path from 'node:path';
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
  FAQ_PAGE_META,
  OFFICIAL_FAQ_ITEMS,
  PUNE_SEO_AREAS,
  SEO_CATEGORY_PAGES,
  SEO_GUIDES,
  buildLocationSeoCopy,
  extractPropertyCodeFromSlug,
  extractRoommateCodeFromSlug,
  resolveSeoLandingRoute,
} from '../data/seoCatalog.ts';

const DEFAULT_FIREBASE_PROJECT_ID = 'arcane-fort-qvc14';
const DEFAULT_FIREBASE_DATABASE_ID = 'ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c';

interface RuntimeFirebaseConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

let cachedFirebaseConfig: RuntimeFirebaseConfig | null = null;

function loadFirebaseConfig(): RuntimeFirebaseConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
  ];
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
  furnishing: string;
  availabilityLabel: string;
  workflowStatus: string;
  shortDescription: string;
  fullDescription: string;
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

async function fetchFirestoreDocument(
  collectionName: string,
  docId: string
): Promise<FirestoreRestDoc | null> {
  const url = buildFirestoreDocUrl(collectionName, docId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as FirestoreRestDoc;
    return data?.fields ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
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

  return {
    propertyCode: getString(fields, 'propertyCode') || docId,
    title: getString(fields, 'title') || 'Rental Flat in Pune',
    propertyType: getString(fields, 'propertyType') || 'Flat',
    locality,
    subLocality,
    monthlyRent: Math.round(getNumber(fields, 'monthlyRent')),
    furnishing: getString(fields, 'furnishing') || 'Unfurnished',
    availabilityLabel:
      getString(fields, 'availabilityLabel') ||
      (workflowStatus === 'Rented' ? 'Rented Out' : 'Available'),
    workflowStatus,
    shortDescription: getString(fields, 'shortDescription'),
    fullDescription: getString(fields, 'fullDescription'),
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
    furnishing: matched.furnishing,
    availabilityLabel: matched.availabilityLabel,
    workflowStatus,
    shortDescription: matched.shortDescription,
    fullDescription: matched.fullDescription,
    firstImage: matched.images[0] || '',
    updatedAtVersion: '',
  };
}

/**
 * Fetches an approved public property strictly from `/public_properties` (zero PII, zero Pending/Rejected).
 * Supports both canonical codes (`/property/WB-1001`) and descriptive slugs (`/property/1bhk-flat-wadgaon-sheri-WB-1001`).
 */
export async function fetchPublicPropertyForOg(rawId: string): Promise<OgPropertyData | null> {
  const extracted = extractPropertyCodeFromSlug(rawId);
  if (!VALID_ID_RE.test(extracted)) {
    return null;
  }

  // 1. Direct lookup in Firestore `/public_properties/{id}`
  const directDoc = await fetchFirestoreDocument('public_properties', extracted);
  if (directDoc) {
    const mapped = mapFirestoreDocToOg(extracted, directDoc);
    if (mapped) return mapped;
  }

  // 2. If user shared a legacy slug like `wb-flat-1`, map to its propertyCode (`WB-1001`) and check Firestore first
  const sampleMatch = findSampleFallback(extracted);
  if (sampleMatch) {
    if (sampleMatch.propertyCode !== extracted) {
      const codeDoc = await fetchFirestoreDocument('public_properties', sampleMatch.propertyCode);
      if (codeDoc) {
        const mapped = mapFirestoreDocToOg(sampleMatch.propertyCode, codeDoc);
        if (mapped) return mapped;
      }
    }
    return sampleMatch;
  }

  return null;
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
 * with fallback to baseline Pune roommate listings.
 */
export async function fetchPublicRoommateForOg(rawCode: string): Promise<OgRoommateData | null> {
  const extracted = extractRoommateCodeFromSlug(rawCode);
  if (!VALID_ID_RE.test(extracted)) {
    return null;
  }

  const normalized = extracted.toUpperCase();
  const directDoc =
    (await fetchFirestoreDocument('public_roommates', normalized)) ||
    (normalized !== extracted ? await fetchFirestoreDocument('public_roommates', extracted) : null);

  if (directDoc) {
    const mapped = mapFirestoreRoommateToOg(normalized, directDoc);
    if (mapped) return mapped;
  }

  return findBaselineRoommateFallback(extracted);
}

/**
 * Fetches raw image bytes for a public approved photo (`isPublic === true`) stored in Firestore `/property_photos`.
 */
export async function fetchPublicPhotoBytes(
  rawPhotoId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const photoId = String(rawPhotoId || '').trim();
  if (!VALID_PHOTO_ID_RE.test(photoId)) {
    return null;
  }

  const docData = await fetchFirestoreDocument('property_photos', photoId);
  if (!docData?.fields) return null;

  // Enforce public-only access strictly matching firestore.rules
  if (!getBoolean(docData.fields, 'isPublic')) {
    return null;
  }

  const dataUrl = getString(docData.fields, 'dataUrl');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return null;

  const mimeType = match[1];
  if (!ALLOWED_MIME_TYPES.has(mimeType)) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return null;
  }

  return { buffer, mimeType };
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

function replaceNoscriptFallback(html: string, semanticNoscriptHtml: string): string {
  const wrapped = `<noscript>\n      ${semanticNoscriptHtml}\n    </noscript>`;
  if (/<noscript>[\s\S]*?<\/noscript>/i.test(html)) {
    return html.replace(/<noscript>[\s\S]*?<\/noscript>/i, wrapped);
  }
  if (/<div\s+id=["']root["']\s*><\/div>/i.test(html)) {
    return html.replace(/<div\s+id=["']root["']\s*><\/div>/i, `<div id="root"></div>\n    ${wrapped}`);
  }
  return html;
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
  const rentFormatted = formatInrPlain(property.monthlyRent);
  const locationDisplay = property.locality.toLowerCase().includes('pune')
    ? property.locality
    : `${property.locality}, Pune`;

  const isRented =
    property.workflowStatus === 'Rented' || property.availabilityLabel === 'Rented Out';
  const statusPrefix = isRented ? '[Rented Out] ' : '';
  const ogTitle = `${statusPrefix}${property.title} – ${rentFormatted}/month | ${SITE_NAME}`;

  const snippetSource = (property.shortDescription || property.fullDescription || '').trim();
  const shortSummary =
    snippetSource.length > 130 ? `${snippetSource.slice(0, 127).trim()}...` : snippetSource;

  const ogDescription = [
    `Rent: ${rentFormatted}/month`,
    `Location: ${locationDisplay}`,
    shortSummary || `${property.furnishing} ${property.propertyType} listed on ${SITE_NAME}.`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 240);

  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}/property/${encodeURIComponent(property.propertyCode)}`;
  const imageUrl = resolveAbsoluteShareImageUrl(
    property.firstImage,
    cleanOrigin || DEFAULT_CANONICAL_ORIGIN,
    property.updatedAtVersion
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildCoreEntityGraph(),
      {
        '@type': 'RealEstateListing',
        name: property.title,
        description: ogDescription,
        image: imageUrl,
        url: canonicalUrl,
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        publisher: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#organization` },
        mainEntity: {
          '@type': 'Apartment',
          name: property.title,
          description: ogDescription,
          image: imageUrl,
          address: {
            '@type': 'PostalAddress',
            streetAddress: property.locality,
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
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${DEFAULT_CANONICAL_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Flats for Rent in Pune',
            item: `${DEFAULT_CANONICAL_ORIGIN}/flats-for-rent-in-pune`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: property.title,
            item: canonicalUrl,
          },
        ],
      },
    ],
  };

  return {
    titleTag: ogTitle,
    ogTitle,
    ogDescription,
    ogImage: imageUrl,
    ogUrl: canonicalUrl,
    robotsContent: isRented ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    jsonLdString: safeJsonLd(jsonLd),
  };
}

/**
 * Injects dynamic property Open Graph, Twitter Card, Canonical URL, Robots, and Schema.org JSON-LD tags
 * directly into the initial HTML `<head>` so search engines and WhatsApp/social crawlers
 * read the exact flat's photo, title, rent, and location without executing JavaScript.
 */
export function injectPropertyOgIntoHtml(
  baseHtml: string,
  property: OgPropertyData,
  origin: string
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
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(property.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(property.title)}" />`,
    `<script type="application/ld+json">${meta.jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${ogBlock}`);
  } else {
    html = `${ogBlock}\n${html}`;
  }

  const noscriptBody = `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif">
        <h1>${escapeHtmlAttr(property.title)}</h1>
        <p>${escapeHtmlAttr(meta.ogDescription)}</p>
        <p><a href="/flats-for-rent-in-pune">Explore more flats for rent in Pune</a> · <a href="/">WithBroker Pune Home</a> · <a href="/contact">Contact Us</a></p>
      </main>`;

  return replaceNoscriptFallback(html, noscriptBody);
}

export function buildRoommateOgMetadata(roommate: OgRoommateData, origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const rentFormatted = formatInrPlain(roommate.rent);
  const genderLabel =
    roommate.preferredGender === 'Any' ? 'Roommate' : `${roommate.preferredGender} Roommate`;
  const countLabel =
    roommate.peopleRequired > 1 ? `${roommate.peopleRequired} ${genderLabel}s` : `1 ${genderLabel}`;
  const locationDisplay = roommate.publicBuildingName
    ? `${roommate.publicBuildingName}, ${roommate.location}`
    : roommate.location;
  const locationWithCity = locationDisplay.toLowerCase().includes('pune')
    ? locationDisplay
    : `${locationDisplay}, Pune`;

  const isFilled = roommate.status === 'Fulfilled';
  const statusPrefix = isFilled ? '[Filled] ' : '';
  const ogTitle = `${statusPrefix}${countLabel} Required · ${roommate.roomType} – ${rentFormatted}/person | ${SITE_NAME}`;

  const snippetSource = (roommate.description || '').trim();
  const shortSummary =
    snippetSource.length > 125 ? `${snippetSource.slice(0, 122).trim()}...` : snippetSource;

  const ogDescription = [
    `Rent: ${rentFormatted}/person`,
    `Location: ${locationWithCity}`,
    shortSummary ||
      `${roommate.furnishing} ${roommate.flatOccupancy} (${roommate.roomType}) on ${SITE_NAME}.`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 240);

  const canonicalUrl = `${DEFAULT_CANONICAL_ORIGIN}/roommate/${encodeURIComponent(roommate.listingCode)}`;
  const imageUrl = resolveAbsoluteShareImageUrl(
    roommate.firstImage,
    cleanOrigin || DEFAULT_CANONICAL_ORIGIN,
    roommate.updatedAtVersion
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...buildCoreEntityGraph(),
      {
        '@type': 'Accommodation',
        name: `${countLabel} Required · ${roommate.roomType} in ${roommate.location}`,
        description: ogDescription,
        image: imageUrl,
        url: canonicalUrl,
        isPartOf: { '@id': `${DEFAULT_CANONICAL_ORIGIN}/#website` },
        address: {
          '@type': 'PostalAddress',
          streetAddress: locationDisplay,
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
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${DEFAULT_CANONICAL_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Roommates in Pune',
            item: `${DEFAULT_CANONICAL_ORIGIN}/roommates-in-pune`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${countLabel} Required in ${roommate.location}`,
            item: canonicalUrl,
          },
        ],
      },
    ],
  };

  return {
    titleTag: ogTitle,
    ogTitle,
    ogDescription,
    ogImage: imageUrl,
    ogUrl: canonicalUrl,
    robotsContent: isFilled ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    jsonLdString: safeJsonLd(jsonLd),
  };
}

export function injectRoommateOgIntoHtml(
  baseHtml: string,
  roommate: OgRoommateData,
  origin: string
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
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.ogUrl)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.ogDescription)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<script type="application/ld+json">${meta.jsonLdString}</script>`,
  ].join('\n    ');

  let html = stripExistingSeoHeadTags(baseHtml);

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${ogBlock}`);
  } else {
    html = `${ogBlock}\n${html}`;
  }

  const noscriptBody = `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif">
        <h1>${escapeHtmlAttr(meta.ogTitle)}</h1>
        <p>${escapeHtmlAttr(meta.ogDescription)}</p>
        <p><a href="/roommates-in-pune">Explore more roommates in Pune</a> · <a href="/">WithBroker Pune Home</a> · <a href="/contact">Contact Us</a></p>
      </main>`;

  return replaceNoscriptFallback(html, noscriptBody);
}

/**
 * Injects complete SSR SEO metadata, Open Graph/Twitter cards, Schema.org JSON-LD
 * (BreadcrumbList, FAQPage, Article / CollectionPage), and semantic `<noscript>` content
 * for all Pune SEO landing pages (20 areas × 4 intents, category/owner hubs, and 7 rental guides).
 */
export function injectSeoLandingIntoHtml(
  baseHtml: string,
  pathname: string,
  origin: string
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
  } else if (match.type === 'location') {
    const copy = buildLocationSeoCopy(match.area, match.variant);
    title = copy.title;
    description = copy.description;
    h1 = copy.h1;
    intro = `${match.area.intro} ${match.area.commuteNote}`;
    faqs = match.area.faqs;

    const parentPath =
      match.variant === 'roommates' || match.variant === 'shared-room'
        ? '/roommates-in-pune'
        : '/flats-for-rent-in-pune';
    const parentLabel =
      match.variant === 'roommates' || match.variant === 'shared-room'
        ? 'Roommates in Pune'
        : 'Flats for Rent in Pune';

    extraLinks = [
      { href: `/flats-for-rent-in-${match.area.slug}-pune`, label: `Flats in ${match.area.name}` },
      { href: `/rooms-for-rent-in-${match.area.slug}-pune`, label: `Rooms in ${match.area.name}` },
      { href: `/roommates-in-${match.area.slug}-pune`, label: `Roommates in ${match.area.name}` },
      { href: `/shared-room-in-${match.area.slug}-pune`, label: `Shared rooms in ${match.area.name}` },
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
    extraLinks = match.category.relatedPaths.map((p) => {
      const cat = SEO_CATEGORY_PAGES.find((c) => c.path === p);
      return { href: p, label: cat?.h1 || p };
    });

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
  } else if (match.type === 'guide') {
    ogType = 'article';
    title = match.guide.seoTitle;
    description = match.guide.description;
    h1 = match.guide.title;
    intro = match.guide.intro;
    faqs = match.guide.faqs;
    extraLinks = [
      { href: '/guides', label: 'All Pune Rental Guides' },
      ...match.guide.relatedAreaSlugs.map((slug) => {
        const area = PUNE_SEO_AREAS.find((a) => a.slug === slug);
        return {
          href: `/flats-for-rent-in-${slug}-pune`,
          label: `Flats in ${area?.name || slug}`,
        };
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
    extraLinks = SEO_GUIDES.map((g) => ({ href: g.path, label: g.title }));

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

  const headTags = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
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

  const noscriptBody = `<main style="max-width:860px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif;line-height:1.6">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / ${escapeHtmlAttr(h1)}</nav>
        <h1>${escapeHtmlAttr(h1)}</h1>
        <p>${escapeHtmlAttr(intro)}</p>
        ${extraBodyHtml}
        ${faqHtml}
        ${linksHtml ? `<section><h2>Related Pune Rental Pages</h2><ul>${linksHtml}</ul></section>` : ''}
      </main>`;

  return replaceNoscriptFallback(html, noscriptBody);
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

  const noscriptBody = `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / Add Your Rental Property</nav>
        <h1>Add Your Rental Property Free in Pune</h1>
        <p>${escapeHtmlAttr(description)}</p>
        <p><a href="/list-your-property-in-pune">Learn how listing works</a> · <a href="/flats-for-rent-in-pune">Browse Pune flats</a> · <a href="/contact">Contact Us</a></p>
      </main>`;

  return replaceNoscriptFallback(html, noscriptBody);
}

/**
 * Fallback HTML when `dist/index.html` cannot be read from disk in a serverless runtime:
 * serves complete Open Graph metadata to crawlers and immediately routes human visitors into the app.
 */
export function buildStandalonePropertyFallbackHtml(
  property: OgPropertyData | null,
  origin: string,
  propertyId: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const safeId = encodeURIComponent(propertyId);
  const redirectTarget = `${cleanOrigin}/?flat=${safeId}#flats`;

  if (!property) {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlAttr(HOMEPAGE_SEO_TITLE)}</title>
    <meta name="description" content="${escapeHtmlAttr(HOMEPAGE_SEO_DESCRIPTION)}" />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${DEFAULT_CANONICAL_ORIGIN}/" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:locale" content="en_IN" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtmlAttr(HOMEPAGE_SEO_TITLE)}" />
    <meta property="og:description" content="${escapeHtmlAttr(HOMEPAGE_SEO_DESCRIPTION)}" />
    <meta property="og:image" content="${escapeHtmlAttr(`${DEFAULT_CANONICAL_ORIGIN}/assets/properties/flat-1/photo-1.jpeg`)}" />
    <meta property="og:url" content="${DEFAULT_CANONICAL_ORIGIN}/" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta http-equiv="refresh" content="0;url=${escapeHtmlAttr(cleanOrigin)}" />
  </head>
  <body>
    <script>window.location.replace(${JSON.stringify(cleanOrigin)});</script>
  </body>
</html>`;
  }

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
    <meta http-equiv="refresh" content="0;url=${escapeHtmlAttr(redirectTarget)}" />
  </head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#090A14;">
    <p>Opening <strong>${escapeHtmlAttr(property.title)}</strong> on ${escapeHtmlAttr(SITE_NAME)}…</p>
    <p><a href="${escapeHtmlAttr(redirectTarget)}">Click here if not redirected automatically</a></p>
    <script>window.location.replace(${JSON.stringify(redirectTarget)});</script>
  </body>
</html>`;
}

/**
 * Reads the built SPA `dist/index.html` safely when available on disk.
 */
export function readBuiltIndexHtml(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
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

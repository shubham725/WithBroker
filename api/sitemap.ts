import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  PUNE_SEO_AREAS,
  SEO_CATEGORY_PAGES,
  SEO_GUIDES,
  STATIC_SEO_LASTMOD,
  propertyMatchesSeoArea,
  roommateMatchesSeoArea,
} from '../src/data/seoCatalog.ts';
import { SAMPLE_PROPERTIES } from '../src/data/properties.ts';
import { BASELINE_ROOMMATE_LISTINGS } from '../src/data/roommates.ts';
import { isNonCanonicalVercelHost } from '../src/lib/propertyOg.ts';
import type { FurnishingStatus, PropertyListing, PropertyType } from '../src/types/property.ts';
import type {
  PreferredGender,
  PublicRoommateListing,
  RoommateFurnishing,
  RoommateRoomType,
} from '../src/types/roommate.ts';

export const CANONICAL_ORIGIN = 'https://www.withbrokers.in';
const DEFAULT_PROJECT_ID = 'arcane-fort-qvc14';
const DEFAULT_DATABASE_ID = 'ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c';
const __MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export const BASELINE_PROPERTY_CODES = [
  'WB-1001',
  'WB-1002',
  'WB-1003',
  'WB-1005',
  'WB-1008',
] as const;

export const BASELINE_ROOMMATE_CODES = ['WB-RM-1001'] as const;

export interface FirestoreFieldValue {
  stringValue?: string;
  timestampValue?: string;
}

export interface FirestoreRunQueryRow {
  document?: {
    name?: string;
    updateTime?: string;
    fields?: Record<string, FirestoreFieldValue>;
  };
}

export interface SitemapEntry {
  code: string;
  lastmod: string;
}

export interface BuildSitemapOptions {
  properties: SitemapEntry[];
  roommates: SitemapEntry[];
  activeLocationPaths?: string[];
  locationLastmodMap?: Record<string, string>;
  staticLastmod?: string;
  today?: string;
  includeBaselineFallback?: boolean;
  includeBaselineRoommates?: boolean;
}

const SITEMAP_TOTAL_BUDGET_MS = 5500;
const SITEMAP_PER_ATTEMPT_TIMEOUT_MS = 2500;
let lastKnownGoodSitemap: { xml: string; savedAtMs: number } | null = null;
const MAX_STALE_SITEMAP_AGE_MS = 6 * 60 * 60 * 1000;

export function resetSitemapLastKnownGoodCacheForTest(): void {
  lastKnownGoodSitemap = null;
}

const VALID_CODE_PATTERN = /^[A-Za-z0-9_-]{3,48}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function loadFirebaseConfig(): { projectId: string; databaseId: string; apiKey: string } {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    path.resolve(__MODULE_DIR, '..', 'firebase-applet-config.json'),
    path.resolve(__MODULE_DIR, '..', '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
          apiKey?: string;
        };
        return {
          projectId: parsed.projectId || DEFAULT_PROJECT_ID,
          databaseId: parsed.firestoreDatabaseId || DEFAULT_DATABASE_ID,
          apiKey: parsed.apiKey || '',
        };
      }
    } catch {
      // Fallback to defaults below
    }
  }
  return {
    projectId: DEFAULT_PROJECT_ID,
    databaseId: DEFAULT_DATABASE_ID,
    apiKey: '',
  };
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeLastmod(raw: string | undefined, fallback = ''): string {
  if (!raw) return fallback;
  const candidate = raw.trim().slice(0, 10);
  return ISO_DATE_PATTERN.test(candidate) ? candidate : fallback;
}

export function pickLatestIsoDate(dates: Array<string | undefined>): string {
  let latest = '';
  for (const raw of dates) {
    const clean = normalizeLastmod(raw, '');
    if (clean && (!latest || clean > latest)) {
      latest = clean;
    }
  }
  return latest;
}

function readTimestampOrString(field?: FirestoreFieldValue): string {
  return (field?.timestampValue || field?.stringValue || '').trim();
}

export function extractPropertyEntriesFromRunQuery(rows: FirestoreRunQueryRow[]): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const doc = row.document;
    if (!doc) continue;
    const fields = doc.fields || {};
    const workflowStatus = (fields.workflowStatus?.stringValue || '').trim();
    const availabilityLabel = (fields.availabilityLabel?.stringValue || '').trim();

    if (workflowStatus !== 'Available' || availabilityLabel === 'Rented Out') {
      continue;
    }

    const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
    const code = (fields.propertyCode?.stringValue || fallbackId).trim();
    if (!VALID_CODE_PATTERN.test(code) || seen.has(code)) continue;
    seen.add(code);

    const updatedRaw = readTimestampOrString(fields.updatedAt) || doc.updateTime || '';
    entries.push({
      code,
      lastmod: updatedRaw ? updatedRaw.slice(0, 10) : '',
    });
  }

  return entries.sort((a, b) => a.code.localeCompare(b.code));
}

export function extractRoommateEntriesFromRunQuery(
  rows: FirestoreRunQueryRow[],
  nowMs: number = Date.now()
): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const doc = row.document;
    if (!doc) continue;
    const fields = doc.fields || {};
    const status = (fields.status?.stringValue || '').trim();
    if (status !== 'Active') continue;

    const expiresRaw = readTimestampOrString(fields.expiresAt);
    if (expiresRaw) {
      const expiresMs = Date.parse(expiresRaw);
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
        continue;
      }
    }

    const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
    const code = (fields.listingCode?.stringValue || fallbackId).trim();
    if (!VALID_CODE_PATTERN.test(code) || seen.has(code)) continue;
    seen.add(code);

    const updatedRaw = readTimestampOrString(fields.updatedAt) || doc.updateTime || '';
    entries.push({
      code,
      lastmod: updatedRaw ? updatedRaw.slice(0, 10) : '',
    });
  }

  return entries.sort((a, b) => a.code.localeCompare(b.code));
}

export function computeActiveLocationPathsFromRows(
  propertyRows: FirestoreRunQueryRow[],
  roommateRows: FirestoreRunQueryRow[],
  nowMs: number = Date.now(),
  includeBaselineRoommates = true
): string[] {
  const activePaths = new Set<string>();

  const propsForMatch: PropertyListing[] = [];
  for (const row of propertyRows) {
    const doc = row.document;
    const fields = doc?.fields;
    if (!fields) continue;
    const workflowStatus = (fields.workflowStatus?.stringValue || '').trim();
    const availabilityLabel = (fields.availabilityLabel?.stringValue || '').trim();
    if (workflowStatus !== 'Available' || availabilityLabel === 'Rented Out') continue;
    const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
    const code = (fields.propertyCode?.stringValue || fallbackId).trim();
    if (!VALID_CODE_PATTERN.test(code)) continue;
    propsForMatch.push({
      id: code,
      propertyCode: code,
      title: fields.title?.stringValue || '',
      propertyType: (fields.propertyType?.stringValue || '1BHK') as PropertyType,
      locality: fields.locality?.stringValue || '',
      subLocality: fields.subLocality?.stringValue || '',
      localitySlug: fields.localitySlug?.stringValue || '',
      publicAreaNote: fields.publicAreaNote?.stringValue || '',
      coordinates: { lat: 18.55, lng: 73.92 },
      monthlyRent: 0,
      securityDeposit: null,
      brokerageStatus: 'Applicable',
      brokerageAmount: 0,
      furnishing: 'Semi-Furnished' as FurnishingStatus,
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

  if (propsForMatch.length === 0 && includeBaselineRoommates) {
    for (const sample of SAMPLE_PROPERTIES) {
      if (sample.listingStatus === 'active' && sample.availabilityLabel !== 'Rented Out') {
        propsForMatch.push(sample);
      }
    }
  }

  const rmsForMatch: PublicRoommateListing[] = [];
  if (includeBaselineRoommates) {
    for (const baseRm of BASELINE_ROOMMATE_LISTINGS) {
      if (baseRm.status === 'Active') {
        rmsForMatch.push(baseRm);
      }
    }
  }
  for (const row of roommateRows) {
    const doc = row.document;
    const fields = doc?.fields;
    if (!fields) continue;
    if ((fields.status?.stringValue || '').trim() !== 'Active') continue;
    const expiresRaw = readTimestampOrString(fields.expiresAt);
    if (expiresRaw) {
      const expMs = Date.parse(expiresRaw);
      if (Number.isFinite(expMs) && expMs <= nowMs) continue;
    }
    const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
    const code = (fields.listingCode?.stringValue || fallbackId).trim();
    if (!VALID_CODE_PATTERN.test(code)) continue;
    rmsForMatch.push({
      id: code,
      listingCode: code,
      userId: 'public',
      listingType: 'have_room',
      posterFirstName: 'Resident',
      gender: 'Prefer not to say',
      age: null,
      occupation: 'Working Professional',
      roomType: '2BHK' as RoommateRoomType,
      location: fields.location?.stringValue || '',
      localitySlug: fields.localitySlug?.stringValue || '',
      publicBuildingName: fields.publicBuildingName?.stringValue || null,
      showExactAddress: false,
      showPublicContact: false,
      publicWhatsappNumber: null,
      rent: 0,
      deposit: 0,
      brokerage: 0,
      furnishing: 'Semi-Furnished' as RoommateFurnishing,
      availableFrom: '',
      existingRoommates: 1,
      peopleRequired: 1,
      preferredGender: 'Any' as PreferredGender,
      preferredOccupation: 'Any',
      preferredAgeRange: null,
      foodPreference: null,
      smokingPreference: null,
      description: fields.description?.stringValue || '',
      images: [],
      status: 'Active',
      createdAt: '',
      approvedAt: null,
      updatedAt: '',
      expiresAt: expiresRaw,
    });
  }

  for (const area of PUNE_SEO_AREAS) {
    if (propsForMatch.some((p) => propertyMatchesSeoArea(p, area))) {
      activePaths.add(`/flats-for-rent-in-${area.slug}-pune`);
    }
    if (rmsForMatch.some((r) => roommateMatchesSeoArea(r, area))) {
      activePaths.add(`/roommates-in-${area.slug}-pune`);
    }
  }

  return Array.from(activePaths).sort();
}

function inferDefaultActiveLocationPaths(
  properties: SitemapEntry[],
  roommates: SitemapEntry[],
  includeBaselineFallback: boolean,
  includeBaselineRoommates: boolean
): string[] {
  const propCodes = new Set(
    (properties.length > 0
      ? properties
      : includeBaselineFallback
        ? BASELINE_PROPERTY_CODES.map((code) => ({ code }))
        : []
    ).map((p) => p.code.toUpperCase())
  );
  const rmCodes = new Set([
    ...roommates.map((r) => r.code.toUpperCase()),
    ...(includeBaselineRoommates ? BASELINE_ROOMMATE_CODES.map((c) => c.toUpperCase()) : []),
  ]);

  const matchedProps = SAMPLE_PROPERTIES.filter((p) =>
    propCodes.has(p.propertyCode.toUpperCase())
  );
  const matchedRms = BASELINE_ROOMMATE_LISTINGS.filter((r) =>
    rmCodes.has(r.listingCode.toUpperCase())
  );

  const activePaths: string[] = [];
  for (const area of PUNE_SEO_AREAS) {
    if (matchedProps.some((p) => propertyMatchesSeoArea(p, area))) {
      activePaths.push(`/flats-for-rent-in-${area.slug}-pune`);
    }
    if (matchedRms.some((r) => roommateMatchesSeoArea(r, area))) {
      activePaths.push(`/roommates-in-${area.slug}-pune`);
    }
  }
  return activePaths;
}

export function computeLocationLastmodMapFromRows(
  propertyRows: FirestoreRunQueryRow[],
  roommateRows: FirestoreRunQueryRow[],
  nowMs: number = Date.now()
): Record<string, string> {
  const map: Record<string, string> = {};
  const propDatesBySlug = new Map<string, string[]>();
  const rmDatesBySlug = new Map<string, string[]>();

  for (const row of propertyRows) {
    const doc = row.document;
    const fields = doc?.fields;
    if (!fields) continue;
    const workflowStatus = (fields.workflowStatus?.stringValue || '').trim();
    const availabilityLabel = (fields.availabilityLabel?.stringValue || '').trim();
    if (workflowStatus !== 'Available' || availabilityLabel === 'Rented Out') continue;
    const date = normalizeLastmod(readTimestampOrString(fields.updatedAt) || doc.updateTime || '', '');
    if (!date) continue;
    const tempProp: PropertyListing = {
      id: 'tmp',
      propertyCode: 'tmp',
      title: fields.title?.stringValue || '',
      propertyType: (fields.propertyType?.stringValue || '1BHK') as PropertyType,
      locality: fields.locality?.stringValue || '',
      subLocality: fields.subLocality?.stringValue || '',
      localitySlug: fields.localitySlug?.stringValue || '',
      publicAreaNote: fields.publicAreaNote?.stringValue || '',
      coordinates: { lat: 18.55, lng: 73.92 },
      monthlyRent: 0,
      securityDeposit: null,
      brokerageStatus: 'Applicable',
      brokerageAmount: 0,
      furnishing: 'Semi-Furnished' as FurnishingStatus,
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
    };
    for (const area of PUNE_SEO_AREAS) {
      if (propertyMatchesSeoArea(tempProp, area)) {
        const list = propDatesBySlug.get(area.slug) || [];
        list.push(date);
        propDatesBySlug.set(area.slug, list);
      }
    }
  }

  for (const row of roommateRows) {
    const doc = row.document;
    const fields = doc?.fields;
    if (!fields) continue;
    if ((fields.status?.stringValue || '').trim() !== 'Active') continue;
    const expiresRaw = readTimestampOrString(fields.expiresAt);
    if (expiresRaw) {
      const expMs = Date.parse(expiresRaw);
      if (Number.isFinite(expMs) && expMs <= nowMs) continue;
    }
    const date = normalizeLastmod(readTimestampOrString(fields.updatedAt) || doc.updateTime || '', '');
    if (!date) continue;
    const tempRm: PublicRoommateListing = {
      id: 'tmp',
      listingCode: 'tmp',
      userId: 'public',
      listingType: 'have_room',
      posterFirstName: 'Resident',
      gender: 'Prefer not to say',
      age: null,
      occupation: 'Working Professional',
      roomType: '2BHK' as RoommateRoomType,
      location: fields.location?.stringValue || '',
      localitySlug: fields.localitySlug?.stringValue || '',
      publicBuildingName: fields.publicBuildingName?.stringValue || null,
      showExactAddress: false,
      showPublicContact: false,
      publicWhatsappNumber: null,
      rent: 0,
      deposit: 0,
      brokerage: 0,
      furnishing: 'Semi-Furnished' as RoommateFurnishing,
      availableFrom: '',
      existingRoommates: 1,
      peopleRequired: 1,
      preferredGender: 'Any' as PreferredGender,
      preferredOccupation: 'Any',
      preferredAgeRange: null,
      foodPreference: null,
      smokingPreference: null,
      description: fields.description?.stringValue || '',
      images: [],
      status: 'Active',
      createdAt: '',
      approvedAt: null,
      updatedAt: '',
      expiresAt: expiresRaw,
    };
    for (const area of PUNE_SEO_AREAS) {
      if (roommateMatchesSeoArea(tempRm, area)) {
        const list = rmDatesBySlug.get(area.slug) || [];
        list.push(date);
        rmDatesBySlug.set(area.slug, list);
      }
    }
  }

  for (const [slug, dates] of propDatesBySlug.entries()) {
    const latest = pickLatestIsoDate(dates);
    if (latest) map[`/flats-for-rent-in-${slug}-pune`] = latest;
  }
  for (const [slug, dates] of rmDatesBySlug.entries()) {
    const latest = pickLatestIsoDate(dates);
    if (latest) map[`/roommates-in-${slug}-pune`] = latest;
  }
  return map;
}

export function buildSitemapXml(options: BuildSitemapOptions): string {
  const stableStaticLastmod = normalizeLastmod(options.staticLastmod, STATIC_SEO_LASTMOD);
  const includeBaselineFallback = options.includeBaselineFallback ?? true;
  const includeBaselineRoommates = options.includeBaselineRoommates ?? true;

  const latestPropertyDate = pickLatestIsoDate(options.properties.map((p) => p.lastmod));
  const latestRoommateDate = pickLatestIsoDate(options.roommates.map((r) => r.lastmod));
  const latestGuideDate = pickLatestIsoDate(SEO_GUIDES.map((g) => g.updatedAt));
  const latestInventoryDate = pickLatestIsoDate([
    latestPropertyDate,
    latestRoommateDate,
    latestGuideDate,
    stableStaticLastmod,
  ]);

  const seenUrls = new Set<string>();
  const urlNodes: string[] = [];

  const pushUrl = (loc: string, changefreq: string, priority: string, lastmod?: string) => {
    if (seenUrls.has(loc)) return;
    seenUrls.add(loc);
    const safeLastmod = normalizeLastmod(lastmod, '');
    const lastmodXml = safeLastmod ? `\n    <lastmod>${escapeXml(safeLastmod)}</lastmod>` : '';
    urlNodes.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmodXml}\n    <changefreq>${escapeXml(changefreq)}</changefreq>\n    <priority>${escapeXml(priority)}</priority>\n  </url>`
    );
  };

  // 1. Core public application entry & trust pages (stable dates — never auto-stamped with today)
  pushUrl(`${CANONICAL_ORIGIN}/`, 'daily', '1.0', latestInventoryDate || undefined);
  pushUrl(`${CANONICAL_ORIGIN}/about`, 'monthly', '0.8', stableStaticLastmod);
  pushUrl(`${CANONICAL_ORIGIN}/contact`, 'monthly', '0.8', stableStaticLastmod);
  pushUrl(`${CANONICAL_ORIGIN}/faq`, 'monthly', '0.8', stableStaticLastmod);
  pushUrl(`${CANONICAL_ORIGIN}/privacy-policy`, 'monthly', '0.6', '2026-12-01');
  pushUrl(`${CANONICAL_ORIGIN}/terms`, 'monthly', '0.6', '2026-12-01');
  pushUrl(`${CANONICAL_ORIGIN}/data-deletion`, 'monthly', '0.6', '2026-12-01');
  pushUrl(`${CANONICAL_ORIGIN}/owner-add-property`, 'weekly', '0.8', stableStaticLastmod);

  // 2. High-intent Pune category, roommate & owner acquisition hubs
  for (const category of SEO_CATEGORY_PAGES) {
    const catLastmod =
      category.kind === 'flats'
        ? latestPropertyDate || stableStaticLastmod
        : category.kind === 'roommates'
          ? latestRoommateDate || stableStaticLastmod
          : stableStaticLastmod;
    pushUrl(`${CANONICAL_ORIGIN}${category.path}`, 'daily', '0.9', catLastmod);
  }

  // 3. Populated primary Pune local SEO area hubs only (using real max listing updatedAt per area)
  const activeLocationPaths =
    options.activeLocationPaths ??
    inferDefaultActiveLocationPaths(
      options.properties,
      options.roommates,
      includeBaselineFallback,
      includeBaselineRoommates
    );
  const locLastmodMap = options.locationLastmodMap || {};
  for (const locPath of activeLocationPaths) {
    if (/^\/flats-for-rent-in-[a-z0-9-]+-pune$/.test(locPath)) {
      pushUrl(
        `${CANONICAL_ORIGIN}${locPath}`,
        'daily',
        '0.85',
        locLastmodMap[locPath] || undefined
      );
    } else if (/^\/roommates-in-[a-z0-9-]+-pune$/.test(locPath)) {
      pushUrl(
        `${CANONICAL_ORIGIN}${locPath}`,
        'daily',
        '0.8',
        locLastmodMap[locPath] || undefined
      );
    }
  }

  // 4. Pune rental & roommate guides hub + articles (real editorial dates only)
  pushUrl(`${CANONICAL_ORIGIN}/guides`, 'weekly', '0.8', latestGuideDate || stableStaticLastmod);
  for (const guide of SEO_GUIDES) {
    pushUrl(`${CANONICAL_ORIGIN}${guide.path}`, 'monthly', '0.75', guide.updatedAt || undefined);
  }

  // 5. Active rental flat listings (omit lastmod if listing timestamp is unavailable)
  const effectiveProperties: SitemapEntry[] =
    options.properties.length > 0
      ? options.properties
      : includeBaselineFallback
        ? BASELINE_PROPERTY_CODES.map((code) => ({ code, lastmod: '' }))
        : [];

  for (const prop of effectiveProperties) {
    if (!VALID_CODE_PATTERN.test(prop.code)) continue;
    pushUrl(
      `${CANONICAL_ORIGIN}/property/${encodeURIComponent(prop.code)}`,
      'daily',
      '0.85',
      prop.lastmod || undefined
    );
  }

  // 6. Active roommate listings
  const roommateMap = new Map<string, SitemapEntry>();
  for (const rm of options.roommates) {
    if (!VALID_CODE_PATTERN.test(rm.code)) continue;
    roommateMap.set(rm.code, rm);
  }
  if (includeBaselineRoommates) {
    for (const code of BASELINE_ROOMMATE_CODES) {
      if (!roommateMap.has(code)) {
        roommateMap.set(code, { code, lastmod: '' });
      }
    }
  }

  const sortedRoommates = Array.from(roommateMap.values()).sort((a, b) =>
    a.code.localeCompare(b.code)
  );
  for (const rm of sortedRoommates) {
    pushUrl(
      `${CANONICAL_ORIGIN}/roommate/${encodeURIComponent(rm.code)}`,
      'daily',
      '0.85',
      rm.lastmod || undefined
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes.join('\n')}\n</urlset>\n`;
}

async function runFirestoreStructuredQuery(
  structuredQuery: Record<string, unknown>,
  deadlineMs: number
): Promise<FirestoreRunQueryRow[] | null> {
  const cfg = loadFirebaseConfig();
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents:runQuery${keyParam}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 400) break;
    const perAttemptMs = Math.min(SITEMAP_PER_ATTEMPT_TIMEOUT_MS, remainingMs);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), perAttemptMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ structuredQuery }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as unknown;
        return Array.isArray(data) ? (data as FirestoreRunQueryRow[]) : null;
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return null;
      }
    } catch {
      // Retry transient error once only if deadline allows
    } finally {
      clearTimeout(timeout);
    }

    if (attempt === 0 && deadlineMs - Date.now() > 900) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    } else {
      break;
    }
  }
  return null;
}

async function fetchActivePropertyRows(deadlineMs: number): Promise<FirestoreRunQueryRow[] | null> {
  // Query matches firestore.rules allow list: existing().workflowStatus in ['Available', 'Rented']
  return runFirestoreStructuredQuery(
    {
      select: {
        fields: [
          { fieldPath: 'propertyCode' },
          { fieldPath: 'title' },
          { fieldPath: 'propertyType' },
          { fieldPath: 'locality' },
          { fieldPath: 'subLocality' },
          { fieldPath: 'localitySlug' },
          { fieldPath: 'publicAreaNote' },
          { fieldPath: 'workflowStatus' },
          { fieldPath: 'availabilityLabel' },
          { fieldPath: 'updatedAt' },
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
    },
    deadlineMs
  );
}

async function fetchActiveRoommateRows(deadlineMs: number): Promise<FirestoreRunQueryRow[] | null> {
  // Query matches firestore.rules allow list: existing().status == 'Active'
  return runFirestoreStructuredQuery(
    {
      select: {
        fields: [
          { fieldPath: 'listingCode' },
          { fieldPath: 'location' },
          { fieldPath: 'localitySlug' },
          { fieldPath: 'publicBuildingName' },
          { fieldPath: 'description' },
          { fieldPath: 'status' },
          { fieldPath: 'expiresAt' },
          { fieldPath: 'updatedAt' },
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
    },
    deadlineMs
  );
}

export async function generateLiveSitemapOutcome(
  deps: {
    fetchProperties?: (deadlineMs: number) => Promise<FirestoreRunQueryRow[] | null>;
    fetchRoommates?: (deadlineMs: number) => Promise<FirestoreRunQueryRow[] | null>;
    nowMs?: number;
  } = {}
): Promise<{ status: 200 | 503; xml?: string; cacheState: 'fresh' | 'stale' | 'unavailable' }> {
  const nowMs = deps.nowMs ?? Date.now();
  const deadlineMs = nowMs + SITEMAP_TOTAL_BUDGET_MS;
  const fetchProps = deps.fetchProperties ?? fetchActivePropertyRows;
  const fetchRms = deps.fetchRoommates ?? fetchActiveRoommateRows;

  const [propertyRows, roommateRows] = await Promise.all([
    fetchProps(deadlineMs),
    fetchRms(deadlineMs),
  ]);

  if (propertyRows === null || roommateRows === null) {
    if (
      lastKnownGoodSitemap &&
      nowMs - lastKnownGoodSitemap.savedAtMs <= MAX_STALE_SITEMAP_AGE_MS
    ) {
      return { status: 200, xml: lastKnownGoodSitemap.xml, cacheState: 'stale' };
    }
    return { status: 503, cacheState: 'unavailable' };
  }

  const properties = extractPropertyEntriesFromRunQuery(propertyRows);
  const roommates = extractRoommateEntriesFromRunQuery(roommateRows, nowMs);
  const activeLocationPaths = computeActiveLocationPathsFromRows(
    propertyRows,
    roommateRows,
    nowMs,
    false
  );
  const locationLastmodMap = computeLocationLastmodMapFromRows(
    propertyRows,
    roommateRows,
    nowMs
  );

  const xml = buildSitemapXml({
    properties,
    roommates,
    activeLocationPaths,
    locationLastmodMap,
    includeBaselineFallback: false,
    includeBaselineRoommates: false,
  });

  lastKnownGoodSitemap = { xml, savedAtMs: nowMs };
  return { status: 200, xml, cacheState: 'fresh' };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const startedAt = Date.now();
  try {
    const outcome = await generateLiveSitemapOutcome();
    if (outcome.status === 503 || !outcome.xml) {
      console.error(
        JSON.stringify({
          event: 'sitemap_unavailable',
          route: '/sitemap.xml',
          elapsedMs: Date.now() - startedAt,
        })
      );
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', '30');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end('Service Unavailable');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      outcome.cacheState === 'stale'
        ? 'public, max-age=60, s-maxage=60'
        : 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600'
    );
    res.setHeader(
      'X-Sitemap-Cache',
      outcome.cacheState === 'stale' ? 'stale-lkg' : 'live'
    );
    if (isNonCanonicalVercelHost(req.headers)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(outcome.xml);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'sitemap_unexpected_error',
        route: '/sitemap.xml',
        elapsedMs: Date.now() - startedAt,
        message: err instanceof Error ? err.message : 'unknown',
      })
    );
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '30');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.end('Service Unavailable');
  }
}

import type {
  FurnishingStatus,
  PropertyType,
  SubmitterRole,
  WorkflowStatus,
} from '../types/property';
import { inferAreaMeta } from './propertyLogic';

const VALID_PROPERTY_TYPES: readonly PropertyType[] = ['1RK', '1BHK', '2BHK', '3BHK'];
const VALID_FURNISHING: readonly FurnishingStatus[] = [
  'Unfurnished',
  'Semi-Furnished',
  'Fully Furnished',
];
const VALID_SUBMITTER_ROLES: readonly SubmitterRole[] = ['Owner', 'Broker'];
const VALID_WORKFLOW_STATUSES: readonly WorkflowStatus[] = [
  'Pending',
  'Available',
  'Rejected',
  'Rented',
];

const DEFAULT_FALLBACK_PHONE = '9834626078';

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampCoord(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

function cleanRequiredString(
  val: unknown,
  minLen: number,
  maxLen: number,
  fallback: string
): string {
  const s = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
  const sliced = Array.from(s).slice(0, maxLen).join('');
  if (Array.from(sliced).length >= minLen) return sliced;
  return Array.from(fallback).slice(0, maxLen).join('');
}

function cleanOptionalString(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  return Array.from(s).slice(0, maxLen).join('');
}

function cleanOptionalNumber(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeIndianPhone10(
  val: unknown,
  fallback: string = DEFAULT_FALLBACK_PHONE
): string {
  const digits = String(val ?? '').replace(/\D/g, '');
  const normalized =
    digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits.slice(0, 10);
  if (/^[6-9][0-9]{9}$/.test(normalized)) {
    return normalized;
  }
  const fbDigits = fallback.replace(/\D/g, '');
  const fbNorm =
    fbDigits.startsWith('91') && fbDigits.length === 12 ? fbDigits.slice(2) : fbDigits.slice(0, 10);
  return /^[6-9][0-9]{9}$/.test(fbNorm) ? fbNorm : DEFAULT_FALLBACK_PHONE;
}

function sanitizeSlug(rawSlug: unknown, fallbackSlug: string): string {
  const candidate = String(rawSlug ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (candidate.length >= 2 && candidate !== 'other' && /^[a-z0-9-]+$/.test(candidate)) {
    return candidate;
  }
  const fb = fallbackSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return fb.length >= 2 && /^[a-z0-9-]+$/.test(fb) ? fb : 'pune-central';
}

function sanitizeStringArray(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => Array.from(String(item ?? '').trim()).slice(0, maxItemLen).join(''))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  const s = String(val ?? '');
  return (allowed as readonly string[]).includes(s) ? (s as T) : fallback;
}

export interface CanonicalSubmissionTimestamps {
  submittedAt: unknown;
  approvedAt: unknown;
  updatedAt: unknown;
}

/**
 * Builds a strict, schema-conformant `property_submissions/{id}` document payload.
 * Strips any unknown/legacy keys and guarantees every required field, length, numeric range,
 * enum, and regex constraint matches `firestore.rules` (`isValidSubmission`).
 */
export function buildCanonicalSubmissionPayload(
  propertyCode: string,
  raw: Record<string, unknown>,
  overrides: Record<string, unknown>,
  timestamps: CanonicalSubmissionTimestamps
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...raw, ...overrides };

  const rawCode = cleanRequiredString(merged.propertyCode || propertyCode, 4, 24, propertyCode);
  const code = /^WB-[0-9]{4,8}$/.test(rawCode) ? rawCode : propertyCode;
  const propertyType = pickEnum(merged.propertyType, VALID_PROPERTY_TYPES, '1BHK');
  const furnishing = pickEnum(merged.furnishing, VALID_FURNISHING, 'Unfurnished');
  const submitterRole = pickEnum(merged.submitterRole, VALID_SUBMITTER_ROLES, 'Owner');
  const workflowStatus = pickEnum(merged.workflowStatus, VALID_WORKFLOW_STATUSES, 'Pending');

  const locality = cleanRequiredString(merged.locality, 2, 180, 'Pune');
  const inferred = inferAreaMeta(`${String(merged.subLocality ?? '')} ${locality}`);
  const fallbackSubLocality =
    Array.from(String(inferred.label ?? '').trim()).length >= 2 ? inferred.label : 'Pune';
  const subLocality = cleanRequiredString(merged.subLocality, 2, 140, fallbackSubLocality);
  const localitySlug = sanitizeSlug(merged.localitySlug, inferred.slug);

  const title = cleanRequiredString(
    merged.title,
    3,
    180,
    `${propertyType} Flat for Rent in ${subLocality}`
  );

  const monthlyRent = clampNumber(merged.monthlyRent, 500, 5000000, 10000);
  const securityDeposit = cleanOptionalNumber(merged.securityDeposit, 0, 10000000);
  const brokerageAmount = clampNumber(merged.brokerageAmount, 0, 5000000, 0);
  const brokerageStatus = cleanRequiredString(
    merged.brokerageStatus,
    1,
    40,
    brokerageAmount > 0 ? 'Applicable' : 'No Brokerage'
  );

  const fallbackDesc = `${furnishing} ${propertyType} flat for rent in ${locality}. Contact WithBroker for visit details.`;
  const fullDescription = cleanRequiredString(merged.fullDescription, 10, 2600, fallbackDesc);
  const shortDescription = cleanRequiredString(
    merged.shortDescription,
    0,
    400,
    fullDescription.slice(0, 220)
  );
  const additionalNotes = cleanRequiredString(merged.additionalNotes, 0, 500, '');

  const submitterName = cleanRequiredString(merged.submitterName, 2, 100, 'WithBroker Team');
  const submitterMobile = sanitizeIndianPhone10(merged.submitterMobile);
  const submitterWhatsapp = sanitizeIndianPhone10(merged.submitterWhatsapp, submitterMobile);

  const sanitizedVideos = sanitizeStringArray(merged.videos, 4, 480);
  const includeVideosField =
    sanitizedVideos.length > 0 ||
    (Array.isArray(raw.videos) && raw.videos.length > 0);

  return {
    propertyCode: code,
    title,
    propertyType,
    locality,
    subLocality,
    localitySlug,
    societyName: cleanOptionalString(merged.societyName, 160),
    publicAreaNote: cleanRequiredString(
      merged.publicAreaNote,
      0,
      260,
      `${locality.slice(0, 180)} (exact address shared upon inquiry)`
    ),
    lat: clampCoord(merged.lat, -90, 90, inferred.lat),
    lng: clampCoord(merged.lng, -180, 180, inferred.lng),
    monthlyRent,
    securityDeposit,
    brokerageStatus,
    brokerageAmount,
    maintenanceCharges: cleanOptionalString(merged.maintenanceCharges, 120),
    furnishing,
    carpetArea: cleanOptionalString(merged.carpetArea, 60),
    builtUpArea: cleanOptionalString(merged.builtUpArea, 60),
    floorNumber: cleanOptionalString(merged.floorNumber, 30),
    totalFloors: cleanOptionalString(merged.totalFloors, 30),
    floorInfo: cleanOptionalString(merged.floorInfo, 80),
    facing: cleanOptionalString(merged.facing, 60),
    bathrooms: clampNumber(merged.bathrooms, 1, 10, 1),
    bathroomType: cleanRequiredString(merged.bathroomType, 0, 80, '1 Bathroom'),
    balconies: clampNumber(merged.balconies, 0, 10, 0),
    parking: cleanRequiredString(merged.parking, 0, 100, 'Ask on inquiry'),
    waterAvailability: cleanRequiredString(
      merged.waterAvailability,
      0,
      100,
      '24 Hours Water Supply'
    ),
    liftAvailability: cleanRequiredString(merged.liftAvailability, 0, 100, 'Ask on inquiry'),
    suitableFor: cleanRequiredString(merged.suitableFor, 0, 80, 'Family / Bachelors'),
    availableFrom: cleanRequiredString(merged.availableFrom, 0, 60, 'Immediate'),
    shortDescription,
    fullDescription,
    additionalNotes,
    facilities: sanitizeStringArray(merged.facilities, 15, 180),
    images: sanitizeStringArray(merged.images, 15, 480),
    ...(includeVideosField ? { videos: sanitizedVideos } : {}),
    submitterName,
    submitterMobile,
    submitterWhatsapp,
    submitterRole,
    workflowStatus,
    rejectionReason:
      workflowStatus === 'Rejected' ? cleanOptionalString(merged.rejectionReason, 500) : null,
    submittedAt: timestamps.submittedAt,
    approvedAt: timestamps.approvedAt,
    updatedAt: timestamps.updatedAt,
  };
}

/**
 * Builds a strict, zero-PII `public_properties/{id}` document payload matching
 * `firestore.rules` (`isValidPublicProperty`).
 */
export function buildCanonicalPublicPropertyPayload(
  propertyCode: string,
  raw: Record<string, unknown>,
  status: 'Available' | 'Rented',
  timestamps: CanonicalSubmissionTimestamps
): Record<string, unknown> {
  const canonical = buildCanonicalSubmissionPayload(
    propertyCode,
    raw,
    { workflowStatus: status },
    timestamps
  );

  // Strip all private owner/broker PII and submission-only fields
  const {
    submitterName: _omitName,
    submitterMobile: _omitMobile,
    submitterWhatsapp: _omitWa,
    rejectionReason: _omitReason,
    ...publicFields
  } = canonical;
  void _omitName;
  void _omitMobile;
  void _omitWa;
  void _omitReason;

  const isRented = status === 'Rented';
  return {
    ...publicFields,
    availableFrom: isRented ? 'Rented Out' : publicFields.availableFrom,
    availabilityLabel: isRented ? 'Rented Out' : 'Available',
    workflowStatus: status,
  };
}

export interface UpdatePatchSpec {
  fieldsToSet: Record<string, unknown>;
  keysToDelete: string[];
}

/**
 * Computes an exact `updateDoc` patch from an existing Firestore doc (`raw`) and a
 * canonical target document (`canonical`), omitting already-valid immutable server
 * fields (`submittedAt`, `propertyCode`, and optionally `approvedAt`) so they stay
 * untouched on the server without client-side Timestamp round-tripping, while listing
 * any legacy/unknown keys to remove via `deleteField()`.
 */
export function buildUpdatePatchSpec(
  raw: Record<string, unknown>,
  canonical: Record<string, unknown>,
  options: {
    preserveServerSubmittedAt: boolean;
    preserveServerApprovedAt: boolean;
  }
): UpdatePatchSpec {
  const fieldsToSet: Record<string, unknown> = { ...canonical };

  if (options.preserveServerSubmittedAt) {
    delete fieldsToSet.submittedAt;
  }
  if (options.preserveServerApprovedAt) {
    delete fieldsToSet.approvedAt;
  }
  if (
    typeof raw.propertyCode === 'string' &&
    /^WB-[0-9]{4,8}$/.test(raw.propertyCode) &&
    raw.propertyCode === canonical.propertyCode
  ) {
    delete fieldsToSet.propertyCode;
  }

  const keysToDelete: string[] = [];
  for (const key of Object.keys(raw)) {
    if (!(key in canonical)) {
      keysToDelete.push(key);
    }
  }

  return { fieldsToSet, keysToDelete };
}

/**
 * Builds the minimal, rules-conformant field patch for admin workflow status transitions
 * (`Pending` -> `Available` / `Rejected` / `Rented`) on `property_submissions/{id}`.
 * Sends ONLY the 3–4 workflow fields allowed by the status-transition rule so existing
 * fields and server timestamps remain completely untouched.
 */
export function buildSubmissionStatusPatch(
  nextStatus: WorkflowStatus,
  options: {
    rejectionReason?: string;
    setApprovedAt?: boolean;
    approvedAtValue?: unknown;
    updatedAtValue: unknown;
  }
): Record<string, unknown> {
  const safeStatus = pickEnum(nextStatus, VALID_WORKFLOW_STATUSES, 'Pending');
  const trimmedReason =
    safeStatus === 'Rejected' ? cleanOptionalString(options.rejectionReason, 500) : null;

  return {
    workflowStatus: safeStatus,
    rejectionReason: trimmedReason,
    ...(options.setApprovedAt ? { approvedAt: options.approvedAtValue } : {}),
    updatedAt: options.updatedAtValue,
  };
}

/**
 * Builds the minimal status-transition patch for an already-published `public_properties/{id}` doc.
 */
export function buildPublicPropertyStatusPatch(
  nextStatus: 'Available' | 'Rented',
  options: {
    rawAvailableFrom?: unknown;
    setApprovedAt?: boolean;
    approvedAtValue?: unknown;
    updatedAtValue: unknown;
  }
): Record<string, unknown> {
  const isRented = nextStatus === 'Rented';
  const baseAvailableFrom = cleanRequiredString(options.rawAvailableFrom, 0, 60, 'Immediate');
  const restoredAvailableFrom =
    baseAvailableFrom === 'Rented Out' || !baseAvailableFrom ? 'Immediate' : baseAvailableFrom;

  return {
    workflowStatus: nextStatus,
    availabilityLabel: isRented ? 'Rented Out' : 'Available',
    availableFrom: isRented ? 'Rented Out' : restoredAvailableFrom,
    ...(options.setApprovedAt ? { approvedAt: options.approvedAtValue } : {}),
    updatedAt: options.updatedAtValue,
  };
}



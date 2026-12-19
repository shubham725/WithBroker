import type { AdminPropertyRecord } from '../types/property';
import type { RoommateListingRecord } from '../types/roommate';
import {
  formatBrokerageLabel,
  formatINR,
  getPublicPropertyShareUrl,
} from './propertyLogic';
import { getPublicRoommateShareUrl } from './roommateLogic';

export type InstagramListingKind = 'property' | 'roommate';

export type InstagramPostStatus = 'draft' | 'publishing' | 'scheduled' | 'published' | 'failed';

export type InstagramPosterTheme = 'purple' | 'midnight' | 'light';

export type InstagramPosterAspect = '4:5' | '1:1';

export interface InstagramSelectableListing {
  id: string;
  kind: InstagramListingKind;
  code: string;
  title: string;
  propertyType?: string;
  subtitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  furnishing: string;
  availableFrom: string;
  badgeText: string;
  highlights: string[];
  images: string[];
  shareUrl: string;
  updatedAt: string;
}

export interface InstagramPostRecord {
  id: string;
  idempotencyKey?: string;
  listingKind: InstagramListingKind;
  listingCode: string;
  listingTitle: string;
  propertyType?: string;
  locality: string;
  monthlyRent: number;
  deposit?: number | null;
  imageUrl: string;
  posterHeadline: string;
  posterSubheadline: string;
  posterBadgeText: string;
  posterTheme: InstagramPosterTheme;
  posterAspect?: InstagramPosterAspect;
  posterId?: string | null;
  posterUrl?: string | null;
  igContainerId?: string | null;
  igMediaId?: string | null;
  permalink?: string | null;
  instagramUsername?: string | null;
  failureCode?: string | null;
  failureReason?: string | null;
  retrySafe?: boolean;
  caption: string;
  hashtags: string[];
  status: InstagramPostStatus;
  scheduledFor: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type InstagramConnectionStatusLabel =
  | 'Not configured'
  | 'Disconnected'
  | 'Connected'
  | 'Expired'
  | 'Revoked'
  | 'Error';

export interface InstagramConnectionState {
  connected: boolean;
  statusLabel: InstagramConnectionStatusLabel;
  accountHandle: string | null;
  accountName?: string | null;
  instagramAccountId?: string | null;
  profilePictureUrl?: string | null;
  followersCount?: number | null;
  mediaCount?: number | null;
  accountType?: string | null;
  facebookPageName?: string | null;
  grantedPermissions?: string[];
  declinedPermissions?: string[];
  oauthConfigured?: boolean;
  hasAppSecret?: boolean;
  hasEncryptionKey?: boolean;
  persistentStorageConfigured?: boolean;
  storageMode?: 'firestore' | 'postgres' | 'memory' | 'unconfigured';
  appId?: string;
  configId?: string;
  redirectUri?: string;
  connectedAt?: string | null;
  expiresAt?: string | null;
  lastVerifiedAt?: string | null;
  reason: string;
  error?: string | null;
  autoPublishingEnabled?: boolean;
  schedulingEnabled?: boolean;
  publishPermissionGranted?: boolean;
  publishPermissionName?: string | null;
  canPublishNow?: boolean;
  publicMediaOrigin?: string;
  publicMediaReachable?: boolean;
  publishingDisabledReason?: string | null;
}

export const DEFAULT_INSTAGRAM_CONNECTION: InstagramConnectionState = {
  connected: false,
  statusLabel: 'Not configured',
  accountHandle: null,
  accountName: null,
  instagramAccountId: null,
  profilePictureUrl: null,
  followersCount: null,
  mediaCount: null,
  accountType: null,
  facebookPageName: null,
  grantedPermissions: [],
  declinedPermissions: [],
  oauthConfigured: false,
  hasAppSecret: false,
  hasEncryptionKey: false,
  persistentStorageConfigured: false,
  appId: '1501420784857085',
  configId: '851853104689809',
  redirectUri: 'https://www.withbrokers.in/api/instagram/callback',
  connectedAt: null,
  expiresAt: null,
  lastVerifiedAt: null,
  reason:
    'Checking Instagram Unified Login connection status. Unattended scheduled publishing remains disabled.',
  error: null,
  autoPublishingEnabled: false,
  schedulingEnabled: false,
  publishPermissionGranted: false,
  publishPermissionName: null,
  canPublishNow: false,
  publicMediaOrigin: 'https://www.withbrokers.in',
  publicMediaReachable: false,
  publishingDisabledReason: null,
};

export const MAX_INSTAGRAM_CAPTION_LENGTH = 2200;
export const MAX_INSTAGRAM_HASHTAGS = 30;
export const INSTAGRAM_POSTS_STORAGE_KEY = 'withbroker-instagram-marketing-posts-v1';

/**
 * Filters and normalizes ONLY approved & available properties (workflowStatus === 'Available')
 * and approved & active roommate listings (status === 'Active').
 * Never invents dummy records.
 */
export function getEligibleInstagramListings(
  properties: AdminPropertyRecord[],
  roommates: RoommateListingRecord[]
): InstagramSelectableListing[] {
  const eligibleProps: InstagramSelectableListing[] = properties
    .filter((p) => p.workflowStatus === 'Available')
    .map((p) => {
      const brokerage = formatBrokerageLabel(p);
      const highlights: string[] = [
        p.propertyType,
        p.furnishing,
        brokerage,
        p.parking && p.parking !== 'Ask on inquiry' ? `Parking: ${p.parking}` : '',
        p.suitableFor ? `For ${p.suitableFor}` : '',
      ].filter(Boolean);

      return {
        id: `property:${p.propertyCode}`,
        kind: 'property',
        code: p.propertyCode,
        title: p.title,
        propertyType: p.propertyType,
        subtitle: `${p.propertyType} · ${p.locality} · ${p.furnishing}`,
        locality: p.locality,
        monthlyRent: p.monthlyRent,
        deposit: p.securityDeposit ?? null,
        furnishing: p.furnishing,
        availableFrom: p.availableFrom || 'Immediate',
        badgeText: p.brokerageStatus === 'No Brokerage' ? 'No Brokerage' : 'Available Flat',
        highlights: highlights.slice(0, 4),
        images: Array.isArray(p.images) ? p.images.filter(Boolean) : [],
        shareUrl: getPublicPropertyShareUrl(p.propertyCode),
        updatedAt: p.updatedAt || p.submittedAt,
      };
    });

  const eligibleRoommates: InstagramSelectableListing[] = roommates
    .filter((r) => r.status === 'Active')
    .map((r) => {
      const listingKindLabel = r.listingType === 'have_room' ? 'Room Available' : 'Roommate Needed';
      const genderLabel =
        r.preferredGender === 'Any' ? 'Any Gender' : `${r.preferredGender} Preferred`;
      const highlights: string[] = [
        r.roomType,
        r.furnishing,
        genderLabel,
        r.brokerage === 0 ? 'Zero Brokerage' : `Brokerage ${formatINR(r.brokerage)}`,
      ].filter(Boolean);

      return {
        id: `roommate:${r.listingCode}`,
        kind: 'roommate',
        code: r.listingCode,
        title: `${r.roomType} Roommate in ${r.location}`,
        propertyType: r.roomType,
        subtitle: `${listingKindLabel} · ${r.location} · ${r.furnishing}`,
        locality: r.location,
        monthlyRent: r.rent,
        deposit: r.deposit ?? null,
        furnishing: r.furnishing,
        availableFrom: r.availableFrom || 'Immediate',
        badgeText: listingKindLabel,
        highlights: highlights.slice(0, 4),
        images: Array.isArray(r.images) ? r.images.filter(Boolean) : [],
        shareUrl: getPublicRoommateShareUrl(r.listingCode),
        updatedAt: r.updatedAt || r.createdAt,
      };
    });

  return [...eligibleProps, ...eligibleRoommates].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function filterSelectableListings(
  listings: InstagramSelectableListing[],
  kindFilter: 'all' | InstagramListingKind,
  query: string
): InstagramSelectableListing[] {
  const q = query.trim().toLowerCase();
  return listings.filter((item) => {
    if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
    if (!q) return true;
    return (
      item.code.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.locality.toLowerCase().includes(q) ||
      item.furnishing.toLowerCase().includes(q) ||
      String(item.monthlyRent).includes(q)
    );
  });
}

export function generateInstagramCaption(listing: InstagramSelectableListing): string {
  const rentStr = `${formatINR(listing.monthlyRent)}/month`;
  const depositStr =
    listing.deposit !== null && listing.deposit > 0
      ? `Deposit: ${formatINR(listing.deposit)}`
      : listing.deposit === 0
        ? 'Deposit: Zero'
        : null;

  const lines: string[] = [
    listing.kind === 'property'
      ? `Available for Rent in ${listing.locality}: ${listing.title}`
      : `${listing.badgeText} in ${listing.locality} — ${listing.title}`,
    '',
    ...(listing.propertyType ? [`Property Type: ${listing.propertyType}`] : []),
    `Rent: ${rentStr}`,
    ...(depositStr ? [depositStr] : []),
    `Location: ${listing.locality}`,
    `Furnishing: ${listing.furnishing}`,
    `Available From: ${listing.availableFrom}`,
    ...(listing.highlights.length > 0 ? [`Highlights: ${listing.highlights.join(' · ')}`] : []),
    '',
    `Listing ID: ${listing.code}`,
    `View full details & schedule a visit: ${listing.shareUrl}`,
    `DM us or WhatsApp +91 9834626078 with code ${listing.code}.`,
  ];

  return lines.join('\n').slice(0, MAX_INSTAGRAM_CAPTION_LENGTH);
}

export function normalizeHashtag(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned) return '';
  return `#${cleaned}`;
}

export function generateInstagramHashtags(listing: InstagramSelectableListing): string[] {
  const localityToken = listing.locality
    .split(/[\s,/-]+/)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');

  const candidates = [
    '#WithBroker',
    '#PuneRentals',
    '#PuneRealEstate',
    localityToken ? `#${localityToken}` : '',
    localityToken ? `#${localityToken}Pune` : '',
    listing.kind === 'property' ? '#FlatsInPune' : '#RoommateInPune',
    listing.kind === 'property' ? '#FlatForRentPune' : '#FlatmatePune',
    listing.furnishing === 'Fully Furnished'
      ? '#FullyFurnishedFlat'
      : listing.furnishing === 'Semi-Furnished'
        ? '#SemiFurnishedFlat'
        : '#RentalFlatPune',
    listing.badgeText === 'No Brokerage' ? '#NoBrokeragePune' : '#VerifiedListingPune',
  ];

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    const tag = normalizeHashtag(raw);
    if (!tag) continue;
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    deduped.push(tag);
  }
  return deduped.slice(0, MAX_INSTAGRAM_HASHTAGS);
}

export function parseHashtagInput(raw: string, existing: string[] = []): string[] {
  const parts = raw
    .split(/[\s,]+/)
    .map((part) => normalizeHashtag(part))
    .filter(Boolean);

  const result: string[] = [];
  const seen = new Set<string>();

  for (const item of [...existing, ...parts]) {
    const tag = normalizeHashtag(item);
    if (!tag) continue;
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(tag);
    if (result.length >= MAX_INSTAGRAM_HASHTAGS) break;
  }

  return result;
}

export function formatHashtagsBlock(hashtags: string[]): string {
  return hashtags.map((t) => normalizeHashtag(t)).filter(Boolean).join(' ');
}

export interface ValidatePostInput {
  listing: InstagramSelectableListing | null;
  caption: string;
  hashtags: string[];
  scheduledFor?: string | null;
  instagramConnected: boolean;
  autoPublishingEnabled?: boolean;
  action: 'draft' | 'schedule' | 'publish';
  nowMs?: number;
}

export function validateInstagramPostAction(
  input: ValidatePostInput
): { ok: boolean; error?: string } {
  if (!input.listing) {
    return {
      ok: false,
      error: 'Select an approved and available property or roommate listing first.',
    };
  }

  const trimmedCaption = input.caption.trim();
  if (trimmedCaption.length < 5) {
    return {
      ok: false,
      error: 'Please enter a caption (at least 5 characters) before saving.',
    };
  }
  if (trimmedCaption.length > MAX_INSTAGRAM_CAPTION_LENGTH) {
    return {
      ok: false,
      error: `Caption exceeds Instagram's ${MAX_INSTAGRAM_CAPTION_LENGTH}-character limit.`,
    };
  }

  if (input.hashtags.length > MAX_INSTAGRAM_HASHTAGS) {
    return {
      ok: false,
      error: `Instagram allows at most ${MAX_INSTAGRAM_HASHTAGS} hashtags per post.`,
    };
  }

  if (input.action === 'publish') {
    if (!input.instagramConnected) {
      return {
        ok: false,
        error:
          'Direct publishing is disabled until an Instagram Business account is connected.',
      };
    }
    if (!input.autoPublishingEnabled) {
      return {
        ok: false,
        error:
          'Automatic Instagram publishing is disabled in this release. Save drafts or schedule posts while OAuth publishing rollout is pending.',
      };
    }
  }

  if (input.action === 'schedule') {
    if (!input.scheduledFor) {
      return {
        ok: false,
        error: 'Choose a future date and time to schedule this post.',
      };
    }
    const scheduledMs = new Date(input.scheduledFor).getTime();
    if (!Number.isFinite(scheduledMs)) {
      return {
        ok: false,
        error: 'Please provide a valid schedule date and time.',
      };
    }
    const now = input.nowMs ?? Date.now();
    if (scheduledMs <= now - 60_000) {
      return {
        ok: false,
        error: 'Scheduled date and time must be in the future.',
      };
    }
  }

  return { ok: true };
}

export function summarizeInstagramQueue(posts: InstagramPostRecord[]): {
  published: number;
  drafts: number;
  scheduled: number;
} {
  let published = 0;
  let drafts = 0;
  let scheduled = 0;
  for (const post of posts) {
    if (post.status === 'published') published += 1;
    else if (post.status === 'scheduled') scheduled += 1;
    else drafts += 1;
  }
  return { published, drafts, scheduled };
}

export function summarizeInstagramPublishingHistory(posts: InstagramPostRecord[]): {
  published: number;
  drafts: number;
  publishing: number;
  failed: number;
  scheduled: number;
} {
  let published = 0;
  let drafts = 0;
  let publishing = 0;
  let failed = 0;
  let scheduled = 0;
  for (const post of posts) {
    if (post.status === 'published') published += 1;
    else if (post.status === 'publishing') publishing += 1;
    else if (post.status === 'failed') failed += 1;
    else if (post.status === 'scheduled') scheduled += 1;
    else drafts += 1;
  }
  return { published, drafts, publishing, failed, scheduled };
}

export interface ManualPublishPrerequisitesInput {
  connection: InstagramConnectionState;
  listing: InstagramSelectableListing | null;
  caption: string;
  hashtags: string[];
}

export function validateManualPublishPrerequisites(
  input: ManualPublishPrerequisitesInput
): { ok: boolean; reason?: string } {
  if (!input.connection.connected) {
    return {
      ok: false,
      reason: 'Connect your Instagram Business account before publishing.',
    };
  }
  if (!input.connection.publishPermissionGranted) {
    return {
      ok: false,
      reason:
        'Missing Instagram publishing permission (instagram_content_publish). Add it in Meta Developer Dashboard and click Reconnect Instagram.',
    };
  }
  if (!input.connection.publicMediaReachable) {
    return {
      ok: false,
      reason:
        'Meta needs a public HTTPS poster URL (https://www.withbrokers.in). Publish from the live production site or set INSTAGRAM_PUBLIC_MEDIA_ORIGIN.',
    };
  }
  if (!input.connection.canPublishNow) {
    return {
      ok: false,
      reason:
        input.connection.publishingDisabledReason ||
        'Organic publishing prerequisites are not yet verified.',
    };
  }
  if (!input.listing) {
    return {
      ok: false,
      reason: 'Select an approved and available property or roommate listing first.',
    };
  }
  const trimmedCaption = input.caption.trim();
  if (trimmedCaption.length < 5) {
    return {
      ok: false,
      reason: 'Enter a caption of at least 5 characters before publishing.',
    };
  }
  if (trimmedCaption.length > MAX_INSTAGRAM_CAPTION_LENGTH) {
    return {
      ok: false,
      reason: `Caption exceeds Instagram's ${MAX_INSTAGRAM_CAPTION_LENGTH}-character limit.`,
    };
  }
  if (input.hashtags.length > MAX_INSTAGRAM_HASHTAGS) {
    return {
      ok: false,
      reason: `Instagram allows at most ${MAX_INSTAGRAM_HASHTAGS} hashtags per post.`,
    };
  }
  return { ok: true };
}

export function loadStoredInstagramPosts(): InstagramPostRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INSTAGRAM_POSTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is InstagramPostRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.listingCode === 'string' &&
        typeof item.caption === 'string' &&
        (item.status === 'draft' ||
          item.status === 'publishing' ||
          item.status === 'scheduled' ||
          item.status === 'published' ||
          item.status === 'failed')
    );
  } catch {
    return [];
  }
}

export function saveStoredInstagramPosts(posts: InstagramPostRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INSTAGRAM_POSTS_STORAGE_KEY, JSON.stringify(posts));
  } catch {
    // Ignore storage quota issues safely
  }
}

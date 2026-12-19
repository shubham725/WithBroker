import type { InstagramPostStatus } from './instagramMarketing.ts';
import type { InstagramExtendedPostType } from './instagramReels.ts';

export const IST_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+05:30 (India has no DST)

export interface ScheduleListingSnapshot {
  listingKind: 'property' | 'roommate';
  listingCode: string;
  listingTitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  availabilityStatus: string;
  capturedAt: string;
}

export interface LiveListingValidationTarget {
  available: boolean;
  availabilityStatus: string;
  listingTitle?: string;
  locality?: string;
  monthlyRent?: number;
  deposit?: number | null;
  propertyType?: string;
}

export interface ListingChangeCheckResult {
  safeToPublish: boolean;
  reasonCode: null | 'LISTING_UNAVAILABLE' | 'LISTING_RENT_CHANGED' | 'LISTING_LOCALITY_CHANGED' | 'LISTING_TYPE_CHANGED';
  reasonMessage: string | null;
  changes: string[];
}

export interface SuggestedPostingWindow {
  id: string;
  label: string;
  daysOfWeek: number[]; // 0 = Sun, 1 = Mon, ... 6 = Sat (in IST)
  hourIst: number; // 0..23
  minuteIst: number; // 0..59
  audienceNote: string;
  enabled: boolean;
}

export const DEFAULT_PUNE_SUGGESTED_WINDOWS: SuggestedPostingWindow[] = [
  {
    id: 'weekday-morning',
    label: 'Weekday Morning Check-in',
    daysOfWeek: [1, 2, 3, 4, 5],
    hourIst: 10,
    minuteIst: 30,
    audienceNote: 'Starting window before work commute / mid-morning browsing in Pune (IST).',
    enabled: true,
  },
  {
    id: 'weekday-evening',
    label: 'Weekday After-Work Scroll',
    daysOfWeek: [1, 2, 3, 4, 5],
    hourIst: 19,
    minuteIst: 0,
    audienceNote: 'Starting window after IT park & office hours in Pune (IST).',
    enabled: true,
  },
  {
    id: 'weekend-brunch',
    label: 'Weekend Flat-Hunt Window',
    daysOfWeek: [0, 6],
    hourIst: 11,
    minuteIst: 30,
    audienceNote: 'Starting window for weekend house-hunting & roommate searches (IST).',
    enabled: true,
  },
];

export const SUGGESTED_WINDOWS_DISCLAIMER =
  'These are configurable starting posting windows for Pune audiences (IST), not analytics-proven optimal times. Adjust them once you review your real Instagram Insights.';

export const SCHEDULE_RETRY_BACKOFF_MINUTES = [15, 30, 60] as const;
export const DEFAULT_MAX_SCHEDULE_ATTEMPTS = 3;
export const DEFAULT_MISSED_GRACE_MINUTES = 45;

export function isValidUtcIso(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}

/**
 * Converts a naive `YYYY-MM-DDTHH:mm` string entered in IST (`Asia/Kolkata`, UTC+05:30)
 * into a canonical UTC ISO string (`YYYY-MM-DDTHH:mm:ss.000Z`).
 */
export function istDateTimeLocalToUtcIso(istLocal: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(istLocal.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  // Validate calendar overflow (e.g., Feb 30)
  const asUtcIfIstWereUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const check = new Date(asUtcIfIstWereUtc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const utcMs = asUtcIfIstWereUtc - IST_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

/**
 * Converts a UTC ISO timestamp to `YYYY-MM-DDTHH:mm` in IST (`Asia/Kolkata`)
 * suitable for `<input type="datetime-local">`.
 */
export function utcIsoToIstDateTimeLocal(utcIso: string): string | null {
  if (!isValidUtcIso(utcIso)) return null;
  const istDate = new Date(Date.parse(utcIso) + IST_OFFSET_MS);
  const y = istDate.getUTCFullYear();
  const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDate.getUTCDate()).padStart(2, '0');
  const hh = String(istDate.getUTCHours()).padStart(2, '0');
  const mm = String(istDate.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

/**
 * Extracts IST calendar date key (`YYYY-MM-DD`) from a UTC ISO timestamp or epoch ms.
 */
export function getIstDateKey(value: string | number): string {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const istDate = new Date(ms + IST_OFFSET_MS);
  const y = istDate.getUTCFullYear();
  const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIstParts(value: string | number): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0..6
  hour: number;
  minute: number;
  dateKey: string;
} {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  const ist = new Date((Number.isFinite(ms) ? ms : Date.now()) + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  return {
    year,
    month,
    day,
    dayOfWeek: ist.getUTCDay(),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function formatIstDisplay(
  utcIso: string | null | undefined,
  options?: { includeSeconds?: boolean; short?: boolean }
): string {
  if (!utcIso || !isValidUtcIso(utcIso)) return '—';
  const date = new Date(utcIso);
  try {
    const formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: options?.short ? 'short' : 'short',
      year: options?.short ? undefined : 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: options?.includeSeconds ? '2-digit' : undefined,
      hour12: true,
    });
    return `${formatter.format(date)} IST`;
  } catch {
    const local = utcIsoToIstDateTimeLocal(utcIso);
    return local ? `${local.replace('T', ' ')} IST` : '—';
  }
}

export function formatIstTimeOnly(utcIso: string | null | undefined): string {
  if (!utcIso || !isValidUtcIso(utcIso)) return '—';
  try {
    const formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${formatter.format(new Date(utcIso))} IST`;
  } catch {
    const local = utcIsoToIstDateTimeLocal(utcIso);
    return local ? `${local.slice(11, 16)} IST` : '—';
  }
}

export function formatUtcDisplay(utcIso: string | null | undefined): string {
  if (!utcIso || !isValidUtcIso(utcIso)) return '—';
  return new Date(utcIso).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function validateScheduledTimestamp(params: {
  scheduledForUtcIso: string;
  nowMs?: number;
  minLeadMinutes?: number;
  maxAheadDays?: number;
}): { valid: boolean; reason?: string } {
  const { scheduledForUtcIso, nowMs = Date.now(), minLeadMinutes = 5, maxAheadDays = 90 } = params;
  if (!isValidUtcIso(scheduledForUtcIso)) {
    return { valid: false, reason: 'Please select a valid scheduled date and time.' };
  }
  const targetMs = Date.parse(scheduledForUtcIso);
  if (targetMs < nowMs + minLeadMinutes * 60_000) {
    return {
      valid: false,
      reason: `Schedule time must be at least ${minLeadMinutes} minutes in the future (IST).`,
    };
  }
  if (targetMs > nowMs + maxAheadDays * 86_400_000) {
    return {
      valid: false,
      reason: `Schedule time cannot be more than ${maxAheadDays} days ahead.`,
    };
  }
  return { valid: true };
}

export function computeBackoffRetryIso(
  attemptCount: number,
  nowMs = Date.now(),
  maxAttempts = DEFAULT_MAX_SCHEDULE_ATTEMPTS
): string | null {
  if (attemptCount >= maxAttempts) return null;
  const idx = Math.max(0, Math.min(SCHEDULE_RETRY_BACKOFF_MINUTES.length - 1, attemptCount - 1));
  const waitMinutes = SCHEDULE_RETRY_BACKOFF_MINUTES[idx];
  return new Date(nowMs + waitMinutes * 60_000).toISOString();
}

export function isScheduleMissedOrDelayed(
  post: { status: InstagramPostStatus | string; scheduledFor?: string | null; nextRetryAt?: string | null },
  nowMs = Date.now(),
  graceMinutes = DEFAULT_MISSED_GRACE_MINUTES
): boolean {
  if (post.status !== 'scheduled' || !post.scheduledFor || !isValidUtcIso(post.scheduledFor)) {
    return false;
  }
  const dueMs = Date.parse(post.nextRetryAt && isValidUtcIso(post.nextRetryAt) ? post.nextRetryAt : post.scheduledFor);
  return nowMs - dueMs >= graceMinutes * 60_000;
}

export function getNextSchedulerRunUtcIso(
  nowMs = Date.now(),
  offsetMinutes: readonly number[] = [13, 43]
): string {
  const sorted = [...offsetMinutes].sort((a, b) => a - b);
  const now = new Date(nowMs);
  const curMin = now.getUTCMinutes();
  for (const min of sorted) {
    if (min > curMin) {
      const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), min, 0, 0));
      return next.toISOString();
    }
  }
  const nextHour = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours() + 1, sorted[0], 0, 0)
  );
  return nextHour.toISOString();
}

export function isReelDurableHostAvailable(params: {
  r2Configured: boolean;
  publicVideoUrl?: string | null;
}): boolean {
  if (params.r2Configured) return true;
  const raw = (params.publicVideoUrl || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (!parsed.pathname.toLowerCase().endsWith('.mp4')) return false;
    return true;
  } catch {
    return false;
  }
}

export function canSchedulePostType(params: {
  postType: InstagramExtendedPostType;
  r2Configured: boolean;
  publicVideoUrl?: string | null;
}): { allowed: boolean; reason: string | null } {
  if (params.postType === 'single' || params.postType === 'carousel') {
    return { allowed: true, reason: null };
  }
  if (isReelDurableHostAvailable(params)) {
    return { allowed: true, reason: null };
  }
  return {
    allowed: false,
    reason:
      'Reel scheduling requires durable public HTTPS video hosting (Cloudflare R2 configured or a verified public HTTPS .mp4 URL). Single-image and carousel scheduling work without R2.',
  };
}

function normalizeText(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function compareListingSnapshot(
  snapshot: ScheduleListingSnapshot | null | undefined,
  live: LiveListingValidationTarget | null
): ListingChangeCheckResult {
  if (!live || !live.available) {
    return {
      safeToPublish: false,
      reasonCode: 'LISTING_UNAVAILABLE',
      reasonMessage: live?.availabilityStatus
        ? `Listing is no longer available (status: ${live.availabilityStatus}). Scheduled post was paused for admin review.`
        : 'Listing could not be found in live public inventory. Scheduled post was paused for admin review.',
      changes: ['availability'],
    };
  }

  if (!snapshot) {
    return { safeToPublish: true, reasonCode: null, reasonMessage: null, changes: [] };
  }

  const changes: string[] = [];
  if (
    typeof live.monthlyRent === 'number' &&
    live.monthlyRent > 0 &&
    Math.round(live.monthlyRent) !== Math.round(snapshot.monthlyRent)
  ) {
    changes.push(
      `rent changed from ₹${Math.round(snapshot.monthlyRent).toLocaleString('en-IN')} to ₹${Math.round(live.monthlyRent).toLocaleString('en-IN')}`
    );
    return {
      safeToPublish: false,
      reasonCode: 'LISTING_RENT_CHANGED',
      reasonMessage: `Listing details changed before publish (${changes.join('; ')}). Scheduled post was paused so outdated rent is not posted.`,
      changes,
    };
  }

  if (
    live.locality &&
    snapshot.locality &&
    normalizeText(live.locality) !== normalizeText(snapshot.locality)
  ) {
    changes.push(`locality changed from "${snapshot.locality}" to "${live.locality}"`);
    return {
      safeToPublish: false,
      reasonCode: 'LISTING_LOCALITY_CHANGED',
      reasonMessage: `Listing details changed before publish (${changes.join('; ')}). Scheduled post was paused for admin review.`,
      changes,
    };
  }

  if (
    live.propertyType &&
    snapshot.propertyType &&
    normalizeText(live.propertyType) !== normalizeText(snapshot.propertyType)
  ) {
    changes.push(`type changed from "${snapshot.propertyType}" to "${live.propertyType}"`);
    return {
      safeToPublish: false,
      reasonCode: 'LISTING_TYPE_CHANGED',
      reasonMessage: `Listing details changed before publish (${changes.join('; ')}). Scheduled post was paused for admin review.`,
      changes,
    };
  }

  return { safeToPublish: true, reasonCode: null, reasonMessage: null, changes: [] };
}

export function getNextSuggestedWindowsUtc(params: {
  windows?: SuggestedPostingWindow[];
  count?: number;
  nowMs?: number;
  existingScheduledUtcIsos?: string[];
  minLeadMinutes?: number;
}): Array<{ windowId: string; label: string; audienceNote: string; scheduledForUtcIso: string; istDisplay: string }> {
  const windows = (params.windows || DEFAULT_PUNE_SUGGESTED_WINDOWS).filter((w) => w.enabled);
  if (windows.length === 0) return [];
  const count = Math.max(1, Math.min(28, params.count ?? 6));
  const nowMs = params.nowMs ?? Date.now();
  const minMs = nowMs + (params.minLeadMinutes ?? 30) * 60_000;
  const occupiedKeys = new Set(
    (params.existingScheduledUtcIsos || [])
      .filter(isValidUtcIso)
      .map((iso) => {
        const ms = Date.parse(iso);
        // Round to 30-min slot key so we avoid stacking duplicate suggestions
        return Math.floor(ms / (30 * 60_000));
      })
  );

  const candidates: Array<{
    ms: number;
    windowId: string;
    label: string;
    audienceNote: string;
  }> = [];

  const todayIst = getIstParts(nowMs);
  for (let dayOffset = 0; dayOffset < 21; dayOffset++) {
    const baseUtc = Date.UTC(todayIst.year, todayIst.month - 1, todayIst.day + dayOffset, 0, 0, 0, 0);
    const dayDow = new Date(baseUtc).getUTCDay();
    for (const win of windows) {
      if (!win.daysOfWeek.includes(dayDow)) continue;
      const slotUtcMs = baseUtc + (win.hourIst * 60 + win.minuteIst) * 60_000 - IST_OFFSET_MS;
      if (slotUtcMs < minMs) continue;
      const slotKey = Math.floor(slotUtcMs / (30 * 60_000));
      if (occupiedKeys.has(slotKey)) continue;
      candidates.push({
        ms: slotUtcMs,
        windowId: win.id,
        label: win.label,
        audienceNote: win.audienceNote,
      });
    }
  }

  candidates.sort((a, b) => a.ms - b.ms);
  return candidates.slice(0, count).map((c) => {
    const iso = new Date(c.ms).toISOString();
    return {
      windowId: c.windowId,
      label: c.label,
      audienceNote: c.audienceNote,
      scheduledForUtcIso: iso,
      istDisplay: formatIstDisplay(iso),
    };
  });
}

export interface WeeklyPlanCandidateListing {
  listingKind: 'property' | 'roommate';
  listingCode: string;
  title: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  available: boolean;
  imageUrl: string;
  photoCount: number;
}

export interface WeeklyPlanDraftSuggestion {
  listingKind: 'property' | 'roommate';
  listingCode: string;
  title: string;
  locality: string;
  monthlyRent: number;
  recommendedPostType: 'single' | 'carousel';
  suggestedForUtcIso: string;
  suggestedIstDisplay: string;
  windowLabel: string;
  reason: string;
  status: 'draft'; // Never auto-scheduled or auto-published without admin approval
}

export function buildWeeklyContentPlanDrafts(params: {
  listings: WeeklyPlanCandidateListing[];
  existingPosts: Array<{ listingCode: string; status: string; createdAt?: string; publishedAt?: string | null; scheduledFor?: string | null }>;
  windows?: SuggestedPostingWindow[];
  nowMs?: number;
  maxPosts?: number;
  cooldownDays?: number;
}): WeeklyPlanDraftSuggestion[] {
  const nowMs = params.nowMs ?? Date.now();
  const maxPosts = Math.max(1, Math.min(14, params.maxPosts ?? 5));
  const cooldownMs = (params.cooldownDays ?? 14) * 86_400_000;

  const blockedCodes = new Set<string>();
  for (const post of params.existingPosts) {
    const code = post.listingCode.trim().toUpperCase();
    if (!code) continue;
    if (post.status === 'scheduled' || post.status === 'processing' || post.status === 'publishing') {
      blockedCodes.add(code);
      continue;
    }
    if (post.status === 'published') {
      const refMs = Date.parse(post.publishedAt || post.createdAt || '');
      if (Number.isFinite(refMs) && nowMs - refMs < cooldownMs) {
        blockedCodes.add(code);
      }
    }
  }

  const eligible = params.listings.filter(
    (item) =>
      item.available &&
      item.imageUrl.trim().length > 0 &&
      !blockedCodes.has(item.listingCode.trim().toUpperCase())
  );

  // Deduplicate by listing code
  const uniqueEligible: WeeklyPlanCandidateListing[] = [];
  const seen = new Set<string>();
  for (const item of eligible) {
    const key = item.listingCode.trim().toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueEligible.push(item);
  }

  const occupiedSlots = params.existingPosts
    .filter((p) => p.status === 'scheduled' && p.scheduledFor)
    .map((p) => p.scheduledFor!);

  const slots = getNextSuggestedWindowsUtc({
    windows: params.windows,
    count: Math.min(maxPosts, uniqueEligible.length),
    nowMs,
    existingScheduledUtcIsos: occupiedSlots,
  });

  return slots.map((slot, index) => {
    const listing = uniqueEligible[index];
    const recommendedPostType = listing.photoCount >= 2 ? 'carousel' : 'single';
    return {
      listingKind: listing.listingKind,
      listingCode: listing.listingCode,
      title: listing.title,
      locality: listing.locality,
      monthlyRent: listing.monthlyRent,
      recommendedPostType,
      suggestedForUtcIso: slot.scheduledForUtcIso,
      suggestedIstDisplay: slot.istDisplay,
      windowLabel: slot.label,
      reason:
        recommendedPostType === 'carousel'
          ? `Available listing with ${listing.photoCount} photos — draft carousel ready for admin review.`
          : 'Available listing not posted recently — draft single-image poster ready for admin review.',
      status: 'draft',
    };
  });
}

export function normalizeScheduleNote(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 280);
  return trimmed || null;
}

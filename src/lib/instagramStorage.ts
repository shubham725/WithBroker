import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { Pool } from 'pg';
import {
  sanitizeCarouselConfig,
  type CarouselConfig,
} from '../utils/instagramCarousel.ts';
import {
  sanitizeReelConfig,
  type InstagramExtendedPostType,
  type ReelConfig,
} from '../utils/instagramReels.ts';
import type { ScheduleListingSnapshot } from '../utils/instagramScheduling.ts';

export type InstagramStorageBackendMode = 'firestore' | 'postgres' | 'memory' | 'unconfigured';

export interface StoredInstagramOAuthState {
  stateHash: string;
  nonceHash: string;
  adminEmail: string;
  adminUid: string;
  redirectUri: string;
  createdAt: number;
  expiresAt: number;
  consumedAt: number | null;
}

export interface StoredInstagramConnection {
  provider: 'meta_unified';
  connectionStatus: 'Connected' | 'Expired' | 'Revoked' | 'Error';
  encryptedAccessToken: string;
  tokenType: string;
  expiresAt: string | null;
  instagramAccountId: string;
  username: string;
  accountName: string | null;
  profilePictureUrl: string | null;
  followersCount: number | null;
  mediaCount: number | null;
  accountType: string | null;
  facebookPageId: string | null;
  facebookPageName: string | null;
  grantedPermissions: string[];
  declinedPermissions: string[];
  connectedByEmail: string;
  connectedAt: string;
  updatedAt: string;
  lastVerifiedAt: string | null;
  lastError: string | null;
}

export type InstagramPostDbStatus =
  | 'draft'
  | 'publishing'
  | 'processing'
  | 'published'
  | 'failed'
  | 'scheduled'
  | 'cancelled';

export interface SchedulerRunDetailItem {
  postId: string;
  listingCode: string;
  postType: InstagramExtendedPostType;
  outcome: 'published' | 'paused' | 'retry_scheduled' | 'failed' | 'skipped';
  reason?: string | null;
  igMediaId?: string | null;
}

export interface SchedulerRunRecord {
  id: string;
  triggerSource: 'cron' | 'github_actions' | 'manual_admin' | 'test';
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'disabled' | 'partial' | 'failed';
  dueCount: number;
  claimedCount: number;
  publishedCount: number;
  pausedCount: number;
  failedCount: number;
  skippedCount: number;
  errorSummary: string | null;
  details: SchedulerRunDetailItem[];
}

export interface SchedulerAlertRecord {
  id: string;
  postId: string | null;
  listingCode: string | null;
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
}

export interface StoredInstagramPoster {
  id: string;
  listingCode: string;
  contentType: 'image/jpeg';
  bytes: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  createdBy: string;
  createdAt: string;
}

export type StoredPosterTemplateId =
  | 'royal_purple'
  | 'luxury_black_gold'
  | 'minimal_clean_white'
  | 'modern_real_estate'
  | 'bold_rent_highlight'
  | 'roommate_special';

export type StoredRentHighlightStyle = 'solid' | 'outlined' | 'minimal';

export interface StoredPosterFieldVisibility {
  showDeposit: boolean;
  showPropertyType: boolean;
  showFurnishing: boolean;
  showLocation: boolean;
  showListingId: boolean;
  showAvailability: boolean;
  showBrokerage: boolean;
  showContact: boolean;
}

export interface StoredPosterDesign {
  templateId: StoredPosterTemplateId;
  brandColor: string;
  rentHighlightStyle: StoredRentHighlightStyle;
  fieldVisibility: StoredPosterFieldVisibility;
}

export const POSTER_TEMPLATE_ID_LIST: readonly StoredPosterTemplateId[] = [
  'royal_purple',
  'luxury_black_gold',
  'minimal_clean_white',
  'modern_real_estate',
  'bold_rent_highlight',
  'roommate_special',
];

export const RENT_HIGHLIGHT_STYLE_LIST: readonly StoredRentHighlightStyle[] = [
  'solid',
  'outlined',
  'minimal',
];

export const DEFAULT_STORED_POSTER_FIELD_VISIBILITY: StoredPosterFieldVisibility = {
  showDeposit: true,
  showPropertyType: true,
  showFurnishing: true,
  showLocation: true,
  showListingId: true,
  showAvailability: false,
  showBrokerage: false,
  showContact: true,
};

const POSTER_TEMPLATE_DEFAULTS: Record<
  StoredPosterTemplateId,
  { dbTheme: 'purple' | 'midnight' | 'light'; color: string; rentStyle: StoredRentHighlightStyle }
> = {
  royal_purple: { dbTheme: 'purple', color: '#6B1CD4', rentStyle: 'solid' },
  luxury_black_gold: { dbTheme: 'midnight', color: '#C9A227', rentStyle: 'outlined' },
  minimal_clean_white: { dbTheme: 'light', color: '#6B1CD4', rentStyle: 'minimal' },
  modern_real_estate: { dbTheme: 'light', color: '#1E293B', rentStyle: 'solid' },
  bold_rent_highlight: { dbTheme: 'purple', color: '#6B1CD4', rentStyle: 'solid' },
  roommate_special: { dbTheme: 'midnight', color: '#701A75', rentStyle: 'solid' },
};

export function isValidPosterTemplateId(value: unknown): value is StoredPosterTemplateId {
  return (
    typeof value === 'string' &&
    (POSTER_TEMPLATE_ID_LIST as readonly string[]).includes(value)
  );
}

export function deriveLegacyPosterTheme(
  templateId: StoredPosterTemplateId | null | undefined,
  fallback?: unknown
): 'purple' | 'midnight' | 'light' {
  if (templateId && POSTER_TEMPLATE_DEFAULTS[templateId]) {
    return POSTER_TEMPLATE_DEFAULTS[templateId].dbTheme;
  }
  if (fallback === 'midnight' || fallback === 'light' || fallback === 'purple') {
    return fallback;
  }
  return 'purple';
}

export function sanitizeStoredPosterDesign(input: unknown): StoredPosterDesign | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const raw = input as Record<string, unknown>;
  if (!isValidPosterTemplateId(raw.templateId)) {
    return null;
  }
  const defaults = POSTER_TEMPLATE_DEFAULTS[raw.templateId];
  const rawColor = typeof raw.brandColor === 'string' ? raw.brandColor.trim() : '';
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toUpperCase() : defaults.color;

  const rentHighlightStyle: StoredRentHighlightStyle =
    typeof raw.rentHighlightStyle === 'string' &&
    (RENT_HIGHLIGHT_STYLE_LIST as readonly string[]).includes(raw.rentHighlightStyle)
      ? (raw.rentHighlightStyle as StoredRentHighlightStyle)
      : defaults.rentStyle;

  const rawVis =
    raw.fieldVisibility && typeof raw.fieldVisibility === 'object' && !Array.isArray(raw.fieldVisibility)
      ? (raw.fieldVisibility as Record<string, unknown>)
      : {};

  const pickBool = (key: keyof StoredPosterFieldVisibility): boolean =>
    typeof rawVis[key] === 'boolean'
      ? (rawVis[key] as boolean)
      : DEFAULT_STORED_POSTER_FIELD_VISIBILITY[key];

  return {
    templateId: raw.templateId,
    brandColor,
    rentHighlightStyle,
    fieldVisibility: {
      showDeposit: pickBool('showDeposit'),
      showPropertyType: pickBool('showPropertyType'),
      showFurnishing: pickBool('showFurnishing'),
      showLocation: pickBool('showLocation'),
      showListingId: pickBool('showListingId'),
      showAvailability: pickBool('showAvailability'),
      showBrokerage: pickBool('showBrokerage'),
      showContact: pickBool('showContact'),
    },
  };
}

function clonePosterDesign(design: StoredPosterDesign | null | undefined): StoredPosterDesign | null {
  if (!design) return null;
  const sanitized = sanitizeStoredPosterDesign(design);
  if (!sanitized) return null;
  return {
    ...sanitized,
    fieldVisibility: { ...sanitized.fieldVisibility },
  };
}

function cloneCarouselConfig(
  config: CarouselConfig | null | undefined
): CarouselConfig | null {
  if (!config) return null;
  const sanitized = sanitizeCarouselConfig(config);
  if (!sanitized) return null;
  return {
    ...sanitized,
    slides: sanitized.slides.map((slide) => ({ ...slide })),
    ...(sanitized.posterIds ? { posterIds: [...sanitized.posterIds] } : {}),
    ...(sanitized.posterUrls ? { posterUrls: [...sanitized.posterUrls] } : {}),
    ...(sanitized.childContainerIds
      ? { childContainerIds: [...sanitized.childContainerIds] }
      : {}),
  };
}

function cloneReelConfig(config: ReelConfig | null | undefined): ReelConfig | null {
  if (!config) return null;
  const sanitized = sanitizeReelConfig(config);
  if (!sanitized) return null;
  return {
    ...sanitized,
    selectedPhotos: [...sanitized.selectedPhotos],
  };
}

function normalizePostType(raw: unknown): InstagramExtendedPostType {
  if (raw === 'carousel') return 'carousel';
  if (raw === 'reel') return 'reel';
  return 'single';
}

function cloneListingSnapshot(
  snapshot: ScheduleListingSnapshot | null | undefined
): ScheduleListingSnapshot | null {
  if (!snapshot) return null;
  return { ...snapshot };
}

function cloneStoredPost(post: StoredInstagramPost): StoredInstagramPost {
  return {
    ...post,
    hashtags: [...post.hashtags],
    posterDesign: clonePosterDesign(post.posterDesign),
    postType: normalizePostType(post.postType),
    carouselConfig: cloneCarouselConfig(post.carouselConfig),
    reelConfig: cloneReelConfig(post.reelConfig),
    listingSnapshot: cloneListingSnapshot(post.listingSnapshot),
  };
}

export interface StoredInstagramPost {
  id: string;
  idempotencyKey: string;
  listingKind: 'property' | 'roommate';
  listingCode: string;
  listingTitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  posterId: string | null;
  posterUrl: string | null;
  posterTheme: 'purple' | 'midnight' | 'light';
  posterAspect: '4:5' | '1:1';
  posterHeadline: string;
  posterSubheadline: string;
  posterBadgeText: string;
  posterDesign?: StoredPosterDesign | null;
  postType?: InstagramExtendedPostType;
  carouselConfig?: CarouselConfig | null;
  reelConfig?: ReelConfig | null;
  sourceImageUrl: string;
  caption: string;
  hashtags: string[];
  fullCaption: string;
  status: InstagramPostDbStatus;
  instagramAccountId: string | null;
  instagramUsername: string | null;
  igContainerId: string | null;
  igMediaId: string | null;
  permalink: string | null;
  failureCode: string | null;
  failureReason: string | null;
  retrySafe: boolean;
  scheduledFor: string | null;
  publishedAt: string | null;
  scheduleLockedAt?: string | null;
  scheduleLockedBy?: string | null;
  scheduleLeaseExpiresAt?: string | null;
  scheduleAttemptCount?: number;
  scheduleMaxAttempts?: number;
  nextRetryAt?: string | null;
  cancelledAt?: string | null;
  pausedReason?: string | null;
  listingSnapshot?: ScheduleListingSnapshot | null;
  scheduledTimezone?: string;
  scheduleNote?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ClaimPostPublishResult =
  | { claimed: true; record: StoredInstagramPost }
  | {
      claimed: false;
      reason: 'already_published' | 'already_publishing' | 'idempotency_conflict' | 'duplicate_listing';
      existing: StoredInstagramPost;
    };

export interface InstagramStorageAdapter {
  readonly mode: InstagramStorageBackendMode;
  saveOAuthState(state: StoredInstagramOAuthState): Promise<void>;
  consumeOAuthState(stateHash: string, nowMs: number): Promise<StoredInstagramOAuthState | null>;
  getConnection(): Promise<StoredInstagramConnection | null>;
  saveConnection(record: StoredInstagramConnection): Promise<void>;
  deleteConnection(): Promise<void>;
  savePoster(poster: StoredInstagramPoster): Promise<void>;
  getPoster(id: string): Promise<StoredInstagramPoster | null>;
  findPosterBySha256(listingCode: string, sha256: string): Promise<StoredInstagramPoster | null>;
  listPosts(): Promise<StoredInstagramPost[]>;
  getPost(id: string): Promise<StoredInstagramPost | null>;
  getPostByIdempotencyKey(key: string): Promise<StoredInstagramPost | null>;
  upsertPost(post: StoredInstagramPost): Promise<StoredInstagramPost>;
  claimPostForPublishing(options: {
    post: StoredInstagramPost;
    allowDuplicateListing?: boolean;
  }): Promise<ClaimPostPublishResult>;
  updatePost(id: string, patch: Partial<StoredInstagramPost>): Promise<StoredInstagramPost | null>;
  deletePost(id: string): Promise<{ deleted: boolean; reason?: 'not_found' | 'protected_status' }>;
  claimDueScheduledPosts(options: {
    nowIso: string;
    leaseMs: number;
    workerId: string;
    limit: number;
  }): Promise<StoredInstagramPost[]>;
  recordSchedulerRun(run: SchedulerRunRecord): Promise<SchedulerRunRecord>;
  listSchedulerRuns(limit?: number): Promise<SchedulerRunRecord[]>;
  addSchedulerAlert(alert: SchedulerAlertRecord): Promise<SchedulerAlertRecord>;
  listSchedulerAlerts(limit?: number): Promise<SchedulerAlertRecord[]>;
  acknowledgeSchedulerAlert(id: string, adminEmail: string): Promise<SchedulerAlertRecord | null>;
  pruneSchedulerLogs(retentionDays?: number): Promise<{ runsDeleted: number; alertsDeleted: number }>;
}

export class InstagramStorageConfigError extends Error {
  readonly code = 'STORAGE_NOT_CONFIGURED';
  readonly httpStatus = 500;

  constructor(message: string) {
    super(message);
    this.name = 'InstagramStorageConfigError';
  }
}

const FIRESTORE_STATES_COLLECTION = 'crm_instagram_oauth_states';
const FIRESTORE_CONNECTIONS_COLLECTION = 'crm_private_integrations';
const FIRESTORE_CONNECTION_DOC_ID = 'instagram';
const POSTGRES_CONNECTION_KEY = 'instagram';
const MAX_MEMORY_STATES = 200;

interface MemoryInstagramStore {
  states: Map<string, StoredInstagramOAuthState>;
  connection: StoredInstagramConnection | null;
  posters: Map<string, StoredInstagramPoster>;
  posts: Map<string, StoredInstagramPost>;
  schedulerRuns: SchedulerRunRecord[];
  schedulerAlerts: SchedulerAlertRecord[];
}

declare global {
  var _wbInstagramMemoryStore: MemoryInstagramStore | undefined;
  var _wbInstagramPgPool: Pool | undefined;
  var _wbInstagramPgSchemaReady: Promise<void> | undefined;
  var _wbInstagramPgPublishingSchemaReady: Promise<void> | undefined;
  var _wbInstagramPgPosterDesignReady: Promise<boolean> | undefined;
  var _wbInstagramPgCarouselReady: Promise<boolean> | undefined;
  var _wbInstagramPgReelReady: Promise<boolean> | undefined;
  var _wbInstagramPgSchedulingReady: Promise<boolean> | undefined;
}

export function isProductionEnvironment(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.VERCEL === '1' || env.NODE_ENV === 'production';
}

function getMemoryStore(): MemoryInstagramStore {
  if (!globalThis._wbInstagramMemoryStore) {
    globalThis._wbInstagramMemoryStore = {
      states: new Map<string, StoredInstagramOAuthState>(),
      connection: null,
      posters: new Map<string, StoredInstagramPoster>(),
      posts: new Map<string, StoredInstagramPost>(),
      schedulerRuns: [],
      schedulerAlerts: [],
    };
  }
  return globalThis._wbInstagramMemoryStore;
}

export function createMemoryInstagramStorage(initial?: Partial<MemoryInstagramStore>): InstagramStorageAdapter {
  const store: MemoryInstagramStore = {
    states: initial?.states ?? new Map<string, StoredInstagramOAuthState>(),
    connection: initial?.connection ?? null,
    posters: initial?.posters ?? new Map<string, StoredInstagramPoster>(),
    posts: initial?.posts ?? new Map<string, StoredInstagramPost>(),
    schedulerRuns: initial?.schedulerRuns ?? [],
    schedulerAlerts: initial?.schedulerAlerts ?? [],
  };

  return {
    mode: 'memory',
    async saveOAuthState(state) {
      if (store.states.size >= MAX_MEMORY_STATES) {
        const now = Date.now();
        for (const [key, item] of store.states.entries()) {
          if (item.consumedAt !== null || item.expiresAt <= now) {
            store.states.delete(key);
          }
        }
        while (store.states.size >= MAX_MEMORY_STATES) {
          const oldest = store.states.keys().next().value;
          if (!oldest) break;
          store.states.delete(oldest);
        }
      }
      store.states.set(state.stateHash, { ...state });
    },
    async consumeOAuthState(stateHash, nowMs) {
      const existing = store.states.get(stateHash);
      if (!existing) return null;
      if (existing.consumedAt !== null) return null;
      if (existing.expiresAt <= nowMs) {
        store.states.delete(stateHash);
        return null;
      }
      const updated: StoredInstagramOAuthState = { ...existing, consumedAt: nowMs };
      store.states.set(stateHash, updated);
      return { ...updated };
    },
    async getConnection() {
      return store.connection ? { ...store.connection } : null;
    },
    async saveConnection(record) {
      store.connection = { ...record };
    },
    async deleteConnection() {
      store.connection = null;
    },
    async savePoster(poster) {
      store.posters.set(poster.id, { ...poster, bytes: Buffer.from(poster.bytes) });
    },
    async getPoster(id) {
      const found = store.posters.get(id);
      return found ? { ...found, bytes: Buffer.from(found.bytes) } : null;
    },
    async findPosterBySha256(listingCode, sha256) {
      for (const found of store.posters.values()) {
        if (found.listingCode === listingCode && found.sha256 === sha256) {
          return { ...found, bytes: Buffer.from(found.bytes) };
        }
      }
      return null;
    },
    async listPosts() {
      return Array.from(store.posts.values())
        .map(cloneStoredPost)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    },
    async getPost(id) {
      const found = store.posts.get(id);
      return found ? cloneStoredPost(found) : null;
    },
    async getPostByIdempotencyKey(key) {
      for (const p of store.posts.values()) {
        if (p.idempotencyKey === key) return cloneStoredPost(p);
      }
      return null;
    },
    async upsertPost(post) {
      const copy = cloneStoredPost(post);
      store.posts.set(copy.id, copy);
      return cloneStoredPost(copy);
    },
    async claimPostForPublishing({ post, allowDuplicateListing = false }) {
      const byId = store.posts.get(post.id);
      if (byId) {
        if (byId.status === 'published') {
          return { claimed: false, reason: 'already_published', existing: cloneStoredPost(byId) };
        }
        if (byId.status === 'publishing') {
          return { claimed: false, reason: 'already_publishing', existing: cloneStoredPost(byId) };
        }
      }
      for (const existing of store.posts.values()) {
        if (existing.id !== post.id && existing.idempotencyKey === post.idempotencyKey) {
          return {
            claimed: false,
            reason:
              existing.status === 'published'
                ? 'already_published'
                : existing.status === 'publishing'
                  ? 'already_publishing'
                  : 'idempotency_conflict',
            existing: cloneStoredPost(existing),
          };
        }
      }
      if (!allowDuplicateListing) {
        for (const existing of store.posts.values()) {
          if (
            existing.id !== post.id &&
            existing.listingCode === post.listingCode &&
            existing.listingKind === post.listingKind &&
            (existing.status === 'published' || existing.status === 'publishing')
          ) {
            return {
              claimed: false,
              reason: existing.status === 'publishing' ? 'already_publishing' : 'duplicate_listing',
              existing: cloneStoredPost(existing),
            };
          }
        }
      }
      const claimedRecord: StoredInstagramPost = {
        ...cloneStoredPost(post),
        status: 'publishing',
        failureCode: null,
        failureReason: null,
        retrySafe: false,
        updatedAt: new Date().toISOString(),
      };
      store.posts.set(claimedRecord.id, claimedRecord);
      return { claimed: true, record: cloneStoredPost(claimedRecord) };
    },
    async updatePost(id, patch) {
      const existing = store.posts.get(id);
      if (!existing) return null;
      const updated: StoredInstagramPost = {
        ...existing,
        ...patch,
        hashtags: patch.hashtags ? [...patch.hashtags] : [...existing.hashtags],
        posterDesign:
          patch.posterDesign !== undefined
            ? clonePosterDesign(patch.posterDesign)
            : clonePosterDesign(existing.posterDesign),
        postType:
          patch.postType !== undefined
            ? normalizePostType(patch.postType)
            : normalizePostType(existing.postType),
        carouselConfig:
          patch.carouselConfig !== undefined
            ? cloneCarouselConfig(patch.carouselConfig)
            : cloneCarouselConfig(existing.carouselConfig),
        reelConfig:
          patch.reelConfig !== undefined
            ? cloneReelConfig(patch.reelConfig)
            : cloneReelConfig(existing.reelConfig),
        listingSnapshot:
          patch.listingSnapshot !== undefined
            ? cloneListingSnapshot(patch.listingSnapshot)
            : cloneListingSnapshot(existing.listingSnapshot),
        updatedAt: new Date().toISOString(),
      };
      store.posts.set(id, updated);
      return cloneStoredPost(updated);
    },
    async deletePost(id) {
      const existing = store.posts.get(id);
      if (!existing) return { deleted: false, reason: 'not_found' };
      if (
        existing.status === 'published' ||
        existing.status === 'publishing' ||
        existing.status === 'processing'
      ) {
        return { deleted: false, reason: 'protected_status' };
      }
      store.posts.delete(id);
      return { deleted: true };
    },
    async claimDueScheduledPosts({ nowIso, leaseMs, workerId, limit }) {
      const nowMs = Date.parse(nowIso);
      const leaseExpiresIso = new Date(nowMs + Math.max(60_000, leaseMs)).toISOString();
      const maxCount = Math.max(1, Math.min(20, limit));
      const candidates = Array.from(store.posts.values())
        .filter((p) => {
          if (p.status === 'scheduled' && p.scheduledFor) {
            const dueIso = p.nextRetryAt || p.scheduledFor;
            const dueMs = Date.parse(dueIso);
            if (!Number.isFinite(dueMs) || dueMs > nowMs) return false;
            if (p.scheduleLeaseExpiresAt && Date.parse(p.scheduleLeaseExpiresAt) > nowMs) {
              return false;
            }
            return true;
          }
          // Reclaim stale 'processing' lease ONLY when no IG container was created (safe before Meta handoff)
          if (
            p.status === 'processing' &&
            !p.igContainerId &&
            !p.igMediaId &&
            p.scheduleLeaseExpiresAt &&
            Date.parse(p.scheduleLeaseExpiresAt) <= nowMs &&
            (p.scheduleAttemptCount ?? 0) < (p.scheduleMaxAttempts ?? 3)
          ) {
            return true;
          }
          return false;
        })
        .sort((a, b) => Date.parse(a.scheduledFor || '') - Date.parse(b.scheduledFor || ''))
        .slice(0, maxCount);

      const claimed: StoredInstagramPost[] = [];
      for (const candidate of candidates) {
        const next: StoredInstagramPost = {
          ...candidate,
          status: 'processing',
          scheduleLockedAt: nowIso,
          scheduleLockedBy: workerId,
          scheduleLeaseExpiresAt: leaseExpiresIso,
          scheduleAttemptCount: (candidate.scheduleAttemptCount ?? 0) + 1,
          updatedAt: nowIso,
        };
        store.posts.set(candidate.id, next);
        claimed.push(cloneStoredPost(next));
      }
      return claimed;
    },
    async recordSchedulerRun(run) {
      const idx = store.schedulerRuns.findIndex((r) => r.id === run.id);
      const copy: SchedulerRunRecord = {
        ...run,
        details: run.details.map((d) => ({ ...d })),
      };
      if (idx >= 0) {
        store.schedulerRuns[idx] = copy;
      } else {
        store.schedulerRuns.unshift(copy);
        if (store.schedulerRuns.length > 100) {
          store.schedulerRuns.length = 100;
        }
      }
      return { ...copy, details: copy.details.map((d) => ({ ...d })) };
    },
    async listSchedulerRuns(limit = 20) {
      return store.schedulerRuns
        .slice(0, Math.max(1, Math.min(100, limit)))
        .map((r) => ({ ...r, details: r.details.map((d) => ({ ...d })) }));
    },
    async addSchedulerAlert(alert) {
      const copy: SchedulerAlertRecord = { ...alert };
      store.schedulerAlerts.unshift(copy);
      if (store.schedulerAlerts.length > 100) {
        store.schedulerAlerts.length = 100;
      }
      return { ...copy };
    },
    async listSchedulerAlerts(limit = 30) {
      return store.schedulerAlerts
        .slice(0, Math.max(1, Math.min(100, limit)))
        .map((a) => ({ ...a }));
    },
    async acknowledgeSchedulerAlert(id, adminEmail) {
      const found = store.schedulerAlerts.find((a) => a.id === id);
      if (!found) return null;
      found.acknowledgedAt = new Date().toISOString();
      found.acknowledgedBy = adminEmail;
      return { ...found };
    },
    async pruneSchedulerLogs(retentionDays = 90) {
      const safeDays = Math.max(7, Math.min(365, Math.floor(retentionDays)));
      const cutoffMs = Date.now() - safeDays * 24 * 60 * 60 * 1000;
      const beforeRuns = store.schedulerRuns.length;
      store.schedulerRuns = store.schedulerRuns.filter((r) => {
        const ts = Date.parse(r.startedAt || '');
        return !Number.isFinite(ts) || ts >= cutoffMs;
      });
      const beforeAlerts = store.schedulerAlerts.length;
      store.schedulerAlerts = store.schedulerAlerts.filter((a) => {
        const ts = Date.parse(a.createdAt || '');
        return !Number.isFinite(ts) || ts >= cutoffMs;
      });
      return {
        runsDeleted: beforeRuns - store.schedulerRuns.length,
        alertsDeleted: beforeAlerts - store.schedulerAlerts.length,
      };
    },
  };
}

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as FirebaseAppletConfig;
        if (parsed.projectId) return parsed;
      }
    } catch {
      // Ignore unreadable config candidate
    }
  }
  return null;
}

function parseServiceAccountFromEnv(
  env: Record<string, string | undefined> = process.env
): Record<string, unknown> | null {
  const raw =
    env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
    env.RENTAL_FIREBASE_CREDENTIALS?.trim() ||
    '';
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getConfiguredFirestoreAdmin(
  env: Record<string, string | undefined> = process.env
): Firestore | null {
  const serviceAccount = parseServiceAccountFromEnv(env);
  const appletConfig = loadFirebaseAppletConfig();
  if (!serviceAccount || !appletConfig?.projectId) return null;
  if (serviceAccount.project_id !== appletConfig.projectId) return null;

  const appName = 'wb-instagram-oauth-admin';
  const existingApp = getApps().find((a) => a.name === appName);
  const app =
    existingApp ||
    initializeApp(
      {
        projectId: appletConfig.projectId,
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
      },
      appName
    );

  return appletConfig.firestoreDatabaseId
    ? getFirestore(app, appletConfig.firestoreDatabaseId)
    : getFirestore(app);
}

function createFirestoreInstagramStorage(db: Firestore): InstagramStorageAdapter {
  return {
    mode: 'firestore',
    async saveOAuthState(state) {
      await db.collection(FIRESTORE_STATES_COLLECTION).doc(state.stateHash).set(state);
    },
    async consumeOAuthState(stateHash, nowMs) {
      const ref = db.collection(FIRESTORE_STATES_COLLECTION).doc(stateHash);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const data = snap.data() as StoredInstagramOAuthState | undefined;
        if (!data) return null;
        if (data.consumedAt !== null && data.consumedAt !== undefined) return null;
        if (typeof data.expiresAt !== 'number' || data.expiresAt <= nowMs) return null;
        tx.update(ref, { consumedAt: nowMs });
        return { ...data, consumedAt: nowMs };
      });
    },
    async getConnection() {
      const snap = await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .get();
      if (!snap.exists) return null;
      return (snap.data() as StoredInstagramConnection | undefined) ?? null;
    },
    async saveConnection(record) {
      await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .set(record);
    },
    async deleteConnection() {
      await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .delete();
    },
    async savePoster() {
      throw new InstagramStorageConfigError(
        'Instagram poster storage requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async getPoster() {
      return null;
    },
    async findPosterBySha256() {
      return null;
    },
    async listPosts() {
      return [];
    },
    async getPost() {
      return null;
    },
    async getPostByIdempotencyKey() {
      return null;
    },
    async upsertPost() {
      throw new InstagramStorageConfigError(
        'Instagram publishing history requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async claimPostForPublishing() {
      throw new InstagramStorageConfigError(
        'Instagram publishing requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async updatePost() {
      return null;
    },
    async deletePost() {
      return { deleted: false, reason: 'not_found' };
    },
    async claimDueScheduledPosts() {
      throw new InstagramStorageConfigError(
        'Instagram scheduling requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async recordSchedulerRun() {
      throw new InstagramStorageConfigError(
        'Instagram scheduling requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async listSchedulerRuns() {
      return [];
    },
    async addSchedulerAlert() {
      throw new InstagramStorageConfigError(
        'Instagram scheduling requires Neon PostgreSQL (DATABASE_URL).'
      );
    },
    async listSchedulerAlerts() {
      return [];
    },
    async acknowledgeSchedulerAlert() {
      return null;
    },
    async pruneSchedulerLogs() {
      return { runsDeleted: 0, alertsDeleted: 0 };
    },
  };
}

function hasPostgresEnv(env: Record<string, string | undefined> = process.env): boolean {
  if (env.DATABASE_URL?.trim()) return true;
  return Boolean(
    env.SQL_HOST?.trim() &&
      env.SQL_USER?.trim() &&
      env.SQL_PASSWORD?.trim() &&
      env.SQL_DB_NAME?.trim()
  );
}

function getPostgresPool(env: Record<string, string | undefined> = process.env): Pool {
  if (!globalThis._wbInstagramPgPool) {
    globalThis._wbInstagramPgPool = env.DATABASE_URL?.trim()
      ? new Pool({
          connectionString: env.DATABASE_URL.trim(),
          max: 5,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 30000,
        })
      : new Pool({
          host: env.SQL_HOST,
          user: env.SQL_USER,
          password: env.SQL_PASSWORD,
          database: env.SQL_DB_NAME,
          max: 5,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 30000,
        });
  }
  return globalThis._wbInstagramPgPool;
}

async function ensurePostgresInstagramTables(pool: Pool): Promise<void> {
  if (!globalThis._wbInstagramPgSchemaReady) {
    globalThis._wbInstagramPgSchemaReady = (async () => {
      try {
        const regCheck = await pool.query<{ s: string | null; c: string | null }>(
          `SELECT to_regclass('public.crm_instagram_oauth_states') AS s, to_regclass('public.crm_instagram_connections') AS c`
        );
        if (regCheck.rows[0]?.s && regCheck.rows[0]?.c) {
          return;
        }
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_oauth_states (
            state_hash TEXT PRIMARY KEY,
            nonce_hash TEXT NOT NULL,
            admin_email TEXT NOT NULL,
            admin_uid TEXT NOT NULL,
            redirect_uri TEXT NOT NULL,
            created_at BIGINT NOT NULL,
            expires_at BIGINT NOT NULL,
            consumed_at BIGINT NULL
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_connections (
            id TEXT PRIMARY KEY,
            payload JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
      } catch (err) {
        globalThis._wbInstagramPgSchemaReady = undefined;
        const msg = err instanceof Error ? err.message : String(err);
        throw new InstagramStorageConfigError(
          `PostgreSQL Instagram storage tables are missing and could not be auto-created (${msg}). Apply migrations/002_instagram_unified_login.sql or configure FIREBASE_SERVICE_ACCOUNT_JSON.`
        );
      }
    })();
  }
  return globalThis._wbInstagramPgSchemaReady;
}

async function ensurePostgresPublishingTables(pool: Pool): Promise<void> {
  if (!globalThis._wbInstagramPgPublishingSchemaReady) {
    globalThis._wbInstagramPgPublishingSchemaReady = (async () => {
      try {
        const regCheck = await pool.query<{ posters: string | null; posts: string | null }>(
          `SELECT to_regclass('public.crm_instagram_posters') AS posters, to_regclass('public.crm_instagram_posts') AS posts`
        );
        if (regCheck.rows[0]?.posters && regCheck.rows[0]?.posts) {
          return;
        }
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_posters (
            id TEXT PRIMARY KEY,
            listing_code TEXT NOT NULL,
            content_type TEXT NOT NULL CHECK (content_type = 'image/jpeg'),
            bytes BYTEA NOT NULL,
            width INTEGER NOT NULL CHECK (width = 1080),
            height INTEGER NOT NULL CHECK (height IN (1080, 1350)),
            size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2621440),
            sha256 TEXT NOT NULL,
            created_by TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_posts (
            id TEXT PRIMARY KEY,
            idempotency_key TEXT UNIQUE NOT NULL,
            listing_kind TEXT NOT NULL CHECK (listing_kind IN ('property', 'roommate')),
            listing_code TEXT NOT NULL,
            listing_title TEXT NOT NULL,
            locality TEXT NOT NULL DEFAULT '',
            monthly_rent INTEGER NOT NULL DEFAULT 0,
            deposit INTEGER NULL,
            property_type TEXT NOT NULL DEFAULT '',
            poster_id TEXT NULL REFERENCES crm_instagram_posters(id) ON DELETE SET NULL,
            poster_url TEXT NULL,
            poster_theme TEXT NOT NULL DEFAULT 'purple' CHECK (poster_theme IN ('purple', 'midnight', 'light')),
            poster_aspect TEXT NOT NULL DEFAULT '4:5' CHECK (poster_aspect IN ('4:5', '1:1')),
            poster_headline TEXT NOT NULL DEFAULT '',
            poster_subheadline TEXT NOT NULL DEFAULT '',
            poster_badge_text TEXT NOT NULL DEFAULT '',
            poster_design JSONB NULL,
            post_type TEXT NOT NULL DEFAULT 'single' CHECK (post_type IN ('single', 'carousel', 'reel')),
            carousel_config JSONB NULL,
            reel_config JSONB NULL,
            source_image_url TEXT NOT NULL DEFAULT '',
            caption TEXT NOT NULL,
            hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
            full_caption TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('draft', 'publishing', 'published', 'failed', 'scheduled')),
            instagram_account_id TEXT NULL,
            instagram_username TEXT NULL,
            ig_container_id TEXT NULL,
            ig_media_id TEXT NULL,
            permalink TEXT NULL,
            failure_code TEXT NULL,
            failure_reason TEXT NULL,
            retry_safe BOOLEAN NOT NULL DEFAULT FALSE,
            scheduled_for TIMESTAMPTZ NULL,
            published_at TIMESTAMPTZ NULL,
            created_by TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
      } catch (err) {
        globalThis._wbInstagramPgPublishingSchemaReady = undefined;
        const msg = err instanceof Error ? err.message : String(err);
        throw new InstagramStorageConfigError(
          `PostgreSQL publishing tables are missing (${msg}). Execute migrations/003_instagram_organic_publishing.sql in Neon SQL Editor.`
        );
      }
    })();
  }
  return globalThis._wbInstagramPgPublishingSchemaReady;
}

async function ensurePosterDesignColumn(pool: Pool): Promise<boolean> {
  if (!globalThis._wbInstagramPgPosterDesignReady) {
    globalThis._wbInstagramPgPosterDesignReady = (async () => {
      try {
        const colCheck = await pool.query<{ exists: boolean }>(
          `
          SELECT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'crm_instagram_posts'
              AND column_name = 'poster_design'
          ) AS exists
          `
        );
        if (colCheck.rows[0]?.exists) {
          return true;
        }
        await pool.query(
          `ALTER TABLE crm_instagram_posts ADD COLUMN IF NOT EXISTS poster_design JSONB NULL;`
        );
        return true;
      } catch {
        console.warn(
          '[Instagram Storage] poster_design column is not yet present and could not be auto-added. Run migrations/004_instagram_poster_design.sql in Neon SQL Editor.'
        );
        return false;
      }
    })();
  }
  return globalThis._wbInstagramPgPosterDesignReady;
}

async function ensureCarouselColumns(pool: Pool): Promise<boolean> {
  if (!globalThis._wbInstagramPgCarouselReady) {
    globalThis._wbInstagramPgCarouselReady = (async () => {
      try {
        const colCheck = await pool.query<{ cnt: string }>(
          `
          SELECT COUNT(*)::text AS cnt
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'crm_instagram_posts'
            AND column_name IN ('post_type', 'carousel_config')
          `
        );
        if (Number(colCheck.rows[0]?.cnt || 0) >= 2) {
          return true;
        }
        await pool.query(
          `ALTER TABLE crm_instagram_posts ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'single';`
        );
        await pool.query(
          `ALTER TABLE crm_instagram_posts ADD COLUMN IF NOT EXISTS carousel_config JSONB NULL;`
        );
        return true;
      } catch {
        console.warn(
          '[Instagram Storage] Carousel columns (post_type, carousel_config) are not yet present and could not be auto-added. Run migrations/005_instagram_carousel.sql in Neon SQL Editor.'
        );
        return false;
      }
    })();
  }
  return globalThis._wbInstagramPgCarouselReady;
}

async function ensureReelColumn(pool: Pool): Promise<boolean> {
  if (!globalThis._wbInstagramPgReelReady) {
    globalThis._wbInstagramPgReelReady = (async () => {
      try {
        const colCheck = await pool.query<{ exists: boolean }>(
          `
          SELECT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'crm_instagram_posts'
              AND column_name = 'reel_config'
          ) AS exists
          `
        );
        if (colCheck.rows[0]?.exists) {
          return true;
        }
        await pool.query(
          `ALTER TABLE crm_instagram_posts ADD COLUMN IF NOT EXISTS reel_config JSONB NULL;`
        );
        return true;
      } catch {
        console.warn(
          '[Instagram Storage] reel_config column is not yet present and could not be auto-added. Run migrations/006_instagram_reels.sql in Neon SQL Editor.'
        );
        return false;
      }
    })();
  }
  return globalThis._wbInstagramPgReelReady;
}

async function ensureSchedulingSchema(pool: Pool): Promise<boolean> {
  if (!globalThis._wbInstagramPgSchedulingReady) {
    globalThis._wbInstagramPgSchedulingReady = (async () => {
      try {
        const colCheck = await pool.query<{ exists: boolean }>(
          `
          SELECT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'crm_instagram_posts'
              AND column_name = 'schedule_lease_expires_at'
          ) AS exists
          `
        );
        const runsCheck = await pool.query<{ exists: boolean }>(
          `
          SELECT EXISTS (
            SELECT 1
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name = 'crm_instagram_scheduler_runs'
          ) AS exists
          `
        );
        if (colCheck.rows[0]?.exists && runsCheck.rows[0]?.exists) {
          return true;
        }
        await pool.query(`
          ALTER TABLE crm_instagram_posts
            ADD COLUMN IF NOT EXISTS schedule_locked_at TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS schedule_locked_by TEXT NULL,
            ADD COLUMN IF NOT EXISTS schedule_lease_expires_at TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS schedule_attempt_count INTEGER NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS schedule_max_attempts INTEGER NOT NULL DEFAULT 3,
            ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS paused_reason TEXT NULL,
            ADD COLUMN IF NOT EXISTS listing_snapshot JSONB NULL,
            ADD COLUMN IF NOT EXISTS scheduled_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
            ADD COLUMN IF NOT EXISTS schedule_note TEXT NULL;
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_scheduler_runs (
            id TEXT PRIMARY KEY,
            trigger_source TEXT NOT NULL,
            started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            finished_at TIMESTAMPTZ NULL,
            status TEXT NOT NULL,
            due_count INTEGER NOT NULL DEFAULT 0,
            claimed_count INTEGER NOT NULL DEFAULT 0,
            published_count INTEGER NOT NULL DEFAULT 0,
            paused_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            skipped_count INTEGER NOT NULL DEFAULT 0,
            error_summary TEXT NULL,
            details JSONB NOT NULL DEFAULT '[]'::jsonb
          );
        `);
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_scheduler_alerts (
            id TEXT PRIMARY KEY,
            post_id TEXT NULL REFERENCES crm_instagram_posts(id) ON DELETE SET NULL,
            listing_code TEXT NULL,
            severity TEXT NOT NULL,
            code TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            acknowledged_at TIMESTAMPTZ NULL,
            acknowledged_by TEXT NULL
          );
        `);
        return true;
      } catch {
        console.warn(
          '[Instagram Storage] Scheduling columns/tables are not yet present and could not be auto-added. Run migrations/007_instagram_scheduling.sql in Neon SQL Editor.'
        );
        return false;
      }
    })();
  }
  return globalThis._wbInstagramPgSchedulingReady;
}

interface PgPostRow {
  id: string;
  idempotency_key: string;
  listing_kind: 'property' | 'roommate';
  listing_code: string;
  listing_title: string;
  locality: string;
  monthly_rent: number;
  deposit: number | null;
  property_type: string;
  poster_id: string | null;
  poster_url: string | null;
  poster_theme: 'purple' | 'midnight' | 'light';
  poster_aspect: '4:5' | '1:1';
  poster_headline: string;
  poster_subheadline: string;
  poster_badge_text: string;
  poster_design?: StoredPosterDesign | null;
  post_type?: InstagramExtendedPostType | null;
  carousel_config?: CarouselConfig | null;
  reel_config?: ReelConfig | null;
  source_image_url: string;
  caption: string;
  hashtags: string[];
  full_caption: string;
  status: InstagramPostDbStatus;
  instagram_account_id: string | null;
  instagram_username: string | null;
  ig_container_id: string | null;
  ig_media_id: string | null;
  permalink: string | null;
  failure_code: string | null;
  failure_reason: string | null;
  retry_safe: boolean;
  scheduled_for: string | Date | null;
  published_at: string | Date | null;
  schedule_locked_at?: string | Date | null;
  schedule_locked_by?: string | null;
  schedule_lease_expires_at?: string | Date | null;
  schedule_attempt_count?: number | null;
  schedule_max_attempts?: number | null;
  next_retry_at?: string | Date | null;
  cancelled_at?: string | Date | null;
  paused_reason?: string | null;
  listing_snapshot?: ScheduleListingSnapshot | null;
  scheduled_timezone?: string | null;
  schedule_note?: string | null;
  created_by: string;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoStringOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function mapPgPostRow(row: PgPostRow): StoredInstagramPost {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    listingKind: row.listing_kind,
    listingCode: row.listing_code,
    listingTitle: row.listing_title,
    locality: row.locality || '',
    monthlyRent: Number(row.monthly_rent || 0),
    deposit: row.deposit !== null && row.deposit !== undefined ? Number(row.deposit) : null,
    propertyType: row.property_type || '',
    posterId: row.poster_id ?? null,
    posterUrl: row.poster_url ?? null,
    posterTheme: row.poster_theme || 'purple',
    posterAspect: row.poster_aspect || '4:5',
    posterHeadline: row.poster_headline || '',
    posterSubheadline: row.poster_subheadline || '',
    posterBadgeText: row.poster_badge_text || '',
    posterDesign: sanitizeStoredPosterDesign(row.poster_design),
    postType: normalizePostType(row.post_type),
    carouselConfig: sanitizeCarouselConfig(row.carousel_config),
    reelConfig: sanitizeReelConfig(row.reel_config),
    sourceImageUrl: row.source_image_url || '',
    caption: row.caption,
    hashtags: Array.isArray(row.hashtags) ? row.hashtags.filter((h) => typeof h === 'string') : [],
    fullCaption: row.full_caption,
    status: row.status,
    instagramAccountId: row.instagram_account_id ?? null,
    instagramUsername: row.instagram_username ?? null,
    igContainerId: row.ig_container_id ?? null,
    igMediaId: row.ig_media_id ?? null,
    permalink: row.permalink ?? null,
    failureCode: row.failure_code ?? null,
    failureReason: row.failure_reason ?? null,
    retrySafe: Boolean(row.retry_safe),
    scheduledFor: toIsoStringOrNull(row.scheduled_for),
    publishedAt: toIsoStringOrNull(row.published_at),
    scheduleLockedAt: toIsoStringOrNull(row.schedule_locked_at),
    scheduleLockedBy: row.schedule_locked_by ?? null,
    scheduleLeaseExpiresAt: toIsoStringOrNull(row.schedule_lease_expires_at),
    scheduleAttemptCount:
      typeof row.schedule_attempt_count === 'number' ? row.schedule_attempt_count : 0,
    scheduleMaxAttempts:
      typeof row.schedule_max_attempts === 'number' ? row.schedule_max_attempts : 3,
    nextRetryAt: toIsoStringOrNull(row.next_retry_at),
    cancelledAt: toIsoStringOrNull(row.cancelled_at),
    pausedReason: row.paused_reason ?? null,
    listingSnapshot:
      row.listing_snapshot && typeof row.listing_snapshot === 'object'
        ? row.listing_snapshot
        : null,
    scheduledTimezone: row.scheduled_timezone || 'Asia/Kolkata',
    scheduleNote: row.schedule_note ?? null,
    createdBy: row.created_by,
    createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
    updatedAt: toIsoStringOrNull(row.updated_at) || new Date().toISOString(),
  };
}

function getPostColumns(options: {
  hasDesignCol: boolean;
  hasCarouselCols: boolean;
  hasReelCol?: boolean;
  hasScheduleCols?: boolean;
}): string {
  const cols = [
    'id',
    'idempotency_key',
    'listing_kind',
    'listing_code',
    'listing_title',
    'locality',
    'monthly_rent',
    'deposit',
    'property_type',
    'poster_id',
    'poster_url',
    'poster_theme',
    'poster_aspect',
    'poster_headline',
    'poster_subheadline',
    'poster_badge_text',
  ];
  if (options.hasDesignCol) cols.push('poster_design');
  if (options.hasCarouselCols) cols.push('post_type', 'carousel_config');
  if (options.hasReelCol) cols.push('reel_config');
  cols.push(
    'source_image_url',
    'caption',
    'hashtags',
    'full_caption',
    'status',
    'instagram_account_id',
    'instagram_username',
    'ig_container_id',
    'ig_media_id',
    'permalink',
    'failure_code',
    'failure_reason',
    'retry_safe',
    'scheduled_for',
    'published_at',
  );
  if (options.hasScheduleCols) {
    cols.push(
      'schedule_locked_at',
      'schedule_locked_by',
      'schedule_lease_expires_at',
      'schedule_attempt_count',
      'schedule_max_attempts',
      'next_retry_at',
      'cancelled_at',
      'paused_reason',
      'listing_snapshot',
      'scheduled_timezone',
      'schedule_note'
    );
  }
  cols.push('created_by', 'created_at', 'updated_at');
  return cols.join(', ');
}

function createPostgresInstagramStorage(pool: Pool): InstagramStorageAdapter {
  return {
    mode: 'postgres',
    async saveOAuthState(state) {
      await ensurePostgresInstagramTables(pool);
      await pool.query(
        `
        INSERT INTO crm_instagram_oauth_states (
          state_hash, nonce_hash, admin_email, admin_uid, redirect_uri, created_at, expires_at, consumed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (state_hash) DO UPDATE SET
          nonce_hash = EXCLUDED.nonce_hash,
          admin_email = EXCLUDED.admin_email,
          admin_uid = EXCLUDED.admin_uid,
          redirect_uri = EXCLUDED.redirect_uri,
          created_at = EXCLUDED.created_at,
          expires_at = EXCLUDED.expires_at,
          consumed_at = EXCLUDED.consumed_at
        `,
        [
          state.stateHash,
          state.nonceHash,
          state.adminEmail,
          state.adminUid,
          state.redirectUri,
          state.createdAt,
          state.expiresAt,
          state.consumedAt,
        ]
      );
    },
    async consumeOAuthState(stateHash, nowMs) {
      await ensurePostgresInstagramTables(pool);
      const result = await pool.query<{
        state_hash: string;
        nonce_hash: string;
        admin_email: string;
        admin_uid: string;
        redirect_uri: string;
        created_at: string | number;
        expires_at: string | number;
        consumed_at: string | number | null;
      }>(
        `
        UPDATE crm_instagram_oauth_states
        SET consumed_at = $1
        WHERE state_hash = $2
          AND consumed_at IS NULL
          AND expires_at > $1
        RETURNING state_hash, nonce_hash, admin_email, admin_uid, redirect_uri, created_at, expires_at, consumed_at
        `,
        [nowMs, stateHash]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        stateHash: row.state_hash,
        nonceHash: row.nonce_hash,
        adminEmail: row.admin_email,
        adminUid: row.admin_uid,
        redirectUri: row.redirect_uri,
        createdAt: Number(row.created_at),
        expiresAt: Number(row.expires_at),
        consumedAt: row.consumed_at !== null ? Number(row.consumed_at) : null,
      };
    },
    async getConnection() {
      await ensurePostgresInstagramTables(pool);
      const result = await pool.query<{ payload: StoredInstagramConnection }>(
        `SELECT payload FROM crm_instagram_connections WHERE id = $1 LIMIT 1`,
        [POSTGRES_CONNECTION_KEY]
      );
      return result.rows[0]?.payload ?? null;
    },
    async saveConnection(record) {
      await ensurePostgresInstagramTables(pool);
      await pool.query(
        `
        INSERT INTO crm_instagram_connections (id, payload, updated_at)
        VALUES ($1, $2::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET
          payload = EXCLUDED.payload,
          updated_at = NOW()
        `,
        [POSTGRES_CONNECTION_KEY, JSON.stringify(record)]
      );
    },
    async deleteConnection() {
      await ensurePostgresInstagramTables(pool);
      await pool.query(`DELETE FROM crm_instagram_connections WHERE id = $1`, [
        POSTGRES_CONNECTION_KEY,
      ]);
    },
    async savePoster(poster) {
      await ensurePostgresPublishingTables(pool);
      await pool.query(
        `
        INSERT INTO crm_instagram_posters (
          id, listing_code, content_type, bytes, width, height, size_bytes, sha256, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO NOTHING
        `,
        [
          poster.id,
          poster.listingCode,
          poster.contentType,
          poster.bytes,
          poster.width,
          poster.height,
          poster.sizeBytes,
          poster.sha256,
          poster.createdBy,
          poster.createdAt,
        ]
      );
    },
    async getPoster(id) {
      await ensurePostgresPublishingTables(pool);
      const result = await pool.query<{
        id: string;
        listing_code: string;
        content_type: 'image/jpeg';
        bytes: Buffer;
        width: number;
        height: number;
        size_bytes: number;
        sha256: string;
        created_by: string;
        created_at: Date | string;
      }>(
        `
        SELECT id, listing_code, content_type, bytes, width, height, size_bytes, sha256, created_by, created_at
        FROM crm_instagram_posters
        WHERE id = $1
        LIMIT 1
        `,
        [id]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        listingCode: row.listing_code,
        contentType: row.content_type,
        bytes: Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes),
        width: Number(row.width),
        height: Number(row.height),
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        createdBy: row.created_by,
        createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
      };
    },
    async findPosterBySha256(listingCode, sha256) {
      await ensurePostgresPublishingTables(pool);
      const result = await pool.query<{
        id: string;
        listing_code: string;
        content_type: 'image/jpeg';
        bytes: Buffer;
        width: number;
        height: number;
        size_bytes: number;
        sha256: string;
        created_by: string;
        created_at: Date | string;
      }>(
        `
        SELECT id, listing_code, content_type, bytes, width, height, size_bytes, sha256, created_by, created_at
        FROM crm_instagram_posters
        WHERE listing_code = $1 AND sha256 = $2
        LIMIT 1
        `,
        [listingCode, sha256]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        listingCode: row.listing_code,
        contentType: row.content_type,
        bytes: Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes),
        width: Number(row.width),
        height: Number(row.height),
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        createdBy: row.created_by,
        createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
      };
    },
    async listPosts() {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      const result = await pool.query<PgPostRow>(
        `SELECT ${getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols })} FROM crm_instagram_posts ORDER BY updated_at DESC LIMIT 200`
      );
      return result.rows.map(mapPgPostRow);
    },
    async getPost(id) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      const result = await pool.query<PgPostRow>(
        `SELECT ${getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols })} FROM crm_instagram_posts WHERE id = $1 LIMIT 1`,
        [id]
      );
      return result.rows[0] ? mapPgPostRow(result.rows[0]) : null;
    },
    async getPostByIdempotencyKey(key) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      const result = await pool.query<PgPostRow>(
        `SELECT ${getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols })} FROM crm_instagram_posts WHERE idempotency_key = $1 LIMIT 1`,
        [key]
      );
      return result.rows[0] ? mapPgPostRow(result.rows[0]) : null;
    },
    async upsertPost(post) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      const cols = getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols });
      const cleanDesign = sanitizeStoredPosterDesign(post.posterDesign);
      const designParamJson = cleanDesign ? JSON.stringify(cleanDesign) : null;
      const postType: InstagramExtendedPostType = normalizePostType(post.postType);
      const cleanCarousel =
        postType === 'carousel' ? sanitizeCarouselConfig(post.carouselConfig) : null;
      const carouselParamJson = cleanCarousel ? JSON.stringify(cleanCarousel) : null;
      const cleanReel = postType === 'reel' ? sanitizeReelConfig(post.reelConfig) : null;
      const reelParamJson = cleanReel ? JSON.stringify(cleanReel) : null;

      const values: unknown[] = [
        post.id,
        post.idempotencyKey,
        post.listingKind,
        post.listingCode,
        post.listingTitle,
        post.locality,
        post.monthlyRent,
        post.deposit,
        post.propertyType,
        post.posterId,
        post.posterUrl,
        post.posterTheme,
        post.posterAspect,
        post.posterHeadline,
        post.posterSubheadline,
        post.posterBadgeText,
        post.sourceImageUrl,
        post.caption,
        JSON.stringify(post.hashtags),
        post.fullCaption,
        post.status,
        post.instagramAccountId,
        post.instagramUsername,
        post.igContainerId,
        post.igMediaId,
        post.permalink,
        post.failureCode,
        post.failureReason,
        post.retrySafe,
        post.scheduledFor,
        post.publishedAt,
        post.createdBy,
        post.createdAt,
      ];

      let extraCols = '';
      let extraPlaceholders = '';
      let extraUpdate = '';

      if (hasDesignCol) {
        values.push(designParamJson);
        extraCols += ', poster_design';
        extraPlaceholders += `, $${values.length}::jsonb`;
        extraUpdate += 'poster_design = EXCLUDED.poster_design,';
      }
      if (hasCarouselCols) {
        values.push(postType);
        const typeIdx = values.length;
        values.push(carouselParamJson);
        const cfgIdx = values.length;
        extraCols += ', post_type, carousel_config';
        extraPlaceholders += `, $${typeIdx}, $${cfgIdx}::jsonb`;
        extraUpdate +=
          'post_type = EXCLUDED.post_type, carousel_config = EXCLUDED.carousel_config,';
      }
      if (hasReelCol) {
        values.push(reelParamJson);
        const reelIdx = values.length;
        extraCols += ', reel_config';
        extraPlaceholders += `, $${reelIdx}::jsonb`;
        extraUpdate += 'reel_config = EXCLUDED.reel_config,';
      }
      if (hasScheduleCols) {
        values.push(post.listingSnapshot ? JSON.stringify(post.listingSnapshot) : null);
        const snapIdx = values.length;
        values.push(post.scheduledTimezone || 'Asia/Kolkata');
        const tzIdx = values.length;
        values.push(post.scheduleNote ?? null);
        const noteIdx = values.length;
        values.push(post.scheduleMaxAttempts ?? 3);
        const maxAttIdx = values.length;
        extraCols += ', listing_snapshot, scheduled_timezone, schedule_note, schedule_max_attempts';
        extraPlaceholders += `, $${snapIdx}::jsonb, $${tzIdx}, $${noteIdx}, $${maxAttIdx}`;
        extraUpdate +=
          'listing_snapshot = EXCLUDED.listing_snapshot, scheduled_timezone = EXCLUDED.scheduled_timezone, schedule_note = EXCLUDED.schedule_note, schedule_max_attempts = EXCLUDED.schedule_max_attempts,';
      }

      const result = await pool.query<PgPostRow>(
        `
        INSERT INTO crm_instagram_posts (
          id, idempotency_key, listing_kind, listing_code, listing_title, locality,
          monthly_rent, deposit, property_type, poster_id, poster_url, poster_theme,
          poster_aspect, poster_headline, poster_subheadline, poster_badge_text,
          source_image_url, caption, hashtags, full_caption, status,
          instagram_account_id, instagram_username, ig_container_id, ig_media_id,
          permalink, failure_code, failure_reason, retry_safe, scheduled_for,
          published_at, created_by, created_at${extraCols}, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16,
          $17, $18, $19::jsonb, $20, $21,
          $22, $23, $24, $25,
          $26, $27, $28, $29, $30,
          $31, $32, $33${extraPlaceholders}, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          listing_kind = EXCLUDED.listing_kind,
          listing_code = EXCLUDED.listing_code,
          listing_title = EXCLUDED.listing_title,
          locality = EXCLUDED.locality,
          monthly_rent = EXCLUDED.monthly_rent,
          deposit = EXCLUDED.deposit,
          property_type = EXCLUDED.property_type,
          poster_id = COALESCE(EXCLUDED.poster_id, crm_instagram_posts.poster_id),
          poster_url = COALESCE(EXCLUDED.poster_url, crm_instagram_posts.poster_url),
          poster_theme = EXCLUDED.poster_theme,
          poster_aspect = EXCLUDED.poster_aspect,
          poster_headline = EXCLUDED.poster_headline,
          poster_subheadline = EXCLUDED.poster_subheadline,
          poster_badge_text = EXCLUDED.poster_badge_text,
          ${extraUpdate}
          source_image_url = EXCLUDED.source_image_url,
          caption = EXCLUDED.caption,
          hashtags = EXCLUDED.hashtags,
          full_caption = EXCLUDED.full_caption,
          status = CASE
            WHEN crm_instagram_posts.status IN ('published', 'publishing') THEN crm_instagram_posts.status
            ELSE EXCLUDED.status
          END,
          scheduled_for = EXCLUDED.scheduled_for,
          updated_at = NOW()
        RETURNING ${cols}
        `,
        values
      );
      return mapPgPostRow(result.rows[0]);
    },
    async claimPostForPublishing({ post, allowDuplicateListing = false }) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
      ]);
      const cols = getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol });
      const cleanDesign = sanitizeStoredPosterDesign(post.posterDesign);
      const designParamJson = cleanDesign ? JSON.stringify(cleanDesign) : null;
      const postType: InstagramExtendedPostType = normalizePostType(post.postType);
      const cleanCarousel =
        postType === 'carousel' ? sanitizeCarouselConfig(post.carouselConfig) : null;
      const carouselParamJson = cleanCarousel ? JSON.stringify(cleanCarousel) : null;
      const cleanReel = postType === 'reel' ? sanitizeReelConfig(post.reelConfig) : null;
      const reelParamJson = cleanReel ? JSON.stringify(cleanReel) : null;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const existingById = await client.query<PgPostRow>(
          `SELECT ${cols} FROM crm_instagram_posts WHERE id = $1 FOR UPDATE`,
          [post.id]
        );
        if (existingById.rows[0]) {
          const row = mapPgPostRow(existingById.rows[0]);
          if (row.status === 'published') {
            await client.query('COMMIT');
            return { claimed: false, reason: 'already_published', existing: row };
          }
          if (row.status === 'publishing') {
            await client.query('COMMIT');
            return { claimed: false, reason: 'already_publishing', existing: row };
          }
        }

        const existingByKey = await client.query<PgPostRow>(
          `SELECT ${cols} FROM crm_instagram_posts WHERE idempotency_key = $1 LIMIT 1`,
          [post.idempotencyKey]
        );
        if (existingByKey.rows[0] && existingByKey.rows[0].id !== post.id) {
          const row = mapPgPostRow(existingByKey.rows[0]);
          await client.query('COMMIT');
          return {
            claimed: false,
            reason:
              row.status === 'published'
                ? 'already_published'
                : row.status === 'publishing'
                  ? 'already_publishing'
                  : 'idempotency_conflict',
            existing: row,
          };
        }

        if (!allowDuplicateListing) {
          const dupListing = await client.query<PgPostRow>(
            `
            SELECT ${cols}
            FROM crm_instagram_posts
            WHERE listing_kind = $1
              AND listing_code = $2
              AND id <> $3
              AND status IN ('published', 'publishing')
            ORDER BY updated_at DESC
            LIMIT 1
            `,
            [post.listingKind, post.listingCode, post.id]
          );
          if (dupListing.rows[0]) {
            const row = mapPgPostRow(dupListing.rows[0]);
            await client.query('COMMIT');
            return {
              claimed: false,
              reason: row.status === 'publishing' ? 'already_publishing' : 'duplicate_listing',
              existing: row,
            };
          }
        }

        const values: unknown[] = [
          post.id,
          post.idempotencyKey,
          post.listingKind,
          post.listingCode,
          post.listingTitle,
          post.locality,
          post.monthlyRent,
          post.deposit,
          post.propertyType,
          post.posterId,
          post.posterUrl,
          post.posterTheme,
          post.posterAspect,
          post.posterHeadline,
          post.posterSubheadline,
          post.posterBadgeText,
          post.sourceImageUrl,
          post.caption,
          JSON.stringify(post.hashtags),
          post.fullCaption,
          post.instagramAccountId,
          post.instagramUsername,
          post.createdBy,
          post.createdAt,
        ];

        let extraCols = '';
        let extraPlaceholders = '';
        let extraUpdate = '';

        if (hasDesignCol) {
          values.push(designParamJson);
          extraCols += ', poster_design';
          extraPlaceholders += `, $${values.length}::jsonb`;
          extraUpdate += 'poster_design = EXCLUDED.poster_design,';
        }
        if (hasCarouselCols) {
          values.push(postType);
          const typeIdx = values.length;
          values.push(carouselParamJson);
          const cfgIdx = values.length;
          extraCols += ', post_type, carousel_config';
          extraPlaceholders += `, $${typeIdx}, $${cfgIdx}::jsonb`;
          extraUpdate +=
            'post_type = EXCLUDED.post_type, carousel_config = EXCLUDED.carousel_config,';
        }
        if (hasReelCol) {
          values.push(reelParamJson);
          const reelIdx = values.length;
          extraCols += ', reel_config';
          extraPlaceholders += `, $${reelIdx}::jsonb`;
          extraUpdate += 'reel_config = EXCLUDED.reel_config,';
        }

        const upserted = await client.query<PgPostRow>(
          `
          INSERT INTO crm_instagram_posts (
            id, idempotency_key, listing_kind, listing_code, listing_title, locality,
            monthly_rent, deposit, property_type, poster_id, poster_url, poster_theme,
            poster_aspect, poster_headline, poster_subheadline, poster_badge_text,
            source_image_url, caption, hashtags, full_caption, status,
            instagram_account_id, instagram_username, ig_container_id, ig_media_id,
            permalink, failure_code, failure_reason, retry_safe, scheduled_for,
            published_at, created_by, created_at${extraCols}, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16,
            $17, $18, $19::jsonb, $20, 'publishing',
            $21, $22, NULL, NULL,
            NULL, NULL, NULL, FALSE, NULL,
            NULL, $23, $24${extraPlaceholders}, NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            idempotency_key = EXCLUDED.idempotency_key,
            poster_id = EXCLUDED.poster_id,
            poster_url = EXCLUDED.poster_url,
            poster_theme = EXCLUDED.poster_theme,
            poster_aspect = EXCLUDED.poster_aspect,
            poster_headline = EXCLUDED.poster_headline,
            poster_subheadline = EXCLUDED.poster_subheadline,
            poster_badge_text = EXCLUDED.poster_badge_text,
            ${extraUpdate}
            source_image_url = EXCLUDED.source_image_url,
            caption = EXCLUDED.caption,
            hashtags = EXCLUDED.hashtags,
            full_caption = EXCLUDED.full_caption,
            status = 'publishing',
            instagram_account_id = EXCLUDED.instagram_account_id,
            instagram_username = EXCLUDED.instagram_username,
            failure_code = NULL,
            failure_reason = NULL,
            retry_safe = FALSE,
            updated_at = NOW()
          WHERE crm_instagram_posts.status IN ('draft', 'failed', 'scheduled')
          RETURNING ${cols}
          `,
          values
        );

        await client.query('COMMIT');
        if (!upserted.rows[0]) {
          const latest = await pool.query<PgPostRow>(
            `SELECT ${cols} FROM crm_instagram_posts WHERE id = $1 LIMIT 1`,
            [post.id]
          );
          if (latest.rows[0]) {
            const row = mapPgPostRow(latest.rows[0]);
            return {
              claimed: false,
              reason: row.status === 'published' ? 'already_published' : 'already_publishing',
              existing: row,
            };
          }
          throw new InstagramStorageConfigError('Unable to claim post for publishing.');
        }
        return { claimed: true, record: mapPgPostRow(upserted.rows[0]) };
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async updatePost(id, patch) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      const sets: string[] = [];
      const vals: unknown[] = [];
      const push = (col: string, val: unknown, cast = '') => {
        vals.push(val);
        sets.push(`${col} = $${vals.length}${cast}`);
      };

      if (patch.status !== undefined) push('status', patch.status);
      if (patch.posterId !== undefined) push('poster_id', patch.posterId);
      if (patch.posterUrl !== undefined) push('poster_url', patch.posterUrl);
      if (patch.posterDesign !== undefined && hasDesignCol) {
        const cleanDesign = sanitizeStoredPosterDesign(patch.posterDesign);
        push('poster_design', cleanDesign ? JSON.stringify(cleanDesign) : null, '::jsonb');
      }
      if (patch.postType !== undefined && hasCarouselCols) {
        push('post_type', normalizePostType(patch.postType));
      }
      if (patch.carouselConfig !== undefined && hasCarouselCols) {
        const cleanCarousel = sanitizeCarouselConfig(patch.carouselConfig);
        push('carousel_config', cleanCarousel ? JSON.stringify(cleanCarousel) : null, '::jsonb');
      }
      if (patch.reelConfig !== undefined && hasReelCol) {
        const cleanReel = sanitizeReelConfig(patch.reelConfig);
        push('reel_config', cleanReel ? JSON.stringify(cleanReel) : null, '::jsonb');
      }
      if (patch.instagramAccountId !== undefined) push('instagram_account_id', patch.instagramAccountId);
      if (patch.instagramUsername !== undefined) push('instagram_username', patch.instagramUsername);
      if (patch.igContainerId !== undefined) push('ig_container_id', patch.igContainerId);
      if (patch.igMediaId !== undefined) push('ig_media_id', patch.igMediaId);
      if (patch.permalink !== undefined) push('permalink', patch.permalink);
      if (patch.failureCode !== undefined) push('failure_code', patch.failureCode);
      if (patch.failureReason !== undefined) push('failure_reason', patch.failureReason);
      if (patch.retrySafe !== undefined) push('retry_safe', patch.retrySafe);
      if (patch.scheduledFor !== undefined) push('scheduled_for', patch.scheduledFor);
      if (patch.publishedAt !== undefined) push('published_at', patch.publishedAt);
      if (patch.caption !== undefined) push('caption', patch.caption);
      if (patch.hashtags !== undefined) push('hashtags', JSON.stringify(patch.hashtags), '::jsonb');
      if (patch.fullCaption !== undefined) push('full_caption', patch.fullCaption);
      if (hasScheduleCols) {
        if (patch.scheduleLockedAt !== undefined) push('schedule_locked_at', patch.scheduleLockedAt);
        if (patch.scheduleLockedBy !== undefined) push('schedule_locked_by', patch.scheduleLockedBy);
        if (patch.scheduleLeaseExpiresAt !== undefined)
          push('schedule_lease_expires_at', patch.scheduleLeaseExpiresAt);
        if (patch.scheduleAttemptCount !== undefined)
          push('schedule_attempt_count', patch.scheduleAttemptCount);
        if (patch.scheduleMaxAttempts !== undefined)
          push('schedule_max_attempts', patch.scheduleMaxAttempts);
        if (patch.nextRetryAt !== undefined) push('next_retry_at', patch.nextRetryAt);
        if (patch.cancelledAt !== undefined) push('cancelled_at', patch.cancelledAt);
        if (patch.pausedReason !== undefined) push('paused_reason', patch.pausedReason);
        if (patch.listingSnapshot !== undefined) {
          push(
            'listing_snapshot',
            patch.listingSnapshot ? JSON.stringify(patch.listingSnapshot) : null,
            '::jsonb'
          );
        }
        if (patch.scheduledTimezone !== undefined)
          push('scheduled_timezone', patch.scheduledTimezone);
        if (patch.scheduleNote !== undefined) push('schedule_note', patch.scheduleNote);
      }

      if (sets.length === 0) {
        return this.getPost(id);
      }
      sets.push('updated_at = NOW()');
      vals.push(id);
      const result = await pool.query<PgPostRow>(
        `UPDATE crm_instagram_posts SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING ${getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols })}`,
        vals
      );
      return result.rows[0] ? mapPgPostRow(result.rows[0]) : null;
    },
    async deletePost(id) {
      await ensurePostgresPublishingTables(pool);
      const existing = await pool.query<{ status: InstagramPostDbStatus }>(
        `SELECT status FROM crm_instagram_posts WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!existing.rows[0]) {
        return { deleted: false, reason: 'not_found' };
      }
      if (
        existing.rows[0].status === 'published' ||
        existing.rows[0].status === 'publishing' ||
        existing.rows[0].status === 'processing'
      ) {
        return { deleted: false, reason: 'protected_status' };
      }
      await pool.query(`DELETE FROM crm_instagram_posts WHERE id = $1`, [id]);
      return { deleted: true };
    },
    async claimDueScheduledPosts({ nowIso, leaseMs, workerId, limit }) {
      await ensurePostgresPublishingTables(pool);
      const [hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols] = await Promise.all([
        ensurePosterDesignColumn(pool),
        ensureCarouselColumns(pool),
        ensureReelColumn(pool),
        ensureSchedulingSchema(pool),
      ]);
      if (!hasScheduleCols) {
        throw new InstagramStorageConfigError(
          'Scheduling columns are missing. Run migrations/007_instagram_scheduling.sql in Neon PostgreSQL.'
        );
      }
      const cols = getPostColumns({ hasDesignCol, hasCarouselCols, hasReelCol, hasScheduleCols });
      const leaseExpiresIso = new Date(Date.parse(nowIso) + Math.max(60_000, leaseMs)).toISOString();
      const maxCount = Math.max(1, Math.min(20, limit));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const due = await client.query<{ id: string }>(
          `
          SELECT id
          FROM crm_instagram_posts
          WHERE (
            status = 'scheduled'
            AND scheduled_for IS NOT NULL
            AND COALESCE(next_retry_at, scheduled_for) <= $1::timestamptz
            AND (schedule_lease_expires_at IS NULL OR schedule_lease_expires_at <= $1::timestamptz)
          ) OR (
            status = 'processing'
            AND ig_container_id IS NULL
            AND ig_media_id IS NULL
            AND schedule_lease_expires_at IS NOT NULL
            AND schedule_lease_expires_at <= $1::timestamptz
            AND schedule_attempt_count < schedule_max_attempts
          )
          ORDER BY scheduled_for ASC
          LIMIT $2
          FOR UPDATE SKIP LOCKED
          `,
          [nowIso, maxCount]
        );
        if (due.rows.length === 0) {
          await client.query('COMMIT');
          return [];
        }
        const ids = due.rows.map((r) => r.id);
        const claimed = await client.query<PgPostRow>(
          `
          UPDATE crm_instagram_posts
          SET status = 'processing',
              schedule_locked_at = $2::timestamptz,
              schedule_locked_by = $3,
              schedule_lease_expires_at = $4::timestamptz,
              schedule_attempt_count = schedule_attempt_count + 1,
              updated_at = NOW()
          WHERE id = ANY($1::text[])
          RETURNING ${cols}
          `,
          [ids, nowIso, workerId, leaseExpiresIso]
        );
        await client.query('COMMIT');
        return claimed.rows.map(mapPgPostRow);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async recordSchedulerRun(run) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return run;
      const result = await pool.query<{
        id: string;
        trigger_source: SchedulerRunRecord['triggerSource'];
        started_at: string | Date;
        finished_at: string | Date | null;
        status: SchedulerRunRecord['status'];
        due_count: number;
        claimed_count: number;
        published_count: number;
        paused_count: number;
        failed_count: number;
        skipped_count: number;
        error_summary: string | null;
        details: SchedulerRunDetailItem[];
      }>(
        `
        INSERT INTO crm_instagram_scheduler_runs (
          id, trigger_source, started_at, finished_at, status,
          due_count, claimed_count, published_count, paused_count,
          failed_count, skipped_count, error_summary, details
        ) VALUES (
          $1, $2, $3::timestamptz, $4::timestamptz, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET
          finished_at = EXCLUDED.finished_at,
          status = EXCLUDED.status,
          due_count = EXCLUDED.due_count,
          claimed_count = EXCLUDED.claimed_count,
          published_count = EXCLUDED.published_count,
          paused_count = EXCLUDED.paused_count,
          failed_count = EXCLUDED.failed_count,
          skipped_count = EXCLUDED.skipped_count,
          error_summary = EXCLUDED.error_summary,
          details = EXCLUDED.details
        RETURNING *
        `,
        [
          run.id,
          run.triggerSource,
          run.startedAt,
          run.finishedAt,
          run.status,
          run.dueCount,
          run.claimedCount,
          run.publishedCount,
          run.pausedCount,
          run.failedCount,
          run.skippedCount,
          run.errorSummary,
          JSON.stringify(run.details || []),
        ]
      );
      const row = result.rows[0];
      return {
        id: row.id,
        triggerSource: row.trigger_source,
        startedAt: toIsoStringOrNull(row.started_at) || run.startedAt,
        finishedAt: toIsoStringOrNull(row.finished_at),
        status: row.status,
        dueCount: Number(row.due_count || 0),
        claimedCount: Number(row.claimed_count || 0),
        publishedCount: Number(row.published_count || 0),
        pausedCount: Number(row.paused_count || 0),
        failedCount: Number(row.failed_count || 0),
        skippedCount: Number(row.skipped_count || 0),
        errorSummary: row.error_summary ?? null,
        details: Array.isArray(row.details) ? row.details : [],
      };
    },
    async listSchedulerRuns(limit = 20) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return [];
      const result = await pool.query<{
        id: string;
        trigger_source: SchedulerRunRecord['triggerSource'];
        started_at: string | Date;
        finished_at: string | Date | null;
        status: SchedulerRunRecord['status'];
        due_count: number;
        claimed_count: number;
        published_count: number;
        paused_count: number;
        failed_count: number;
        skipped_count: number;
        error_summary: string | null;
        details: SchedulerRunDetailItem[];
      }>(
        `SELECT * FROM crm_instagram_scheduler_runs ORDER BY started_at DESC LIMIT $1`,
        [Math.max(1, Math.min(100, limit))]
      );
      return result.rows.map((row) => ({
        id: row.id,
        triggerSource: row.trigger_source,
        startedAt: toIsoStringOrNull(row.started_at) || new Date().toISOString(),
        finishedAt: toIsoStringOrNull(row.finished_at),
        status: row.status,
        dueCount: Number(row.due_count || 0),
        claimedCount: Number(row.claimed_count || 0),
        publishedCount: Number(row.published_count || 0),
        pausedCount: Number(row.paused_count || 0),
        failedCount: Number(row.failed_count || 0),
        skippedCount: Number(row.skipped_count || 0),
        errorSummary: row.error_summary ?? null,
        details: Array.isArray(row.details) ? row.details : [],
      }));
    },
    async addSchedulerAlert(alert) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return alert;
      const result = await pool.query<{
        id: string;
        post_id: string | null;
        listing_code: string | null;
        severity: SchedulerAlertRecord['severity'];
        code: string;
        message: string;
        created_at: string | Date;
        acknowledged_at: string | Date | null;
        acknowledged_by: string | null;
      }>(
        `
        INSERT INTO crm_instagram_scheduler_alerts (
          id, post_id, listing_code, severity, code, message, created_at, acknowledged_at, acknowledged_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9)
        RETURNING *
        `,
        [
          alert.id,
          alert.postId,
          alert.listingCode,
          alert.severity,
          alert.code,
          alert.message,
          alert.createdAt,
          alert.acknowledgedAt,
          alert.acknowledgedBy,
        ]
      );
      const row = result.rows[0];
      return {
        id: row.id,
        postId: row.post_id ?? null,
        listingCode: row.listing_code ?? null,
        severity: row.severity,
        code: row.code,
        message: row.message,
        createdAt: toIsoStringOrNull(row.created_at) || alert.createdAt,
        acknowledgedAt: toIsoStringOrNull(row.acknowledged_at),
        acknowledgedBy: row.acknowledged_by ?? null,
      };
    },
    async listSchedulerAlerts(limit = 30) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return [];
      const result = await pool.query<{
        id: string;
        post_id: string | null;
        listing_code: string | null;
        severity: SchedulerAlertRecord['severity'];
        code: string;
        message: string;
        created_at: string | Date;
        acknowledged_at: string | Date | null;
        acknowledged_by: string | null;
      }>(
        `SELECT * FROM crm_instagram_scheduler_alerts ORDER BY created_at DESC LIMIT $1`,
        [Math.max(1, Math.min(100, limit))]
      );
      return result.rows.map((row) => ({
        id: row.id,
        postId: row.post_id ?? null,
        listingCode: row.listing_code ?? null,
        severity: row.severity,
        code: row.code,
        message: row.message,
        createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
        acknowledgedAt: toIsoStringOrNull(row.acknowledged_at),
        acknowledgedBy: row.acknowledged_by ?? null,
      }));
    },
    async acknowledgeSchedulerAlert(id, adminEmail) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return null;
      const result = await pool.query<{
        id: string;
        post_id: string | null;
        listing_code: string | null;
        severity: SchedulerAlertRecord['severity'];
        code: string;
        message: string;
        created_at: string | Date;
        acknowledged_at: string | Date | null;
        acknowledged_by: string | null;
      }>(
        `
        UPDATE crm_instagram_scheduler_alerts
        SET acknowledged_at = NOW(), acknowledged_by = $2
        WHERE id = $1
        RETURNING *
        `,
        [id, adminEmail]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        postId: row.post_id ?? null,
        listingCode: row.listing_code ?? null,
        severity: row.severity,
        code: row.code,
        message: row.message,
        createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
        acknowledgedAt: toIsoStringOrNull(row.acknowledged_at),
        acknowledgedBy: row.acknowledged_by ?? null,
      };
    },
    async pruneSchedulerLogs(retentionDays = 90) {
      await ensurePostgresPublishingTables(pool);
      const ok = await ensureSchedulingSchema(pool);
      if (!ok) return { runsDeleted: 0, alertsDeleted: 0 };
      const safeDays = Math.max(7, Math.min(365, Math.floor(retentionDays)));
      const runsRes = await pool.query(
        `DELETE FROM crm_instagram_scheduler_runs WHERE started_at < NOW() - ($1::int * INTERVAL '1 day')`,
        [safeDays]
      );
      const alertsRes = await pool.query(
        `DELETE FROM crm_instagram_scheduler_alerts WHERE created_at < NOW() - ($1::int * INTERVAL '1 day')`,
        [safeDays]
      );
      return {
        runsDeleted: runsRes.rowCount ?? 0,
        alertsDeleted: alertsRes.rowCount ?? 0,
      };
    },
  };
}

/**
 * Resolves the server-side storage adapter using existing WithBroker backends:
 * 1. Existing Firebase Firestore project via Admin SDK (when service account JSON env is present)
 * 2. Existing PostgreSQL database (when SQL_* or DATABASE_URL env is present)
 * 3. Strictly NO in-memory fallback in production (VERCEL=1 or NODE_ENV=production).
 */
export function resolveInstagramStorageAdapter(
  env: Record<string, string | undefined> = process.env
): InstagramStorageAdapter {
  const firestoreDb = getConfiguredFirestoreAdmin(env);
  if (firestoreDb) {
    return createFirestoreInstagramStorage(firestoreDb);
  }
  if (hasPostgresEnv(env)) {
    return createPostgresInstagramStorage(getPostgresPool(env));
  }
  if (isProductionEnvironment(env)) {
    throw new InstagramStorageConfigError(
      'Persistent encrypted token storage is not configured (FIREBASE_SERVICE_ACCOUNT_JSON or PostgreSQL DATABASE_URL required). In-memory storage fallback is disabled in production.'
    );
  }
  return createMemoryInstagramStorage(getMemoryStore());
}

/**
 * Async variant that also verifies PostgreSQL table availability in non-production preview
 * so a least-privilege dev DB without CREATE TABLE grants safely falls back to memory ONLY
 * in non-production, while failing closed in production.
 */
export async function resolveVerifiedInstagramStorageAdapter(
  env: Record<string, string | undefined> = process.env
): Promise<InstagramStorageAdapter> {
  const firestoreDb = getConfiguredFirestoreAdmin(env);
  if (firestoreDb) {
    return createFirestoreInstagramStorage(firestoreDb);
  }
  if (hasPostgresEnv(env)) {
    const pool = getPostgresPool(env);
    try {
      await ensurePostgresInstagramTables(pool);
      return createPostgresInstagramStorage(pool);
    } catch (err) {
      if (isProductionEnvironment(env)) {
        throw err;
      }
      return createMemoryInstagramStorage(getMemoryStore());
    }
  }
  if (isProductionEnvironment(env)) {
    throw new InstagramStorageConfigError(
      'Persistent encrypted token storage is not configured (FIREBASE_SERVICE_ACCOUNT_JSON or PostgreSQL DATABASE_URL required). In-memory storage fallback is disabled in production.'
    );
  }
  return createMemoryInstagramStorage(getMemoryStore());
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

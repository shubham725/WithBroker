import crypto from 'node:crypto';
import {
  decryptSecretToken,
  getMetaInstagramConfig,
  type MetaInstagramRuntimeConfig,
} from './instagramOAuth.ts';
import {
  InstagramPublishError,
  checkInstagramPublishingQuota,
  executeOneClickInstagramCarouselPublish,
  executeOneClickInstagramPublish,
  executeOneClickInstagramReelPublish,
  hasInstagramPublishPermission,
} from './instagramPublishing.ts';
import type {
  InstagramStorageAdapter,
  SchedulerAlertRecord,
  SchedulerRunDetailItem,
  SchedulerRunRecord,
  StoredInstagramPost,
} from './instagramStorage.ts';
import {
  fetchPublicPropertyForOgWithStatus,
  fetchPublicRoommateForOgWithStatus,
} from './propertyOg.ts';
import { getR2Config } from './r2Storage.ts';
import {
  DEFAULT_MAX_SCHEDULE_ATTEMPTS,
  DEFAULT_MISSED_GRACE_MINUTES,
  compareListingSnapshot,
  computeBackoffRetryIso,
  getNextSchedulerRunUtcIso,
  isReelDurableHostAvailable,
  isScheduleMissedOrDelayed,
  type LiveListingValidationTarget,
} from '../utils/instagramScheduling.ts';

type FetchLike = typeof fetch;

export const DEFAULT_SCHEDULER_LEASE_MS = 10 * 60 * 1000; // 10 minutes
export const DEFAULT_SCHEDULER_MAX_JOBS_PER_RUN = 5;

export interface LiveListingResolverParams {
  listingKind: 'property' | 'roommate';
  listingCode: string;
}

export type LiveListingResolver = (
  params: LiveListingResolverParams
) => Promise<LiveListingValidationTarget | null>;

export function isSchedulerEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.INSTAGRAM_SCHEDULER_ENABLED || '').trim().toLowerCase() === 'true';
}

export async function defaultResolveLiveListing({
  listingKind,
  listingCode,
}: LiveListingResolverParams): Promise<LiveListingValidationTarget | null> {
  if (listingKind === 'roommate') {
    const result = await fetchPublicRoommateForOgWithStatus(listingCode);
    if (result.status === 'not_found') {
      return { available: false, availabilityStatus: 'Removed' };
    }
    if (result.status === 'error') {
      throw new Error('Unable to verify live roommate listing status right now.');
    }
    const status = String(result.data.status || '');
    return {
      available: status === 'Active',
      availabilityStatus: status || 'Unknown',
      listingTitle: `${result.data.roomType} in ${result.data.location}`,
      locality: result.data.location,
      monthlyRent: result.data.rent,
      deposit: result.data.deposit,
      propertyType: result.data.roomType,
    };
  }

  const result = await fetchPublicPropertyForOgWithStatus(listingCode);
  if (result.status === 'not_found') {
    return { available: false, availabilityStatus: 'Removed' };
  }
  if (result.status === 'error') {
    throw new Error('Unable to verify live property listing status right now.');
  }
  const workflow = String(result.data.workflowStatus || 'Available');
  return {
    available: workflow === 'Available',
    availabilityStatus: workflow,
    listingTitle: result.data.title,
    locality: result.data.locality,
    monthlyRent: result.data.monthlyRent,
    propertyType: result.data.propertyType,
  };
}

function isTokenExpired(expiresAt: string | null | undefined, nowMs: number): boolean {
  if (!expiresAt) return false;
  const expMs = Date.parse(expiresAt);
  return Number.isFinite(expMs) && expMs <= nowMs;
}

function isUncertainPublishFailure(code: string | null | undefined, retrySafe: boolean): boolean {
  const c = String(code || '').toUpperCase();
  if (
    c === 'REEL_PUBLISH_OUTCOME_UNCERTAIN' ||
    c === 'PUBLISH_OUTCOME_UNCERTAIN' ||
    c === 'CONTAINER_PUBLISH_TIMEOUT'
  ) {
    return true;
  }
  return retrySafe === false;
}

function isRateLimitFailure(code: string | null | undefined, message: string | null | undefined): boolean {
  const hay = `${code || ''} ${message || ''}`.toLowerCase();
  return (
    hay.includes('rate limit') ||
    hay.includes('too many') ||
    hay.includes('quota') ||
    hay.includes('429') ||
    hay.includes('limit reached')
  );
}

async function emitAlert(
  storage: InstagramStorageAdapter,
  params: Omit<SchedulerAlertRecord, 'id' | 'createdAt' | 'acknowledgedAt' | 'acknowledgedBy'>,
  nowIso: string
): Promise<void> {
  try {
    await storage.addSchedulerAlert({
      id: `igalert_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      postId: params.postId,
      listingCode: params.listingCode,
      severity: params.severity,
      code: params.code,
      message: params.message,
      createdAt: nowIso,
      acknowledgedAt: null,
      acknowledgedBy: null,
    });
  } catch {
    // Non-fatal alert logging failure
  }
}

export interface RunScheduledPublisherOptions {
  storage: InstagramStorageAdapter;
  env?: Record<string, string | undefined>;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  triggerSource?: SchedulerRunRecord['triggerSource'];
  resolveLiveListing?: LiveListingResolver;
  nowMs?: number;
  workerId?: string;
  leaseMs?: number;
  maxJobs?: number;
  adminEmail?: string;
  maxContainerPolls?: number;
  containerPollDelayMs?: number;
}

export interface RunScheduledPublisherResult {
  ok: boolean;
  disabled: boolean;
  run: SchedulerRunRecord;
}

export async function runScheduledInstagramPublisher(
  options: RunScheduledPublisherOptions
): Promise<RunScheduledPublisherResult> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const triggerSource = options.triggerSource ?? 'cron';
  const workerId =
    options.workerId || `wb-sched-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const leaseMs = options.leaseMs ?? DEFAULT_SCHEDULER_LEASE_MS;
  const maxJobs = Math.max(1, Math.min(20, options.maxJobs ?? DEFAULT_SCHEDULER_MAX_JOBS_PER_RUN));
  const resolveLiveListing = options.resolveLiveListing ?? defaultResolveLiveListing;
  const adminEmail = options.adminEmail || String(env.ADMIN_EMAIL || 'scheduler@withbrokers.in');
  const fetchImpl = options.fetchImpl ?? fetch;

  const run: SchedulerRunRecord = {
    id: `igrun_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    triggerSource,
    startedAt: nowIso,
    finishedAt: null,
    status: 'running',
    dueCount: 0,
    claimedCount: 0,
    publishedCount: 0,
    pausedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    errorSummary: null,
    details: [],
  };

  // Safe default: scheduler remains OFF unless explicitly approved & enabled via env
  if (!isSchedulerEnabled(env)) {
    run.status = 'disabled';
    run.finishedAt = nowIso;
    run.errorSummary =
      'Automatic scheduler is disabled (set INSTAGRAM_SCHEDULER_ENABLED=true only after approval).';
    await options.storage.recordSchedulerRun(run);
    return { ok: true, disabled: true, run };
  }

  // Count due posts before claiming so telemetry accurately distinguishes due vs claimed
  const allPosts = await options.storage.listPosts();
  const dueCandidates = allPosts.filter((p) => {
    if (p.status === 'scheduled' && p.scheduledFor) {
      const dueIso = p.nextRetryAt || p.scheduledFor;
      const dueMs = Date.parse(dueIso);
      return Number.isFinite(dueMs) && dueMs <= nowMs;
    }
    if (
      p.status === 'processing' &&
      !p.igContainerId &&
      !p.igMediaId &&
      p.scheduleLeaseExpiresAt &&
      Date.parse(p.scheduleLeaseExpiresAt) <= nowMs
    ) {
      return true;
    }
    return false;
  });
  run.dueCount = dueCandidates.length;

  if (run.dueCount === 0) {
    run.status = 'completed';
    run.finishedAt = new Date(nowMs).toISOString();
    await options.storage.recordSchedulerRun(run);
    return { ok: true, disabled: false, run };
  }

  // Atomically claim due jobs using durable DB lease locking
  const claimedJobs = await options.storage.claimDueScheduledPosts({
    nowIso,
    leaseMs,
    workerId,
    limit: maxJobs,
  });
  run.claimedCount = claimedJobs.length;
  run.skippedCount = Math.max(0, run.dueCount - run.claimedCount);

  if (claimedJobs.length === 0) {
    run.status = 'completed';
    run.finishedAt = new Date(nowMs).toISOString();
    await options.storage.recordSchedulerRun(run);
    return { ok: true, disabled: false, run };
  }

  // Verify Instagram connection, allowed handle, permissions, and token expiry ONCE per batch
  const cfg = options.config ?? getMetaInstagramConfig({ env });
  const expectedHandle = String(env.INSTAGRAM_ALLOWED_USERNAME || 'with_brokers')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  const connection = await options.storage.getConnection();
  const r2Config = getR2Config(env);

  let connectionErrorCode: string | null = null;
  let connectionErrorMsg: string | null = null;
  let accessToken: string | null = null;
  let quotaRemaining: number | null = null;

  if (!connection || connection.connectionStatus !== 'Connected') {
    connectionErrorCode = 'INSTAGRAM_NOT_CONNECTED';
    connectionErrorMsg = 'Instagram account is not connected. Scheduled posts were paused until reconnected.';
  } else if (
    expectedHandle &&
    connection.username.trim().replace(/^@/, '').toLowerCase() !== expectedHandle
  ) {
    connectionErrorCode = 'WRONG_INSTAGRAM_ACCOUNT';
    connectionErrorMsg = `Connected account @${connection.username} does not match allowed @${expectedHandle}.`;
  } else if (isTokenExpired(connection.expiresAt, nowMs)) {
    connectionErrorCode = 'TOKEN_EXPIRED';
    connectionErrorMsg = 'Meta access token has expired. Please reconnect @with_brokers to resume scheduled posts.';
  } else if (!hasInstagramPublishPermission(connection.grantedPermissions)) {
    connectionErrorCode = 'MISSING_PUBLISH_PERMISSION';
    connectionErrorMsg = 'Connected Instagram token is missing content publishing permission.';
  } else {
    try {
      accessToken = decryptSecretToken(connection.encryptedAccessToken, env);
    } catch {
      connectionErrorCode = 'TOKEN_DECRYPT_FAILED';
      connectionErrorMsg = 'Unable to decrypt stored Meta access token.';
    }
  }

  if (connectionErrorCode && connectionErrorMsg) {
    for (const job of claimedJobs) {
      await pauseJob({
        storage: options.storage,
        job,
        code: connectionErrorCode,
        reason: connectionErrorMsg,
        nowIso,
        details: run.details,
        severity: 'error',
      });
      run.pausedCount += 1;
    }
    await emitAlert(
      options.storage,
      {
        postId: null,
        listingCode: null,
        severity: 'error',
        code: connectionErrorCode,
        message: connectionErrorMsg,
      },
      nowIso
    );
    run.status = 'failed';
    run.errorSummary = connectionErrorMsg;
    run.finishedAt = new Date(nowMs).toISOString();
    await options.storage.recordSchedulerRun(run);
    return { ok: false, disabled: false, run };
  }

  let quotaChecked = false;

  for (const job of claimedJobs) {
    const postType = job.postType || 'single';

    // 1. Revalidate live listing availability & material details (rent, locality, type) BEFORE any Meta API call
    let liveListing: LiveListingValidationTarget | null = null;
    try {
      liveListing = await resolveLiveListing({
        listingKind: job.listingKind,
        listingCode: job.listingCode,
      });
    } catch (err) {
      const retryAt = computeBackoffRetryIso(
        job.scheduleAttemptCount ?? 1,
        nowMs,
        job.scheduleMaxAttempts ?? DEFAULT_MAX_SCHEDULE_ATTEMPTS
      );
      await scheduleRetryOrPause({
        storage: options.storage,
        job,
        code: 'LISTING_CHECK_ERROR',
        reason: err instanceof Error ? err.message : 'Unable to verify live listing availability.',
        retryAt,
        nowIso,
        details: run.details,
      });
      if (retryAt) run.skippedCount += 1;
      else run.failedCount += 1;
      continue;
    }

    const listingCheck = compareListingSnapshot(job.listingSnapshot, liveListing);
    if (!listingCheck.safeToPublish) {
      await pauseJob({
        storage: options.storage,
        job,
        code: listingCheck.reasonCode || 'LISTING_UNAVAILABLE',
        reason: listingCheck.reasonMessage || 'Listing is unavailable or materially changed.',
        nowIso,
        details: run.details,
        severity: 'warning',
      });
      run.pausedCount += 1;
      continue;
    }

    // 2. Verify preserved media assets exist BEFORE invoking Meta API
    const mediaError = await validatePreservedMedia(options.storage, job, r2Config.configured);
    if (mediaError) {
      await pauseJob({
        storage: options.storage,
        job,
        code: mediaError.code,
        reason: mediaError.message,
        nowIso,
        details: run.details,
        severity: 'error',
      });
      run.pausedCount += 1;
      continue;
    }

    // 2b. Check Meta 24h quota lazily (only once a listing passes validation & media checks)
    if (!quotaChecked && connection && accessToken) {
      quotaChecked = true;
      try {
        const quota = await checkInstagramPublishingQuota({
          igUserId: connection.instagramAccountId,
          accessToken,
          graphVersion: cfg.graphVersion,
          fetchImpl,
        });
        if (quota) {
          quotaRemaining = Math.max(0, quota.total - quota.usage);
        }
      } catch {
        quotaRemaining = null;
      }
    }
    if (quotaRemaining !== null && quotaRemaining <= 0) {
      const retryAt = computeBackoffRetryIso(
        job.scheduleAttemptCount ?? 1,
        nowMs,
        job.scheduleMaxAttempts ?? DEFAULT_MAX_SCHEDULE_ATTEMPTS
      );
      await scheduleRetryOrPause({
        storage: options.storage,
        job,
        code: 'QUOTA_EXCEEDED',
        reason: 'Meta 24-hour publishing quota reached. Post will retry after cooldown.',
        retryAt,
        nowIso,
        details: run.details,
      });
      if (retryAt) {
        run.skippedCount += 1;
      } else {
        run.pausedCount += 1;
      }
      continue;
    }

    // 3. Keep durable lease active while delegating to the existing atomic publishing engine
    //    Setting status back to 'scheduled' while scheduleLeaseExpiresAt is still in the future
    //    prevents any second scheduler worker from claiming it and satisfies claimPostForPublishing's guard.
    await options.storage.updatePost(job.id, {
      status: 'scheduled',
      pausedReason: null,
      nextRetryAt: null,
    });

    try {
      let publishedMediaId = '';
      if (postType === 'carousel') {
        const slidePosterIds = (job.carouselConfig?.posterIds || []).filter((id): id is string =>
          Boolean(id)
        );
        const res = await executeOneClickInstagramCarouselPublish({
          postId: job.id,
          idempotencyKey: job.idempotencyKey,
          listingKind: job.listingKind,
          listingCode: job.listingCode,
          listingTitle: job.listingTitle,
          locality: job.locality,
          monthlyRent: job.monthlyRent,
          deposit: job.deposit,
          propertyType: job.propertyType,
          posterIds: slidePosterIds,
          posterTheme: job.posterTheme,
          posterAspect: job.posterAspect,
          posterHeadline: job.posterHeadline,
          posterSubheadline: job.posterSubheadline,
          posterBadgeText: job.posterBadgeText,
          posterDesign: job.posterDesign,
          carouselConfig: job.carouselConfig,
          sourceImageUrl: job.sourceImageUrl,
          caption: job.caption,
          hashtags: job.hashtags,
          expectedAccountHandle: expectedHandle || undefined,
          adminEmail,
          storage: options.storage,
          config: cfg,
          fetchImpl,
          env,
          maxContainerPolls: options.maxContainerPolls,
          containerPollDelayMs: options.containerPollDelayMs,
        });
        publishedMediaId = res.mediaId;
      } else if (postType === 'reel') {
        const videoUrl = String(job.reelConfig?.publicVideoUrl || '').trim();
        const res = await executeOneClickInstagramReelPublish({
          postId: job.id,
          idempotencyKey: job.idempotencyKey,
          listingKind: job.listingKind,
          listingCode: job.listingCode,
          listingTitle: job.listingTitle,
          locality: job.locality,
          monthlyRent: job.monthlyRent,
          deposit: job.deposit,
          propertyType: job.propertyType,
          videoUrl,
          coverUrl: job.reelConfig?.coverUrl ?? null,
          reelConfig: job.reelConfig,
          sourceImageUrl: job.sourceImageUrl,
          caption: job.caption,
          hashtags: job.hashtags,
          expectedAccountHandle: expectedHandle || undefined,
          adminEmail,
          storage: options.storage,
          config: cfg,
          fetchImpl,
          env,
          maxContainerPolls: options.maxContainerPolls,
          containerPollDelayMs: options.containerPollDelayMs,
        });
        publishedMediaId = res.mediaId;
      } else {
        const res = await executeOneClickInstagramPublish({
          postId: job.id,
          idempotencyKey: job.idempotencyKey,
          listingKind: job.listingKind,
          listingCode: job.listingCode,
          listingTitle: job.listingTitle,
          locality: job.locality,
          monthlyRent: job.monthlyRent,
          deposit: job.deposit,
          propertyType: job.propertyType,
          posterId: job.posterId || '',
          posterTheme: job.posterTheme,
          posterAspect: job.posterAspect,
          posterHeadline: job.posterHeadline,
          posterSubheadline: job.posterSubheadline,
          posterBadgeText: job.posterBadgeText,
          posterDesign: job.posterDesign,
          sourceImageUrl: job.sourceImageUrl,
          caption: job.caption,
          hashtags: job.hashtags,
          expectedAccountHandle: expectedHandle || undefined,
          adminEmail,
          storage: options.storage,
          config: cfg,
          fetchImpl,
          env,
          maxContainerPolls: options.maxContainerPolls,
          containerPollDelayMs: options.containerPollDelayMs,
        });
        publishedMediaId = res.mediaId;
      }

      // Clear lease fields after confirmed publish
      await options.storage.updatePost(job.id, {
        scheduleLockedAt: null,
        scheduleLockedBy: null,
        scheduleLeaseExpiresAt: null,
        nextRetryAt: null,
        pausedReason: null,
      });

      if (quotaRemaining !== null) quotaRemaining = Math.max(0, quotaRemaining - 1);
      run.publishedCount += 1;
      run.details.push({
        postId: job.id,
        listingCode: job.listingCode,
        postType,
        outcome: 'published',
        igMediaId: publishedMediaId,
      });
    } catch (err) {
      const latest = await options.storage.getPost(job.id);
      const errCode =
        err instanceof InstagramPublishError ? err.code : latest?.failureCode || 'PUBLISH_FAILED';
      const errMsg =
        err instanceof Error ? err.message : latest?.failureReason || 'Scheduled publish failed.';
      const retrySafe =
        err instanceof InstagramPublishError ? err.retrySafe : Boolean(latest?.retrySafe);

      // CRITICAL: Never auto-retry uncertain publishing outcomes or once a container reached Meta!
      const uncertain =
        isUncertainPublishFailure(errCode, retrySafe) || Boolean(latest?.igContainerId);
      const attempt = job.scheduleAttemptCount ?? 1;
      const maxAttempts = job.scheduleMaxAttempts ?? DEFAULT_MAX_SCHEDULE_ATTEMPTS;

      if (uncertain) {
        await options.storage.updatePost(job.id, {
          status: 'failed',
          failureCode: errCode,
          failureReason: errMsg,
          retrySafe: false,
          scheduleLockedAt: null,
          scheduleLockedBy: null,
          scheduleLeaseExpiresAt: null,
          nextRetryAt: null,
          pausedReason:
            'Publishing outcome could not be confirmed safely. Verify @with_brokers manually before retrying.',
        });
        await emitAlert(
          options.storage,
          {
            postId: job.id,
            listingCode: job.listingCode,
            severity: 'error',
            code: errCode,
            message: `${job.listingCode}: ${errMsg} Automatic retry was disabled to prevent duplicates.`,
          },
          nowIso
        );
        run.failedCount += 1;
        run.details.push({
          postId: job.id,
          listingCode: job.listingCode,
          postType,
          outcome: 'failed',
          reason: `${errCode}: ${errMsg} (no auto-retry)`,
        });
      } else {
        const retryAt =
          isRateLimitFailure(errCode, errMsg) || retrySafe
            ? computeBackoffRetryIso(attempt, nowMs, maxAttempts)
            : null;
        await scheduleRetryOrPause({
          storage: options.storage,
          job,
          code: errCode,
          reason: errMsg,
          retryAt,
          nowIso,
          details: run.details,
        });
        if (retryAt) {
          run.skippedCount += 1;
        } else {
          run.failedCount += 1;
        }
      }
    }
  }

  run.status =
    run.failedCount > 0 || run.pausedCount > 0
      ? run.publishedCount > 0
        ? 'partial'
        : 'failed'
      : 'completed';
  run.finishedAt = new Date(Date.now()).toISOString();
  await options.storage.recordSchedulerRun(run);
  try {
    await options.storage.pruneSchedulerLogs(90);
  } catch {
    // Non-fatal: bounded retention cleanup never fails a completed scheduler run.
  }
  return { ok: run.failedCount === 0, disabled: false, run };
}

async function pauseJob(params: {
  storage: InstagramStorageAdapter;
  job: StoredInstagramPost;
  code: string;
  reason: string;
  nowIso: string;
  details: SchedulerRunDetailItem[];
  severity: 'warning' | 'error';
}) {
  await params.storage.updatePost(params.job.id, {
    status: 'failed',
    failureCode: params.code,
    failureReason: params.reason,
    pausedReason: params.reason,
    retrySafe: false,
    scheduleLockedAt: null,
    scheduleLockedBy: null,
    scheduleLeaseExpiresAt: null,
    nextRetryAt: null,
  });
  await emitAlert(
    params.storage,
    {
      postId: params.job.id,
      listingCode: params.job.listingCode,
      severity: params.severity,
      code: params.code,
      message: `${params.job.listingCode}: ${params.reason}`,
    },
    params.nowIso
  );
  params.details.push({
    postId: params.job.id,
    listingCode: params.job.listingCode,
    postType: params.job.postType || 'single',
    outcome: 'paused',
    reason: params.reason,
  });
}

async function scheduleRetryOrPause(params: {
  storage: InstagramStorageAdapter;
  job: StoredInstagramPost;
  code: string;
  reason: string;
  retryAt: string | null;
  nowIso: string;
  details: SchedulerRunDetailItem[];
}) {
  if (params.retryAt) {
    await params.storage.updatePost(params.job.id, {
      status: 'scheduled',
      failureCode: params.code,
      failureReason: params.reason,
      retrySafe: true,
      nextRetryAt: params.retryAt,
      scheduleLockedAt: null,
      scheduleLockedBy: null,
      scheduleLeaseExpiresAt: null,
    });
    params.details.push({
      postId: params.job.id,
      listingCode: params.job.listingCode,
      postType: params.job.postType || 'single',
      outcome: 'retry_scheduled',
      reason: `${params.code}: retry scheduled for ${params.retryAt}`,
    });
    return;
  }

  await params.storage.updatePost(params.job.id, {
    status: 'failed',
    failureCode: params.code,
    failureReason: params.reason,
    pausedReason: `Max retry attempts reached: ${params.reason}`,
    retrySafe: false,
    scheduleLockedAt: null,
    scheduleLockedBy: null,
    scheduleLeaseExpiresAt: null,
    nextRetryAt: null,
  });
  await emitAlert(
    params.storage,
    {
      postId: params.job.id,
      listingCode: params.job.listingCode,
      severity: 'error',
      code: params.code,
      message: `${params.job.listingCode}: ${params.reason} (max retries reached)`,
    },
    params.nowIso
  );
  params.details.push({
    postId: params.job.id,
    listingCode: params.job.listingCode,
    postType: params.job.postType || 'single',
    outcome: 'failed',
    reason: params.reason,
  });
}

async function validatePreservedMedia(
  storage: InstagramStorageAdapter,
  job: StoredInstagramPost,
  r2Configured: boolean
): Promise<{ code: string; message: string } | null> {
  const postType = job.postType || 'single';
  if (postType === 'carousel') {
    const slides = job.carouselConfig?.slides || [];
    const posterIds = (job.carouselConfig?.posterIds || []).filter((id): id is string => Boolean(id));
    if (posterIds.length < 2 || (slides.length > 0 && posterIds.length !== slides.length)) {
      return {
        code: 'MISSING_CAROUSEL_MEDIA',
        message: 'One or more approved carousel slide images are missing. Re-save the carousel before rescheduling.',
      };
    }
    for (const posterId of posterIds) {
      const poster = await storage.getPoster(posterId);
      if (!poster) {
        return {
          code: 'MISSING_CAROUSEL_MEDIA',
          message: `Preserved carousel slide (${posterId}) is no longer stored. Re-upload the carousel to reschedule.`,
        };
      }
    }
    return null;
  }

  if (postType === 'reel') {
    const publicVideoUrl = job.reelConfig?.publicVideoUrl || null;
    if (!publicVideoUrl || !isReelDurableHostAvailable({ r2Configured, publicVideoUrl })) {
      return {
        code: 'MISSING_REEL_MEDIA',
        message:
          'Reel video hosting is unavailable or missing a verified public HTTPS .mp4 URL. Scheduled Reel was paused.',
      };
    }
    return null;
  }

  if (!job.posterId) {
    return {
      code: 'MISSING_POSTER_MEDIA',
      message: 'Approved poster image is missing from this scheduled post.',
    };
  }
  const poster = await storage.getPoster(job.posterId);
  if (!poster) {
    return {
      code: 'MISSING_POSTER_MEDIA',
      message: `Approved poster (${job.posterId}) could not be found in storage. Re-save the post before rescheduling.`,
    };
  }
  return null;
}

export async function buildSchedulerHealthSummary(params: {
  storage: InstagramStorageAdapter;
  env?: Record<string, string | undefined>;
  nowMs?: number;
}) {
  const env = params.env ?? process.env;
  const nowMs = params.nowMs ?? Date.now();
  const [posts, runs, alerts, connection] = await Promise.all([
    params.storage.listPosts(),
    params.storage.listSchedulerRuns(15),
    params.storage.listSchedulerAlerts(25),
    params.storage.getConnection(),
  ]);

  const r2Config = getR2Config(env);
  const pendingCount = posts.filter((p) => p.status === 'scheduled').length;
  const processingCount = posts.filter((p) => p.status === 'processing' || p.status === 'publishing').length;
  const publishedCount = posts.filter((p) => p.status === 'published').length;
  const failedCount = posts.filter((p) => p.status === 'failed').length;
  const cancelledCount = posts.filter((p) => p.status === 'cancelled').length;
  const missedCount = posts.filter((p) =>
    isScheduleMissedOrDelayed(p, nowMs, DEFAULT_MISSED_GRACE_MINUTES)
  ).length;
  const unackedAlerts = alerts.filter((a) => !a.acknowledgedAt).length;

  const cronSecretConfigured = Boolean(
    (env.INSTAGRAM_SCHEDULER_SECRET || env.CRM_CRON_SECRET || '').trim()
  );

  return {
    enabled: isSchedulerEnabled(env),
    cronSecretConfigured,
    runnerStrategy: 'GitHub Actions scheduled workflow (30-min offset cron, best-effort precision)',
    precisionNotice:
      'Free-tier GitHub Actions schedules run every ~30 minutes (offset minutes :13 and :43 UTC) with best-effort delivery. Actual publishing may be delayed by several minutes.',
    r2Configured: r2Config.configured,
    nextExpectedRunUtc: isSchedulerEnabled(env) ? getNextSchedulerRunUtcIso(nowMs, [13, 43]) : null,
    lastRun: runs[0] || null,
    counts: {
      pending: pendingCount,
      processing: processingCount,
      published: publishedCount,
      failed: failedCount,
      cancelled: cancelledCount,
      missed: missedCount,
      unackedAlerts,
    },
    account: {
      connected: Boolean(connection && connection.connectionStatus === 'Connected'),
      username: connection?.username || null,
      status: connection?.connectionStatus || 'Disconnected',
      expiresAt: connection?.expiresAt || null,
      tokenExpired: isTokenExpired(connection?.expiresAt, nowMs),
      canPublish: Boolean(connection && hasInstagramPublishPermission(connection.grantedPermissions)),
    },
    recentRuns: runs,
    alerts,
  };
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Film,
  GripVertical,
  Hash,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MAX_INSTAGRAM_CAPTION_LENGTH,
  MAX_INSTAGRAM_HASHTAGS,
  generateInstagramCaption,
  generateInstagramHashtags,
  parseHashtagInput,
  type InstagramConnectionState,
  type InstagramListingKind,
  type InstagramPostRecord,
  type InstagramSelectableListing,
} from '../../utils/instagramMarketing';
import {
  playReelMusicPreview,
  stopReelMusicPreview,
} from '../../utils/instagramReelAudio';
import {
  detectReelEncoderCapabilities,
  drawReelFrameAtTime,
  preloadReelAssets,
  renderPropertyReelVideo,
  triggerBlobDownload,
  type ReelEncoderCapabilities,
  type ReelListingData,
  type ReelRenderProgress,
  type RenderedReelResult,
} from '../../utils/instagramReelRenderer';
import {
  REEL_DURATION_OPTIONS,
  REEL_FPS,
  REEL_HEIGHT,
  REEL_MAX_PHOTOS,
  REEL_MUSIC_TRACKS,
  REEL_TEMPLATES,
  REEL_WIDTH,
  buildReelTimeline,
  estimateReelMp4Bytes,
  formatBytesCompact,
  getDefaultCtaText,
  getDefaultOpeningHook,
  getReelTemplateById,
  reorderReelPhotos,
  sanitizeReelConfig,
  validatePublicReelVideoUrl,
  type ReelConfig,
  type ReelDurationSec,
  type ReelMusicTrackId,
  type ReelTemplateDefinition,
  type ReelTemplateId,
  type ReelTransitionSpeed,
  type ReelTransitionStyle,
} from '../../utils/instagramReels';
import { formatINR } from '../../utils/propertyLogic';
import { SafeImage } from '../SafeImage';

interface CrmInstagramReelsStudioProps {
  eligibleListings: InstagramSelectableListing[];
  connection: InstagramConnectionState;
  resolveAdminToken: () => Promise<string | null>;
  initialDraft?: InstagramPostRecord | null;
  onDraftConsumed?: () => void;
  onPostsChanged: () => void;
  onNotify?: (message: string) => void;
}

const ReelTemplateSwatch: React.FC<{ template: ReelTemplateDefinition }> = ({ template }) => (
  <div
    aria-hidden="true"
    className="relative h-16 w-full overflow-hidden rounded-lg border border-black/10"
    style={{
      background: `linear-gradient(155deg, ${template.palette.bgPrimary}, ${template.palette.bgSecondary})`,
    }}
  >
    {template.id === 'luxury_black_gold' && (
      <div className="absolute inset-1 rounded border border-[#D4AF37]/60" />
    )}
    {template.id === 'roommate_flatmate' && (
      <div className="absolute inset-y-0 left-0 w-1.5 bg-[#F0ABFC]" />
    )}
    <div className="flex h-full flex-col justify-between p-1.5">
      <div className="flex items-center justify-between">
        <span
          className="h-1.5 w-6 rounded-full"
          style={{ backgroundColor: template.palette.badgeBg }}
        />
        <span
          className="h-1.5 w-3 rounded-full"
          style={{ backgroundColor: template.palette.accent }}
        />
      </div>
      <div className="space-y-1">
        <div
          className="h-2.5 w-10 rounded-sm"
          style={{ backgroundColor: template.palette.rentBg }}
        />
        <div
          className="h-1 w-12 rounded-full opacity-75"
          style={{ backgroundColor: template.palette.textPrimary }}
        />
      </div>
    </div>
  </div>
);

function toReelListingData(listing: InstagramSelectableListing): ReelListingData {
  return {
    kind: listing.kind,
    code: listing.code,
    title: listing.title,
    propertyType: listing.propertyType,
    locality: listing.locality,
    monthlyRent: listing.monthlyRent,
    deposit: listing.deposit,
    furnishing: listing.furnishing,
    availableFrom: listing.availableFrom,
    brokerageStatus: listing.brokerageStatus,
    highlights: listing.highlights || [],
    images: listing.images || [],
  };
}

export const CrmInstagramReelsStudio: React.FC<CrmInstagramReelsStudioProps> = ({
  eligibleListings,
  connection,
  resolveAdminToken,
  initialDraft,
  onDraftConsumed,
  onPostsChanged,
  onNotify,
}) => {
  const [listingKindFilter, setListingKindFilter] = useState<'all' | InstagramListingKind>('all');
  const [listingSearch, setListingSearch] = useState('');
  const [selectedListingId, setSelectedListingId] = useState<string>(
    () => eligibleListings[0]?.id || ''
  );
  const [editingPostId, setEditingPostId] = useState<string | null>(null);

  // Reel Configuration State
  const [templateId, setTemplateId] = useState<ReelTemplateId>('royal_purple');
  const [durationSec, setDurationSec] = useState<ReelDurationSec>(15);
  const [transitionStyle, setTransitionStyle] = useState<ReelTransitionStyle>('crossfade');
  const [transitionSpeed, setTransitionSpeed] = useState<ReelTransitionSpeed>('normal');
  const [musicTrackId, setMusicTrackId] = useState<ReelMusicTrackId>('upbeat_modern');
  const [musicVolume, setMusicVolume] = useState<number>(0.45);
  const [muted, setMuted] = useState<boolean>(false);
  const [openingHook, setOpeningHook] = useState<string>('');
  const [ctaText, setCtaText] = useState<string>('');
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);

  // Caption & Hashtags
  const [caption, setCaption] = useState<string>('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagDraft, setHashtagDraft] = useState<string>('');

  // Optional external HTTPS URL for direct Meta REELS publishing
  const [publicVideoUrl, setPublicVideoUrl] = useState<string>('');
  const [allowDuplicateListing, setAllowDuplicateListing] = useState<boolean>(false);
  const [showManualUrlFallback, setShowManualUrlFallback] = useState<boolean>(false);

  // Cloudflare R2 direct-upload state (zero video bytes pass through Vercel)
  const [r2ObjectKey, setR2ObjectKey] = useState<string | null>(null);
  const [r2UploadedAt, setR2UploadedAt] = useState<string | null>(null);
  const [r2FileSizeBytes, setR2FileSizeBytes] = useState<number | null>(null);
  const [r2Status, setR2Status] = useState<{
    configured: boolean;
    missingVars: string[];
    billingNotice: string;
    publicHost: string | null;
    maxFileBytes: number;
    maxStorageBytes: number;
    maxMonthlyUploads: number;
    retentionHours: number;
    currentStorageBytes: number | null;
    currentObjectCount: number | null;
    monthlyUploadCount: number;
    eligibleCleanupCount: number;
    usageBlocked: boolean;
    usageBlockReason: string | null;
  } | null>(null);
  const [r2Loading, setR2Loading] = useState<boolean>(false);
  const [r2Cleaning, setR2Cleaning] = useState<boolean>(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number | null>(null);
  const [pipelineStage, setPipelineStage] = useState<
    'idle' | 'rendering' | 'uploading' | 'verifying' | 'processing' | 'publishing'
  >('idle');

  // Drag state for photo reorder
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);

  // Preview playback state
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [assetsVersion, setAssetsVersion] = useState(0);
  const assetsRef = useRef<{
    imagesByUrl: Map<string, HTMLImageElement>;
    logoImage: HTMLImageElement | null;
    cleanup: () => void;
  } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(false);
  const [previewTimeSec, setPreviewTimeSec] = useState<number>(0.6);
  const [previewingMusic, setPreviewingMusic] = useState<boolean>(false);

  // Encoder & Render State
  const [encoderCaps, setEncoderCaps] = useState<ReelEncoderCapabilities | null>(null);
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<ReelRenderProgress | null>(null);
  const [renderedVideo, setRenderedVideo] = useState<RenderedReelResult | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);

  // Save & Publish State
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [publishStatusMsg, setPublishStatusMsg] = useState<string | null>(null);
  const [publishedResult, setPublishedResult] = useState<{
    mediaId: string;
    permalink: string | null;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Cleanup preview audio & rendered blob URLs on unmount
  useEffect(() => {
    return () => {
      stopReelMusicPreview();
      assetsRef.current?.cleanup();
      renderAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (renderedVideo?.objectUrl) {
        URL.revokeObjectURL(renderedVideo.objectUrl);
      }
    };
  }, [renderedVideo]);

  useEffect(() => {
    void detectReelEncoderCapabilities().then(setEncoderCaps);
  }, []);

  const refreshR2Status = async () => {
    setR2Loading(true);
    try {
      const token = await resolveAdminToken();
      if (!token) return;
      const resp = await fetch('/api/instagram/reel-upload', {
        method: 'GET',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        configured?: boolean;
        missingVars?: string[];
        billingNotice?: string;
        publicHost?: string | null;
        maxFileBytes?: number;
        maxStorageBytes?: number;
        maxMonthlyUploads?: number;
        retentionHours?: number;
        currentStorageBytes?: number | null;
        currentObjectCount?: number | null;
        monthlyUploadCount?: number;
        eligibleCleanupCount?: number;
        usageBlocked?: boolean;
        usageBlockReason?: string | null;
      } | null;
      if (resp.ok && json?.ok) {
        setR2Status({
          configured: Boolean(json.configured),
          missingVars: Array.isArray(json.missingVars) ? json.missingVars : [],
          billingNotice: json.billingNotice || '',
          publicHost: json.publicHost ?? null,
          maxFileBytes: json.maxFileBytes ?? 50 * 1024 * 1024,
          maxStorageBytes: json.maxStorageBytes ?? 1024 * 1024 * 1024,
          maxMonthlyUploads: json.maxMonthlyUploads ?? 500,
          retentionHours: json.retentionHours ?? 24,
          currentStorageBytes: json.currentStorageBytes ?? null,
          currentObjectCount: json.currentObjectCount ?? null,
          monthlyUploadCount: json.monthlyUploadCount ?? 0,
          eligibleCleanupCount: json.eligibleCleanupCount ?? 0,
          usageBlocked: Boolean(json.usageBlocked),
          usageBlockReason: json.usageBlockReason ?? null,
        });
      }
    } catch {
      // Non-fatal; fallback manual download/URL publishing stays available
    } finally {
      setR2Loading(false);
    }
  };

  useEffect(() => {
    void refreshR2Status();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredListings = useMemo(() => {
    const q = listingSearch.trim().toLowerCase();
    return eligibleListings.filter((item) => {
      if (listingKindFilter !== 'all' && item.kind !== listingKindFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.locality.toLowerCase().includes(q)
      );
    });
  }, [eligibleListings, listingKindFilter, listingSearch]);

  const selectedListing = useMemo(
    () => eligibleListings.find((l) => l.id === selectedListingId) || eligibleListings[0] || null,
    [eligibleListings, selectedListingId]
  );

  // Initialize defaults when listing changes (skip overwriting when loading a draft)
  const skipNextListingResetRef = useRef(false);
  useEffect(() => {
    if (!selectedListing) return;
    if (skipNextListingResetRef.current) {
      skipNextListingResetRef.current = false;
      return;
    }
    setSelectedPhotos((selectedListing.images || []).slice(0, REEL_MAX_PHOTOS));
    setOpeningHook(
      getDefaultOpeningHook({
        kind: selectedListing.kind,
        propertyType: selectedListing.propertyType,
        locality: selectedListing.locality,
        monthlyRent: selectedListing.monthlyRent,
      })
    );
    setCtaText(getDefaultCtaText(selectedListing.code));
    setCaption(generateInstagramCaption(selectedListing));
    setHashtags(generateInstagramHashtags(selectedListing));
    if (selectedListing.kind === 'roommate') {
      setTemplateId('roommate_flatmate');
      setTransitionStyle('slide');
      setMusicTrackId('warm_pulse');
    }
    setPreviewTimeSec(0.6);
    setPublishedResult(null);
    setR2ObjectKey(null);
    setR2UploadedAt(null);
    setR2FileSizeBytes(null);
    setPublicVideoUrl('');
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedListing?.id]);

  // Restore saved Reel draft into Studio
  useEffect(() => {
    if (!initialDraft) return;
    const match = eligibleListings.find(
      (l) => l.code === initialDraft.listingCode && l.kind === initialDraft.listingKind
    );
    const restored = sanitizeReelConfig(initialDraft.reelConfig);
    skipNextListingResetRef.current = true;
    setEditingPostId(initialDraft.id);
    if (match) {
      setSelectedListingId(match.id);
    }
    if (restored) {
      setTemplateId(restored.templateId);
      setDurationSec(restored.durationSec);
      setTransitionStyle(restored.transitionStyle);
      setTransitionSpeed(restored.transitionSpeed);
      setMusicTrackId(restored.musicTrackId);
      setMusicVolume(restored.musicVolume);
      setMuted(restored.muted);
      setOpeningHook(restored.openingHook || initialDraft.posterHeadline || '');
      setCtaText(restored.ctaText || getDefaultCtaText(initialDraft.listingCode));
      setSelectedPhotos(
        restored.selectedPhotos.length > 0
          ? restored.selectedPhotos
          : (match?.images || []).slice(0, REEL_MAX_PHOTOS)
      );
      setPublicVideoUrl(restored.publicVideoUrl || '');
      setR2ObjectKey(restored.r2ObjectKey || null);
      setR2UploadedAt(restored.r2UploadedAt || null);
      setR2FileSizeBytes(restored.r2FileSizeBytes || null);
    }
    setCaption(initialDraft.caption);
    setHashtags(initialDraft.hashtags);
    setPreviewTimeSec(0.6);
    setErrorMsg(null);
    setNoticeMsg(`Loaded Reel draft for ${initialDraft.listingCode}.`);
    onDraftConsumed?.();
  }, [initialDraft, eligibleListings, onDraftConsumed]);

  const reelConfig: ReelConfig = useMemo(
    () => ({
      templateId,
      durationSec,
      fps: REEL_FPS,
      width: REEL_WIDTH,
      height: REEL_HEIGHT,
      transitionSpeed,
      transitionStyle,
      musicTrackId,
      musicVolume,
      muted: muted || musicTrackId === 'none',
      openingHook,
      ctaText,
      selectedPhotos,
      showSafeZones,
      publicVideoUrl: publicVideoUrl.trim() || null,
      estimatedSizeBytes: estimateReelMp4Bytes(durationSec, !muted && musicTrackId !== 'none'),
      r2ObjectKey,
      r2UploadedAt,
      r2FileSizeBytes,
    }),
    [
      templateId,
      durationSec,
      transitionSpeed,
      transitionStyle,
      musicTrackId,
      musicVolume,
      muted,
      openingHook,
      ctaText,
      selectedPhotos,
      showSafeZones,
      publicVideoUrl,
      r2ObjectKey,
      r2UploadedAt,
      r2FileSizeBytes,
    ]
  );

  const reelListingData = useMemo(
    () => (selectedListing ? toReelListingData(selectedListing) : null),
    [selectedListing]
  );

  const scenes = useMemo(() => {
    if (!selectedListing) return [];
    return buildReelTimeline({
      durationSec,
      photos: selectedPhotos,
      openingHook,
      listingTitle: selectedListing.title,
      locality: selectedListing.locality,
      ctaText,
    });
  }, [durationSec, selectedPhotos, openingHook, selectedListing, ctaText]);

  // Preload photos & logo for smooth real-time preview scrubbing
  useEffect(() => {
    if (!selectedListing) return;
    let cancelled = false;
    (async () => {
      const token = await resolveAdminToken().catch(() => null);
      const loaded = await preloadReelAssets({
        photos: selectedPhotos.length > 0 ? selectedPhotos : selectedListing.images,
        authToken: token,
      });
      if (cancelled) {
        loaded.cleanup();
        return;
      }
      assetsRef.current?.cleanup();
      assetsRef.current = loaded;
      setAssetsVersion((v) => v + 1);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedListing?.id, selectedPhotos.join('|')]);

  // Draw current preview frame on canvas
  useEffect(() => {
    if (!previewCanvasRef.current || !reelListingData || scenes.length === 0) return;
    drawReelFrameAtTime({
      canvas: previewCanvasRef.current,
      timeSec: previewTimeSec,
      config: reelConfig,
      listing: reelListingData,
      scenes,
      imagesByUrl: assetsRef.current?.imagesByUrl || new Map(),
      logoImage: assetsRef.current?.logoImage || null,
      includeSafeZones: showSafeZones,
    });
  }, [previewTimeSec, reelConfig, reelListingData, scenes, showSafeZones, assetsVersion]);

  // Real-time preview animation loop when playing
  useEffect(() => {
    if (!previewPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPreviewTimeSec((prev) => {
        const next = prev + dt;
        return next >= durationSec ? 0 : next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [previewPlaying, durationSec]);

  const handleSelectTemplate = (id: ReelTemplateId) => {
    const tpl = getReelTemplateById(id);
    setTemplateId(tpl.id);
    setTransitionStyle(tpl.defaultTransition);
    setMusicTrackId(tpl.defaultMusic);
  };

  const handleToggleMusicPreview = async () => {
    if (previewingMusic) {
      stopReelMusicPreview();
      setPreviewingMusic(false);
      return;
    }
    setPreviewingMusic(true);
    const started = await playReelMusicPreview({
      trackId: musicTrackId,
      volume: muted ? 0 : musicVolume,
    });
    if (!started) {
      setPreviewingMusic(false);
    } else {
      window.setTimeout(() => setPreviewingMusic(false), 8100);
    }
  };

  const handleGenerateReel = async (): Promise<RenderedReelResult | null> => {
    if (!selectedListing || !reelListingData) {
      setErrorMsg('Please select an approved listing first.');
      return null;
    }
    if (rendering) return null;
    setPreviewPlaying(false);
    stopReelMusicPreview();
    setErrorMsg(null);
    setNoticeMsg(null);
    setRendering(true);
    setPipelineStage('rendering');

    const abort = new AbortController();
    renderAbortRef.current = abort;

    try {
      const token = await resolveAdminToken().catch(() => null);
      const result = await renderPropertyReelVideo({
        config: reelConfig,
        listing: reelListingData,
        authToken: token,
        signal: abort.signal,
        onProgress: (p) => setRenderProgress(p),
      });
      setRenderedVideo(result);
      setR2ObjectKey(null);
      setR2UploadedAt(null);
      setR2FileSizeBytes(null);
      setPublicVideoUrl('');
      const msg = `Generated ${result.extension.toUpperCase()} Reel (${formatBytesCompact(
        result.sizeBytes
      )} in ${(result.renderTimeMs / 1000).toFixed(1)}s).`;
      setNoticeMsg(msg);
      onNotify?.(msg);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to render property Reel.';
      setErrorMsg(msg);
      setRenderProgress(null);
      return null;
    } finally {
      setRendering(false);
      setPipelineStage((prev) => (prev === 'rendering' ? 'idle' : prev));
      renderAbortRef.current = null;
    }
  };

  const uploadMp4DirectToR2 = async (
    video: RenderedReelResult
  ): Promise<{ objectKey: string; publicVideoUrl: string; uploadedAt: string; sizeBytes: number }> => {
    if (!selectedListing) {
      throw new Error('Select a property listing before uploading.');
    }
    if (video.extension !== 'mp4' || !video.mimeType.startsWith('video/mp4')) {
      throw new Error(
        'Direct R2 publishing requires an MP4 (H.264) file. Use Chrome/Edge/Safari on desktop to export MP4.'
      );
    }
    const token = await resolveAdminToken();
    if (!token) throw new Error('Admin sign-in required.');

    setPipelineStage('uploading');
    setUploadProgressPct(0);
    setPublishStatusMsg('Requesting secure short-lived Cloudflare R2 upload URL…');

    // 1. Server generates short-lived presigned PUT URL (zero video bytes pass through Vercel)
    const presignResp = await fetch('/api/instagram/reel-upload', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'presign',
        contentType: 'video/mp4',
        fileSizeBytes: video.sizeBytes,
        listingCode: selectedListing.code,
      }),
    });
    const presignJson = (await presignResp.json().catch(() => null)) as {
      ok?: boolean;
      objectKey?: string;
      uploadUrl?: string;
      publicVideoUrl?: string;
      requiredHeaders?: Record<string, string>;
      error?: string;
    } | null;
    if (
      !presignResp.ok ||
      !presignJson?.ok ||
      !presignJson.uploadUrl ||
      !presignJson.objectKey ||
      !presignJson.publicVideoUrl
    ) {
      throw new Error(presignJson?.error || 'Could not authorize direct R2 upload.');
    }

    // 2. Direct browser -> R2 PUT with real upload progress
    setPublishStatusMsg('Uploading MP4 directly to Cloudflare R2…');
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', presignJson.uploadUrl!, true);
      const reqHeaders = presignJson.requiredHeaders || { 'Content-Type': 'video/mp4' };
      Object.entries(reqHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
          setUploadProgressPct(pct);
          setPublishStatusMsg(`Uploading MP4 directly to Cloudflare R2 (${pct}%)…`);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setUploadProgressPct(100);
          resolve();
        } else {
          reject(new Error(`Direct R2 upload failed (HTTP ${xhr.status}). Check R2 bucket CORS rules.`));
        }
      };
      xhr.onerror = () =>
        reject(new Error('Network error uploading directly to Cloudflare R2. Verify bucket CORS allows PUT and Content-Type.'));
      xhr.onabort = () => reject(new Error('Upload cancelled.'));
      xhr.send(video.blob);
    });

    // 3. Server verifies object integrity (HEAD + MP4 ftyp header)
    setPipelineStage('verifying');
    setPublishStatusMsg('Verifying uploaded MP4 integrity on Cloudflare R2…');
    const verifyResp = await fetch('/api/instagram/reel-upload', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'verify',
        objectKey: presignJson.objectKey,
      }),
    });
    const verifyJson = (await verifyResp.json().catch(() => null)) as {
      ok?: boolean;
      objectKey?: string;
      publicVideoUrl?: string;
      sizeBytes?: number;
      uploadedAt?: string;
      error?: string;
    } | null;
    if (!verifyResp.ok || !verifyJson?.ok || !verifyJson.publicVideoUrl || !verifyJson.objectKey) {
      throw new Error(verifyJson?.error || 'Uploaded MP4 failed integrity verification.');
    }

    const finalUploadedAt = verifyJson.uploadedAt || new Date().toISOString();
    const finalSize = verifyJson.sizeBytes ?? video.sizeBytes;
    setR2ObjectKey(verifyJson.objectKey);
    setR2UploadedAt(finalUploadedAt);
    setR2FileSizeBytes(finalSize);
    setPublicVideoUrl(verifyJson.publicVideoUrl);
    void refreshR2Status();

    return {
      objectKey: verifyJson.objectKey,
      publicVideoUrl: verifyJson.publicVideoUrl,
      uploadedAt: finalUploadedAt,
      sizeBytes: finalSize,
    };
  };

  const handleCleanupExpiredR2Videos = async () => {
    setR2Cleaning(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const token = await resolveAdminToken();
      if (!token) throw new Error('Admin sign-in required.');
      const resp = await fetch('/api/instagram/reel-upload', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'cleanup' }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        deletedCount?: number;
        skippedCount?: number;
        failedCount?: number;
        error?: string;
      } | null;
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || 'Cleanup failed.');
      }
      await refreshR2Status();
      onPostsChanged();
      setNoticeMsg(
        `Cleaned up ${json.deletedCount ?? 0} expired temporary Reel(s); preserved ${json.skippedCount ?? 0} active/pending/recent Reel(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to clean up expired R2 videos.');
    } finally {
      setR2Cleaning(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedListing) {
      setErrorMsg('Select a listing before saving a Reel draft.');
      return;
    }
    setSavingDraft(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const token = await resolveAdminToken();
      if (!token) throw new Error('Admin sign-in required to save drafts.');
      const resp = await fetch('/api/instagram/posts', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: editingPostId || undefined,
          postType: 'reel',
          listingKind: selectedListing.kind,
          listingCode: selectedListing.code,
          listingTitle: selectedListing.title,
          propertyType: selectedListing.propertyType || '',
          locality: selectedListing.locality,
          monthlyRent: selectedListing.monthlyRent,
          deposit: selectedListing.deposit ?? null,
          posterHeadline: openingHook || selectedListing.title,
          posterSubheadline: selectedListing.locality,
          posterBadgeText: 'REEL',
          imageUrl: selectedPhotos[0] || selectedListing.images[0] || '',
          reelConfig,
          caption: caption.trim(),
          hashtags,
        }),
      });
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        post?: InstagramPostRecord;
        error?: string;
      } | null;
      if (!resp.ok || !data?.ok || !data.post) {
        throw new Error(data?.error || 'Could not save Reel draft.');
      }
      setEditingPostId(data.post.id);
      onPostsChanged();
      const msg = `Saved Reel draft for ${selectedListing.code} (metadata only — zero video bytes in DB).`;
      setNoticeMsg(msg);
      onNotify?.(msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Reel draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublishReel = async (override?: {
    videoUrl?: string;
    r2ObjectKey?: string;
    r2UploadedAt?: string;
    r2FileSizeBytes?: number;
  }) => {
    if (!selectedListing) {
      setErrorMsg('Select a listing before publishing.');
      return;
    }
    const targetUrl = override?.videoUrl ?? publicVideoUrl;
    const urlCheck = validatePublicReelVideoUrl(targetUrl);
    if (!urlCheck.valid || !urlCheck.url) {
      setErrorMsg(
        urlCheck.reason ||
          'Generate and upload a Reel to R2, or paste a public HTTPS MP4 URL first.'
      );
      return;
    }
    setPublishing(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setPublishedResult(null);
    setPipelineStage('processing');
    setPublishStatusMsg('Creating Instagram REELS container via Meta Graph API…');

    const effectiveReelConfig: ReelConfig = {
      ...reelConfig,
      publicVideoUrl: urlCheck.url,
      r2ObjectKey: override?.r2ObjectKey ?? reelConfig.r2ObjectKey ?? null,
      r2UploadedAt: override?.r2UploadedAt ?? reelConfig.r2UploadedAt ?? null,
      r2FileSizeBytes: override?.r2FileSizeBytes ?? reelConfig.r2FileSizeBytes ?? null,
    };

    try {
      const token = await resolveAdminToken();
      if (!token) throw new Error('Admin sign-in required.');
      const idempotencyKey = `reel-${selectedListing.code}-${Date.now()}`;

      // Phase 1: Start container (non-blocking — avoids Vercel 60s timeout)
      const startResp = await fetch('/api/instagram/publish', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          postType: 'reel',
          reelPhase: 'start',
          postId: editingPostId || undefined,
          idempotencyKey,
          listingKind: selectedListing.kind,
          listingCode: selectedListing.code,
          listingTitle: selectedListing.title,
          propertyType: selectedListing.propertyType || '',
          locality: selectedListing.locality,
          monthlyRent: selectedListing.monthlyRent,
          deposit: selectedListing.deposit ?? null,
          videoUrl: urlCheck.url,
          reelConfig: effectiveReelConfig,
          imageUrl: selectedPhotos[0] || selectedListing.images[0] || '',
          caption: caption.trim(),
          hashtags,
          expectedAccountHandle: connection.accountHandle || undefined,
          allowDuplicateListing,
        }),
      });
      const startJson = (await startResp.json().catch(() => null)) as {
        ok?: boolean;
        post?: InstagramPostRecord;
        containerId?: string;
        error?: string;
      } | null;

      if (!startResp.ok || !startJson?.ok || !startJson.containerId || !startJson.post?.id) {
        throw new Error(startJson?.error || 'Meta rejected Reel container creation.');
      }

      const containerId = startJson.containerId;
      const postId = startJson.post.id;
      setEditingPostId(postId);

      // Phase 2: Bounded non-blocking status polls (client drives polling so serverless returns fast)
      let ready = false;
      for (let attempt = 1; attempt <= 20; attempt += 1) {
        setPublishStatusMsg(`Processing Reel on Meta servers (check ${attempt}/20)…`);
        await new Promise((r) => window.setTimeout(r, 4000));
        const statusResp = await fetch('/api/instagram/publish', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            postType: 'reel',
            reelPhase: 'status',
            postId,
            containerId,
          }),
        });
        const statusJson = (await statusResp.json().catch(() => null)) as {
          ok?: boolean;
          statusCode?: string;
          statusMessage?: string;
          error?: string;
        } | null;
        if (!statusResp.ok || !statusJson?.ok) {
          throw new Error(statusJson?.error || 'Failed to poll Meta Reel status.');
        }
        if (statusJson.statusCode === 'FINISHED') {
          ready = true;
          break;
        }
        if (statusJson.statusCode === 'ERROR' || statusJson.statusCode === 'EXPIRED') {
          throw new Error(
            `Meta video processing failed (${statusJson.statusCode}): ${statusJson.statusMessage || 'Check MP4 encoding.'}`
          );
        }
      }

      if (!ready) {
        throw new Error(
          'Meta is still processing the video. Wait 1 minute and check your Instagram history before retrying.'
        );
      }

      // Phase 3: Finalize & publish once
      setPipelineStage('publishing');
      setPublishStatusMsg(`Publishing Reel to ${connection.accountHandle || '@with_brokers'}…`);
      const finResp = await fetch('/api/instagram/publish', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          postType: 'reel',
          reelPhase: 'finalize',
          postId,
          containerId,
        }),
      });
      const finJson = (await finResp.json().catch(() => null)) as {
        ok?: boolean;
        mediaId?: string;
        permalink?: string | null;
        error?: string;
      } | null;

      onPostsChanged();
      if (!finResp.ok || !finJson?.ok || !finJson.mediaId) {
        throw new Error(finJson?.error || 'Failed to publish Reel after processing.');
      }

      setPublishedResult({ mediaId: finJson.mediaId, permalink: finJson.permalink ?? null });
      setEditingPostId(null);
      void refreshR2Status();
      const retentionNote = effectiveReelConfig.r2ObjectKey
        ? ` Temporary R2 video will be eligible for cleanup after ${r2Status?.retentionHours ?? 24}h.`
        : '';
      const okMsg = `Published Reel organically to ${connection.accountHandle || '@with_brokers'} (Media ID: ${finJson.mediaId}).${retentionNote}`;
      setNoticeMsg(okMsg);
      onNotify?.(okMsg);
    } catch (err) {
      onPostsChanged();
      setErrorMsg(err instanceof Error ? err.message : 'Reel publishing failed.');
    } finally {
      setPublishing(false);
      setPublishStatusMsg(null);
      setUploadProgressPct(null);
      setPipelineStage('idle');
    }
  };

  const handleOneClickUploadAndPublish = async () => {
    if (!selectedListing || publishing || rendering) return;
    if (!r2Status?.configured || r2Status.usageBlocked) {
      setErrorMsg(r2Status?.usageBlockReason || 'Cloudflare R2 is not configured.');
      return;
    }
    setErrorMsg(null);
    setNoticeMsg(null);

    let video = renderedVideo;
    const isFreshRender = !video;
    if (!video) {
      video = await handleGenerateReel();
      if (!video) return;
    }

    // Reuse an already-uploaded and verified R2 video for this render to avoid duplicate Class A ops
    if (!isFreshRender && r2ObjectKey && publicVideoUrl && validatePublicReelVideoUrl(publicVideoUrl).valid) {
      await handlePublishReel({
        videoUrl: publicVideoUrl,
        r2ObjectKey,
        r2UploadedAt: r2UploadedAt ?? undefined,
        r2FileSizeBytes: r2FileSizeBytes ?? video.sizeBytes,
      });
      return;
    }

    setPublishing(true);
    try {
      const uploaded = await uploadMp4DirectToR2(video);
      await handlePublishReel({
        videoUrl: uploaded.publicVideoUrl,
        r2ObjectKey: uploaded.objectKey,
        r2UploadedAt: uploaded.uploadedAt,
        r2FileSizeBytes: uploaded.sizeBytes,
      });
    } catch (err) {
      setPublishing(false);
      setPublishStatusMsg(null);
      setUploadProgressPct(null);
      setPipelineStage('idle');
      setErrorMsg(err instanceof Error ? err.message : 'Direct R2 upload failed.');
    }
  };

  const removedPhotos = useMemo(() => {
    if (!selectedListing) return [];
    const selectedSet = new Set(selectedPhotos);
    return (selectedListing.images || []).filter((u) => !selectedSet.has(u));
  }, [selectedListing, selectedPhotos]);

  const activeScene = useMemo(() => {
    const idx = scenes.findIndex((s) => previewTimeSec >= s.startSec && previewTimeSec < s.endSec);
    return scenes[idx >= 0 ? idx : Math.max(0, scenes.length - 1)] || null;
  }, [scenes, previewTimeSec]);

  const publishUrlValid = validatePublicReelVideoUrl(publicVideoUrl).valid;
  const canPublishReelNow =
    Boolean(connection.canPublishNow) && publishUrlValid && !publishing && !rendering;

  const estimatedBytes = estimateReelMp4Bytes(durationSec, !muted && musicTrackId !== 'none');

  return (
    <div className="space-y-5" data-testid="instagram-reels-studio">
      {/* Architecture & Encoder Capability Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6B1CD4]/10 text-[#6B1CD4]">
            <Film className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-[#18122B]">
              Zero-Cost Local Reel Studio · 1080×1920 · 30 FPS · 9:16
            </p>
            <p className="text-[#645E78]">
              {encoderCaps
                ? encoderCaps.summary
                : 'Detecting browser video encoder capabilities…'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 sm:self-auto shrink-0">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>No DB Video Bloat</span>
        </span>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN: Controls & Editors */}
        <div className="space-y-5 xl:col-span-7">
          {/* 1. Property Selector */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#18122B]">
                  1. Select Approved Listing
                </h3>
                <p className="text-xs text-[#645E78]">
                  Uses only verified listing details and original property photographs.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-xl bg-[#F4EEFE] p-1 self-start sm:self-auto">
                {(['all', 'property', 'roommate'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setListingKindFilter(k)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      listingKindFilter === k
                        ? 'bg-white text-[#6B1CD4] shadow-2xs'
                        : 'text-[#645E78] hover:text-[#18122B]'
                    }`}
                  >
                    {k === 'all' ? 'All' : k === 'property' ? 'Flats' : 'Roommates'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#857F98]" />
              <input
                type="search"
                value={listingSearch}
                onChange={(e) => setListingSearch(e.target.value)}
                placeholder="Search by listing ID, title, or Pune locality..."
                className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] pl-9 pr-3 text-xs text-[#18122B] placeholder:text-[#857F98] focus:border-[#6B1CD4] focus:outline-none"
              />
            </div>

            <div className="mt-3 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredListings.map((item) => {
                const active = selectedListing?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setEditingPostId(null);
                      setSelectedListingId(item.id);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all ${
                      active
                        ? 'border-[#6B1CD4] bg-[#F4EEFE]/70 ring-1 ring-[#6B1CD4]/30'
                        : 'border-[#ECE8F6] bg-white hover:border-[#7C3AED]/40'
                    }`}
                  >
                    <SafeImage
                      src={item.images[0] || ''}
                      alt={item.title}
                      className="h-11 w-11 shrink-0 rounded-lg object-cover bg-[#F4EEFE]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#18122B]">{item.title}</p>
                      <p className="truncate text-[11px] text-[#645E78]">
                        {item.code} · {item.locality}
                      </p>
                      <p className="text-[11px] font-semibold text-[#6B1CD4] tabular-nums">
                        {formatINR(item.monthlyRent)}/mo · {item.images.length} photo
                        {item.images.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </button>
                );
              })}
              {filteredListings.length === 0 && (
                <p className="col-span-full py-6 text-center text-xs text-[#645E78]">
                  No eligible listings match your search.
                </p>
              )}
            </div>
          </div>

          {/* 2. Reel Template Gallery */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
            <h3 className="font-display text-base font-bold text-[#18122B]">
              2. Motion Template (5 Designs)
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {REEL_TEMPLATES.map((tpl) => {
                const active = templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`reel-template-${tpl.id}`}
                    onClick={() => handleSelectTemplate(tpl.id)}
                    className={`group flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-all ${
                      active
                        ? 'border-[#6B1CD4] bg-[#F4EEFE]/70 ring-1 ring-[#6B1CD4]/30'
                        : 'border-[#ECE8F6] bg-white hover:border-[#7C3AED]/40'
                    }`}
                  >
                    <ReelTemplateSwatch template={tpl} />
                    <span className="truncate text-[11px] font-bold text-[#18122B]">
                      {tpl.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Photo Selection & Reordering */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#18122B]">
                  3. Reel Photos ({selectedPhotos.length}/{REEL_MAX_PHOTOS})
                </h3>
                <p className="text-xs text-[#645E78]">
                  Drag or use arrows to reorder. Original photos preserved without AI alteration.
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {selectedPhotos.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedIdx !== null && draggedIdx !== idx) {
                      setSelectedPhotos((prev) => reorderReelPhotos(prev, draggedIdx, idx));
                    }
                    setDraggedIdx(null);
                  }}
                  onDragEnd={() => setDraggedIdx(null)}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 transition-colors ${
                    draggedIdx === idx
                      ? 'border-[#6B1CD4] bg-[#F4EEFE]'
                      : 'border-[#ECE8F6] bg-[#FAF9FE]'
                  }`}
                >
                  <GripVertical className="h-4 w-4 shrink-0 text-[#857F98] cursor-grab" />
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#6B1CD4] text-[11px] font-bold text-white tabular-nums">
                    {idx + 1}
                  </span>
                  <SafeImage
                    src={url}
                    alt={`Reel photo ${idx + 1}`}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover bg-white"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-[#463F59]">
                    Property Photo {idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move photo ${idx + 1} up`}
                      disabled={idx === 0}
                      onClick={() =>
                        setSelectedPhotos((prev) => reorderReelPhotos(prev, idx, idx - 1))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ECE8F6] bg-white text-[#463F59] hover:text-[#6B1CD4] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move photo ${idx + 1} down`}
                      disabled={idx === selectedPhotos.length - 1}
                      onClick={() =>
                        setSelectedPhotos((prev) => reorderReelPhotos(prev, idx, idx + 1))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ECE8F6] bg-white text-[#463F59] hover:text-[#6B1CD4] disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove photo ${idx + 1}`}
                      onClick={() =>
                        setSelectedPhotos((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {selectedPhotos.length === 0 && (
                <p className="rounded-xl border border-dashed border-[#D8CFF0] bg-[#FAF9FE] py-4 text-center text-xs text-[#645E78]">
                  No photos selected — a clean branded placeholder card will be used.
                </p>
              )}
            </div>

            {removedPhotos.length > 0 && selectedPhotos.length < REEL_MAX_PHOTOS && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#ECE8F6] pt-3">
                <span className="text-[11px] font-semibold text-[#645E78]">Add back:</span>
                {removedPhotos.map((u, i) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() =>
                      setSelectedPhotos((prev) =>
                        prev.length < REEL_MAX_PHOTOS ? [...prev, u] : prev
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2 py-1 text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Photo {i + 1}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. Timing, Transitions, Headlines & Audio */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-[#18122B]">
              4. Video Timing, Motion & Audio
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#645E78] mb-1">
                  Duration
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F4EEFE] p-1">
                  {REEL_DURATION_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      data-testid={`reel-duration-${d}`}
                      onClick={() => {
                        setDurationSec(d);
                        setPreviewTimeSec(0.5);
                      }}
                      className={`rounded-lg py-1.5 text-xs font-bold tabular-nums transition-colors ${
                        durationSec === d
                          ? 'bg-white text-[#6B1CD4] shadow-2xs'
                          : 'text-[#645E78] hover:text-[#18122B]'
                      }`}
                    >
                      {d}s
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="reel-transition-style"
                  className="block text-[11px] font-semibold text-[#645E78] mb-1"
                >
                  Transition Style
                </label>
                <select
                  id="reel-transition-style"
                  value={transitionStyle}
                  onChange={(e) => setTransitionStyle(e.target.value as ReelTransitionStyle)}
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs font-semibold text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                >
                  <option value="crossfade">Smooth Crossfade</option>
                  <option value="slide">Dynamic Slide</option>
                  <option value="zoom">Cinema Zoom</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="reel-transition-speed"
                  className="block text-[11px] font-semibold text-[#645E78] mb-1"
                >
                  Transition Speed
                </label>
                <select
                  id="reel-transition-speed"
                  value={transitionSpeed}
                  onChange={(e) => setTransitionSpeed(e.target.value as ReelTransitionSpeed)}
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs font-semibold text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                >
                  <option value="slow">Slow (0.75s)</option>
                  <option value="normal">Normal (0.50s)</option>
                  <option value="fast">Fast (0.30s)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reel-opening-hook"
                  className="block text-[11px] font-semibold text-[#645E78] mb-1"
                >
                  Opening Hook Headline
                </label>
                <input
                  id="reel-opening-hook"
                  type="text"
                  maxLength={90}
                  value={openingHook}
                  onChange={(e) => setOpeningHook(e.target.value)}
                  placeholder="Verified 2BHK in Baner"
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reel-cta-text"
                  className="block text-[11px] font-semibold text-[#645E78] mb-1"
                >
                  Closing Call to Action
                </label>
                <input
                  id="reel-cta-text"
                  type="text"
                  maxLength={90}
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  placeholder='DM or WhatsApp "WB-101" for visit'
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                />
              </div>
            </div>

            {/* Royalty-free Music Controls */}
            <div className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#18122B]">
                  <Music className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                  <span>Background Music (Royalty-Free Procedural)</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    stopReelMusicPreview();
                    setPreviewingMusic(false);
                    setMuted((m) => !m);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    muted || musicTrackId === 'none'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-[#ECE8F6] bg-white text-[#463F59]'
                  }`}
                >
                  {muted || musicTrackId === 'none' ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>Silent</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Audio On</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <select
                  aria-label="Background music track"
                  value={musicTrackId}
                  onChange={(e) => {
                    stopReelMusicPreview();
                    setPreviewingMusic(false);
                    const val = e.target.value as ReelMusicTrackId;
                    setMusicTrackId(val);
                    if (val === 'none') setMuted(true);
                    else setMuted(false);
                  }}
                  className="h-10 flex-1 rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs font-semibold text-[#18122B]"
                >
                  {REEL_MUSIC_TRACKS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} {m.bpm > 0 ? `(${m.bpm} BPM)` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={musicTrackId === 'none' || muted}
                  onClick={() => void handleToggleMusicPreview()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#6B1CD4]/30 bg-white px-3.5 text-xs font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE] disabled:opacity-50"
                >
                  {previewingMusic ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{previewingMusic ? 'Stop' : 'Audition 8s'}</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-semibold text-[#645E78] w-16">Volume</span>
                <input
                  type="range"
                  aria-label="Music volume"
                  min={0}
                  max={100}
                  value={muted || musicTrackId === 'none' ? 0 : Math.round(musicVolume * 100)}
                  disabled={musicTrackId === 'none'}
                  onChange={(e) => {
                    const v = Number(e.target.value) / 100;
                    setMusicVolume(v);
                    if (v > 0 && muted) setMuted(false);
                  }}
                  className="flex-1 accent-[#6B1CD4]"
                />
                <span className="w-10 text-right text-[11px] font-bold text-[#18122B] tabular-nums">
                  {muted || musicTrackId === 'none' ? '0%' : `${Math.round(musicVolume * 100)}%`}
                </span>
              </div>
            </div>
          </div>

          {/* 5. Editable Timeline Breakdown */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
            <h3 className="font-display text-base font-bold text-[#18122B]">
              5. Storyboard Timeline ({durationSec}s)
            </h3>
            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {scenes.map((scene) => {
                const isActive = activeScene?.id === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      setPreviewPlaying(false);
                      setPreviewTimeSec(Math.min(durationSec - 0.1, scene.startSec + 0.35));
                    }}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-left transition-all ${
                      isActive
                        ? 'border-[#6B1CD4] bg-[#F4EEFE] text-[#4C1D95]'
                        : 'border-[#ECE8F6] bg-[#FAF9FE] text-[#463F59] hover:border-[#7C3AED]/40'
                    }`}
                  >
                    <p className="text-[11px] font-bold uppercase">{scene.kind}</p>
                    <p className="text-[10px] tabular-nums opacity-80">
                      {scene.startSec.toFixed(1)}s – {scene.endSec.toFixed(1)}s
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Caption & Hashtags */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#18122B]">
                6. Reel Caption & Hashtags
              </h3>
              {selectedListing && (
                <button
                  type="button"
                  onClick={() => {
                    setCaption(generateInstagramCaption(selectedListing));
                    setHashtags(generateInstagramHashtags(selectedListing));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 py-1.5 text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
            <textarea
              rows={4}
              maxLength={MAX_INSTAGRAM_CAPTION_LENGTH}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3 text-xs text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Hash className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#857F98]" />
                <input
                  type="text"
                  value={hashtagDraft}
                  onChange={(e) => setHashtagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && hashtagDraft.trim()) {
                      e.preventDefault();
                      const added = parseHashtagInput(hashtagDraft);
                      setHashtags((prev) =>
                        Array.from(new Set([...prev, ...added])).slice(0, MAX_INSTAGRAM_HASHTAGS)
                      );
                      setHashtagDraft('');
                    }
                  }}
                  placeholder="Add hashtag and press Enter..."
                  className="h-9 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] pl-8 pr-3 text-xs text-[#18122B]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const added = parseHashtagInput(hashtagDraft);
                  setHashtags((prev) =>
                    Array.from(new Set([...prev, ...added])).slice(0, MAX_INSTAGRAM_HASHTAGS)
                  );
                  setHashtagDraft('');
                }}
                className="h-9 rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE]"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {hashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setHashtags((prev) => prev.filter((t) => t !== tag))}
                  className="inline-flex items-center gap-1 rounded-md bg-[#F4EEFE] px-2 py-0.5 text-[11px] font-medium text-[#5B21B6] hover:bg-red-50 hover:text-red-700"
                >
                  <span>{tag}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live 9:16 Preview + Render + Download + Publish */}
        <div className="space-y-5 xl:col-span-5">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 space-y-4 xl:sticky xl:top-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#18122B]">
                Live 9:16 Preview
              </h3>
              <button
                type="button"
                onClick={() => setShowSafeZones((s) => !s)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  showSafeZones
                    ? 'border-[#6B1CD4] bg-[#F4EEFE] text-[#6B1CD4]'
                    : 'border-[#ECE8F6] bg-white text-[#645E78]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Safe Zones</span>
              </button>
            </div>

            {/* Vertical 9:16 Canvas */}
            <div className="mx-auto w-full max-w-[290px] overflow-hidden rounded-2xl border border-[#ECE8F6] bg-[#120A24] shadow-md aspect-[9/16]">
              <canvas
                ref={previewCanvasRef}
                data-testid="reel-preview-canvas"
                className="h-full w-full block object-contain"
              />
            </div>

            {/* Playback Controls */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewPlaying((p) => !p)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-3.5 text-xs font-semibold text-white hover:bg-[#5412AD]"
                >
                  {previewPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{previewPlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Restart preview"
                  onClick={() => {
                    setPreviewPlaying(false);
                    setPreviewTimeSec(0);
                  }}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECE8F6] bg-white text-[#463F59] hover:text-[#6B1CD4]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  aria-label="Timeline scrubber"
                  min={0}
                  max={durationSec}
                  step={0.05}
                  value={previewTimeSec}
                  onChange={(e) => {
                    setPreviewPlaying(false);
                    setPreviewTimeSec(Number(e.target.value));
                  }}
                  className="flex-1 accent-[#6B1CD4]"
                />
                <span className="w-12 text-right text-[11px] font-bold text-[#18122B] tabular-nums">
                  {previewTimeSec.toFixed(1)}s
                </span>
              </div>
              <p className="text-[11px] text-[#645E78] text-center">
                Est. MP4 size: ~{formatBytesCompact(estimatedBytes)} · {REEL_WIDTH}×{REEL_HEIGHT} · {REEL_FPS} FPS
              </p>
            </div>

            {/* Progress Bar while Rendering */}
            {rendering && renderProgress && (
              <div className="rounded-xl border border-[#D8CFF0] bg-[#F4EEFE] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#4C1D95]">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{renderProgress.percent}%</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => renderAbortRef.current?.abort()}
                    className="text-[11px] font-semibold text-red-700 hover:underline"
                  >
                    Cancel
                  </button>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-[#6B1CD4] transition-all"
                    style={{ width: `${renderProgress.percent}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#4C1D95]">{renderProgress.message}</p>
              </div>
            )}

            {/* Primary Actions */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                data-testid="reel-generate-btn"
                disabled={!selectedListing || rendering}
                onClick={() => void handleGenerateReel()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#6B1CD4] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#5412AD] disabled:opacity-60 sm:col-span-2"
              >
                {rendering ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                <span>{rendering ? 'Rendering Reel…' : 'Generate Reel (MP4)'}</span>
              </button>

              <button
                type="button"
                data-testid="reel-download-btn"
                disabled={!renderedVideo}
                onClick={() =>
                  renderedVideo && triggerBlobDownload(renderedVideo.blob, renderedVideo.filename)
                }
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs font-semibold text-[#18122B] hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download {renderedVideo ? renderedVideo.extension.toUpperCase() : 'MP4'}</span>
              </button>

              <button
                type="button"
                data-testid="reel-save-draft-btn"
                disabled={!selectedListing || savingDraft}
                onClick={() => void handleSaveDraft()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs font-semibold text-[#18122B] hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:opacity-50"
              >
                {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
                <span>Save Draft</span>
              </button>
            </div>

            {/* Rendered Video Player & Real Specs */}
            {renderedVideo && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                  <span>Exported {renderedVideo.extension.toUpperCase()} Ready</span>
                  <span className="tabular-nums">{formatBytesCompact(renderedVideo.sizeBytes)}</span>
                </div>
                <video
                  src={renderedVideo.objectUrl}
                  controls
                  playsInline
                  className="mx-auto max-h-60 rounded-lg bg-black"
                />
                <div className="grid grid-cols-2 gap-1 text-[11px] text-emerald-900">
                  <span>Video: {renderedVideo.videoCodec}</span>
                  <span>Audio: {renderedVideo.audioCodec}</span>
                  <span>
                    Render time: {(renderedVideo.renderTimeMs / 1000).toFixed(1)}s
                  </span>
                  <span>
                    {renderedVideo.width}×{renderedVideo.height} @ {renderedVideo.fps}fps
                  </span>
                </div>
              </div>
            )}

            {/* One-Click Direct R2 Upload & Meta Reels Publishing */}
            <div className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  {r2Status?.configured ? (
                    <UploadCloud className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div className="text-[11px] text-[#463F59] space-y-1">
                    <p className="font-bold text-[#18122B]">
                      {r2Status?.configured
                        ? `Direct Publish via Cloudflare R2 (${r2Status.publicHost || 'HTTPS'})`
                        : `Direct Publish to ${connection.accountHandle || '@with_brokers'}`}
                    </p>
                    {r2Status?.configured ? (
                      <p>
                        Videos upload directly from your browser to R2 (0 bytes through Vercel), publish via Meta Reels API, and become eligible for cleanup {r2Status.retentionHours}h after confirmed publication.
                      </p>
                    ) : (
                      <p>
                        {r2Loading
                          ? 'Checking Cloudflare R2 direct upload status…'
                          : 'Cloudflare R2 is not configured yet (requires a Cloudflare payment method even for the 10 GB/mo free tier). Download your MP4 above or expand Manual HTTPS URL below.'}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* R2 Usage Guardrails & Safe Cleanup */}
              {r2Status?.configured && (
                <div className="rounded-lg border border-[#ECE8F6] bg-white px-3 py-2 text-[11px] text-[#463F59] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tabular-nums">
                      Storage:{' '}
                      <strong>
                        {r2Status.currentStorageBytes !== null
                          ? formatBytesCompact(r2Status.currentStorageBytes)
                          : '—'}
                      </strong>{' '}
                      / {formatBytesCompact(r2Status.maxStorageBytes)} cap
                    </span>
                    <span className="tabular-nums">
                      Uploads: <strong>{r2Status.monthlyUploadCount}</strong> / {r2Status.maxMonthlyUploads}/mo
                    </span>
                  </div>
                  {r2Status.eligibleCleanupCount > 0 && (
                    <div className="flex items-center justify-between border-t border-[#ECE8F6] pt-1.5">
                      <span className="text-amber-800">
                        {r2Status.eligibleCleanupCount} expired temporary video(s) ready for cleanup
                      </span>
                      <button
                        type="button"
                        disabled={r2Cleaning}
                        onClick={() => void handleCleanupExpiredR2Videos()}
                        className="rounded-md border border-[#ECE8F6] bg-[#FAF9FE] px-2 py-0.5 text-[10px] font-bold text-[#6B1CD4] hover:bg-[#F4EEFE] disabled:opacity-50"
                      >
                        {r2Cleaning ? 'Cleaning…' : 'Clean Up Now'}
                      </button>
                    </div>
                  )}
                  {r2Status.usageBlocked && r2Status.usageBlockReason && (
                    <p className="text-red-700 font-semibold">{r2Status.usageBlockReason}</p>
                  )}
                </div>
              )}

              {/* Multi-stage Upload & Publish Progress Indicator */}
              {(rendering || publishing) && pipelineStage !== 'idle' && (
                <div className="rounded-lg border border-[#D8CFF0] bg-white p-2.5 space-y-2">
                  <div className="grid grid-cols-5 gap-1 text-[9px] font-bold uppercase text-center">
                    {(['rendering', 'uploading', 'verifying', 'processing', 'publishing'] as const).map(
                      (stage, idx) => {
                        const order = ['rendering', 'uploading', 'verifying', 'processing', 'publishing'];
                        const activeIdx = order.indexOf(pipelineStage);
                        const done = idx < activeIdx;
                        const active = idx === activeIdx;
                        return (
                          <span
                            key={stage}
                            className={`rounded px-1 py-0.5 ${
                              active
                                ? 'bg-[#6B1CD4] text-white'
                                : done
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-[#F4EEFE] text-[#857F98]'
                            }`}
                          >
                            {stage}
                          </span>
                        );
                      }
                    )}
                  </div>
                  {uploadProgressPct !== null && pipelineStage === 'uploading' && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F4EEFE]">
                      <div
                        className="h-full rounded-full bg-[#6B1CD4] transition-all"
                        style={{ width: `${uploadProgressPct}%` }}
                      />
                    </div>
                  )}
                  {publishStatusMsg && (
                    <p className="text-[11px] font-medium text-[#4C1D95]">{publishStatusMsg}</p>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-[11px] text-[#645E78] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDuplicateListing}
                  onChange={(e) => setAllowDuplicateListing(e.target.checked)}
                  className="accent-[#6B1CD4]"
                />
                <span>Allow publishing a second post for this listing</span>
              </label>

              {/* Primary One-Click Button when R2 is configured */}
              {r2Status?.configured && (
                <button
                  type="button"
                  data-testid="reel-auto-publish-btn"
                  disabled={
                    !connection.canPublishNow ||
                    r2Status.usageBlocked ||
                    publishing ||
                    rendering ||
                    !selectedListing
                  }
                  onClick={() => void handleOneClickUploadAndPublish()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6B1CD4] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#5412AD] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {publishing || rendering ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )}
                  <span>
                    {publishing || rendering
                      ? publishStatusMsg || 'Preparing Reel…'
                      : renderedVideo
                        ? 'Upload to R2 & Publish Reel'
                        : 'One-Click: Generate, Upload & Publish'}
                  </span>
                </button>
              )}

              {/* Preserved Manual HTTPS URL Fallback */}
              <div className="pt-1 border-t border-[#ECE8F6]">
                <button
                  type="button"
                  onClick={() => setShowManualUrlFallback((v) => !v)}
                  className="text-[11px] font-semibold text-[#6B1CD4] hover:underline"
                >
                  {showManualUrlFallback || !r2Status?.configured
                    ? 'Hide manual HTTPS MP4 URL fallback'
                    : 'Use manual public HTTPS MP4 URL instead'}
                </button>
                {(showManualUrlFallback || !r2Status?.configured) && (
                  <div className="mt-2 space-y-2">
                    <input
                      type="url"
                      aria-label="Public HTTPS MP4 video URL"
                      value={publicVideoUrl}
                      onChange={(e) => {
                        setPublicVideoUrl(e.target.value);
                        setR2ObjectKey(null);
                      }}
                      placeholder="https://your-public-host.example/property-reel.mp4"
                      className="h-9 w-full rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="reel-publish-btn"
                      disabled={!canPublishReelNow}
                      onClick={() => void handlePublishReel()}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#6B1CD4] bg-[#F4EEFE] px-4 text-xs font-bold text-[#6B1CD4] hover:bg-[#EAE0FD] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {publishing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {publishing
                          ? publishStatusMsg || 'Publishing Reel…'
                          : 'Publish Reel from HTTPS URL'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {noticeMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <p>{noticeMsg}</p>
                  {publishedResult?.permalink && (
                    <a
                      href={publishedResult.permalink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold underline"
                    >
                      <span>View Reel on Instagram</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

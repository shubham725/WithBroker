import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  GripVertical,
  Hash,
  Heart,
  Image as ImageIcon,
  Info,
  Instagram,
  Layers,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { WITHBROKER_LOGO_URL } from '../../data/properties';
import { auth } from '../../lib/firebase';
import type { CrmDeal, CrmLead } from '../../types/crm';
import type { AdminPropertyRecord } from '../../types/property';
import type { RoommateListingRecord } from '../../types/roommate';
import {
  DEFAULT_INSTAGRAM_CONNECTION,
  MAX_INSTAGRAM_CAPTION_LENGTH,
  MAX_INSTAGRAM_HASHTAGS,
  detectInstagramListingConflicts,
  filterSelectableListings,
  formatHashtagsBlock,
  generateInstagramCaption,
  generateInstagramHashtags,
  getEligibleInstagramListings,
  loadStoredInstagramPosts,
  parseHashtagInput,
  saveStoredInstagramPosts,
  summarizeInstagramPublishingHistory,
  validateInstagramPostAction,
  validateManualPublishPrerequisites,
  type InstagramConnectionState,
  type InstagramListingKind,
  type InstagramPostRecord,
  type InstagramPosterTheme,
  type InstagramSelectableListing,
} from '../../utils/instagramMarketing';
import {
  downloadPosterBlob,
  drawCarouselSlideToCanvas,
  drawInstagramPosterToCanvas,
  renderCarouselSlideJpeg,
  renderInstagramPosterJpeg,
} from '../../utils/instagramPosterCanvas';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_CAROUSEL_SLIDES,
  addPhotoSlideToCarousel,
  buildDefaultCarouselSlides,
  estimateCarouselStorageBytes,
  moveCarouselSlide,
  removeCarouselSlide,
  sanitizeCarouselConfig,
  setCarouselContactSlide,
  setCarouselCoverSlide,
  validateCarouselSlides,
  type CarouselConfig,
  type CarouselSlideItem,
  type InstagramPostType,
} from '../../utils/instagramCarousel';
import {
  DEFAULT_POSTER_FIELD_VISIBILITY,
  POSTER_BRAND_COLOR_PRESETS,
  POSTER_TEMPLATES,
  buildPosterSpec,
  buildShortPosterHeadline,
  getPosterTemplateById,
  resolveRestoredPosterDesign,
  type PosterDesignConfig,
  type PosterFieldVisibility,
  type PosterTemplateDefinition,
  type PosterTemplateId,
  type RentHighlightStyle,
} from '../../utils/instagramPosterSpec';
import { formatINR } from '../../utils/propertyLogic';
import { SafeImage } from '../SafeImage';
const CrmInstagramReelsStudio = React.lazy(() =>
  import('./CrmInstagramReelsStudio').then((m) => ({ default: m.CrmInstagramReelsStudio }))
);
const CrmInstagramCalendar = React.lazy(() =>
  import('./CrmInstagramCalendar').then((m) => ({ default: m.CrmInstagramCalendar }))
);
const CrmInstagramAnalytics = React.lazy(() =>
  import('./CrmInstagramAnalytics').then((m) => ({ default: m.CrmInstagramAnalytics }))
);

interface CrmInstagramMarketingProps {
  properties: AdminPropertyRecord[];
  roommates: RoommateListingRecord[];
  adminEmail: string;
  crmLeads?: CrmLead[];
  crmDeals?: CrmDeal[];
  onNotify?: (message: string) => void;
  getIdToken?: () => Promise<string | null>;
}

type QueueTab = 'published' | 'draft' | 'failed' | 'publishing' | 'scheduled';

const POSTER_FIELD_TOGGLES: Array<{ key: keyof PosterFieldVisibility; label: string }> = [
  { key: 'showDeposit', label: 'Deposit' },
  { key: 'showPropertyType', label: 'Type' },
  { key: 'showFurnishing', label: 'Furnishing' },
  { key: 'showLocation', label: 'Location' },
  { key: 'showListingId', label: 'Listing ID' },
  { key: 'showAvailability', label: 'Availability' },
  { key: 'showBrokerage', label: 'Brokerage' },
  { key: 'showContact', label: 'Contact #' },
];

const TemplateMiniPreview: React.FC<{ template: PosterTemplateDefinition }> = ({ template }) => {
  const [fromColor, toColor] = template.previewGradient;
  const isLight = template.id === 'minimal_clean_white';
  const isSplit = template.id === 'modern_real_estate';
  const isGold = template.id === 'luxury_black_gold';
  const isBold = template.id === 'bold_rent_highlight';
  const isRoommate = template.id === 'roommate_special';

  return (
    <div
      className="relative h-14 w-full overflow-hidden rounded-lg border border-black/10"
      style={{ background: `linear-gradient(135deg, ${fromColor}, ${toColor})` }}
      aria-hidden="true"
    >
      {isGold && (
        <div className="absolute inset-1 rounded-[4px] border border-[#D4AF37]/60" />
      )}
      {isRoommate && (
        <div className="absolute inset-y-0 left-0 w-1.5 bg-[#F0ABFC]/90" />
      )}
      {isSplit ? (
        <>
          <div className="h-[58%] w-full bg-slate-500/35" />
          <div className="mx-1.5 -mt-2 h-4 rounded bg-white shadow-2xs flex items-center px-1.5">
            <div className="h-1.5 w-8 rounded-full bg-[#1E293B]" />
          </div>
          <div className="mt-1 px-1.5 flex items-center justify-between">
            <div className="h-1 w-9 rounded-full bg-white/75" />
            <div className="h-1 w-4 rounded-full bg-sky-300" />
          </div>
        </>
      ) : isBold ? (
        <div className="absolute inset-0 flex flex-col justify-between p-1.5">
          <div className="flex justify-between items-center">
            <div className="h-2 w-6 rounded-sm bg-white/90" />
            <div className="h-1.5 w-4 rounded-sm bg-black/45" />
          </div>
          <div className="space-y-1">
            <div
              className="h-3 w-11 rounded-sm"
              style={{ backgroundColor: template.previewAccent }}
            />
            <div className="h-1.5 w-14 rounded-full bg-white/85" />
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col p-1.5 gap-1">
          <div
            className={`h-[56%] w-full rounded-[4px] ${
              isLight
                ? 'bg-slate-200 border border-slate-300/70'
                : isGold
                  ? 'bg-stone-700/60 border border-[#D4AF37]/40'
                  : 'bg-white/25'
            }`}
          />
          <div
            className={`flex-1 rounded-[4px] px-1.5 flex items-center justify-between ${
              isLight ? 'bg-white' : isGold ? 'bg-transparent' : 'bg-white/95'
            }`}
          >
            <div
              className={`h-1.5 w-8 rounded-full ${
                isGold ? 'bg-[#FAF6EE]/80' : 'bg-[#18122B]/80'
              }`}
            />
            <div
              className="h-2 w-5 rounded-[2px]"
              style={{ backgroundColor: template.previewAccent }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

function defaultScheduleInputValue(): string {
  const target = new Date(Date.now() + 24 * 60 * 60 * 1000);
  target.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(
    target.getHours()
  )}:${pad(target.getMinutes())}`;
}

function formatReadableDateTime(iso: string | null): string {
  if (!iso) return 'Not scheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CrmInstagramMarketing: React.FC<CrmInstagramMarketingProps> = ({
  properties,
  roommates,
  adminEmail,
  crmLeads,
  crmDeals,
  onNotify,
  getIdToken,
}) => {
  const [connection, setConnection] = useState<InstagramConnectionState>(DEFAULT_INSTAGRAM_CONNECTION);
  const [statusLoading, setStatusLoading] = useState(true);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [disconnectingOAuth, setDisconnectingOAuth] = useState(false);
  const [oauthBannerError, setOauthBannerError] = useState<string | null>(null);
  const [oauthBannerNotice, setOauthBannerNotice] = useState<string | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const oauthPopupRef = useRef<Window | null>(null);
  const oauthPollTimerRef = useRef<number | null>(null);

  const eligibleListings = useMemo(
    () => getEligibleInstagramListings(properties, roommates),
    [properties, roommates]
  );

  // Persistent publishing history from Neon PostgreSQL (zero fake published posts)
  const [posts, setPosts] = useState<InstagramPostRecord[]>(() => loadStoredInstagramPosts());
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyDbNotice, setHistoryDbNotice] = useState<string | null>(null);
  const [queueTab, setQueueTab] = useState<QueueTab>('draft');
  const [showIntegrationGuide, setShowIntegrationGuide] = useState(false);

  // Listing picker state
  const [listingKindFilter, setListingKindFilter] = useState<'all' | InstagramListingKind>('all');
  const [listingSearch, setListingSearch] = useState('');

  // Active post composer state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [selectedListingId, setSelectedListingId] = useState<string>('');
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [restoredPhotoUrl, setRestoredPhotoUrl] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<PosterTemplateId>('royal_purple');
  const [brandColor, setBrandColor] = useState<string>(POSTER_TEMPLATES[0].defaultAccentColor);
  const [rentHighlightStyle, setRentHighlightStyle] = useState<RentHighlightStyle>(
    POSTER_TEMPLATES[0].defaultRentStyle
  );
  const [fieldVisibility, setFieldVisibility] = useState<PosterFieldVisibility>(
    DEFAULT_POSTER_FIELD_VISIBILITY
  );
  const [posterAspect, setPosterAspect] = useState<'4:5' | '1:1'>('4:5');
  const [posterHeadline, setPosterHeadline] = useState<string>('');
  const [posterSubheadline, setPosterSubheadline] = useState<string>('');
  const [posterBadgeText, setPosterBadgeText] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagDraft, setHashtagDraft] = useState<string>('');
  const [scheduledFor, setScheduledFor] = useState<string>(() => defaultScheduleInputValue());
  const [allowDuplicateListing, setAllowDuplicateListing] = useState(false);

  // Publishing mode & Carousel Builder state
  const [postType, setPostType] = useState<InstagramPostType>('single');
  const [studioMode, setStudioMode] = useState<'single' | 'carousel' | 'reel' | 'calendar' | 'analytics'>('single');
  const [pendingReelDraft, setPendingReelDraft] = useState<InstagramPostRecord | null>(null);
  const [carouselSlides, setCarouselSlides] = useState<CarouselSlideItem[]>([]);
  const [includeContactSlide, setIncludeContactSlide] = useState<boolean>(true);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [draggedSlideIndex, setDraggedSlideIndex] = useState<number | null>(null);
  const [dragOverSlideIndex, setDragOverSlideIndex] = useState<number | null>(null);
  const [downloadingAllSlides, setDownloadingAllSlides] = useState<boolean>(false);
  const carouselTouchStartXRef = useRef<number | null>(null);

  const canvasPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const [previewRendering, setPreviewRendering] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [copiedPostText, setCopiedPostText] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishingPost, setPublishingPost] = useState(false);
  const [publishProgressStep, setPublishProgressStep] = useState<string | null>(null);
  const [lastPublishResult, setLastPublishResult] = useState<{
    mediaId: string;
    permalink: string | null;
    accountHandle: string | null;
  } | null>(null);

  const selectedTemplate = getPosterTemplateById(selectedTemplateId);
  // Keep legacy DB theme key synced cleanly alongside exact posterDesign JSONB
  const posterTheme: InstagramPosterTheme = selectedTemplate.dbTheme;

  const currentPosterDesign: PosterDesignConfig = useMemo(
    () => ({
      templateId: selectedTemplateId,
      brandColor,
      rentHighlightStyle,
      fieldVisibility: { ...fieldVisibility },
    }),
    [selectedTemplateId, brandColor, rentHighlightStyle, fieldVisibility]
  );

  const handleSelectTemplate = (templateId: PosterTemplateId) => {
    const template = getPosterTemplateById(templateId);
    setSelectedTemplateId(template.id);
    setBrandColor(template.defaultAccentColor);
    setRentHighlightStyle(template.defaultRentStyle);
  };

  const toggleFieldVisibility = (key: keyof PosterFieldVisibility) => {
    setFieldVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resolveAdminToken = async (): Promise<string | null> => {
    if (getIdToken) {
      return getIdToken();
    }
    return (await auth.currentUser?.getIdToken()) ?? null;
  };

  const fetchInstagramStatus = async (verifyLive = false) => {
    setStatusLoading(true);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setConnection((prev) => ({
          ...prev,
          statusLabel: 'Not configured',
          reason: 'Sign in as WithBroker Administrator to inspect Instagram Unified Login status.',
        }));
        return;
      }

      const resp = await fetch(`/api/instagram/status${verifyLive ? '?verify=true' : ''}`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await resp.json().catch(() => null)) as
        | (InstagramConnectionState & { error?: string })
        | null;

      if (!resp.ok || !json) {
        setOauthBannerError(json?.error || 'Unable to load Instagram connection status right now.');
        return;
      }

      setConnection(json);
      if (json.statusLabel === 'Revoked' || json.statusLabel === 'Expired' || json.statusLabel === 'Error') {
        setOauthBannerError(json.error || json.reason);
      } else if (verifyLive && json.connected) {
        setOauthBannerError(null);
        setOauthBannerNotice(`Verified live connection to ${json.accountHandle || 'Instagram'}.`);
      }
    } catch {
      setOauthBannerError('Network error while checking Instagram status.');
    } finally {
      setStatusLoading(false);
    }
  };

  const clearPopupWatcher = () => {
    if (oauthPollTimerRef.current !== null) {
      window.clearInterval(oauthPollTimerRef.current);
      oauthPollTimerRef.current = null;
    }
  };

  const fetchInstagramPosts = async () => {
    setHistoryLoading(true);
    try {
      const token = await resolveAdminToken();
      if (!token) return;
      const resp = await fetch('/api/instagram/posts', {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await resp.json().catch(() => null)) as
        | { ok?: boolean; posts?: InstagramPostRecord[]; code?: string; error?: string }
        | null;
      if (!resp.ok || !json?.ok || !Array.isArray(json.posts)) {
        if (json?.error) {
          setHistoryDbNotice(
            `Server publishing history unavailable (${json.error}). Showing local drafts only.`
          );
        }
        return;
      }
      setHistoryDbNotice(null);
      setPosts(json.posts);
    } catch {
      setHistoryDbNotice('Could not reach server publishing history. Showing local drafts only.');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    void fetchInstagramStatus(false);
    void fetchInstagramPosts();

    // Handle redirect fallback when popup opener is unavailable
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oauthResult = params.get('ig_oauth');
      if (oauthResult === 'success') {
        const user = params.get('ig_user');
        setOauthBannerNotice(
          user ? `Connected Instagram account @${user.replace(/^@/, '')}.` : 'Instagram account connected.'
        );
        setOauthBannerError(null);
      } else if (oauthResult === 'error') {
        setOauthBannerError(params.get('ig_message') || 'Instagram authorization could not be completed.');
      }
      if (oauthResult) {
        params.delete('ig_oauth');
        params.delete('ig_user');
        params.delete('ig_message');
        const cleanedSearch = params.toString();
        const nextUrl = `${window.location.pathname}${cleanedSearch ? `?${cleanedSearch}` : ''}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }

    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (oauthPopupRef.current && event.source !== oauthPopupRef.current) return;
      const data = event.data as
        | { type?: string; ok?: boolean; username?: string | null; error?: string | null }
        | undefined;
      if (!data || data.type !== 'WB_INSTAGRAM_OAUTH_RESULT') return;

      clearPopupWatcher();
      oauthPopupRef.current = null;
      setConnectingOAuth(false);

      if (data.ok) {
        setOauthBannerError(null);
        const msg = data.username
          ? `Connected @${data.username.replace(/^@/, '')} via Meta Unified Login.`
          : 'Instagram account connected via Meta Unified Login.';
        setOauthBannerNotice(msg);
        onNotify?.(msg);
      } else {
        setOauthBannerNotice(null);
        setOauthBannerError(data.error || 'Instagram authorization was cancelled or declined.');
      }
      void fetchInstagramStatus(false);
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => {
      window.removeEventListener('message', handleOAuthMessage);
      clearPopupWatcher();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectInstagram = async () => {
    setOauthBannerError(null);
    setOauthBannerNotice(null);

    const popup = window.open(
      'about:blank',
      'wb_meta_instagram_oauth',
      'width=620,height=740,scrollbars=yes,resizable=yes'
    );
    if (!popup) {
      setOauthBannerError('Popup blocked by browser. Please allow popups for this site and click Connect Instagram again.');
      return;
    }

    oauthPopupRef.current = popup;
    setConnectingOAuth(true);

    try {
      const token = await resolveAdminToken();
      if (!token) {
        popup.close();
        setConnectingOAuth(false);
        setOauthBannerError('Admin authentication expired. Please refresh and sign in again.');
        return;
      }

      const resp = await fetch('/api/instagram/connect', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        authorizeUrl?: string;
        error?: string;
      };

      if (!resp.ok || !json.authorizeUrl || !json.authorizeUrl.startsWith('https://www.facebook.com/')) {
        popup.close();
        oauthPopupRef.current = null;
        setConnectingOAuth(false);
        setOauthBannerError(json.error || 'Unable to start Meta Unified Login.');
        return;
      }

      popup.location.href = json.authorizeUrl;

      clearPopupWatcher();
      oauthPollTimerRef.current = window.setInterval(() => {
        if (!oauthPopupRef.current || oauthPopupRef.current.closed) {
          clearPopupWatcher();
          oauthPopupRef.current = null;
          setConnectingOAuth(false);
          void fetchInstagramStatus(false);
        }
      }, 500);
    } catch {
      popup.close();
      oauthPopupRef.current = null;
      setConnectingOAuth(false);
      setOauthBannerError('Network error while starting Meta Unified Login.');
    }
  };

  const handleDisconnectInstagram = async () => {
    setDisconnectingOAuth(true);
    setOauthBannerError(null);
    setOauthBannerNotice(null);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setOauthBannerError('Admin authentication expired. Please refresh and sign in again.');
        return;
      }
      const resp = await fetch('/api/instagram/disconnect', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: InstagramConnectionState;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.status) {
        setOauthBannerError(json.error || 'Failed to disconnect Instagram account.');
        return;
      }
      setConnection(json.status);
      const msg = 'Instagram account disconnected and server tokens removed.';
      setOauthBannerNotice(msg);
      onNotify?.(msg);
    } catch {
      setOauthBannerError('Network error while disconnecting Instagram account.');
    } finally {
      setDisconnectingOAuth(false);
    }
  };

  useEffect(() => {
    saveStoredInstagramPosts(posts);
  }, [posts]);

  const filteredListings = useMemo(
    () => filterSelectableListings(eligibleListings, listingKindFilter, listingSearch),
    [eligibleListings, listingKindFilter, listingSearch]
  );

  const selectedListing: InstagramSelectableListing | null = useMemo(() => {
    if (!selectedListingId) return null;
    return eligibleListings.find((item) => item.id === selectedListingId) || null;
  }, [eligibleListings, selectedListingId]);

  // Auto-select the first eligible listing on initial mount if none selected
  useEffect(() => {
    if (!selectedListingId && eligibleListings.length > 0 && !editingPostId) {
      applyListingToComposer(eligibleListings[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibleListings]);

  const applyListingToComposer = (listing: InstagramSelectableListing) => {
    setSelectedListingId(listing.id);
    setSelectedImageIndex(0);
    setRestoredPhotoUrl(null);
    setPosterHeadline(buildShortPosterHeadline(listing.title, listing.locality) || listing.title);
    setPosterSubheadline(
      [listing.propertyType, listing.locality, listing.furnishing].filter(Boolean).join(' · ')
    );
    setPosterBadgeText(listing.badgeText);
    if (listing.kind === 'roommate') {
      handleSelectTemplate('roommate_special');
    } else if (selectedTemplateId === 'roommate_special') {
      handleSelectTemplate('royal_purple');
    }
    setCaption(generateInstagramCaption(listing));
    setHashtags(generateInstagramHashtags(listing));
    setCarouselSlides(
      buildDefaultCarouselSlides(listing.images, { includeContactSlide: true })
    );
    setIncludeContactSlide(true);
    setActiveSlideIndex(0);
    setAllowDuplicateListing(false);
    setLastPublishResult(null);
    setFormError(null);
    setFormNotice(null);
  };

  const handleCreateNewPost = () => {
    setEditingPostId(null);
    setFormError(null);
    setFormNotice(null);
    setLastPublishResult(null);
    setAllowDuplicateListing(false);
    setScheduledFor(defaultScheduleInputValue());
    if (eligibleListings.length > 0) {
      applyListingToComposer(eligibleListings[0]);
    } else {
      setSelectedListingId('');
      setRestoredPhotoUrl(null);
      setPosterHeadline('');
      setPosterSubheadline('');
      setPosterBadgeText('');
      setCaption('');
      setHashtags([]);
      setCarouselSlides([]);
      setActiveSlideIndex(0);
    }
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAddHashtag = () => {
    if (!hashtagDraft.trim()) return;
    const next = parseHashtagInput(hashtagDraft, hashtags);
    setHashtags(next);
    setHashtagDraft('');
    setFormError(null);
  };

  const handleRemoveHashtag = (tagToRemove: string) => {
    setHashtags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const buildCurrentPosterSpec = (listing: InstagramSelectableListing) => {
    const activeImage =
      restoredPhotoUrl || listing.images[selectedImageIndex] || listing.images[0] || '';
    const shortTitle = buildShortPosterHeadline(listing.title, listing.locality) || listing.title;
    return buildPosterSpec(
      {
        id: listing.id,
        code: listing.code,
        title: listing.title,
        propertyType: listing.propertyType,
        locality: listing.locality,
        city: 'Pune',
        monthlyRent: listing.monthlyRent,
        deposit: listing.deposit ?? undefined,
        furnishing: listing.furnishing,
        availability: listing.availableFrom,
        brokerageLabel: listing.brokerageStatus,
        imageUrl: activeImage,
        category: listing.kind === 'roommate' ? 'room' : 'property',
      },
      {
        aspectRatio: posterAspect,
        templateId: selectedTemplateId,
        brandColor,
        rentHighlightStyle,
        fields: fieldVisibility,
        headline: posterHeadline.trim() || shortTitle,
        subheadline:
          posterSubheadline.trim() ||
          [listing.propertyType, listing.locality, listing.furnishing].filter(Boolean).join(' · '),
        badgeText: posterBadgeText.trim() || listing.badgeText,
        photoUrl: activeImage,
      }
    );
  };

  // Keep active slide index clamped safely whenever carousel slides change
  const clampedActiveSlideIndex =
    carouselSlides.length > 0
      ? Math.max(0, Math.min(activeSlideIndex, carouselSlides.length - 1))
      : 0;
  const activeCarouselSlide: CarouselSlideItem | null =
    carouselSlides[clampedActiveSlideIndex] || null;
  const hasCoverSlide = carouselSlides.some((s) => s.kind === 'cover');
  const carouselValidation = useMemo(
    () => validateCarouselSlides(carouselSlides),
    [carouselSlides]
  );
  const carouselStorageEst = useMemo(
    () => estimateCarouselStorageBytes(carouselSlides.length),
    [carouselSlides.length]
  );

  const handleSwitchPostType = (nextType: InstagramPostType) => {
    setStudioMode(nextType);
    setPostType(nextType);
    setFormError(null);
    if (nextType === 'carousel' && selectedListing && carouselSlides.length === 0) {
      setCarouselSlides(
        buildDefaultCarouselSlides(selectedListing.images, { includeContactSlide })
      );
      setActiveSlideIndex(0);
    }
  };

  const handleToggleCoverSlide = () => {
    const nextInclude = !hasCoverSlide;
    const res = setCarouselCoverSlide(carouselSlides, nextInclude);
    if (!res.changed && res.reason) {
      setFormError(res.reason);
      return;
    }
    setCarouselSlides(res.slides);
    setActiveSlideIndex(nextInclude ? 0 : 0);
    setFormError(null);
  };

  const handleToggleContactSlide = () => {
    const hasContact = carouselSlides.some((s) => s.kind === 'contact');
    const nextInclude = !hasContact;
    const res = setCarouselContactSlide(carouselSlides, nextInclude);
    if (!res.changed && res.reason) {
      setFormError(res.reason);
      return;
    }
    setCarouselSlides(res.slides);
    setIncludeContactSlide(nextInclude);
    if (nextInclude && res.slides.length > 0) {
      setActiveSlideIndex(res.slides.length - 1);
    } else if (activeSlideIndex >= res.slides.length) {
      setActiveSlideIndex(Math.max(0, res.slides.length - 1));
    }
    setFormError(null);
  };

  const handleMoveSlide = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= carouselSlides.length) return;
    setCarouselSlides((prev) => moveCarouselSlide(prev, fromIdx, toIdx));
    setActiveSlideIndex(toIdx);
    setFormError(null);
  };

  const handleRemoveSlide = (slideId: string, idx: number) => {
    const target = carouselSlides.find((s) => s.id === slideId);
    if (target?.kind === 'contact') {
      setIncludeContactSlide(false);
    }
    setCarouselSlides((prev) => removeCarouselSlide(prev, slideId));
    setActiveSlideIndex((prev) =>
      prev >= idx ? Math.max(0, prev - 1) : prev
    );
    setFormError(null);
  };

  const handleAddPhotoSlide = (photoUrl: string) => {
    const res = addPhotoSlideToCarousel(carouselSlides, photoUrl);
    if (!res.added) {
      setFormError(res.reason || 'Could not add photo slide.');
      return;
    }
    setCarouselSlides(res.slides);
    const addedIdx = res.slides.findIndex((s) => s.kind === 'photo' && s.photoUrl === photoUrl);
    if (addedIdx >= 0) setActiveSlideIndex(addedIdx);
    setFormError(null);
  };

  const handleDownloadPoster = async () => {
    if (!selectedListing) {
      setFormError('Select a property or roommate listing first to download a JPEG poster.');
      return;
    }
    setDownloadingPoster(true);
    setFormError(null);
    try {
      const token = await resolveAdminToken();
      const spec = buildCurrentPosterSpec(selectedListing);
      if (postType === 'carousel' && activeCarouselSlide) {
        const rendered = await renderCarouselSlideJpeg(
          activeCarouselSlide,
          clampedActiveSlideIndex,
          spec,
          { authToken: token }
        );
        downloadPosterBlob(rendered.blob, rendered.filename);
        URL.revokeObjectURL(rendered.objectUrl);
        const msg = `Downloaded slide ${clampedActiveSlideIndex + 1}/${carouselSlides.length} (${Math.round(
          rendered.sizeBytes / 1024
        )} KB JPEG).`;
        setFormNotice(msg);
        onNotify?.(msg);
      } else {
        const rendered = await renderInstagramPosterJpeg(spec, { authToken: token });
        downloadPosterBlob(rendered.blob, rendered.filename);
        URL.revokeObjectURL(rendered.objectUrl);
        const msg = `Downloaded ${rendered.width}×${rendered.height} JPEG poster (${Math.round(
          rendered.sizeBytes / 1024
        )} KB).`;
        setFormNotice(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not render JPEG poster in browser.'
      );
    } finally {
      setDownloadingPoster(false);
    }
  };

  const handleDownloadAllSlides = async () => {
    if (!selectedListing || carouselSlides.length === 0) return;
    setDownloadingAllSlides(true);
    setFormError(null);
    try {
      const token = await resolveAdminToken();
      const spec = buildCurrentPosterSpec(selectedListing);
      for (let i = 0; i < carouselSlides.length; i += 1) {
        const rendered = await renderCarouselSlideJpeg(carouselSlides[i], i, spec, {
          authToken: token,
        });
        downloadPosterBlob(rendered.blob, rendered.filename);
        URL.revokeObjectURL(rendered.objectUrl);
        if (i < carouselSlides.length - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 260));
        }
      }
      const msg = `Downloaded all ${carouselSlides.length} carousel slides as JPEG.`;
      setFormNotice(msg);
      onNotify?.(msg);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not download all carousel slides.'
      );
    } finally {
      setDownloadingAllSlides(false);
    }
  };

  const handleSaveDraft = async () => {
    const validation = validateInstagramPostAction({
      listing: selectedListing,
      caption,
      hashtags,
      instagramConnected: connection.connected,
      autoPublishingEnabled: false,
      action: 'draft',
    });

    if (!validation.ok || !selectedListing) {
      setFormError(validation.error || 'Unable to save draft.');
      setFormNotice(null);
      return;
    }

    setSavingDraft(true);
    setFormError(null);
    setFormNotice(null);

    const activeImage =
      restoredPhotoUrl || selectedListing.images[selectedImageIndex] || selectedListing.images[0] || '';
    const nowIso = new Date().toISOString();
    const activeCarouselConfig: CarouselConfig | null =
      postType === 'carousel'
        ? {
            slides: carouselSlides,
            includeContactSlide: carouselSlides.some((s) => s.kind === 'contact'),
            slideCount: carouselSlides.length,
          }
        : null;
    const draftPayload = {
      id: editingPostId || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      listingKind: selectedListing.kind,
      listingCode: selectedListing.code,
      listingTitle: selectedListing.title,
      propertyType: selectedListing.propertyType || '',
      locality: selectedListing.locality,
      monthlyRent: selectedListing.monthlyRent,
      deposit: selectedListing.deposit ?? null,
      imageUrl: activeImage,
      posterHeadline: posterHeadline.trim() || selectedListing.title,
      posterSubheadline:
        posterSubheadline.trim() || `${selectedListing.locality} · ${selectedListing.furnishing}`,
      posterBadgeText: posterBadgeText.trim() || selectedListing.badgeText,
      posterTheme,
      posterAspect,
      posterDesign: currentPosterDesign,
      postType,
      carouselConfig: activeCarouselConfig,
      caption: caption.trim(),
      hashtags,
    };

    try {
      const token = await resolveAdminToken();
      if (token) {
        const resp = await fetch('/api/instagram/posts', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(draftPayload),
        });
        const json = (await resp.json().catch(() => null)) as
          | { ok?: boolean; post?: InstagramPostRecord; error?: string }
          | null;

        if (resp.ok && json?.ok && json.post) {
          const savedPost = json.post;
          setPosts((prev) => {
            const exists = prev.some((p) => p.id === savedPost.id);
            return exists
              ? prev.map((p) => (p.id === savedPost.id ? savedPost : p))
              : [savedPost, ...prev];
          });
          setEditingPostId(savedPost.id);
          setQueueTab('draft');
          const msg = `Draft saved for ${selectedListing.code} in Neon PostgreSQL.`;
          setFormNotice(msg);
          onNotify?.(msg);
          return;
        }
        if (json?.error) {
          setFormNotice(null);
          setHistoryDbNotice(
            `Draft saved locally only (server returned: ${json.error}).`
          );
        }
      }
    } catch {
      setHistoryDbNotice('Draft saved locally only (could not reach server database).');
    } finally {
      setSavingDraft(false);
    }

    // Local fallback strictly for drafts when server DB migration is pending
    const fallbackDraft: InstagramPostRecord = {
      ...draftPayload,
      status: 'draft',
      scheduledFor: null,
      publishedAt: null,
      createdAt: posts.find((p) => p.id === editingPostId)?.createdAt || nowIso,
      updatedAt: nowIso,
      createdBy: adminEmail,
    };
    setPosts((prev) => {
      const exists = prev.some((p) => p.id === fallbackDraft.id);
      return exists
        ? prev.map((p) => (p.id === fallbackDraft.id ? fallbackDraft : p))
        : [fallbackDraft, ...prev];
    });
    setEditingPostId(fallbackDraft.id);
    setQueueTab('draft');
    const msg = `Draft saved locally for ${selectedListing.code}.`;
    setFormNotice(msg);
    onNotify?.(msg);
  };

  const handlePublishNow = async (overridePost?: InstagramPostRecord) => {
    const targetListing = overridePost
      ? eligibleListings.find(
          (l) => l.code === overridePost.listingCode && l.kind === overridePost.listingKind
        ) || selectedListing
      : selectedListing;

    const activeCaption = overridePost ? overridePost.caption : caption;
    const activeHashtags = overridePost ? overridePost.hashtags : hashtags;

    const prereq = validateManualPublishPrerequisites({
      connection,
      listing: targetListing,
      caption: activeCaption,
      hashtags: activeHashtags,
    });
    if (!prereq.ok || !targetListing) {
      setFormError(prereq.reason || 'Publishing prerequisites are not met.');
      return;
    }

    const overrideDesignState = overridePost ? resolveRestoredPosterDesign(overridePost) : null;
    const activeDesign: PosterDesignConfig = overrideDesignState
      ? {
          templateId: overrideDesignState.templateId,
          brandColor: overrideDesignState.brandColor,
          rentHighlightStyle: overrideDesignState.rentHighlightStyle,
          fieldVisibility: overrideDesignState.fieldVisibility,
        }
      : currentPosterDesign;

    const activeImage = overridePost
      ? overrideDesignState?.imageUrl || targetListing.images[0] || ''
      : restoredPhotoUrl || targetListing.images[selectedImageIndex] || targetListing.images[0] || '';
    const activeAspect = overrideDesignState?.aspectRatio || posterAspect;
    const activeThemeKey = overridePost
      ? getPosterTemplateById(activeDesign.templateId).dbTheme
      : posterTheme;
    const activeHeadline = overridePost?.posterHeadline || posterHeadline.trim() || targetListing.title;
    const activeSubheadline =
      overridePost?.posterSubheadline ||
      posterSubheadline.trim() ||
      `${targetListing.locality} · ${targetListing.furnishing}`;
    const activeBadge = overridePost?.posterBadgeText || posterBadgeText.trim() || targetListing.badgeText;

    const effectivePostType: InstagramPostType = overridePost
      ? overridePost.postType === 'carousel'
        ? 'carousel'
        : 'single'
      : postType;
    const effectiveSlides: CarouselSlideItem[] =
      effectivePostType === 'carousel'
        ? overridePost?.carouselConfig?.slides?.length
          ? overridePost.carouselConfig.slides
          : carouselSlides
        : [];

    if (effectivePostType === 'carousel') {
      const slideCheck = validateCarouselSlides(effectiveSlides);
      if (!slideCheck.ok) {
        setFormError(slideCheck.error || 'Add at least 2 valid slides to publish a carousel.');
        return;
      }
    }

    setPublishingPost(true);
    setFormError(null);
    setFormNotice(null);
    setLastPublishResult(null);

    const renderedObjectUrls: string[] = [];
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setFormError('Admin authentication expired. Please refresh and sign in again.');
        return;
      }

      const dimsLabel = activeAspect === '1:1' ? '1080×1080' : '1080×1350';
      const spec = buildPosterSpec(
        {
          id: targetListing.id,
          code: targetListing.code,
          title: targetListing.title,
          propertyType: targetListing.propertyType,
          locality: targetListing.locality,
          city: 'Pune',
          monthlyRent: targetListing.monthlyRent,
          deposit: targetListing.deposit ?? undefined,
          furnishing: targetListing.furnishing,
          availability: targetListing.availableFrom,
          brokerageLabel: targetListing.brokerageStatus,
          imageUrl: activeImage,
          category: targetListing.kind === 'roommate' ? 'room' : 'property',
        },
        {
          aspectRatio: activeAspect,
          templateId: activeDesign.templateId,
          brandColor: activeDesign.brandColor,
          rentHighlightStyle: activeDesign.rentHighlightStyle,
          fields: activeDesign.fieldVisibility,
          headline:
            activeHeadline ||
            buildShortPosterHeadline(targetListing.title, targetListing.locality) ||
            targetListing.title,
          subheadline: activeSubheadline,
          badgeText: activeBadge,
          photoUrl: activeImage,
        }
      );

      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `pub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

      let publishPayload: Record<string, unknown>;

      if (effectivePostType === 'carousel') {
        const posterIds: string[] = [];
        for (let i = 0; i < effectiveSlides.length; i += 1) {
          const slide = effectiveSlides[i];
          setPublishProgressStep(
            `Preparing slide ${i + 1}/${effectiveSlides.length} (${dimsLabel} JPEG)…`
          );
          const renderedSlide = await renderCarouselSlideJpeg(slide, i, spec, {
            authToken: token,
          });
          renderedObjectUrls.push(renderedSlide.objectUrl);

          setPublishProgressStep(
            `Uploading slide ${i + 1}/${effectiveSlides.length} to withbrokers.in…`
          );
          const uploadResp = await fetch('/api/instagram/poster', {
            method: 'POST',
            credentials: 'include',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              imageBase64: renderedSlide.base64,
              listingCode: targetListing.code,
            }),
          });
          const uploadJson = (await uploadResp.json().catch(() => null)) as
            | { ok?: boolean; posterId?: string; error?: string }
            | null;
          if (!uploadResp.ok || !uploadJson?.ok || !uploadJson.posterId) {
            throw new Error(
              uploadJson?.error || `Failed to upload carousel slide ${i + 1}.`
            );
          }
          posterIds.push(uploadJson.posterId);
        }

        setPublishProgressStep(
          `Publishing ${effectiveSlides.length}-slide carousel to ${
            connection.accountHandle || 'Instagram'
          } via Meta API…`
        );

        publishPayload = {
          postType: 'carousel',
          postId: overridePost?.id || editingPostId || undefined,
          idempotencyKey,
          listingKind: targetListing.kind,
          listingCode: targetListing.code,
          listingTitle: targetListing.title,
          propertyType: targetListing.propertyType || '',
          locality: targetListing.locality,
          monthlyRent: targetListing.monthlyRent,
          deposit: targetListing.deposit ?? null,
          posterIds,
          carouselConfig: {
            slides: effectiveSlides,
            includeContactSlide: effectiveSlides.some((s) => s.kind === 'contact'),
            slideCount: effectiveSlides.length,
          },
          posterTheme: activeThemeKey,
          posterAspect: activeAspect,
          posterDesign: activeDesign,
          posterHeadline: activeHeadline,
          posterSubheadline: activeSubheadline,
          posterBadgeText: activeBadge,
          imageUrl: activeImage,
          caption: activeCaption.trim(),
          hashtags: activeHashtags,
          expectedAccountHandle: connection.accountHandle || undefined,
          allowDuplicateListing: overridePost ? true : allowDuplicateListing,
        };
      } else {
        // Existing Single Image Post flow (preserved 100%)
        setPublishProgressStep(`Rendering ${dimsLabel} JPEG poster…`);
        const rendered = await renderInstagramPosterJpeg(spec, { authToken: token });
        renderedObjectUrls.push(rendered.objectUrl);

        setPublishProgressStep('Uploading public HTTPS poster to withbrokers.in…');
        const uploadResp = await fetch('/api/instagram/poster', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            imageBase64: rendered.base64,
            listingCode: targetListing.code,
          }),
        });
        const uploadJson = (await uploadResp.json().catch(() => null)) as
          | { ok?: boolean; posterId?: string; posterUrl?: string; error?: string }
          | null;

        if (!uploadResp.ok || !uploadJson?.ok || !uploadJson.posterId) {
          throw new Error(uploadJson?.error || 'Failed to upload JPEG poster to server.');
        }

        setPublishProgressStep(
          `Publishing organically to ${connection.accountHandle || 'Instagram'} via Meta API…`
        );

        publishPayload = {
          postType: 'single',
          postId: overridePost?.id || editingPostId || undefined,
          idempotencyKey,
          listingKind: targetListing.kind,
          listingCode: targetListing.code,
          listingTitle: targetListing.title,
          propertyType: targetListing.propertyType || '',
          locality: targetListing.locality,
          monthlyRent: targetListing.monthlyRent,
          deposit: targetListing.deposit ?? null,
          posterId: uploadJson.posterId,
          posterTheme: activeThemeKey,
          posterAspect: activeAspect,
          posterDesign: activeDesign,
          posterHeadline: activeHeadline,
          posterSubheadline: activeSubheadline,
          posterBadgeText: activeBadge,
          imageUrl: activeImage,
          caption: activeCaption.trim(),
          hashtags: activeHashtags,
          expectedAccountHandle: connection.accountHandle || undefined,
          allowDuplicateListing: overridePost ? true : allowDuplicateListing,
        };
      }

      const publishResp = await fetch('/api/instagram/publish', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(publishPayload),
      });

      const publishJson = (await publishResp.json().catch(() => null)) as
        | {
            ok?: boolean;
            post?: InstagramPostRecord;
            mediaId?: string;
            permalink?: string | null;
            error?: string;
            retrySafe?: boolean;
          }
        | null;

      void fetchInstagramPosts();

      if (!publishResp.ok || !publishJson?.ok || !publishJson.mediaId) {
        const prefix =
          publishJson?.retrySafe === false
            ? 'Do NOT blindly retry — check your Instagram profile first. '
            : '';
        setFormError(`${prefix}${publishJson?.error || 'Instagram publishing failed.'}`);
        setQueueTab('failed');
        return;
      }

      setEditingPostId(null);
      setAllowDuplicateListing(false);
      setQueueTab('published');
      setLastPublishResult({
        mediaId: publishJson.mediaId,
        permalink: publishJson.permalink ?? null,
        accountHandle: connection.accountHandle,
      });
      const kindLabel =
        effectivePostType === 'carousel'
          ? `${effectiveSlides.length}-slide carousel for ${targetListing.code}`
          : targetListing.code;
      const successMsg = `Published ${kindLabel} organically to ${
        connection.accountHandle || 'Instagram'
      } (Media ID: ${publishJson.mediaId}).`;
      setFormNotice(successMsg);
      onNotify?.(successMsg);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unexpected error while publishing to Instagram.'
      );
      void fetchInstagramPosts();
    } finally {
      for (const objUrl of renderedObjectUrls) {
        URL.revokeObjectURL(objUrl);
      }
      setPublishProgressStep(null);
      setPublishingPost(false);
    }
  };

  const handleLoadPostIntoComposer = (post: InstagramPostRecord) => {
    if (post.postType === 'reel') {
      setPendingReelDraft(post);
      setStudioMode('reel');
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const restored = resolveRestoredPosterDesign(post);
    const restoredType: InstagramPostType = post.postType === 'carousel' ? 'carousel' : 'single';
    setEditingPostId(post.id);
    setStudioMode(restoredType);
    setPostType(restoredType);

    const matching = eligibleListings.find(
      (item) => item.code === post.listingCode && item.kind === post.listingKind
    );
    if (matching) {
      setSelectedListingId(matching.id);
      const imgIdx = restored.imageUrl
        ? matching.images.findIndex((u) => u === restored.imageUrl)
        : -1;
      if (imgIdx >= 0) {
        setSelectedImageIndex(imgIdx);
        setRestoredPhotoUrl(null);
      } else {
        setSelectedImageIndex(0);
        setRestoredPhotoUrl(restored.imageUrl || null);
      }
    } else {
      setRestoredPhotoUrl(restored.imageUrl || null);
    }

    if (restoredType === 'carousel') {
      const sanitizedCarousel = sanitizeCarouselConfig(post.carouselConfig);
      if (sanitizedCarousel && sanitizedCarousel.slides.length > 0) {
        setCarouselSlides(sanitizedCarousel.slides);
        setIncludeContactSlide(sanitizedCarousel.includeContactSlide);
      } else if (matching) {
        setCarouselSlides(
          buildDefaultCarouselSlides(matching.images, { includeContactSlide: true })
        );
        setIncludeContactSlide(true);
      }
      setActiveSlideIndex(0);
    }

    // Restore exact design fields directly without resetting brandColor or rentHighlightStyle
    setSelectedTemplateId(restored.templateId);
    setBrandColor(restored.brandColor);
    setRentHighlightStyle(restored.rentHighlightStyle);
    setFieldVisibility({ ...restored.fieldVisibility });
    setPosterAspect(restored.aspectRatio);
    setPosterHeadline(restored.posterHeadline);
    setPosterSubheadline(restored.posterSubheadline);
    setPosterBadgeText(restored.posterBadgeText);
    setCaption(post.caption);
    setHashtags(post.hashtags);
    setAllowDuplicateListing(false);
    setFormError(null);
    const restoredTemplate = getPosterTemplateById(restored.templateId);
    setFormNotice(
      `Loaded ${post.listingCode} ${restoredType === 'carousel' ? 'carousel ' : ''}draft (${
        restoredTemplate.name
      }, ${restored.aspectRatio})${
        restored.usedLegacyFallback ? ' using legacy theme defaults.' : ' with exact saved design.'
      }`
    );
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleMoveToDraft = async (postId: string) => {
    const target = posts.find((p) => p.id === postId);
    if (!target || target.status === 'published' || target.status === 'publishing') return;
    try {
      const token = await resolveAdminToken();
      if (token) {
        const resp = await fetch('/api/instagram/posts', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...target, status: 'draft' }),
        });
        if (resp.ok) {
          void fetchInstagramPosts();
          setQueueTab('draft');
          onNotify?.('Post moved back to Drafts.');
          return;
        }
      }
    } catch {
      // Fall through to local update for offline legacy drafts
    }
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, status: 'draft', scheduledFor: null, updatedAt: new Date().toISOString() }
          : p
      )
    );
    setQueueTab('draft');
    onNotify?.('Post moved back to Drafts.');
  };

  const handleDeletePost = async (postId: string) => {
    const target = posts.find((p) => p.id === postId);
    if (target && (target.status === 'published' || target.status === 'publishing')) {
      setFormError('Published or in-progress posts are preserved in history and cannot be deleted.');
      return;
    }
    try {
      const token = await resolveAdminToken();
      if (token) {
        const resp = await fetch(`/api/instagram/posts?id=${encodeURIComponent(postId)}`, {
          method: 'DELETE',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.status === 409) {
          const json = (await resp.json().catch(() => null)) as { error?: string } | null;
          setFormError(json?.error || 'This post cannot be deleted.');
          return;
        }
      }
    } catch {
      // Ignore network failure for local-only drafts
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    if (editingPostId === postId) {
      setEditingPostId(null);
    }
    onNotify?.('Instagram post removed.');
  };

  const handleCopyFullPost = async () => {
    const tagBlock = formatHashtagsBlock(hashtags);
    const fullText = [caption.trim(), tagBlock].filter(Boolean).join('\n\n');
    if (!fullText) return;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedPostText(true);
      setTimeout(() => setCopiedPostText(false), 2000);
    } catch {
      setFormError('Clipboard access is unavailable in this browser context.');
    }
  };

  const queueCounts = useMemo(() => summarizeInstagramPublishingHistory(posts), [posts]);

  const publishedMatchForSelected = useMemo(() => {
    if (!selectedListing) return null;
    return (
      posts.find(
        (p) =>
          p.status === 'published' &&
          p.listingCode === selectedListing.code &&
          p.listingKind === selectedListing.kind
      ) || null
    );
  }, [posts, selectedListing]);

  const publishPrereq = useMemo(
    () =>
      validateManualPublishPrerequisites({
        connection,
        listing: selectedListing,
        caption,
        hashtags,
      }),
    [connection, selectedListing, caption, hashtags]
  );

  const canClickPublishNow =
    !publishingPost &&
    publishPrereq.ok &&
    (postType !== 'carousel' || carouselValidation.ok) &&
    (!publishedMatchForSelected || allowDuplicateListing);

  const queueItems = useMemo(() => {
    return posts
      .filter((p) => p.status === queueTab)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [posts, queueTab]);

  const listingConflicts = useMemo(
    () => detectInstagramListingConflicts(selectedListing, caption),
    [selectedListing, caption]
  );

  const currentPosterSpec = useMemo(() => {
    if (!selectedListing) return null;
    const activeImage =
      restoredPhotoUrl || selectedListing.images[selectedImageIndex] || selectedListing.images[0] || '';
    const shortTitle =
      buildShortPosterHeadline(selectedListing.title, selectedListing.locality) ||
      selectedListing.title;
    return buildPosterSpec(
      {
        id: selectedListing.id,
        code: selectedListing.code,
        title: selectedListing.title,
        propertyType: selectedListing.propertyType,
        locality: selectedListing.locality,
        city: 'Pune',
        monthlyRent: selectedListing.monthlyRent,
        deposit: selectedListing.deposit ?? undefined,
        furnishing: selectedListing.furnishing,
        availability: selectedListing.availableFrom,
        brokerageLabel: selectedListing.brokerageStatus,
        imageUrl: activeImage,
        category: selectedListing.kind === 'roommate' ? 'room' : 'property',
      },
      {
        aspectRatio: posterAspect,
        templateId: selectedTemplateId,
        brandColor,
        rentHighlightStyle,
        fields: fieldVisibility,
        headline: posterHeadline.trim() || shortTitle,
        subheadline:
          posterSubheadline.trim() ||
          [selectedListing.propertyType, selectedListing.locality, selectedListing.furnishing]
            .filter(Boolean)
            .join(' · '),
        badgeText: posterBadgeText.trim() || selectedListing.badgeText,
        photoUrl: activeImage,
      }
    );
  }, [
    selectedListing,
    selectedImageIndex,
    restoredPhotoUrl,
    posterAspect,
    selectedTemplateId,
    brandColor,
    rentHighlightStyle,
    fieldVisibility,
    posterHeadline,
    posterSubheadline,
    posterBadgeText,
  ]);

  // Live pixel-for-pixel Canvas preview (exact parity with Download JPEG & Publish Now)
  useEffect(() => {
    const canvas = canvasPreviewRef.current;
    if (!canvas || !currentPosterSpec) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPreviewRendering(true);
      setPreviewError(null);
      void (async () => {
        try {
          const token = await resolveAdminToken();
          if (cancelled) return;
          if (postType === 'carousel' && activeCarouselSlide) {
            await drawCarouselSlideToCanvas(canvas, activeCarouselSlide, currentPosterSpec, {
              authToken: token,
            });
          } else {
            await drawInstagramPosterToCanvas(canvas, currentPosterSpec, { authToken: token });
          }
        } catch (err) {
          if (!cancelled) {
            setPreviewError(
              err instanceof Error ? err.message : 'Could not render poster preview.'
            );
          }
        } finally {
          if (!cancelled) {
            setPreviewRendering(false);
          }
        }
      })();
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPosterSpec, postType, activeCarouselSlide]);

  const propertyCount = eligibleListings.filter((l) => l.kind === 'property').length;
  const roommateCount = eligibleListings.filter((l) => l.kind === 'roommate').length;

  return (
    <div className="space-y-6" data-testid="instagram-marketing-dashboard">
      {/* 1. Header & Instagram Connection Status */}
      <section className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3.5 min-w-0">
            {connection.connected && connection.profilePictureUrl ? (
              <img
                src={connection.profilePictureUrl}
                alt={connection.accountHandle || 'Instagram account'}
                className="h-11 w-11 shrink-0 rounded-xl border border-[#ECE8F6] object-cover"
              />
            ) : (
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4EEFE] text-[#6B1CD4]">
                <Instagram className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-[#18122B]">
                  Instagram Marketing
                </h2>
                <span
                  data-testid="instagram-connection-status"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${
                    connection.connected
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : connection.statusLabel === 'Revoked' ||
                          connection.statusLabel === 'Expired' ||
                          connection.statusLabel === 'Error'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {statusLoading ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  ) : connection.connected ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    Account: {connection.statusLabel}
                    {connection.connected && connection.accountHandle
                      ? ` (${connection.accountHandle})`
                      : ''}
                  </span>
                </span>
              </div>
              <p className="mt-1 text-xs text-[#645E78] sm:text-sm">
                {connection.reason}
              </p>

              {/* Connected Real Instagram Profile Metadata */}
              {connection.connected && connection.accountHandle && (
                <div
                  data-testid="instagram-connected-account-meta"
                  className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#463F59]"
                >
                  <span className="font-semibold text-[#18122B]">
                    {connection.accountHandle}
                    {connection.accountName ? ` · ${connection.accountName}` : ''}
                  </span>
                  {connection.instagramAccountId && (
                    <span className="text-[#645E78] tabular-nums">
                      IG ID: {connection.instagramAccountId}
                    </span>
                  )}
                  {typeof connection.followersCount === 'number' && (
                    <span className="text-[#645E78] tabular-nums">
                      {connection.followersCount.toLocaleString('en-IN')} followers
                    </span>
                  )}
                  {typeof connection.mediaCount === 'number' && (
                    <span className="text-[#645E78] tabular-nums">
                      {connection.mediaCount.toLocaleString('en-IN')} posts
                    </span>
                  )}
                  {connection.facebookPageName && (
                    <span className="text-[#645E78]">
                      Page: {connection.facebookPageName}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void fetchInstagramStatus(true)}
              disabled={statusLoading}
              title="Verify Instagram connection with Meta Graph API"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs font-semibold text-[#18122B] transition-colors hover:border-[#7C3AED]/40 hover:text-[#6B1CD4] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${statusLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setShowIntegrationGuide((v) => !v)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3.5 text-xs font-semibold text-[#18122B] transition-colors hover:border-[#7C3AED]/40 hover:text-[#6B1CD4] whitespace-nowrap shrink-0"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showIntegrationGuide ? 'Hide OAuth Config' : 'Connection Details'}</span>
            </button>

            {connection.connected ? (
              <button
                type="button"
                data-testid="instagram-disconnect-btn"
                onClick={() => void handleDisconnectInstagram()}
                disabled={disconnectingOAuth}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {disconnectingOAuth ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Disconnect Instagram</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="instagram-connect-btn"
                onClick={() => void handleConnectInstagram()}
                disabled={connectingOAuth || !connection.oauthConfigured}
                title={
                  connection.oauthConfigured
                    ? 'Connect Instagram Business Account using Meta Unified Login'
                    : connection.storageMode === 'unconfigured'
                      ? 'Configure persistent server storage (Firebase Admin or PostgreSQL) first'
                      : 'Configure server Meta OAuth environment variables first'
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4] bg-[#F4EEFE] px-3.5 text-xs font-semibold text-[#6B1CD4] transition-colors hover:bg-[#EAE0FD] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {connectingOAuth ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {connectingOAuth
                    ? 'Waiting for Meta Login...'
                    : connection.statusLabel === 'Revoked' ||
                        connection.statusLabel === 'Expired' ||
                        connection.statusLabel === 'Error'
                      ? 'Reconnect Instagram'
                      : 'Connect Instagram'}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="instagram-create-post-btn"
              onClick={handleCreateNewPost}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#5412AD] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Post</span>
            </button>
          </div>
        </div>

        {/* OAuth Feedback Banners */}
        {oauthBannerError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{oauthBannerError}</span>
          </div>
        )}

        {oauthBannerNotice && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{oauthBannerNotice}</span>
          </div>
        )}

        {/* Organic Publishing Permission & Reachability Status */}
        {!statusLoading && connection.connected && (
          <div
            data-testid="instagram-publish-permission-banner"
            className={`mt-4 rounded-xl border px-3.5 py-3 text-xs ${
              connection.publishPermissionGranted
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-2 min-w-0">
                {connection.publishPermissionGranted ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                )}
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold">
                    {connection.publishPermissionGranted
                      ? `Organic Publishing Permission Active (${connection.publishPermissionName})`
                      : 'Publishing Permission Missing (instagram_content_publish)'}
                  </p>
                  {connection.publishPermissionGranted ? (
                    <p className="text-[11px] opacity-90">
                      Connected account {connection.accountHandle} can publish organic feed posts manually. App Review is not required for your own account while using Standard Access in Meta App Admin role.
                    </p>
                  ) : (
                    <p className="text-[11px] opacity-95">
                      Add <span className="font-semibold">instagram_content_publish</span> inside Meta Developer Dashboard → Facebook Login for Business → Configurations → Edit <span className="tabular-nums font-semibold">851853104689809</span> (do NOT add ads permissions), save, and click <span className="font-semibold">Reconnect Instagram</span>. App Review is not required to publish to your own account in Admin/Developer role.
                    </p>
                  )}
                  {!connection.publicMediaReachable && (
                    <p className="text-[11px] font-medium text-amber-800 pt-0.5">
                      Preview note: Public HTTPS poster URL ({connection.publicMediaOrigin}) is not reachable from localhost. You can preview, download JPEG posters, and save drafts here; publish from https://www.withbrokers.in or set INSTAGRAM_PUBLIC_MEDIA_ORIGIN.
                    </p>
                  )}
                </div>
              </div>

              {!connection.publishPermissionGranted && (
                <button
                  type="button"
                  data-testid="instagram-reconnect-btn"
                  onClick={() => void handleConnectInstagram()}
                  disabled={connectingOAuth || !connection.oauthConfigured}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{connectingOAuth ? 'Waiting for Meta...' : 'Reconnect Instagram'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {showIntegrationGuide && (
          <div className="mt-4 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-4 text-xs text-[#463F59] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-semibold text-[#18122B]">
                <ShieldCheck className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                <span>Meta Unified Login Configuration</span>
              </p>
              <span
                className={`text-[11px] font-medium ${
                  connection.storageMode === 'unconfigured'
                    ? 'text-red-700'
                    : !connection.persistentStorageConfigured
                      ? 'text-amber-700'
                      : 'text-[#645E78]'
                }`}
              >
                Token Storage:{' '}
                {connection.storageMode === 'unconfigured'
                  ? 'Not configured (persistent DB required)'
                  : connection.storageMode === 'memory'
                    ? 'Preview in-memory only (AES-256-GCM)'
                    : `${connection.storageMode || 'server'} (AES-256-GCM encrypted)`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-[#645E78]">
              <div>
                <span className="font-semibold text-[#18122B]">Meta App ID:</span>{' '}
                <span className="tabular-nums">{connection.appId || '1501420784857085'}</span>
              </div>
              <div>
                <span className="font-semibold text-[#18122B]">Unified Config ID:</span>{' '}
                <span className="tabular-nums">{connection.configId || '851853104689809'}</span>
              </div>
              <div>
                <span className="font-semibold text-[#18122B]">App Secret &amp; Encryption:</span>{' '}
                <span>
                  {connection.hasAppSecret && connection.hasEncryptionKey
                    ? 'Configured on server'
                    : 'Missing server secret env'}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-[#645E78] break-all">
              <span className="font-semibold text-[#18122B]">OAuth Callback URL:</span>{' '}
              {connection.redirectUri || 'https://www.withbrokers.in/api/instagram/callback'}
            </p>

            {typeof window !== 'undefined' &&
              connection.redirectUri &&
              !connection.redirectUri.startsWith(window.location.origin) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  The active OAuth Callback URL ({connection.redirectUri}) points to a different origin than this preview ({window.location.origin}). For preview testing, register {window.location.origin}/api/instagram/callback in Meta Login Valid OAuth Redirect URIs or set META_INSTAGRAM_REDIRECT_URI per environment.
                </p>
              )}

            {connection.grantedPermissions && connection.grantedPermissions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-[#18122B]">Granted Permissions:</span>
                {connection.grantedPermissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            )}

            {connection.declinedPermissions && connection.declinedPermissions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#18122B]">Declined Permissions:</span>
                {connection.declinedPermissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Real Summary Metrics (Zero Fake Numbers) */}
      <section aria-label="Instagram marketing summary">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Connection Status</p>
            <p className="mt-1.5 font-display text-lg font-bold text-[#18122B]">
              {connection.statusLabel}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[#645E78]">
              {connection.connected && connection.accountHandle
                ? connection.accountHandle
                : 'Account not linked'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Published Posts</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {queueCounts.published}
            </p>
            <p className="mt-0.5 text-[11px] text-[#645E78]">
              {connection.canPublishNow ? 'Ready for organic publish' : 'Manual publish gated'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Draft Posts</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#6B1CD4] tabular-nums">
              {queueCounts.drafts}
            </p>
            <p className="mt-0.5 text-[11px] text-[#645E78]">Saved in studio</p>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Failed / In Progress</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {queueCounts.failed}
              {queueCounts.publishing > 0 ? (
                <span className="ml-1.5 text-sm font-semibold text-[#6B1CD4]">
                  (+{queueCounts.publishing} live)
                </span>
              ) : null}
            </p>
            <p className="mt-0.5 text-[11px] text-[#645E78] tabular-nums">
              {eligibleListings.length} eligible listings
            </p>
          </div>
        </div>
      </section>

      {/* 3. Post Studio: Mode Toggle + Listing Selection + Caption/Hashtag Editor + Poster Preview */}
      <section
        ref={composerRef}
        aria-label="Instagram Post Studio"
        className="space-y-4"
      >
        {/* Publishing Mode Selector */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#ECE8F6] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div
            role="tablist"
            aria-label="Instagram publishing mode"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#F4EEFE] p-1 self-start"
          >
            <button
              type="button"
              role="tab"
              data-testid="ig-mode-single"
              aria-selected={studioMode === 'single'}
              onClick={() => handleSwitchPostType('single')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'single'
                  ? 'bg-white text-[#6B1CD4] shadow-2xs'
                  : 'text-[#645E78] hover:text-[#18122B]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Single Image Post</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="ig-mode-carousel"
              aria-selected={studioMode === 'carousel'}
              onClick={() => handleSwitchPostType('carousel')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'carousel'
                  ? 'bg-white text-[#6B1CD4] shadow-2xs'
                  : 'text-[#645E78] hover:text-[#18122B]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Carousel Post</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="ig-mode-reel"
              aria-selected={studioMode === 'reel'}
              onClick={() => {
                setStudioMode('reel');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'reel'
                  ? 'bg-white text-[#6B1CD4] shadow-2xs'
                  : 'text-[#645E78] hover:text-[#18122B]'
              }`}
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reels</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="ig-mode-calendar"
              aria-selected={studioMode === 'calendar'}
              onClick={() => {
                setStudioMode('calendar');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'calendar'
                  ? 'bg-white text-[#6B1CD4] shadow-2xs'
                  : 'text-[#645E78] hover:text-[#18122B]'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="ig-mode-analytics"
              aria-selected={studioMode === 'analytics'}
              onClick={() => {
                setStudioMode('analytics');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                studioMode === 'analytics'
                  ? 'bg-white text-[#6B1CD4] shadow-2xs'
                  : 'text-[#645E78] hover:text-[#18122B]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analytics</span>
            </button>
          </div>
          <p className="text-[11px] text-[#645E78]">
            {studioMode === 'analytics'
              ? 'Real Meta Graph API v22.0 insights, campaign UTM builder & deduplicated CRM lead funnel'
              : studioMode === 'calendar'
                ? 'Content calendar (IST), scheduler health dashboard & weekly draft plans · Live automation off by default'
                : studioMode === 'reel'
                  ? 'Automatic vertical 9:16 property Reel (1080×1920, 30 FPS, MP4) · Free local rendering'
                  : studioMode === 'carousel'
                    ? `Multi-photo organic carousel (${MIN_CAROUSEL_SLIDES}–${MAX_CAROUSEL_SLIDES} slides) · Original property photos, no AI edits`
                    : 'Single organic feed poster (1080×1350 or 1080×1080 JPEG)'}
          </p>
        </div>

        {studioMode === 'analytics' ? (
          <React.Suspense
            fallback={
              <div className="flex items-center justify-center rounded-2xl border border-[#ECE8F6] bg-white p-10 text-sm text-[#645E78]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#6D28D9]" />
                Loading Analytics dashboard…
              </div>
            }
          >
            <CrmInstagramAnalytics
              resolveAdminToken={resolveAdminToken}
              eligibleListings={eligibleListings}
              crmLeads={crmLeads}
              crmDeals={crmDeals}
              onNotify={onNotify}
            />
          </React.Suspense>
        ) : studioMode === 'calendar' ? (
          <React.Suspense
            fallback={
              <div className="flex items-center justify-center rounded-2xl border border-[#ECE8F6] bg-white p-10 text-sm text-[#645E78]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#6D28D9]" />
                Loading Content Calendar…
              </div>
            }
          >
            <CrmInstagramCalendar
              posts={posts}
              eligibleListings={eligibleListings}
              resolveAdminToken={resolveAdminToken}
              onPostsChanged={() => void fetchInstagramPosts()}
              onEditPost={(post) => {
                handleLoadPostIntoComposer(post);
              }}
              onCreateDraftFromPlan={(suggestion) => {
                const found = eligibleListings.find(
                  (l) => l.code.toUpperCase() === suggestion.listingCode.toUpperCase()
                );
                if (found) {
                  setSelectedListingId(found.id);
                  setStudioMode(suggestion.recommendedPostType);
                  setPostType(suggestion.recommendedPostType);
                  onNotify?.(
                    `Loaded ${suggestion.listingCode} as a draft in ${suggestion.recommendedPostType} studio.`
                  );
                } else {
                  onNotify?.(`Could not find ${suggestion.listingCode} in current active listings.`);
                }
              }}
              onNotify={onNotify}
            />
          </React.Suspense>
        ) : studioMode === 'reel' ? (
          <React.Suspense
            fallback={
              <div className="flex items-center justify-center rounded-2xl border border-[#ECE8F6] bg-white p-10 text-sm text-[#645E78]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#6D28D9]" />
                Loading Reels Studio…
              </div>
            }
          >
            <CrmInstagramReelsStudio
              eligibleListings={eligibleListings}
              connection={connection}
              resolveAdminToken={resolveAdminToken}
              initialDraft={pendingReelDraft}
              onDraftConsumed={() => setPendingReelDraft(null)}
              onPostsChanged={() => void fetchInstagramPosts()}
              onNotify={onNotify}
            />
          </React.Suspense>
        ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Column: Listing Picker & Editors */}
        <div className="space-y-5 xl:col-span-7">
          {/* Step 1: Select Approved & Available Property or Roommate Listing */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#18122B]">
                  1. Select Approved Listing
                </h3>
                <p className="text-xs text-[#645E78]">
                  Showing only live Available flats ({propertyCount}) and Active roommates ({roommateCount}).
                </p>
              </div>

              {/* Filter Tabs */}
              <div
                role="tablist"
                aria-label="Filter eligible listings"
                className="inline-flex items-center gap-1 rounded-xl bg-[#F4EEFE] p-1 self-start sm:self-auto"
              >
                {[
                  { id: 'all' as const, label: `All (${eligibleListings.length})` },
                  { id: 'property' as const, label: `Flats (${propertyCount})` },
                  { id: 'roommate' as const, label: `Roommates (${roommateCount})` },
                ].map((tab) => {
                  const active = listingKindFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setListingKindFilter(tab.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#6B1CD4] shadow-2xs'
                          : 'text-[#645E78] hover:text-[#18122B]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search Input */}
            <div className="relative mt-3.5">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#645E78]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={listingSearch}
                onChange={(e) => setListingSearch(e.target.value)}
                placeholder="Search by WB code, locality, title, or rent..."
                aria-label="Search approved listings"
                className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] pl-9 pr-3 text-xs font-medium text-[#18122B] placeholder:text-[#8B849E] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Listings Selector Grid */}
            <div className="mt-3.5 max-h-72 overflow-y-auto space-y-2 pr-1">
              {filteredListings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#ECE8F6] bg-[#FAF9FE] px-4 py-8 text-center">
                  <p className="text-xs font-semibold text-[#18122B]">
                    No approved and available listings match this filter
                  </p>
                  <p className="mt-1 text-[11px] text-[#645E78]">
                    Approve pending property or roommate listings first, or clear your search filter.
                  </p>
                </div>
              ) : (
                filteredListings.map((item) => {
                  const isSelected = selectedListing?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`ig-select-listing-${item.code}`}
                      onClick={() => {
                        setEditingPostId(null);
                        applyListingToComposer(item);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[#6B1CD4] bg-[#F8F4FF]'
                          : 'border-[#ECE8F6] bg-white hover:border-[#C4B5FD] hover:bg-[#FAF9FE]'
                      }`}
                    >
                      <div className="h-14 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EFEAF9]">
                        <SafeImage
                          src={item.images[0] || ''}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6B1CD4] tabular-nums">
                            {item.kind === 'property' ? (
                              <Building2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Users className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{item.code}</span>
                          </span>
                          <span className="text-xs font-bold text-[#18122B] tabular-nums">
                            {formatINR(item.monthlyRent)}/mo
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-semibold text-[#18122B]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#645E78]">
                          {item.locality} · {item.furnishing} · {item.images.length} photo
                          {item.images.length === 1 ? '' : 's'}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Carousel Slide Builder (when Carousel Post mode is active) */}
            {selectedListing && postType === 'carousel' && (
              <div
                data-testid="instagram-carousel-builder"
                className="mt-4 border-t border-[#F2EFFA] pt-4 space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-[#18122B]">
                      <Layers className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                      <span>
                        Carousel Slides ({carouselSlides.length} / {MAX_CAROUSEL_SLIDES})
                      </span>
                    </p>
                    <p className="text-[11px] text-[#645E78] tabular-nums">
                      Drag or use arrows to reorder · Est. ~{carouselStorageEst.estimatedMb} MB /{' '}
                      {carouselStorageEst.neonLimitMb} MB Neon free tier
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="ig-carousel-toggle-cover"
                      aria-pressed={hasCoverSlide}
                      onClick={handleToggleCoverSlide}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        hasCoverSlide
                          ? 'border-[#6B1CD4]/35 bg-[#F4EEFE] text-[#4C1D95]'
                          : 'border-[#ECE8F6] bg-white text-[#645E78] hover:text-[#18122B]'
                      }`}
                    >
                      {hasCoverSlide && <Check className="h-3 w-3" aria-hidden="true" />}
                      <span>Cover Poster</span>
                    </button>
                    <button
                      type="button"
                      data-testid="ig-carousel-toggle-contact"
                      aria-pressed={carouselSlides.some((s) => s.kind === 'contact')}
                      onClick={handleToggleContactSlide}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        carouselSlides.some((s) => s.kind === 'contact')
                          ? 'border-[#6B1CD4]/35 bg-[#F4EEFE] text-[#4C1D95]'
                          : 'border-[#ECE8F6] bg-white text-[#645E78] hover:text-[#18122B]'
                      }`}
                    >
                      {carouselSlides.some((s) => s.kind === 'contact') && (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>Contact Slide</span>
                    </button>
                  </div>
                </div>

                {!carouselValidation.ok && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>{carouselValidation.error}</span>
                  </div>
                )}

                {/* Ordered Slide Strip (Drag & Drop + Mobile Arrow Controls) */}
                <div className="flex gap-2.5 overflow-x-auto pb-1.5">
                  {carouselSlides.map((slide, idx) => {
                    const isActive = idx === clampedActiveSlideIndex;
                    const isDragTarget = dragOverSlideIndex === idx && draggedSlideIndex !== idx;
                    return (
                      <div
                        key={slide.id}
                        draggable
                        data-testid={`ig-carousel-slide-${idx + 1}`}
                        onDragStart={(e) => {
                          setDraggedSlideIndex(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverSlideIndex !== idx) setDragOverSlideIndex(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverSlideIndex === idx) setDragOverSlideIndex(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const fromRaw = e.dataTransfer.getData('text/plain');
                          const fromIdx =
                            draggedSlideIndex !== null ? draggedSlideIndex : Number(fromRaw);
                          if (Number.isInteger(fromIdx)) {
                            handleMoveSlide(fromIdx, idx);
                          }
                          setDraggedSlideIndex(null);
                          setDragOverSlideIndex(null);
                        }}
                        onDragEnd={() => {
                          setDraggedSlideIndex(null);
                          setDragOverSlideIndex(null);
                        }}
                        className={`group relative w-28 shrink-0 rounded-xl border bg-[#FCFBFE] p-1.5 transition-all cursor-grab active:cursor-grabbing ${
                          isDragTarget
                            ? 'border-[#6B1CD4] ring-2 ring-[#6B1CD4]/35 scale-[1.02]'
                            : isActive
                              ? 'border-[#6B1CD4] bg-[#F8F4FF] ring-2 ring-[#6B1CD4]/20'
                              : 'border-[#ECE8F6] hover:border-[#C4B5FD]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          aria-label={`Preview slide ${idx + 1}: ${
                            slide.kind === 'cover'
                              ? 'Cover Poster'
                              : slide.kind === 'contact'
                                ? 'Contact Slide'
                                : slide.label || `Photo ${idx + 1}`
                          }`}
                          className="relative block h-20 w-full overflow-hidden rounded-lg bg-[#18122B]"
                        >
                          {slide.kind === 'photo' && slide.photoUrl ? (
                            <SafeImage
                              src={slide.photoUrl}
                              alt={`Slide ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          ) : slide.kind === 'cover' ? (
                            <div
                              className="flex h-full w-full flex-col items-center justify-center p-1.5 text-white"
                              style={{
                                background: `linear-gradient(135deg, ${selectedTemplate.previewGradient[0]}, ${selectedTemplate.previewGradient[1]})`,
                              }}
                            >
                              <Sparkles className="h-4 w-4 mb-1 opacity-90" aria-hidden="true" />
                              <span className="text-[10px] font-bold leading-tight text-center">
                                Cover Poster
                              </span>
                            </div>
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center bg-[#2E0D64] p-1.5 text-white">
                              <MessageCircle className="h-4 w-4 mb-1 text-[#DDD6FE]" aria-hidden="true" />
                              <span className="text-[10px] font-bold leading-tight text-center">
                                Contact Card
                              </span>
                            </div>
                          )}

                          <span className="absolute left-1 top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-black/75 px-1 text-[10px] font-bold text-white tabular-nums">
                            {idx + 1}
                          </span>
                          <GripVertical
                            className="pointer-events-none absolute right-1 top-1 h-3.5 w-3.5 text-white/80 drop-shadow"
                            aria-hidden="true"
                          />
                        </button>

                        <p className="mt-1 truncate px-0.5 text-[10px] font-semibold text-[#18122B]">
                          {slide.kind === 'cover'
                            ? 'Cover Poster'
                            : slide.kind === 'contact'
                              ? 'Contact & CTA'
                              : slide.label || `Photo ${idx + 1}`}
                        </p>

                        <div className="mt-1 flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleMoveSlide(idx, idx - 1)}
                              disabled={idx === 0}
                              aria-label={`Move slide ${idx + 1} left`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#ECE8F6] bg-white text-[#463F59] hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:opacity-35"
                            >
                              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSlide(idx, idx + 1)}
                              disabled={idx === carouselSlides.length - 1}
                              aria-label={`Move slide ${idx + 1} right`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#ECE8F6] bg-white text-[#463F59] hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:opacity-35"
                            >
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveSlide(slide.id, idx)}
                            aria-label={`Remove slide ${idx + 1}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#ECE8F6] bg-white text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add Removed Original Photos Back */}
                {(() => {
                  const usedUrls = new Set(
                    carouselSlides
                      .filter((s) => s.kind === 'photo' && s.photoUrl)
                      .map((s) => s.photoUrl as string)
                  );
                  const availableToAdd = selectedListing.images.filter(
                    (url) => url && !usedUrls.has(url)
                  );
                  if (availableToAdd.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-dashed border-[#DDD6FE] bg-[#FAF9FE] p-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold text-[#4C1D95]">
                        Add Original Property Photos ({availableToAdd.length} available)
                      </p>
                      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                        {availableToAdd.map((imgUrl, i) => (
                          <button
                            key={`${imgUrl}-add-${i}`}
                            type="button"
                            disabled={carouselSlides.length >= MAX_CAROUSEL_SLIDES}
                            onClick={() => handleAddPhotoSlide(imgUrl)}
                            aria-label={`Add photo ${i + 1} to carousel`}
                            className="group relative h-12 w-14 shrink-0 overflow-hidden rounded-lg border border-[#DDD6FE] bg-white hover:border-[#6B1CD4] disabled:opacity-45"
                          >
                            <SafeImage
                              src={imgUrl}
                              alt={`Available listing photo ${i + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white opacity-90 group-hover:bg-[#6B1CD4]/60">
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Single-image Poster Photo Selector */}
            {selectedListing &&
              postType === 'single' &&
              (selectedListing.images.length > 1 || restoredPhotoUrl) && (
                <div className="mt-4 border-t border-[#F2EFFA] pt-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#18122B]">
                      <ImageIcon className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                      <span>Select Poster Photo ({selectedListing.images.length} available)</span>
                    </p>
                    {restoredPhotoUrl && (
                      <span className="text-[10px] font-semibold text-[#6B1CD4]">
                        Using saved draft photo
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {restoredPhotoUrl && (
                      <button
                        key="restored-draft-photo"
                        type="button"
                        onClick={() => undefined}
                        aria-label="Currently using saved draft photo"
                        className="relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border-2 border-[#6B1CD4] ring-2 ring-[#6B1CD4]/25"
                      >
                        <SafeImage
                          src={restoredPhotoUrl}
                          alt="Saved draft poster photo"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    )}
                    {selectedListing.images.map((imgUrl, idx) => {
                      const active = !restoredPhotoUrl && idx === selectedImageIndex;
                      return (
                        <button
                          key={`${imgUrl}-${idx}`}
                          type="button"
                          onClick={() => {
                            setRestoredPhotoUrl(null);
                            setSelectedImageIndex(idx);
                          }}
                          aria-label={`Select photo ${idx + 1} for poster`}
                          className={`relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                            active
                              ? 'border-[#6B1CD4] ring-2 ring-[#6B1CD4]/25'
                              : 'border-transparent opacity-75 hover:opacity-100'
                          }`}
                        >
                          <SafeImage
                            src={imgUrl}
                            alt={`${selectedListing.title} photo ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
          </div>

          {/* Step 2: Poster Text, Caption Editor & Hashtag Editor */}
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#18122B]">
                2. Caption, Poster &amp; Hashtags
              </h3>
              {selectedListing && (
                <button
                  type="button"
                  onClick={() => {
                    setCaption(generateInstagramCaption(selectedListing));
                    setHashtags(generateInstagramHashtags(selectedListing));
                    setPosterHeadline(
                      buildShortPosterHeadline(selectedListing.title, selectedListing.locality) ||
                        selectedListing.title
                    );
                    setPosterSubheadline(
                      [
                        selectedListing.propertyType,
                        selectedListing.locality,
                        selectedListing.furnishing,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    );
                    setPosterBadgeText(selectedListing.badgeText);
                    setFormNotice(`Regenerated caption & hashtags from ${selectedListing.code}.`);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE] whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Regenerate from Listing</span>
                </button>
              )}
            </div>

            {/* Poster Overlay Inputs */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="ig-poster-headline"
                  className="mb-1 block text-xs font-semibold text-[#18122B]"
                >
                  Poster Headline
                </label>
                <input
                  id="ig-poster-headline"
                  type="text"
                  maxLength={90}
                  value={posterHeadline}
                  onChange={(e) => setPosterHeadline(e.target.value)}
                  placeholder="e.g. 2BHK Furnished Flat in Viman Nagar"
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="ig-poster-badge"
                  className="mb-1 block text-xs font-semibold text-[#18122B]"
                >
                  Poster Label
                </label>
                <input
                  id="ig-poster-badge"
                  type="text"
                  maxLength={32}
                  value={posterBadgeText}
                  onChange={(e) => setPosterBadgeText(e.target.value)}
                  placeholder="Available Flat"
                  className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Caption Editor */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="ig-caption-editor"
                  className="text-xs font-semibold text-[#18122B]"
                >
                  Instagram Caption
                </label>
                <span className="text-[11px] font-medium text-[#645E78] tabular-nums">
                  {caption.length} / {MAX_INSTAGRAM_CAPTION_LENGTH}
                </span>
              </div>
              <textarea
                id="ig-caption-editor"
                rows={7}
                maxLength={MAX_INSTAGRAM_CAPTION_LENGTH}
                value={caption}
                onChange={(e) => {
                  setCaption(e.target.value);
                  setFormError(null);
                }}
                placeholder="Select an approved listing above or write your Instagram post caption..."
                className="w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3 text-xs leading-relaxed text-[#18122B] placeholder:text-[#8B849E] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Hashtag Editor */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="ig-hashtag-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#18122B]"
                >
                  <Hash className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                  <span>Hashtag Editor</span>
                </label>
                <span className="text-[11px] font-medium text-[#645E78] tabular-nums">
                  {hashtags.length} / {MAX_INSTAGRAM_HASHTAGS}
                </span>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="ig-hashtag-input"
                  type="text"
                  value={hashtagDraft}
                  onChange={(e) => setHashtagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      handleAddHashtag();
                    }
                  }}
                  placeholder="Type hashtags (e.g. #PuneRentals #VimanNagar) and press Enter"
                  className="h-10 flex-1 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] placeholder:text-[#8B849E] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddHashtag}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#6B1CD4]/30 bg-[#F4EEFE] px-4 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Tag</span>
                </button>
              </div>

              {hashtags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {hashtags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 py-1 text-xs font-medium text-[#6B1CD4]"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveHashtag(tag)}
                        aria-label={`Remove hashtag ${tag}`}
                        className="rounded p-0.5 text-[#645E78] hover:bg-[#F4EEFE] hover:text-[#18122B]"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Duplicate Listing Safeguard */}
            {publishedMatchForSelected && (
              <div
                data-testid="instagram-duplicate-warning"
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <p>
                    <span className="font-semibold">{selectedListing?.code}</span> was already published
                    {publishedMatchForSelected.publishedAt
                      ? ` on ${formatReadableDateTime(publishedMatchForSelected.publishedAt)}`
                      : ''}
                    . Duplicate posts are blocked by default.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDuplicateListing}
                    onChange={(e) => setAllowDuplicateListing(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-amber-400 text-[#6B1CD4] focus:ring-[#6B1CD4]"
                  />
                  <span>Publish again as a new organic post</span>
                </label>
              </div>
            )}

            {/* Pre-Publish Conflict & Data Validation Warnings */}
            {listingConflicts.length > 0 && (
              <div
                data-testid="instagram-conflict-warnings"
                role="status"
                className="space-y-1.5"
              >
                {listingConflicts.map((conflict) => {
                  const isError = conflict.severity === 'error';
                  return (
                    <div
                      key={conflict.id}
                      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                        isError
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {isError ? (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                      )}
                      <span>{conflict.message}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Publishing Progress Indicator */}
            {publishProgressStep && (
              <div
                role="status"
                data-testid="instagram-publish-progress"
                className="flex items-center gap-2.5 rounded-xl border border-[#C4B5FD] bg-[#F4EEFE] px-3.5 py-2.5 text-xs font-semibold text-[#4C1D95]"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                <span>{publishProgressStep}</span>
              </div>
            )}

            {/* Feedback Banners */}
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            {formNotice && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formNotice}</span>
                </span>
                {lastPublishResult?.permalink && (
                  <a
                    href={lastPublishResult.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <span>View on Instagram</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            {/* Step 3: Save Draft & One-Click Organic Publish */}
            <div className="border-t border-[#F2EFFA] pt-4 space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] text-[#645E78]">
                  Scheduled &amp; unattended publishing is disabled. All posts require manual admin click.
                </p>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void handleCopyFullPost()}
                    disabled={!caption.trim()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-white px-3 text-xs font-semibold text-[#18122B] hover:border-[#7C3AED]/40 disabled:opacity-50 whitespace-nowrap"
                  >
                    {copiedPostText ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy Text</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="instagram-save-draft-btn"
                    onClick={() => void handleSaveDraft()}
                    disabled={savingDraft || publishingPost}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4]/30 bg-[#F4EEFE] px-3.5 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD] disabled:opacity-60 whitespace-nowrap"
                  >
                    {savingDraft ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Save Draft</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-1.5 text-[11px] text-[#645E78]">
                  {publishPrereq.ok ? (
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  )}
                  <span>
                    {publishPrereq.ok
                      ? postType === 'carousel'
                        ? carouselValidation.ok
                          ? `Ready to publish ${carouselSlides.length}-slide organic carousel to ${connection.accountHandle} (${posterAspect === '1:1' ? '1080×1080' : '1080×1350'} JPEG).`
                          : carouselValidation.error
                        : `Ready to publish organically to ${connection.accountHandle} (${posterAspect === '1:1' ? '1080×1080' : '1080×1350'} JPEG).`
                      : publishPrereq.reason}
                  </span>
                </p>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="instagram-schedule-btn"
                    disabled
                    aria-disabled="true"
                    title="Scheduled and unattended publishing is disabled — manual organic publishing only"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3.5 text-xs font-semibold text-[#8B849E] cursor-not-allowed whitespace-nowrap"
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    <span>Schedule Disabled</span>
                  </button>

                  <button
                    type="button"
                    data-testid="instagram-publish-now-btn"
                    disabled={!canClickPublishNow}
                    aria-disabled={!canClickPublishNow}
                    title={
                      !publishPrereq.ok
                        ? publishPrereq.reason
                        : postType === 'carousel' && !carouselValidation.ok
                          ? carouselValidation.error
                          : publishedMatchForSelected && !allowDuplicateListing
                            ? 'Check the duplicate confirmation box to publish again'
                            : `Publish organic ${postType === 'carousel' ? 'carousel' : 'JPEG post'} to ${connection.accountHandle || 'Instagram'}`
                    }
                    onClick={() => void handlePublishNow()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5412AD] disabled:cursor-not-allowed disabled:bg-[#D4CBE8] disabled:text-[#645E78] whitespace-nowrap"
                  >
                    {publishingPost ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {publishingPost
                        ? 'Publishing...'
                        : postType === 'carousel'
                          ? `Publish Carousel (${carouselSlides.length})`
                          : 'Publish Now'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Template Gallery, Controls & Live Canvas Poster Preview */}
        <div className="xl:col-span-5">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 xl:sticky xl:top-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFFA]">
              <div>
                <h3 className="font-display text-base font-bold text-[#18122B]">
                  Poster Studio &amp; Live Preview
                </h3>
                <p className="text-[11px] text-[#645E78]">
                  Exact JPEG preview — {selectedTemplate.name}
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-[#F4EEFE] p-0.5" role="group" aria-label="Poster aspect ratio">
                {(['4:5', '1:1'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    aria-pressed={posterAspect === ratio}
                    onClick={() => setPosterAspect(ratio)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                      posterAspect === ratio
                        ? 'bg-white text-[#6B1CD4] shadow-2xs'
                        : 'text-[#645E78] hover:text-[#18122B]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* 6-Template Visual Gallery */}
            <div>
              <p className="mb-2 text-[11px] font-semibold text-[#18122B]">
                Choose Template
              </p>
              <div
                className="grid grid-cols-3 gap-2"
                role="group"
                aria-label="Instagram poster templates"
              >
                {POSTER_TEMPLATES.map((tpl) => {
                  const active = tpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`ig-template-${tpl.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectTemplate(tpl.id)}
                      title={tpl.description}
                      className={`group rounded-xl border p-1.5 text-left transition-all ${
                        active
                          ? 'border-[#6B1CD4] bg-[#F8F4FF] ring-2 ring-[#6B1CD4]/20'
                          : 'border-[#ECE8F6] bg-[#FCFBFE] hover:border-[#C4B5FD]'
                      }`}
                    >
                      <TemplateMiniPreview template={tpl} />
                      <span
                        className={`mt-1.5 block truncate text-[10px] font-semibold ${
                          active ? 'text-[#6B1CD4]' : 'text-[#463F59]'
                        }`}
                      >
                        {tpl.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rent Highlight Style & Brand Color Presets */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#F2EFFA] pt-3">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-[#18122B]">
                  Rent Highlight
                </p>
                <div
                  className="inline-flex w-full rounded-lg bg-[#F4EEFE] p-0.5"
                  role="group"
                  aria-label="Rent highlight style"
                >
                  {(['solid', 'outlined', 'minimal'] as RentHighlightStyle[]).map((style) => {
                    const active = rentHighlightStyle === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRentHighlightStyle(style)}
                        className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition-colors ${
                          active
                            ? 'bg-white text-[#6B1CD4] shadow-2xs'
                            : 'text-[#645E78] hover:text-[#18122B]'
                        }`}
                      >
                        {style}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-[#18122B]">
                  Brand Color
                </p>
                <div
                  className="flex items-center gap-1.5 pt-0.5"
                  role="group"
                  aria-label="Poster brand color"
                >
                  {POSTER_BRAND_COLOR_PRESETS.map((preset) => {
                    const active = brandColor.toUpperCase() === preset.primary.toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-label={`Use ${preset.label} accent color`}
                        aria-pressed={active}
                        title={preset.label}
                        onClick={() => setBrandColor(preset.primary)}
                        className={`h-6 w-6 rounded-full border-2 transition-transform ${
                          active
                            ? 'scale-110 border-[#18122B] ring-2 ring-[#6B1CD4]/25'
                            : 'border-white shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.primary }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Show / Hide Optional Poster Fields */}
            <div className="border-t border-[#F2EFFA] pt-3">
              <p className="mb-1.5 text-[11px] font-semibold text-[#18122B]">
                Show / Hide Poster Fields
              </p>
              <div className="flex flex-wrap gap-1.5">
                {POSTER_FIELD_TOGGLES.map((item) => {
                  const enabled = fieldVisibility[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={enabled}
                      onClick={() => toggleFieldVisibility(item.key)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                        enabled
                          ? 'border-[#6B1CD4]/35 bg-[#F4EEFE] text-[#4C1D95]'
                          : 'border-[#ECE8F6] bg-[#FAF9FE] text-[#8B849E] hover:text-[#463F59]'
                      }`}
                    >
                      {enabled && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Download JPEG Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-[#645E78] tabular-nums">
                {postType === 'carousel'
                  ? `Slide ${carouselSlides.length > 0 ? clampedActiveSlideIndex + 1 : 0}/${carouselSlides.length} · ${posterAspect === '1:1' ? '1080×1080' : '1080×1350'}`
                  : `HD Output: ${posterAspect === '1:1' ? '1080×1080' : '1080×1350'} JPEG`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="instagram-download-poster-btn"
                  onClick={() => void handleDownloadPoster()}
                  disabled={!selectedListing || downloadingPoster || downloadingAllSlides}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#6B1CD4]/30 bg-[#F4EEFE] px-3 text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD] disabled:opacity-50 whitespace-nowrap"
                >
                  {downloadingPoster ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{postType === 'carousel' ? 'Download Slide' : 'Download HD JPEG'}</span>
                </button>
                {postType === 'carousel' && carouselSlides.length > 1 && (
                  <button
                    type="button"
                    data-testid="instagram-download-all-slides-btn"
                    onClick={() => void handleDownloadAllSlides()}
                    disabled={!selectedListing || downloadingAllSlides || downloadingPoster}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#18122B] hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:opacity-50 whitespace-nowrap"
                  >
                    {downloadingAllSlides ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>All</span>
                  </button>
                )}
              </div>
            </div>

            {/* Instagram Card Mockup Frame with Swipeable Canvas Preview */}
            <div
              data-testid="instagram-poster-preview"
              className="mx-auto max-w-[400px] overflow-hidden rounded-2xl border border-[#ECE8F6] bg-white shadow-xs"
            >
              {/* IG Profile Header */}
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#ECE8F6] bg-white p-1">
                    <img
                      src={WITHBROKER_LOGO_URL}
                      alt="WithBroker"
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#18122B]">
                      {connection.connected && connection.accountHandle
                        ? connection.accountHandle.replace(/^@/, '')
                        : 'withbrokers.in'}
                    </p>
                    <p className="truncate text-[10px] text-[#645E78]">
                      {selectedListing ? `${selectedListing.locality}, Pune` : 'Pune Rentals'}
                    </p>
                  </div>
                </div>
                {selectedListing && (
                  <span className="text-[11px] font-semibold text-[#6B1CD4] tabular-nums shrink-0">
                    {selectedListing.code}
                  </span>
                )}
              </div>

              {/* Exact Canvas Poster / Swipeable Carousel Surface */}
              <div
                onTouchStart={(e) => {
                  carouselTouchStartXRef.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (postType !== 'carousel' || carouselSlides.length <= 1) return;
                  const startX = carouselTouchStartXRef.current;
                  const endX = e.changedTouches[0]?.clientX ?? null;
                  carouselTouchStartXRef.current = null;
                  if (startX === null || endX === null) return;
                  const delta = endX - startX;
                  if (delta < -42 && clampedActiveSlideIndex < carouselSlides.length - 1) {
                    setActiveSlideIndex(clampedActiveSlideIndex + 1);
                  } else if (delta > 42 && clampedActiveSlideIndex > 0) {
                    setActiveSlideIndex(clampedActiveSlideIndex - 1);
                  }
                }}
                className={`relative w-full overflow-hidden bg-[#18122B] select-none ${
                  posterAspect === '4:5' ? 'aspect-[4/5]' : 'aspect-square'
                }`}
              >
                {selectedListing ? (
                  <>
                    <canvas
                      ref={canvasPreviewRef}
                      data-testid="instagram-poster-canvas"
                      aria-label={
                        postType === 'carousel' && activeCarouselSlide
                          ? `Live carousel slide ${clampedActiveSlideIndex + 1} of ${carouselSlides.length} for ${selectedListing.code}`
                          : `Live Instagram poster preview for ${selectedListing.code} using ${selectedTemplate.name} template`
                      }
                      className="block h-full w-full object-contain"
                    />

                    {/* Carousel Counter & Slide Type Badge */}
                    {postType === 'carousel' && carouselSlides.length > 0 && (
                      <>
                        <span
                          data-testid="ig-carousel-counter"
                          className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums"
                        >
                          {clampedActiveSlideIndex + 1}/{carouselSlides.length}
                        </span>
                        {activeCarouselSlide && (
                          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                            {activeCarouselSlide.kind === 'cover'
                              ? 'Cover Poster'
                              : activeCarouselSlide.kind === 'contact'
                                ? 'Contact & CTA'
                                : 'Original Photo'}
                          </span>
                        )}

                        {carouselSlides.length > 1 && (
                          <>
                            <button
                              type="button"
                              data-testid="ig-carousel-prev-btn"
                              aria-label="Previous carousel slide"
                              disabled={clampedActiveSlideIndex === 0}
                              onClick={() =>
                                setActiveSlideIndex((prev) => Math.max(0, prev - 1))
                              }
                              className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-opacity hover:bg-black/75 disabled:opacity-0"
                            >
                              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              data-testid="ig-carousel-next-btn"
                              aria-label="Next carousel slide"
                              disabled={clampedActiveSlideIndex >= carouselSlides.length - 1}
                              onClick={() =>
                                setActiveSlideIndex((prev) =>
                                  Math.min(carouselSlides.length - 1, prev + 1)
                                )
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-opacity hover:bg-black/75 disabled:opacity-0"
                            >
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {previewRendering && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[10px] font-semibold text-white"
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Rendering…</span>
                      </div>
                    )}
                    {previewError && (
                      <div className="absolute inset-x-3 bottom-3 rounded-lg bg-red-900/90 px-3 py-2 text-[11px] font-medium text-white">
                        {previewError}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-white/80">
                    <Instagram className="mb-2 h-8 w-8 opacity-75" aria-hidden="true" />
                    <p className="text-xs font-semibold">
                      Select a property or roommate listing to preview
                    </p>
                  </div>
                )}
              </div>

              {/* Instagram Interaction Chrome + Carousel Dots */}
              <div className="px-3.5 pt-2.5 pb-3.5 space-y-2">
                <div className="flex items-center justify-between text-[#18122B]">
                  <div className="flex items-center gap-3">
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </div>

                  {postType === 'carousel' && carouselSlides.length > 1 && (
                    <div
                      className="flex items-center gap-1.5"
                      role="tablist"
                      aria-label="Carousel slide indicators"
                    >
                      {carouselSlides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          role="tab"
                          aria-selected={idx === clampedActiveSlideIndex}
                          aria-label={`Go to slide ${idx + 1}`}
                          onClick={() => setActiveSlideIndex(idx)}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === clampedActiveSlideIndex
                              ? 'w-3.5 bg-[#6B1CD4]'
                              : 'w-1.5 bg-[#D4CBE8] hover:bg-[#9D79E0]'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                </div>

                <div className="text-xs leading-relaxed text-[#18122B]">
                  <span className="font-bold mr-1.5">
                    {connection.connected && connection.accountHandle
                      ? connection.accountHandle.replace(/^@/, '')
                      : 'withbrokers.in'}
                  </span>
                  <span className="whitespace-pre-line break-words">
                    {caption.trim() || 'Your caption preview will appear here.'}
                  </span>
                </div>

                {hashtags.length > 0 && (
                  <p className="text-xs font-medium text-[#6B1CD4] break-words">
                    {formatHashtagsBlock(hashtags)}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
        </div>
        )}
      </section>

      {/* 4. Persistent Publishing History: Published, Drafts, Failed, In Progress & Legacy Scheduled */}
      <section
        aria-label="Instagram Publishing History"
        className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 border-b border-[#F2EFFA] pb-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[#18122B]">
              Publishing History
            </h3>
            <p className="text-xs text-[#645E78]">
              {historyLoading
                ? 'Loading publishing history from Neon PostgreSQL...'
                : 'Track published organic Instagram posts, drafts, in-progress uploads, and failed attempts.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Instagram post status tabs"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F4EEFE] p-1"
          >
            {[
              { id: 'published' as const, label: 'Published', count: queueCounts.published },
              { id: 'draft' as const, label: 'Drafts', count: queueCounts.drafts },
              { id: 'failed' as const, label: 'Failed', count: queueCounts.failed },
              { id: 'publishing' as const, label: 'Publishing', count: queueCounts.publishing },
              ...(queueCounts.scheduled > 0 || queueTab === 'scheduled'
                ? [{ id: 'scheduled' as const, label: 'Legacy Scheduled', count: queueCounts.scheduled }]
                : []),
            ].map((tab) => {
              const active = queueTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setQueueTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#6B1CD4] shadow-2xs'
                      : 'text-[#645E78] hover:text-[#18122B]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums opacity-80">({tab.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {historyDbNotice && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{historyDbNotice}</span>
          </div>
        )}

        <div className="mt-4">
          {queueItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#ECE8F6] bg-[#FAF9FE] px-6 py-10 text-center">
              <p className="font-display text-sm font-bold text-[#18122B]">
                {queueTab === 'published'
                  ? 'No published Instagram posts yet'
                  : queueTab === 'failed'
                    ? 'No failed publishing attempts'
                    : queueTab === 'publishing'
                      ? 'No posts currently publishing'
                      : queueTab === 'scheduled'
                        ? 'No legacy scheduled posts'
                        : 'No draft posts saved yet'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#645E78]">
                {queueTab === 'published'
                  ? 'Once published via the Publish Now button, real Instagram Media IDs and permalinks appear here.'
                  : 'Select an approved flat or roommate listing in the studio above to save a draft or publish organically.'}
              </p>
              {queueTab !== 'published' && queueTab !== 'publishing' && (
                <button
                  type="button"
                  onClick={handleCreateNewPost}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 text-xs font-semibold text-white hover:bg-[#5412AD]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create Post</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {queueItems.map((post) => (
                <article
                  key={post.id}
                  data-testid={`ig-queue-item-${post.listingCode}`}
                  className="flex flex-col gap-3 rounded-xl border border-[#ECE8F6] bg-[#FCFBFE] p-3.5 sm:flex-row sm:items-start"
                >
                  <div className="h-28 w-full shrink-0 overflow-hidden rounded-lg bg-[#EFEAF9] sm:h-24 sm:w-24">
                    <SafeImage
                      src={post.posterUrl || post.imageUrl}
                      alt={post.posterHeadline}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#6B1CD4] tabular-nums">
                        {post.listingCode} · {formatINR(post.monthlyRent)}/mo
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          post.status === 'published'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : post.status === 'failed'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : post.status === 'publishing'
                                ? 'bg-[#F4EEFE] text-[#6B1CD4] border border-[#DDD6FE]'
                                : 'bg-[#FAF9FE] text-[#645E78] border border-[#ECE8F6]'
                        }`}
                      >
                        {post.status === 'published'
                          ? `Published · ${formatReadableDateTime(post.publishedAt)}`
                          : post.status === 'failed'
                            ? 'Failed'
                            : post.status === 'publishing'
                              ? 'Publishing...'
                              : post.status === 'scheduled'
                                ? `Legacy Scheduled · ${formatReadableDateTime(post.scheduledFor)}`
                                : 'Draft'}
                      </span>
                    </div>

                    <p className="truncate text-xs font-bold text-[#18122B]">
                      {post.posterHeadline}
                    </p>

                    <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#645E78] tabular-nums">
                      <span>
                        {getPosterTemplateById(resolveRestoredPosterDesign(post).templateId).shortLabel} ·{' '}
                        {post.posterAspect === '1:1' ? '1:1' : '4:5'}
                      </span>
                      {post.postType === 'carousel' && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#DDD6FE] bg-[#F4EEFE] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B1CD4]">
                          <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>
                            Carousel (
                            {post.carouselConfig?.slideCount ||
                              post.carouselConfig?.slides?.length ||
                              0}
                            )
                          </span>
                        </span>
                      )}
                      {post.postType === 'reel' && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          <Film className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>
                            Reel ({post.reelConfig?.durationSec || 15}s)
                          </span>
                        </span>
                      )}
                    </p>

                    <p className="line-clamp-2 text-[11px] text-[#645E78]">
                      {post.caption}
                    </p>

                    {post.igMediaId && (
                      <p className="text-[11px] font-medium text-[#463F59] tabular-nums">
                        IG Media ID: {post.igMediaId}
                        {post.instagramUsername ? ` · @${post.instagramUsername.replace(/^@/, '')}` : ''}
                      </p>
                    )}

                    {post.status === 'failed' && post.failureReason && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 space-y-0.5">
                        <p>{post.failureReason}</p>
                        {post.retrySafe === false && (
                          <p className="font-semibold">
                            Outcome uncertain — verify your Instagram profile before publishing this listing again to avoid duplicates.
                          </p>
                        )}
                      </div>
                    )}

                    {post.status === 'scheduled' && (
                      <p className="text-[11px] font-medium text-amber-800">
                        Legacy queued post — automatic scheduled publishing is disabled. Move to Draft or publish manually.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {post.permalink && (
                        <a
                          href={post.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <span>View on Instagram</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}

                      {post.posterUrl && (
                        <a
                          href={post.posterUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#463F59] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                        >
                          <ImageIcon className="h-3 w-3" aria-hidden="true" />
                          <span>Poster JPEG</span>
                        </a>
                      )}

                      {post.status === 'failed' && post.retrySafe === true && (
                        <button
                          type="button"
                          onClick={() => void handlePublishNow(post)}
                          disabled={!connection.canPublishNow || publishingPost}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#6B1CD4] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5412AD] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Retry Publish</span>
                        </button>
                      )}

                      {post.status !== 'published' && post.status !== 'publishing' && (
                        <button
                          type="button"
                          onClick={() => handleLoadPostIntoComposer(post)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#18122B] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      )}

                      {post.status === 'scheduled' && (
                        <button
                          type="button"
                          onClick={() => void handleMoveToDraft(post.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#645E78] hover:text-[#18122B]"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>Move to Draft</span>
                        </button>
                      )}

                      {post.status !== 'published' && post.status !== 'publishing' && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          aria-label={`Delete ${post.listingCode} post`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

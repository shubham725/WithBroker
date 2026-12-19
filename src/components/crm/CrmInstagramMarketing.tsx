import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FileText,
  Hash,
  Heart,
  Image as ImageIcon,
  Info,
  Instagram,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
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
import type { AdminPropertyRecord } from '../../types/property';
import type { RoommateListingRecord } from '../../types/roommate';
import {
  DEFAULT_INSTAGRAM_CONNECTION,
  MAX_INSTAGRAM_CAPTION_LENGTH,
  MAX_INSTAGRAM_HASHTAGS,
  filterSelectableListings,
  formatHashtagsBlock,
  generateInstagramCaption,
  generateInstagramHashtags,
  getEligibleInstagramListings,
  loadStoredInstagramPosts,
  parseHashtagInput,
  saveStoredInstagramPosts,
  summarizeInstagramQueue,
  validateInstagramPostAction,
  type InstagramConnectionState,
  type InstagramListingKind,
  type InstagramPostRecord,
  type InstagramPostStatus,
  type InstagramPosterTheme,
  type InstagramSelectableListing,
} from '../../utils/instagramMarketing';
import { formatINR } from '../../utils/propertyLogic';
import { SafeImage } from '../SafeImage';

interface CrmInstagramMarketingProps {
  properties: AdminPropertyRecord[];
  roommates: RoommateListingRecord[];
  adminEmail: string;
  onNotify?: (message: string) => void;
  getIdToken?: () => Promise<string | null>;
}

type QueueTab = 'published' | 'draft' | 'scheduled';

const POSTER_THEME_STYLES: Record<
  InstagramPosterTheme,
  {
    label: string;
    frameBg: string;
    badgeClass: string;
    scrimClass: string;
    textPrimary: string;
    textMuted: string;
    footerPill: string;
  }
> = {
  purple: {
    label: 'Royal Purple',
    frameBg: 'bg-[#2A1158]',
    badgeClass: 'bg-[#7C3AED] text-white',
    scrimClass: 'bg-gradient-to-t from-[#1A0838]/95 via-[#1A0838]/45 to-[#1A0838]/15',
    textPrimary: 'text-white',
    textMuted: 'text-white/85',
    footerPill: 'bg-white/15 text-white border border-white/25',
  },
  midnight: {
    label: 'Deep Plum',
    frameBg: 'bg-[#140A29]',
    badgeClass: 'bg-[#140A29]/90 text-white border border-white/20',
    scrimClass: 'bg-gradient-to-t from-[#090414]/95 via-[#140A29]/45 to-transparent',
    textPrimary: 'text-white',
    textMuted: 'text-white/85',
    footerPill: 'bg-[#7C3AED] text-white',
  },
  light: {
    label: 'Clean White',
    frameBg: 'bg-[#F8F6FC]',
    badgeClass: 'bg-[#6B1CD4] text-white',
    scrimClass: 'bg-gradient-to-t from-[#140A29]/90 via-[#140A29]/30 to-transparent',
    textPrimary: 'text-white',
    textMuted: 'text-white/90',
    footerPill: 'bg-white text-[#6B1CD4]',
  },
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

  // Persisted drafts & local scheduled queue (zero fake published posts)
  const [posts, setPosts] = useState<InstagramPostRecord[]>(() => loadStoredInstagramPosts());
  const [queueTab, setQueueTab] = useState<QueueTab>('draft');
  const [showIntegrationGuide, setShowIntegrationGuide] = useState(false);

  // Listing picker state
  const [listingKindFilter, setListingKindFilter] = useState<'all' | InstagramListingKind>('all');
  const [listingSearch, setListingSearch] = useState('');

  // Active post composer state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [selectedListingId, setSelectedListingId] = useState<string>('');
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [posterTheme, setPosterTheme] = useState<InstagramPosterTheme>('purple');
  const [posterAspect, setPosterAspect] = useState<'4:5' | '1:1'>('4:5');
  const [posterHeadline, setPosterHeadline] = useState<string>('');
  const [posterSubheadline, setPosterSubheadline] = useState<string>('');
  const [posterBadgeText, setPosterBadgeText] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagDraft, setHashtagDraft] = useState<string>('');
  const [scheduledFor, setScheduledFor] = useState<string>(() => defaultScheduleInputValue());

  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [copiedPostText, setCopiedPostText] = useState(false);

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

  useEffect(() => {
    void fetchInstagramStatus(false);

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
    setPosterHeadline(listing.title);
    setPosterSubheadline(`${listing.locality} · ${listing.furnishing}`);
    setPosterBadgeText(listing.badgeText);
    setCaption(generateInstagramCaption(listing));
    setHashtags(generateInstagramHashtags(listing));
    setFormError(null);
    setFormNotice(null);
  };

  const handleCreateNewPost = () => {
    setEditingPostId(null);
    setFormError(null);
    setFormNotice(null);
    setScheduledFor(defaultScheduleInputValue());
    if (eligibleListings.length > 0) {
      applyListingToComposer(eligibleListings[0]);
    } else {
      setSelectedListingId('');
      setPosterHeadline('');
      setPosterSubheadline('');
      setPosterBadgeText('');
      setCaption('');
      setHashtags([]);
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

  const persistPost = (status: InstagramPostStatus) => {
    const validation = validateInstagramPostAction({
      listing: selectedListing,
      caption,
      hashtags,
      scheduledFor: status === 'scheduled' ? scheduledFor : null,
      instagramConnected: connection.connected,
      autoPublishingEnabled: Boolean(connection.autoPublishingEnabled),
      action: status === 'published' ? 'publish' : status === 'scheduled' ? 'schedule' : 'draft',
    });

    if (!validation.ok || !selectedListing) {
      setFormError(validation.error || 'Unable to save post.');
      setFormNotice(null);
      return;
    }

    const activeImage =
      selectedListing.images[selectedImageIndex] || selectedListing.images[0] || '';
    const nowIso = new Date().toISOString();

    const nextRecord: InstagramPostRecord = {
      id: editingPostId || `ig-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      listingKind: selectedListing.kind,
      listingCode: selectedListing.code,
      listingTitle: selectedListing.title,
      locality: selectedListing.locality,
      monthlyRent: selectedListing.monthlyRent,
      imageUrl: activeImage,
      posterHeadline: posterHeadline.trim() || selectedListing.title,
      posterSubheadline:
        posterSubheadline.trim() || `${selectedListing.locality} · ${selectedListing.furnishing}`,
      posterBadgeText: posterBadgeText.trim() || selectedListing.badgeText,
      posterTheme,
      caption: caption.trim(),
      hashtags,
      status,
      scheduledFor: status === 'scheduled' ? new Date(scheduledFor).toISOString() : null,
      publishedAt: null,
      createdAt:
        posts.find((p) => p.id === editingPostId)?.createdAt || nowIso,
      updatedAt: nowIso,
      createdBy: adminEmail,
    };

    setPosts((prev) => {
      const exists = prev.some((p) => p.id === nextRecord.id);
      if (exists) {
        return prev.map((p) => (p.id === nextRecord.id ? nextRecord : p));
      }
      return [nextRecord, ...prev];
    });

    setEditingPostId(nextRecord.id);
    setFormError(null);

    if (status === 'draft') {
      setQueueTab('draft');
      const msg = `Draft saved for ${selectedListing.code}.`;
      setFormNotice(msg);
      onNotify?.(msg);
    } else if (status === 'scheduled') {
      setQueueTab('scheduled');
      const msg = `Post for ${selectedListing.code} queued in Scheduled Posts (auto-publishing remains disabled until Instagram is connected).`;
      setFormNotice(msg);
      onNotify?.(msg);
    }
  };

  const handleLoadPostIntoComposer = (post: InstagramPostRecord) => {
    setEditingPostId(post.id);
    const matching = eligibleListings.find(
      (item) => item.code === post.listingCode && item.kind === post.listingKind
    );
    if (matching) {
      setSelectedListingId(matching.id);
      const imgIdx = matching.images.findIndex((u) => u === post.imageUrl);
      setSelectedImageIndex(imgIdx >= 0 ? imgIdx : 0);
    }
    setPosterHeadline(post.posterHeadline);
    setPosterSubheadline(post.posterSubheadline);
    setPosterBadgeText(post.posterBadgeText);
    setPosterTheme(post.posterTheme || 'purple');
    setCaption(post.caption);
    setHashtags(post.hashtags);
    if (post.scheduledFor) {
      const d = new Date(post.scheduledFor);
      if (!Number.isNaN(d.getTime())) {
        const pad = (n: number) => String(n).padStart(2, '0');
        setScheduledFor(
          `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
            d.getHours()
          )}:${pad(d.getMinutes())}`
        );
      }
    }
    setFormError(null);
    setFormNotice(`Loaded ${post.listingCode} post into the studio.`);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleMoveToDraft = (postId: string) => {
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

  const handleDeletePost = (postId: string) => {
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

  const queueCounts = useMemo(() => summarizeInstagramQueue(posts), [posts]);

  const queueItems = useMemo(() => {
    return posts
      .filter((p) => p.status === queueTab)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [posts, queueTab]);

  const activeTheme = POSTER_THEME_STYLES[posterTheme];
  const activePreviewImage =
    selectedListing?.images[selectedImageIndex] || selectedListing?.images[0] || '';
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
            <p className="mt-0.5 text-[11px] text-[#645E78]">Auto-publish pending</p>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Draft Posts</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#6B1CD4] tabular-nums">
              {queueCounts.drafts}
            </p>
            <p className="mt-0.5 text-[11px] text-[#645E78]">Saved in studio</p>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Scheduled Posts</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {queueCounts.scheduled}
            </p>
            <p className="mt-0.5 text-[11px] text-[#645E78] tabular-nums">
              {eligibleListings.length} eligible listings
            </p>
          </div>
        </div>
      </section>

      {/* 3. Post Studio: Listing Selection + Caption/Hashtag Editor + Poster Preview */}
      <section
        ref={composerRef}
        aria-label="Instagram Post Studio"
        className="grid grid-cols-1 gap-6 xl:grid-cols-12"
      >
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

            {/* Listing Photo Selector (when listing has multiple photos) */}
            {selectedListing && selectedListing.images.length > 1 && (
              <div className="mt-4 border-t border-[#F2EFFA] pt-3.5">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#18122B]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                  <span>Select Poster Photo ({selectedListing.images.length} available)</span>
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {selectedListing.images.map((imgUrl, idx) => {
                    const active = idx === selectedImageIndex;
                    return (
                      <button
                        key={`${imgUrl}-${idx}`}
                        type="button"
                        onClick={() => setSelectedImageIndex(idx)}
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
                    setPosterHeadline(selectedListing.title);
                    setPosterSubheadline(
                      `${selectedListing.locality} · ${selectedListing.furnishing}`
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

            {/* Feedback Banners */}
            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            {formNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formNotice}</span>
              </div>
            )}

            {/* Step 3: Schedule & Publish Controls */}
            <div className="border-t border-[#F2EFFA] pt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                <div>
                  <label
                    htmlFor="ig-schedule-datetime"
                    className="mb-1 block text-xs font-semibold text-[#18122B]"
                  >
                    Schedule Date &amp; Time
                  </label>
                  <input
                    id="ig-schedule-datetime"
                    type="datetime-local"
                    value={scheduledFor}
                    onChange={(e) => {
                      setScheduledFor(e.target.value);
                      setFormError(null);
                    }}
                    className="h-10 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B] focus:border-[#7C3AED] focus:bg-white focus:outline-none tabular-nums"
                  />
                </div>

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
                    onClick={() => persistPost('draft')}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4]/30 bg-[#F4EEFE] px-3.5 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD] whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Draft</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-1.5 text-[11px] text-[#645E78]">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    {connection.connected
                      ? 'Instagram account is linked. Automated publishing will be enabled in the next release.'
                      : 'Publish Now is disabled until an Instagram Business account is connected.'}
                  </span>
                </p>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="instagram-schedule-btn"
                    onClick={() => persistPost('scheduled')}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4] bg-white px-4 text-xs font-semibold text-[#6B1CD4] transition-colors hover:bg-[#F4EEFE] whitespace-nowrap"
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    <span>Schedule Post</span>
                  </button>

                  <button
                    type="button"
                    data-testid="instagram-publish-now-btn"
                    disabled={!connection.autoPublishingEnabled}
                    aria-disabled={!connection.autoPublishingEnabled}
                    title={
                      connection.connected
                        ? 'Automated publishing will be enabled in the next release'
                        : 'Connect an Instagram Business account first'
                    }
                    onClick={() => persistPost('published')}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5412AD] disabled:cursor-not-allowed disabled:bg-[#D4CBE8] disabled:text-[#645E78] whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Publish Now</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Instagram Poster Preview */}
        <div className="xl:col-span-5">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 xl:sticky xl:top-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#F2EFFA]">
              <div>
                <h3 className="font-display text-base font-bold text-[#18122B]">
                  Instagram Poster Preview
                </h3>
                <p className="text-[11px] text-[#645E78]">
                  Live feed card preview using actual listing data
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(['4:5', '1:1'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setPosterAspect(ratio)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                      posterAspect === ratio
                        ? 'bg-[#6B1CD4] text-white'
                        : 'bg-[#FAF9FE] text-[#645E78] hover:text-[#18122B]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* Theme Switcher */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#645E78] mr-1">Poster Theme:</span>
              {(['purple', 'midnight', 'light'] as InstagramPosterTheme[]).map((themeKey) => (
                <button
                  key={themeKey}
                  type="button"
                  onClick={() => setPosterTheme(themeKey)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    posterTheme === themeKey
                      ? 'bg-[#F4EEFE] text-[#6B1CD4] ring-1 ring-[#6B1CD4]/35'
                      : 'bg-[#FAF9FE] text-[#645E78] hover:text-[#18122B]'
                  }`}
                >
                  {POSTER_THEME_STYLES[themeKey].label}
                </button>
              ))}
            </div>

            {/* Instagram Card Mockup Frame */}
            <div
              data-testid="instagram-poster-preview"
              className="mt-4 mx-auto max-w-[400px] overflow-hidden rounded-2xl border border-[#ECE8F6] bg-white shadow-xs"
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

              {/* Poster Visual Surface */}
              <div
                className={`relative w-full overflow-hidden ${activeTheme.frameBg} ${
                  posterAspect === '4:5' ? 'aspect-[4/5]' : 'aspect-square'
                }`}
              >
                {selectedListing && activePreviewImage ? (
                  <SafeImage
                    src={activePreviewImage}
                    alt={posterHeadline || selectedListing.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-white/80">
                    <Instagram className="mb-2 h-8 w-8 opacity-75" aria-hidden="true" />
                    <p className="text-xs font-semibold">
                      {selectedListing
                        ? 'No photo uploaded for this listing'
                        : 'Select a property or roommate listing'}
                    </p>
                  </div>
                )}

                {/* Measured Contrast Scrim */}
                <div className={`pointer-events-none absolute inset-0 ${activeTheme.scrimClass}`} />

                {/* Poster Overlay Typography */}
                <div className="absolute inset-0 flex flex-col justify-between p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-bold shadow-xs ${activeTheme.badgeClass}`}
                    >
                      {posterBadgeText || selectedListing?.badgeText || 'Pune Rental'}
                    </span>
                    {selectedListing && (
                      <span className="rounded-lg bg-black/55 px-2 py-1 text-[11px] font-bold text-white tabular-nums">
                        {selectedListing.code}
                      </span>
                    )}
                  </div>

                  <div>
                    {selectedListing && (
                      <p className="font-display text-2xl font-extrabold tracking-tight text-white tabular-nums">
                        {formatINR(selectedListing.monthlyRent)}
                        <span className="text-xs font-medium text-white/85">/month</span>
                      </p>
                    )}
                    <p className={`mt-1 font-display text-base font-bold leading-snug line-clamp-2 ${activeTheme.textPrimary}`}>
                      {posterHeadline || selectedListing?.title || 'Select a listing to preview'}
                    </p>
                    <p className={`mt-1 text-xs line-clamp-1 ${activeTheme.textMuted}`}>
                      {posterSubheadline ||
                        (selectedListing
                          ? `${selectedListing.locality} · ${selectedListing.furnishing}`
                          : 'Approved Pune Flats & Roommates')}
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/20 pt-2.5 text-[11px]">
                      <span className="font-semibold text-white/90">
                        Available: {selectedListing?.availableFrom || 'Immediate'}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 font-bold ${activeTheme.footerPill}`}>
                        withbrokers.in
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Instagram Interaction Chrome */}
              <div className="px-3.5 pt-2.5 pb-3.5 space-y-2">
                <div className="flex items-center justify-between text-[#18122B]">
                  <div className="flex items-center gap-3">
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </div>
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
      </section>

      {/* 4. Posts Queue: Published, Drafts & Scheduled */}
      <section
        aria-label="Instagram Posts Queue"
        className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 border-b border-[#F2EFFA] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[#18122B]">
              Posts Queue
            </h3>
            <p className="text-xs text-[#645E78]">
              Manage drafted, scheduled, and published Instagram posts.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Instagram post status tabs"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl bg-[#F4EEFE] p-1"
          >
            {[
              { id: 'published' as const, label: 'Published Posts', count: queueCounts.published },
              { id: 'draft' as const, label: 'Draft Posts', count: queueCounts.drafts },
              { id: 'scheduled' as const, label: 'Scheduled Posts', count: queueCounts.scheduled },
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

        <div className="mt-4">
          {queueItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#ECE8F6] bg-[#FAF9FE] px-6 py-10 text-center">
              <p className="font-display text-sm font-bold text-[#18122B]">
                {queueTab === 'published'
                  ? 'No published Instagram posts yet'
                  : queueTab === 'scheduled'
                    ? 'No scheduled posts in queue'
                    : 'No draft posts saved yet'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#645E78]">
                {queueTab === 'published'
                  ? 'Direct publishing is disabled until an Instagram Business account is connected.'
                  : 'Select an approved flat or roommate listing in the studio above to save a draft or schedule a post.'}
              </p>
              {queueTab !== 'published' && (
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
                      src={post.imageUrl}
                      alt={post.posterHeadline}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#6B1CD4] tabular-nums">
                        {post.listingCode} · {formatINR(post.monthlyRent)}/mo
                      </span>
                      <span className="text-[11px] font-semibold text-[#645E78]">
                        {post.status === 'scheduled'
                          ? `Scheduled · ${formatReadableDateTime(post.scheduledFor)}`
                          : post.status === 'published'
                            ? `Published · ${formatReadableDateTime(post.publishedAt)}`
                            : 'Draft'}
                      </span>
                    </div>

                    <p className="truncate text-xs font-bold text-[#18122B]">
                      {post.posterHeadline}
                    </p>

                    <p className="line-clamp-2 text-[11px] text-[#645E78]">
                      {post.caption}
                    </p>

                    {post.status === 'scheduled' && !connection.connected && (
                      <p className="text-[11px] font-medium text-amber-800">
                        Queued locally — auto-publish disabled until Instagram is connected.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleLoadPostIntoComposer(post)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#18122B] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      {post.status === 'scheduled' && (
                        <button
                          type="button"
                          onClick={() => handleMoveToDraft(post.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#645E78] hover:text-[#18122B]"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>Move to Draft</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        aria-label={`Delete ${post.listingCode} post`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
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

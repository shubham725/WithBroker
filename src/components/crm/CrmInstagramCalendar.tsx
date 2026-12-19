import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Image as ImageIcon,
  Layers,
  List,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  InstagramPostRecord,
  InstagramPostStatus,
  InstagramSelectableListing,
} from '../../utils/instagramMarketing';
import type { InstagramExtendedPostType } from '../../utils/instagramReels';
import {
  DEFAULT_MISSED_GRACE_MINUTES,
  DEFAULT_PUNE_SUGGESTED_WINDOWS,
  SUGGESTED_WINDOWS_DISCLAIMER,
  buildWeeklyContentPlanDrafts,
  canSchedulePostType,
  formatIstDisplay,
  formatIstTimeOnly,
  formatUtcDisplay,
  getIstDateKey,
  getIstParts,
  getNextSuggestedWindowsUtc,
  isScheduleMissedOrDelayed,
  istDateTimeLocalToUtcIso,
  utcIsoToIstDateTimeLocal,
  type SuggestedPostingWindow,
  type WeeklyPlanDraftSuggestion,
} from '../../utils/instagramScheduling';

interface SchedulerRunSummary {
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
}

interface SchedulerAlertSummary {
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

interface SchedulerHealthResponse {
  enabled: boolean;
  cronSecretConfigured: boolean;
  runnerStrategy: string;
  precisionNotice: string;
  r2Configured: boolean;
  nextExpectedRunUtc: string | null;
  lastRun: SchedulerRunSummary | null;
  counts: {
    pending: number;
    processing: number;
    published: number;
    failed: number;
    cancelled: number;
    missed: number;
    unackedAlerts: number;
  };
  account: {
    connected: boolean;
    username: string | null;
    status: string;
    expiresAt: string | null;
    tokenExpired: boolean;
    canPublish: boolean;
  };
  recentRuns: SchedulerRunSummary[];
  alerts: SchedulerAlertSummary[];
}

interface CrmInstagramCalendarProps {
  posts: InstagramPostRecord[];
  eligibleListings: InstagramSelectableListing[];
  resolveAdminToken: () => Promise<string | null>;
  onPostsChanged: () => Promise<void> | void;
  onEditPost: (post: InstagramPostRecord) => void;
  onCreateDraftFromPlan?: (suggestion: WeeklyPlanDraftSuggestion) => void;
  onNotify?: (message: string) => void;
}

type CalendarViewMode = 'month' | 'week' | 'list';

const STATUS_BADGE_MAP: Record<InstagramPostStatus, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  scheduled: { label: 'Scheduled', cls: 'bg-[#F4EEFE] text-[#6B1CD4] border-[#DDD0F9]' },
  processing: { label: 'Processing', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  publishing: { label: 'Publishing', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  published: { label: 'Published', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  failed: { label: 'Failed / Paused', cls: 'bg-red-50 text-red-700 border-red-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-zinc-100 text-zinc-600 border-zinc-200' },
};

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getPostType(post: InstagramPostRecord): InstagramExtendedPostType {
  const raw = (post as unknown as { postType?: string }).postType;
  if (raw === 'carousel' || raw === 'reel') return raw;
  return 'single';
}

function getPostPreviewThumb(post: InstagramPostRecord): string {
  const extended = post as unknown as {
    posterUrl?: string | null;
    imageUrl?: string;
    carouselConfig?: { slides?: Array<{ previewUrl?: string; sourceImageUrl?: string }> } | null;
    reelConfig?: { coverUrl?: string | null } | null;
  };
  return (
    extended.posterUrl ||
    extended.reelConfig?.coverUrl ||
    extended.carouselConfig?.slides?.[0]?.previewUrl ||
    extended.carouselConfig?.slides?.[0]?.sourceImageUrl ||
    extended.imageUrl ||
    ''
  );
}

function getPostCalendarIso(post: InstagramPostRecord): string | null {
  if (post.status === 'published' && post.publishedAt) return post.publishedAt;
  if (post.scheduledFor) return post.scheduledFor;
  return post.updatedAt || post.createdAt || null;
}

export const CrmInstagramCalendar: React.FC<CrmInstagramCalendarProps> = ({
  posts,
  eligibleListings,
  resolveAdminToken,
  onPostsChanged,
  onEditPost,
  onCreateDraftFromPlan,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [cursorIst, setCursorIst] = useState(() => {
    const p = getIstParts(Date.now());
    return { year: p.year, month: p.month, day: p.day };
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InstagramPostStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | InstagramExtendedPostType>('all');

  // Server health state
  const [health, setHealth] = useState<SchedulerHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  // Schedule modal state
  const [modalPost, setModalPost] = useState<InstagramPostRecord | null>(null);
  const [scheduleInputIst, setScheduleInputIst] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Configurable Pune starting windows
  const [windows, setWindows] = useState<SuggestedPostingWindow[]>(DEFAULT_PUNE_SUGGESTED_WINDOWS);
  const [showWindowsPanel, setShowWindowsPanel] = useState(false);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlanDraftSuggestion[] | null>(null);

  const todayIstKey = useMemo(() => getIstDateKey(Date.now()), []);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setHealthError('Admin session required to load scheduler health.');
        return;
      }
      const res = await fetch('/api/instagram/schedule', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setHealthError(json.error || 'Could not load scheduler health.');
        return;
      }
      setHealth(json.health as SchedulerHealthResponse);
    } catch {
      setHealthError('Unable to reach /api/instagram/schedule.');
    } finally {
      setHealthLoading(false);
    }
  }, [resolveAdminToken]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (statusFilter !== 'all' && post.status !== statusFilter) return false;
      if (typeFilter !== 'all' && getPostType(post) !== typeFilter) return false;
      if (!q) return true;
      return (
        post.listingCode.toLowerCase().includes(q) ||
        post.listingTitle.toLowerCase().includes(q) ||
        post.caption.toLowerCase().includes(q)
      );
    });
  }, [posts, searchQuery, statusFilter, typeFilter]);

  const postsByIstDate = useMemo(() => {
    const map = new Map<string, InstagramPostRecord[]>();
    for (const post of filteredPosts) {
      const iso = getPostCalendarIso(post);
      if (!iso) continue;
      const key = getIstDateKey(iso);
      if (!key) continue;
      const existing = map.get(key) ?? [];
      existing.push(post);
      map.set(key, existing);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const ta = Date.parse(getPostCalendarIso(a) || '') || 0;
        const tb = Date.parse(getPostCalendarIso(b) || '') || 0;
        return ta - tb;
      });
    }
    return map;
  }, [filteredPosts]);

  const upcomingScheduled = useMemo(() => {
    return posts
      .filter((p) => p.status === 'scheduled' && p.scheduledFor)
      .sort((a, b) => Date.parse(a.scheduledFor || '') - Date.parse(b.scheduledFor || ''));
  }, [posts]);

  const suggestedSlots = useMemo(() => {
    const occupied = posts
      .filter((p) => p.status === 'scheduled' && p.scheduledFor)
      .map((p) => p.scheduledFor!);
    return getNextSuggestedWindowsUtc({
      windows,
      count: 6,
      existingScheduledUtcIsos: occupied,
    });
  }, [windows, posts]);

  const monthCells = useMemo(() => {
    const firstUtc = Date.UTC(cursorIst.year, cursorIst.month - 1, 1);
    const startDow = new Date(firstUtc).getUTCDay();
    const daysInMonth = new Date(Date.UTC(cursorIst.year, cursorIst.month, 0)).getUTCDate();
    const cells: Array<{ dateKey: string; day: number; inMonth: boolean }> = [];

    // Leading days from previous month
    const prevMonthDays = new Date(Date.UTC(cursorIst.year, cursorIst.month - 1, 0)).getUTCDate();
    for (let i = startDow - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const prevDate = new Date(Date.UTC(cursorIst.year, cursorIst.month - 2, d));
      const y = prevDate.getUTCFullYear();
      const m = String(prevDate.getUTCMonth() + 1).padStart(2, '0');
      cells.push({
        dateKey: `${y}-${m}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: false,
      });
    }
    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateKey: `${cursorIst.year}-${String(cursorIst.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: true,
      });
    }
    // Trailing days to complete 6 or 5 rows
    while (cells.length % 7 !== 0) {
      const offset = cells.length - (startDow + daysInMonth) + 1;
      const nextDate = new Date(Date.UTC(cursorIst.year, cursorIst.month, offset));
      const y = nextDate.getUTCFullYear();
      const m = String(nextDate.getUTCMonth() + 1).padStart(2, '0');
      cells.push({
        dateKey: `${y}-${m}-${String(nextDate.getUTCDate()).padStart(2, '0')}`,
        day: nextDate.getUTCDate(),
        inMonth: false,
      });
    }
    return cells;
  }, [cursorIst.year, cursorIst.month]);

  const weekCells = useMemo(() => {
    const baseUtc = Date.UTC(cursorIst.year, cursorIst.month - 1, cursorIst.day);
    const dow = new Date(baseUtc).getUTCDay();
    const startUtc = baseUtc - dow * 86_400_000;
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startUtc + i * 86_400_000);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = d.getUTCDate();
      return {
        dateKey: `${y}-${m}-${String(day).padStart(2, '0')}`,
        day,
        monthShort: MONTHS_LONG[d.getUTCMonth()].slice(0, 3),
        weekday: WEEKDAYS_SHORT[i],
      };
    });
  }, [cursorIst]);

  const openScheduleModal = (post: InstagramPostRecord) => {
    setModalPost(post);
    setActionError(null);
    const existingIst = post.scheduledFor ? utcIsoToIstDateTimeLocal(post.scheduledFor) : null;
    const defaultIst =
      existingIst ||
      (suggestedSlots[0] ? utcIsoToIstDateTimeLocal(suggestedSlots[0].scheduledForUtcIso) : null) ||
      utcIsoToIstDateTimeLocal(new Date(Date.now() + 2 * 3600_000).toISOString()) ||
      '';
    setScheduleInputIst(defaultIst);
    setScheduleNote((post as unknown as { scheduleNote?: string | null }).scheduleNote || '');
  };

  const handleSaveSchedule = async () => {
    if (!modalPost) return;
    setActionError(null);
    const utcIso = istDateTimeLocalToUtcIso(scheduleInputIst);
    if (!utcIso) {
      setActionError('Please enter a valid date and time in IST.');
      return;
    }

    const postType = getPostType(modalPost);
    const reelUrl = (modalPost as unknown as { reelConfig?: { publicVideoUrl?: string | null } }).reelConfig
      ?.publicVideoUrl;
    const check = canSchedulePostType({
      postType,
      r2Configured: Boolean(health?.r2Configured),
      publicVideoUrl: reelUrl || null,
    });
    if (!check.allowed) {
      setActionError(check.reason);
      return;
    }

    setActionBusy(true);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setActionError('Admin session expired. Sign in again.');
        return;
      }
      const res = await fetch('/api/instagram/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: modalPost.status === 'scheduled' ? 'reschedule' : 'schedule',
          postId: modalPost.id,
          scheduledFor: utcIso,
          scheduleNote,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setActionError(json.error || 'Could not schedule this post.');
        return;
      }
      onNotify?.(`Scheduled ${modalPost.listingCode} for ${formatIstDisplay(utcIso)}`);
      setModalPost(null);
      await onPostsChanged();
      await loadHealth();
    } catch {
      setActionError('Network error while saving schedule.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelSchedule = async (post: InstagramPostRecord) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setActionError('Admin session expired.');
        return;
      }
      const res = await fetch('/api/instagram/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'cancel',
          postId: post.id,
          reason: 'Cancelled from Content Calendar by admin.',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setActionError(json.error || 'Could not cancel scheduled post.');
        return;
      }
      onNotify?.(`Cancelled schedule for ${post.listingCode}.`);
      setModalPost(null);
      await onPostsChanged();
      await loadHealth();
    } catch {
      setActionError('Network error while cancelling schedule.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      const token = await resolveAdminToken();
      if (!token) return;
      const res = await fetch('/api/instagram/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'ack-alert', alertId }),
      });
      if (res.ok) {
        await loadHealth();
      }
    } catch {
      // Non-fatal
    }
  };

  const handleGenerateWeeklyPlan = () => {
    const plan = buildWeeklyContentPlanDrafts({
      listings: eligibleListings.map((l) => ({
        listingKind: l.kind,
        listingCode: l.code,
        title: l.title,
        locality: l.locality,
        monthlyRent: l.monthlyRent,
        deposit: l.deposit,
        propertyType: l.propertyType || l.subtitle || 'Rental',
        available: true,
        imageUrl: l.images[0] || '',
        photoCount: l.images.length,
      })),
      existingPosts: posts.map((p) => ({
        listingCode: p.listingCode,
        status: p.status,
        createdAt: p.createdAt,
        publishedAt: p.publishedAt,
        scheduledFor: p.scheduledFor,
      })),
      windows,
      maxPosts: 5,
    });
    setWeeklyPlan(plan);
  };

  const stepCalendar = (direction: -1 | 1) => {
    setCursorIst((prev) => {
      if (viewMode === 'week') {
        const next = new Date(Date.UTC(prev.year, prev.month - 1, prev.day + direction * 7));
        return {
          year: next.getUTCFullYear(),
          month: next.getUTCMonth() + 1,
          day: next.getUTCDate(),
        };
      }
      const next = new Date(Date.UTC(prev.year, prev.month - 1 + direction, 1));
      return {
        year: next.getUTCFullYear(),
        month: next.getUTCMonth() + 1,
        day: 1,
      };
    });
  };

  const jumpToToday = () => {
    const p = getIstParts(Date.now());
    setCursorIst({ year: p.year, month: p.month, day: p.day });
  };

  const renderTypeIcon = (postType: InstagramExtendedPostType) => {
    if (postType === 'reel') return <Film className="h-3 w-3 shrink-0" aria-hidden="true" />;
    if (postType === 'carousel') return <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />;
    return <ImageIcon className="h-3 w-3 shrink-0" aria-hidden="true" />;
  };

  return (
    <div className="space-y-5" data-testid="instagram-calendar-workspace">
      {/* 1. Scheduler Health Dashboard */}
      <div className="rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-sm font-bold text-[#18122B]">
                Scheduler Health Dashboard
              </h4>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  health?.enabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {health?.enabled ? 'Live Scheduler Enabled' : 'Disabled by Default (Safe Mode)'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#645E78]">
              {health?.precisionNotice ||
                'Free-tier GitHub Actions runs every ~30 minutes (:13 and :43 UTC) with best-effort delivery. Live automation stays off until explicitly enabled.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={healthLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DDD0F9] bg-white px-3 text-xs font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE] disabled:opacity-60 shrink-0"
          >
            {healthLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Refresh Health</span>
          </button>
        </div>

        {healthError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{healthError}</span>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Pending', value: health?.counts.pending ?? upcomingScheduled.length, tone: 'text-[#6B1CD4]' },
            { label: 'Published', value: health?.counts.published ?? posts.filter((p) => p.status === 'published').length, tone: 'text-emerald-700' },
            { label: 'Failed / Paused', value: health?.counts.failed ?? posts.filter((p) => p.status === 'failed').length, tone: 'text-red-600' },
            {
              label: 'Missed / Delayed',
              value:
                health?.counts.missed ??
                posts.filter((p) => isScheduleMissedOrDelayed(p, Date.now(), DEFAULT_MISSED_GRACE_MINUTES)).length,
              tone: 'text-amber-700',
            },
            { label: 'Account', value: health?.account.connected ? `@${health.account.username || 'with_brokers'}` : 'Offline', tone: health?.account.connected ? 'text-emerald-700' : 'text-red-600' },
            { label: 'Reel Host (R2)', value: health?.r2Configured ? 'Ready' : 'Not set', tone: health?.r2Configured ? 'text-emerald-700' : 'text-slate-600' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-[#ECE8F6] bg-white px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#645E78]">
                {item.label}
              </p>
              <p className={`mt-0.5 truncate text-sm font-bold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-[#645E78] sm:grid-cols-2">
          <div className="rounded-xl border border-[#ECE8F6] bg-white px-3 py-2">
            <span className="font-semibold text-[#18122B]">Last Run: </span>
            {health?.lastRun
              ? `${formatIstDisplay(health.lastRun.startedAt)} · ${health.lastRun.status} (${health.lastRun.publishedCount} published, ${health.lastRun.pausedCount} paused)`
              : 'No scheduler executions recorded yet.'}
          </div>
          <div className="rounded-xl border border-[#ECE8F6] bg-white px-3 py-2">
            <span className="font-semibold text-[#18122B]">Next Expected Run: </span>
            {health?.enabled && health?.nextExpectedRunUtc
              ? `${formatIstDisplay(health.nextExpectedRunUtc)} (${formatUtcDisplay(health.nextExpectedRunUtc)})`
              : 'Paused until INSTAGRAM_SCHEDULER_ENABLED=true'}
          </div>
        </div>

        {/* Unacknowledged Alerts */}
        {health && health.alerts.filter((a) => !a.acknowledgedAt).length > 0 && (
          <div className="mt-3 space-y-1.5">
            {health.alerts
              .filter((a) => !a.acknowledgedAt)
              .slice(0, 4)
              .map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <div>
                      <span className="font-semibold">{alert.code}</span>
                      <span className="mx-1.5">·</span>
                      <span>{alert.message}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAcknowledgeAlert(alert.id)}
                    className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              ))}
          </div>
        )}

        {/* Recent Execution Logs */}
        {health && health.recentRuns.length > 0 && (
          <details className="mt-3 rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs">
            <summary className="cursor-pointer font-semibold text-[#18122B]">
              Recent Scheduler Execution Logs ({health.recentRuns.length})
            </summary>
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {health.recentRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#FAF9FE] px-2.5 py-1.5 text-[11px] text-[#645E78]"
                >
                  <span className="font-medium text-[#18122B]">
                    {formatIstDisplay(run.startedAt)} · {run.triggerSource}
                  </span>
                  <span className="tabular-nums">
                    {run.status} · due {run.dueCount} · published {run.publishedCount} · paused {run.pausedCount} · failed {run.failedCount}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {/* 2. Smart Posting Windows & Weekly Draft Plan */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold text-[#18122B]">
            <Sparkles className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
            Smart Posting Windows (Pune IST) & Weekly Draft Plan
          </p>
          <p className="mt-0.5 text-[11px] text-[#645E78]">{SUGGESTED_WINDOWS_DISCLAIMER}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowWindowsPanel((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DDD0F9] bg-[#F4EEFE] px-3 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD]"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showWindowsPanel ? 'Hide Windows' : 'Configure Windows'}</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateWeeklyPlan}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-3.5 text-xs font-semibold text-white hover:bg-[#5412AD]"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Plan Weekly Drafts</span>
          </button>
        </div>
      </div>

      {showWindowsPanel && (
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4 md:grid-cols-3">
          {windows.map((win) => (
            <div key={win.id} className="rounded-xl border border-[#ECE8F6] bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#18122B]">
                  <input
                    type="checkbox"
                    checked={win.enabled}
                    onChange={(e) =>
                      setWindows((prev) =>
                        prev.map((w) => (w.id === win.id ? { ...w, enabled: e.target.checked } : w))
                      )
                    }
                    className="h-3.5 w-3.5 rounded border-[#DDD0F9] text-[#6B1CD4]"
                  />
                  {win.label}
                </label>
                <input
                  type="time"
                  value={`${String(win.hourIst).padStart(2, '0')}:${String(win.minuteIst).padStart(2, '0')}`}
                  onChange={(e) => {
                    const [hh, mm] = e.target.value.split(':').map(Number);
                    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return;
                    setWindows((prev) =>
                      prev.map((w) => (w.id === win.id ? { ...w, hourIst: hh, minuteIst: mm } : w))
                    );
                  }}
                  className="rounded-lg border border-[#DDD0F9] px-2 py-1 text-xs font-semibold text-[#18122B]"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-[#645E78]">{win.audienceNote}</p>
            </div>
          ))}
        </div>
      )}

      {weeklyPlan && (
        <div className="rounded-2xl border border-[#DDD0F9] bg-[#F4EEFE]/50 p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-[#18122B]">
                Suggested Weekly Draft Plan ({weeklyPlan.length} drafts — requires admin approval)
              </h4>
              <p className="text-[11px] text-[#645E78]">
                Selected from available listings not posted recently. Nothing is scheduled or published automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWeeklyPlan(null)}
              className="rounded-lg p-1 text-[#645E78] hover:bg-white"
              aria-label="Close weekly plan"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {weeklyPlan.length === 0 ? (
            <p className="mt-3 text-xs text-[#645E78]">
              No eligible available listings found outside the recent 14-day cooldown window.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {weeklyPlan.map((item) => (
                <div
                  key={`${item.listingCode}-${item.suggestedForUtcIso}`}
                  className="flex flex-col justify-between rounded-xl border border-[#ECE8F6] bg-white p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#6B1CD4]">{item.listingCode}</span>
                      <span className="rounded-full bg-[#F4EEFE] px-2 py-0.5 font-semibold capitalize text-[#6B1CD4]">
                        {item.recommendedPostType}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-[#18122B]">{item.title}</p>
                    <p className="text-[11px] text-[#645E78]">
                      {item.locality} · ₹{item.monthlyRent.toLocaleString('en-IN')}/mo
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-[#6B1CD4]">
                      Suggested: {item.suggestedIstDisplay}
                    </p>
                  </div>
                  {onCreateDraftFromPlan && (
                    <button
                      type="button"
                      onClick={() => onCreateDraftFromPlan(item)}
                      className="mt-2.5 inline-flex h-8 w-full items-center justify-center rounded-lg border border-[#DDD0F9] bg-[#F4EEFE] text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD]"
                    >
                      Open in Composer (Draft)
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Calendar Controls, Search & Filters */}
      <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl bg-[#F4EEFE] p-1">
              {[
                { id: 'month' as const, label: 'Month', icon: Calendar },
                { id: 'week' as const, label: 'Week', icon: CalendarClock },
                { id: 'list' as const, label: 'List', icon: List },
              ].map((v) => {
                const Icon = v.icon;
                const active = viewMode === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setViewMode(v.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active ? 'bg-white text-[#6B1CD4] shadow-2xs' : 'text-[#645E78] hover:text-[#18122B]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {v.label}
                  </button>
                );
              })}
            </div>

            {viewMode !== 'list' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepCalendar(-1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ECE8F6] text-[#18122B] hover:bg-[#F4EEFE]"
                  aria-label="Previous period"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[130px] text-center text-xs font-bold text-[#18122B]">
                  {MONTHS_LONG[cursorIst.month - 1]} {cursorIst.year}
                </span>
                <button
                  type="button"
                  onClick={() => stepCalendar(1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ECE8F6] text-[#18122B] hover:bg-[#F4EEFE]"
                  aria-label="Next period"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="ml-1 rounded-lg border border-[#DDD0F9] px-2.5 py-1 text-[11px] font-semibold text-[#6B1CD4] hover:bg-[#F4EEFE]"
                >
                  Today (IST)
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#645E78]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search listing or caption..."
                className="h-9 w-44 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] pl-8 pr-3 text-xs text-[#18122B] focus:border-[#6B1CD4] focus:outline-none sm:w-52"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InstagramPostStatus)}
              className="h-9 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-xs font-medium text-[#18122B]"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="processing">Processing</option>
              <option value="published">Published</option>
              <option value="failed">Failed / Paused</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | InstagramExtendedPostType)}
              className="h-9 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-xs font-medium text-[#18122B]"
            >
              <option value="all">All formats</option>
              <option value="single">Single Image</option>
              <option value="carousel">Carousel</option>
              <option value="reel">Reel</option>
            </select>
          </div>
        </div>

        {/* Monthly Grid View */}
        {viewMode === 'month' && (
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[680px]">
              <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[11px] font-bold uppercase tracking-wide text-[#645E78]">
                {WEEKDAYS_SHORT.map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthCells.map((cell) => {
                  const items = postsByIstDate.get(cell.dateKey) || [];
                  const isToday = cell.dateKey === todayIstKey;
                  return (
                    <div
                      key={cell.dateKey}
                      className={`min-h-[96px] rounded-xl border p-1.5 ${
                        isToday
                          ? 'border-[#6B1CD4] bg-[#F4EEFE]/40'
                          : cell.inMonth
                            ? 'border-[#ECE8F6] bg-white'
                            : 'border-[#F2EFFA] bg-[#FAF9FE] opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between px-1">
                        <span
                          className={`text-[11px] font-bold tabular-nums ${
                            isToday ? 'text-[#6B1CD4]' : 'text-[#18122B]'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {isToday && (
                          <span className="rounded bg-[#6B1CD4] px-1 text-[9px] font-bold text-white">
                            TODAY
                          </span>
                        )}
                      </div>
                      <div className="mt-1 space-y-1">
                        {items.slice(0, 3).map((post) => {
                          const pType = getPostType(post);
                          const missed = isScheduleMissedOrDelayed(post);
                          return (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => openScheduleModal(post)}
                              className={`flex w-full items-center gap-1 rounded-lg border px-1.5 py-1 text-left text-[10px] font-semibold transition-colors hover:border-[#6B1CD4] ${
                                missed
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : STATUS_BADGE_MAP[post.status].cls
                              }`}
                            >
                              {renderTypeIcon(pType)}
                              <span className="truncate">{post.listingCode}</span>
                            </button>
                          );
                        })}
                        {items.length > 3 && (
                          <p className="px-1 text-[10px] font-semibold text-[#645E78]">
                            +{items.length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Weekly View */}
        {viewMode === 'week' && (
          <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-7">
            {weekCells.map((cell) => {
              const items = postsByIstDate.get(cell.dateKey) || [];
              const isToday = cell.dateKey === todayIstKey;
              return (
                <div
                  key={cell.dateKey}
                  className={`min-h-[150px] rounded-xl border p-2.5 ${
                    isToday ? 'border-[#6B1CD4] bg-[#F4EEFE]/40' : 'border-[#ECE8F6] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#F2EFFA] pb-1.5">
                    <span className="text-[11px] font-bold text-[#645E78]">{cell.weekday}</span>
                    <span className={`text-xs font-bold ${isToday ? 'text-[#6B1CD4]' : 'text-[#18122B]'}`}>
                      {cell.day} {cell.monthShort}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {items.length === 0 ? (
                      <p className="text-[10px] text-[#645E78]/70">No posts</p>
                    ) : (
                      items.map((post) => {
                        const pType = getPostType(post);
                        const iso = getPostCalendarIso(post);
                        return (
                          <button
                            key={post.id}
                            type="button"
                            onClick={() => openScheduleModal(post)}
                            className={`w-full rounded-lg border p-1.5 text-left text-[10px] hover:border-[#6B1CD4] ${STATUS_BADGE_MAP[post.status].cls}`}
                          >
                            <div className="flex items-center gap-1 font-bold">
                              {renderTypeIcon(pType)}
                              <span className="truncate">{post.listingCode}</span>
                            </div>
                            <p className="mt-0.5 truncate opacity-85">
                              {formatIstTimeOnly(iso)}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* List View */}
        {viewMode === 'list' && (
          <div className="mt-4 space-y-2">
            {filteredPosts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DDD0F9] bg-[#FAF9FE] py-10 text-center text-xs text-[#645E78]">
                No posts match your current calendar filters.
              </div>
            ) : (
              filteredPosts
                .slice()
                .sort((a, b) => {
                  const ta = Date.parse(getPostCalendarIso(a) || '') || 0;
                  const tb = Date.parse(getPostCalendarIso(b) || '') || 0;
                  return tb - ta;
                })
                .map((post) => {
                  const pType = getPostType(post);
                  const thumb = getPostPreviewThumb(post);
                  const missed = isScheduleMissedOrDelayed(post);
                  const reelBlocked =
                    pType === 'reel' &&
                    !canSchedulePostType({
                      postType: 'reel',
                      r2Configured: Boolean(health?.r2Configured),
                      publicVideoUrl: (post as unknown as { reelConfig?: { publicVideoUrl?: string | null } }).reelConfig
                        ?.publicVideoUrl,
                    }).allowed;
                  return (
                    <div
                      key={post.id}
                      className="flex flex-col gap-3 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg border border-[#ECE8F6] bg-white">
                          {thumb ? (
                            <img src={thumb} alt={post.listingTitle} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#645E78]">
                              {renderTypeIcon(pType)}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[#18122B]">{post.listingCode}</span>
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#DDD0F9] bg-white px-2 py-0.5 text-[10px] font-semibold capitalize text-[#6B1CD4]">
                              {renderTypeIcon(pType)}
                              {pType}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                STATUS_BADGE_MAP[post.status].cls
                              }`}
                            >
                              {STATUS_BADGE_MAP[post.status].label}
                            </span>
                            {missed && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Delayed
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#645E78]">{post.listingTitle}</p>
                          <p className="mt-0.5 text-[11px] font-medium text-[#6B1CD4]">
                            {post.scheduledFor
                              ? `Scheduled: ${formatIstDisplay(post.scheduledFor)}`
                              : post.publishedAt
                                ? `Published: ${formatIstDisplay(post.publishedAt)}`
                                : 'Not scheduled yet'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditPost(post)}
                          className="h-8 rounded-lg border border-[#ECE8F6] bg-white px-2.5 text-[11px] font-semibold text-[#18122B] hover:bg-[#F4EEFE]"
                        >
                          Edit
                        </button>
                        {post.status !== 'published' && post.status !== 'processing' && post.status !== 'publishing' && (
                          <button
                            type="button"
                            disabled={reelBlocked}
                            title={
                              reelBlocked
                                ? 'Reel scheduling requires Cloudflare R2 or a verified public HTTPS .mp4 URL'
                                : undefined
                            }
                            onClick={() => openScheduleModal(post)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#6B1CD4] px-3 text-[11px] font-semibold text-white hover:bg-[#5412AD] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{post.status === 'scheduled' ? 'Reschedule' : 'Schedule'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        )}
      </div>

      {/* 4. Schedule / Reschedule / Cancel Modal */}
      {modalPost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Schedule Instagram Post"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#ECE8F6] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#F2EFFA] pb-3">
              <div>
                <h4 className="font-display text-base font-bold text-[#18122B]">
                  {modalPost.status === 'scheduled' ? 'Manage Scheduled Post' : 'Schedule Approved Post'}
                </h4>
                <p className="text-xs text-[#645E78]">
                  {modalPost.listingCode} · {getPostType(modalPost).toUpperCase()} · Displayed in IST (stored in UTC)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalPost(null)}
                className="rounded-lg p-1 text-[#645E78] hover:bg-[#F4EEFE]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#18122B]">
                  Publish Date & Time (IST — Asia/Kolkata)
                </label>
                <input
                  type="datetime-local"
                  value={scheduleInputIst}
                  onChange={(e) => setScheduleInputIst(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DDD0F9] bg-[#FAF9FE] px-3 text-xs font-medium text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                />
                {istDateTimeLocalToUtcIso(scheduleInputIst) && (
                  <p className="mt-1 text-[11px] text-[#645E78]">
                    Stored UTC: {formatUtcDisplay(istDateTimeLocalToUtcIso(scheduleInputIst))}
                  </p>
                )}
              </div>

              {suggestedSlots.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-[#645E78]">
                    Quick Pune Starting Windows (manual override allowed):
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {suggestedSlots.slice(0, 4).map((slot) => (
                      <button
                        key={slot.scheduledForUtcIso}
                        type="button"
                        onClick={() =>
                          setScheduleInputIst(utcIsoToIstDateTimeLocal(slot.scheduledForUtcIso) || '')
                        }
                        className="rounded-lg border border-[#DDD0F9] bg-[#F4EEFE] px-2 py-1 text-[10px] font-semibold text-[#6B1CD4] hover:bg-[#EAE0FD]"
                      >
                        {slot.istDisplay}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#18122B]">
                  Internal Note (optional)
                </label>
                <input
                  type="text"
                  value={scheduleNote}
                  onChange={(e) => setScheduleNote(e.target.value)}
                  placeholder="e.g., Weekend flat-hunt push"
                  maxLength={280}
                  className="mt-1 h-9 w-full rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 text-xs text-[#18122B]"
                />
              </div>

              {!health?.enabled && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    The live scheduler is currently disabled. This post will be safely queued in the calendar and will NOT publish until INSTAGRAM_SCHEDULER_ENABLED=true is enabled.
                  </span>
                </div>
              )}

              {actionError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2EFFA] pt-3">
              {modalPost.status === 'scheduled' ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleCancelSchedule(modalPost)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                >
                  <Ban className="h-3.5 w-3.5" />
                  Cancel Schedule
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalPost(null)}
                  className="h-9 rounded-xl border border-[#ECE8F6] px-3 text-xs font-semibold text-[#645E78] hover:bg-[#FAF9FE]"
                >
                  Close
                </button>
                {modalPost.status !== 'published' && modalPost.status !== 'processing' && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleSaveSchedule()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 text-xs font-semibold text-white hover:bg-[#5412AD] disabled:opacity-60"
                  >
                    {actionBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>{modalPost.status === 'scheduled' ? 'Save Reschedule' : 'Confirm Schedule'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Building2,
  CalendarClock,
  CalendarPlus,
  Handshake,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AdminPropertyRecord } from '../../types/property';
import type {
  CrmDatePreset,
  CrmDateRange,
  CrmNavSection,
} from '../../types/crm';
import type { CrmFullDataset } from '../../lib/crmRepo';
import {
  aggregateRevenueSummary,
  buildWhatsAppCrmLink,
  classifyTaskTiming,
  computePuneDemandIntelligence,
  countUpcomingSiteVisits,
  formatPaiseInr,
  isWithinDateRange,
  resolveDateBounds,
} from '../../utils/crmLogic';
import {
  buildRealLeadTrendSeries,
  computeExecutivePipeline,
  computePeriodDeltaPercent,
  countSuccessfulRentals,
  getCompactStageLabel,
  getInitials,
  type LeadTrendPoint,
} from '../../utils/crmDashboardStats';
import { WhatsAppIcon } from '../WhatsAppButton';

export type CrmQuickActionKind = 'lead' | 'property' | 'followup' | 'deal';

interface CrmDashboardOverviewProps {
  mode: 'dashboard' | 'live-activity' | 'performance';
  crm: CrmFullDataset;
  properties: AdminPropertyRecord[];
  roommateCount: number;
  pendingRoommateCount: number;
  dateRange: CrmDateRange;
  onChangeDateRange: (next: CrmDateRange) => void;
  onNavigate: (section: CrmNavSection) => void;
  onQuickAction?: (action: CrmQuickActionKind) => void;
}

const DATE_PRESETS: Array<{ id: CrmDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'all', label: 'All Time' },
];

const AVATAR_TONES = [
  'bg-[#EFE8FF] text-[#6D28D9]',
  'bg-[#FCE7F3] text-[#BE185D]',
  'bg-[#FEF3C7] text-[#B45309]',
  'bg-[#E0F2FE] text-[#0369A1]',
];

function buildSmoothSvgPaths(points: LeadTrendPoint[], width: number, height: number, padX: number, padTop: number, padBottom: number) {
  if (points.length === 0) return { linePath: '', areaPath: '', lastPoint: null as { x: number; y: number } | null };

  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(1, ...points.map((p) => p.count));
  const baselineY = height - padBottom;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padX + plotW / 2 : padX + (idx / (points.length - 1)) * plotW;
    const y = baselineY - (p.count / maxVal) * plotH;
    return { x, y };
  });

  if (coords.length === 1) {
    const c = coords[0];
    return {
      linePath: `M ${padX} ${c.y} L ${width - padX} ${c.y}`,
      areaPath: `M ${padX} ${c.y} L ${width - padX} ${c.y} L ${width - padX} ${baselineY} L ${padX} ${baselineY} Z`,
      lastPoint: { x: width - padX, y: c.y },
    };
  }

  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    linePath += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  const last = coords[coords.length - 1];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  return { linePath, areaPath, lastPoint: last };
}

export const CrmDashboardOverview: React.FC<CrmDashboardOverviewProps> = ({
  mode,
  crm,
  properties,
  roommateCount,
  dateRange,
  onChangeDateRange,
  onNavigate,
  onQuickAction,
}) => {
  const bounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);

  const filteredEvents = useMemo(
    () => crm.analyticsEvents.filter((e) => isWithinDateRange(e.createdAt, bounds)),
    [crm.analyticsEvents, bounds]
  );
  const filteredLeads = useMemo(
    () => crm.leads.filter((l) => isWithinDateRange(l.createdAt, bounds)),
    [crm.leads, bounds]
  );
  const filteredDeals = useMemo(
    () => crm.deals.filter((d) => isWithinDateRange(d.createdAt, bounds)),
    [crm.deals, bounds]
  );
  const filteredExpenses = useMemo(
    () => crm.expenses.filter((e) => isWithinDateRange(e.createdAt, bounds)),
    [crm.expenses, bounds]
  );

  const uniqueSessions = useMemo(
    () => new Set(filteredEvents.map((e) => e.sessionId)).size,
    [filteredEvents]
  );
  const whatsappClicks = useMemo(
    () => filteredEvents.filter((e) => e.eventName === 'whatsapp_click').length,
    [filteredEvents]
  );

  const availableProps = useMemo(
    () => properties.filter((p) => p.workflowStatus === 'Available').length,
    [properties]
  );
  const pendingProps = useMemo(
    () => properties.filter((p) => p.workflowStatus === 'Pending').length,
    [properties]
  );
  const rentedProps = useMemo(
    () => properties.filter((p) => p.workflowStatus === 'Rented').length,
    [properties]
  );

  const overdueTasks = useMemo(
    () => crm.tasks.filter((t) => classifyTaskTiming(t) === 'overdue'),
    [crm.tasks]
  );
  const todayTasks = useMemo(
    () => crm.tasks.filter((t) => classifyTaskTiming(t) === 'today'),
    [crm.tasks]
  );
  const dueFollowUpsCount = overdueTasks.length + todayTasks.length;

  const upcomingVisits = useMemo(() => countUpcomingSiteVisits(crm.siteVisits), [crm.siteVisits]);
  const revSummary = useMemo(
    () => aggregateRevenueSummary(filteredDeals, filteredExpenses),
    [filteredDeals, filteredExpenses]
  );
  const puneDemand = useMemo(
    () => computePuneDemandIntelligence(filteredEvents, filteredLeads, crm.requirements, properties),
    [filteredEvents, filteredLeads, crm.requirements, properties]
  );

  // Real Executive Dashboard Derivations
  const pipeline = useMemo(() => computeExecutivePipeline(crm.leads), [crm.leads]);
  const leadsDelta = useMemo(
    () => computePeriodDeltaPercent(crm.leads, dateRange),
    [crm.leads, dateRange]
  );
  const dealsDelta = useMemo(
    () =>
      computePeriodDeltaPercent(
        crm.deals.filter((d) => d.dealStatus === 'Closed Won'),
        dateRange
      ),
    [crm.deals, dateRange]
  );
  const successfulRentals = useMemo(
    () => countSuccessfulRentals(filteredDeals, rentedProps),
    [filteredDeals, rentedProps]
  );
  const leadTrendSeries = useMemo(
    () => buildRealLeadTrendSeries(crm.leads, dateRange),
    [crm.leads, dateRange]
  );
  const recentLeads = useMemo(
    () =>
      [...crm.leads]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 4),
    [crm.leads]
  );

  // Date filter strip used inside Reports -> Live Activity & Performance
  const dateFilterBar = (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#ECE8F6] bg-white px-4 py-2.5">
      <div
        role="group"
        aria-label="Date range presets"
        className="flex flex-wrap items-center gap-0.5 rounded-xl bg-[#F5F3FB] p-1"
      >
        {DATE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChangeDateRange({ preset: p.id })}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
              dateRange.preset === p.id
                ? 'bg-white text-[#18122B] shadow-2xs'
                : 'text-[#645E78] hover:text-[#18122B]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5 text-xs">
        <input
          type="date"
          aria-label="Start date"
          value={dateRange.startDate || ''}
          onChange={(e) =>
            onChangeDateRange({
              preset: 'custom',
              startDate: e.target.value,
              endDate: dateRange.endDate,
            })
          }
          className="h-8 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-xs text-[#18122B] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
        />
        <span className="text-[#8B849E]">to</span>
        <input
          type="date"
          aria-label="End date"
          value={dateRange.endDate || ''}
          onChange={(e) =>
            onChangeDateRange({
              preset: 'custom',
              startDate: dateRange.startDate,
              endDate: e.target.value,
            })
          }
          className="h-8 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-xs text-[#18122B] focus:border-[#7C3AED] focus:bg-white focus:outline-none"
        />
      </div>
    </div>
  );

  // ─── Mode: Live Website Activity (Reports Sub-View) ─────────────────────────
  if (mode === 'live-activity') {
    const deviceCounts = filteredEvents.reduce(
      (acc, ev) => {
        acc[ev.deviceCategory] = (acc[ev.deviceCategory] || 0) + 1;
        return acc;
      },
      { mobile: 0, tablet: 0, desktop: 0 } as Record<string, number>
    );

    return (
      <div className="space-y-4">
        {dateFilterBar}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Unique Sessions</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {uniqueSessions}
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Total Tracked Events</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {filteredEvents.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Mobile / Desktop Split</p>
            <p className="mt-1.5 font-display text-lg font-bold text-[#18122B] tabular-nums">
              {deviceCounts.mobile} mob · {deviceCounts.desktop} desk
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">WhatsApp Clicks</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#6D28D9] tabular-nums">
              {whatsappClicks}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#ECE8F6] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#F2EFFA] px-5 py-3.5">
            <div>
              <h3 className="font-display text-sm font-bold text-[#18122B]">
                Live Website Event Stream
              </h3>
              <p className="text-xs text-[#645E78]">
                Real anonymous first-party activity on withbrokers.in.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#6D28D9] tabular-nums">
              {filteredEvents.length} events
            </span>
          </div>
          {filteredEvents.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#645E78]">
              No tracked website events in this date range yet.
            </div>
          ) : (
            <div className="divide-y divide-[#F2EFFA] max-h-[540px] overflow-y-auto">
              {filteredEvents.slice(0, 80).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs hover:bg-[#FAF9FE]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="rounded-md bg-[#F3EEFF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#6D28D9]">
                      {ev.eventName}
                    </span>
                    <span className="truncate font-medium text-[#18122B]">{ev.pagePath}</span>
                    {ev.propertyCode && (
                      <span className="text-[#645E78]">({ev.propertyCode})</span>
                    )}
                    {ev.locality && <span className="text-[#8B849E]">· {ev.locality}</span>}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#645E78] tabular-nums">
                    <span>
                      {ev.deviceCategory} / {ev.browserCategory}
                    </span>
                    <span>{new Date(ev.createdAt).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── Mode: Business Performance (Reports Sub-View) ──────────────────────────
  if (mode === 'performance') {
    const wonLeads = filteredLeads.filter((l) => l.stage === 'Closed Won').length;
    const lostLeads = filteredLeads.filter((l) => l.stage === 'Closed Lost').length;
    const conversionRate =
      filteredLeads.length > 0 ? Math.round((wonLeads / filteredLeads.length) * 100) : 0;
    const completedVisits = crm.siteVisits.filter((v) => v.status === 'Completed').length;

    return (
      <div className="space-y-4">
        {dateFilterBar}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Brokerage Collected</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700 tabular-nums">
              {formatPaiseInr(revSummary.totalReceivedPaise)}
            </p>
            <p className="mt-1 text-[11px] text-[#645E78]">
              Pending: {formatPaiseInr(revSummary.totalPendingPaise)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Net Business Income</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {formatPaiseInr(revSummary.netBusinessIncomePaise)}
            </p>
            <p className="mt-1 text-[11px] text-[#645E78]">
              Expenses: {formatPaiseInr(revSummary.totalExpensesPaise)} · Payouts:{' '}
              {formatPaiseInr(revSummary.totalBrokerPayoutsPaise)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Lead Conversion Rate</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#6D28D9] tabular-nums">
              {conversionRate}%
            </p>
            <p className="mt-1 text-[11px] text-[#645E78]">
              {wonLeads} won · {lostLeads} lost · {filteredLeads.length} total
            </p>
          </div>
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4">
            <p className="text-xs font-medium text-[#645E78]">Site Visits Completed</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#18122B] tabular-nums">
              {completedVisits}
            </p>
            <p className="mt-1 text-[11px] text-[#645E78]">
              {upcomingVisits} upcoming scheduled
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#18122B]">
              Inventory Health (Pune)
            </h3>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#F2EFFA] border-t border-[#F2EFFA] pt-3 text-center">
              <div className="py-2 sm:py-0 sm:px-2">
                <p className="text-[11px] font-medium text-[#645E78]">Available</p>
                <p className="mt-0.5 font-display text-xl font-bold text-emerald-700 tabular-nums">
                  {availableProps}
                </p>
              </div>
              <div className="py-2 sm:py-0 sm:px-2">
                <p className="text-[11px] font-medium text-[#645E78]">Pending</p>
                <p className="mt-0.5 font-display text-xl font-bold text-amber-700 tabular-nums">
                  {pendingProps}
                </p>
              </div>
              <div className="py-2 sm:py-0 sm:px-2">
                <p className="text-[11px] font-medium text-[#645E78]">Rented</p>
                <p className="mt-0.5 font-display text-xl font-bold text-[#6D28D9] tabular-nums">
                  {rentedProps}
                </p>
              </div>
              <div className="py-2 sm:py-0 sm:px-2">
                <p className="text-[11px] font-medium text-[#645E78]">Roommates</p>
                <p className="mt-0.5 font-display text-xl font-bold text-[#18122B] tabular-nums">
                  {roommateCount}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#ECE8F6] bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#18122B]">
              High-Demand / Low-Supply Opportunities
            </h3>
            <div className="mt-3 divide-y divide-[#F2EFFA]">
              {puneDemand
                .filter((p) => p.gapLabel === 'High Demand / Low Supply')
                .slice(0, 5)
                .map((area) => (
                  <div
                    key={area.locality}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <span className="font-semibold text-[#18122B]">{area.locality}</span>
                    <span className="font-medium text-amber-700 tabular-nums">
                      {area.tenantDemandCount} active demand · {area.availableSupply} available
                    </span>
                  </div>
                ))}
              {puneDemand.filter((p) => p.gapLabel === 'High Demand / Low Supply').length === 0 && (
                <p className="text-xs text-[#645E78] py-4">
                  No low-inventory shortage alerts yet. Locality demand gaps will appear here as leads grow.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Mode: Minimal Executive Dashboard (Reference-Matched Purple & White) ───
  const svgPaths = buildSmoothSvgPaths(leadTrendSeries, 480, 148, 12, 16, 18);
  const axisLabels = useMemo(() => {
    if (leadTrendSeries.length === 0) return [];
    if (leadTrendSeries.length <= 5) return leadTrendSeries.map((p) => p.label);
    const idxs = [
      0,
      Math.floor((leadTrendSeries.length - 1) * 0.25),
      Math.floor((leadTrendSeries.length - 1) * 0.5),
      Math.floor((leadTrendSeries.length - 1) * 0.75),
      leadTrendSeries.length - 1,
    ];
    return Array.from(new Set(idxs)).map((i) => leadTrendSeries[i].label);
  }, [leadTrendSeries]);

  const pipelineStages = [
    {
      label: 'New',
      mobileLabel: 'New',
      count: pipeline.newCount,
      bg: 'bg-[#EFE8FF]',
      labelColor: 'text-[#5B21B6]',
      countColor: 'text-[#18122B]',
      isFirst: true,
    },
    {
      label: 'Contacted',
      mobileLabel: 'Contacted',
      count: pipeline.contactedCount,
      bg: 'bg-[#E0F2FE]',
      labelColor: 'text-[#0369A1]',
      countColor: 'text-[#18122B]',
      isFirst: false,
    },
    {
      label: 'Site Visit',
      mobileLabel: 'Visit',
      count: pipeline.siteVisitCount,
      bg: 'bg-[#FEF3C7]',
      labelColor: 'text-[#B45309]',
      countColor: 'text-[#18122B]',
      isFirst: false,
    },
    {
      label: 'Deal Won',
      mobileLabel: 'Won',
      count: pipeline.dealWonCount,
      bg: 'bg-[#DCFCE7]',
      labelColor: 'text-[#15803D]',
      countColor: 'text-[#18122B]',
      isFirst: false,
    },
  ];

  const quickActions: Array<{
    id: CrmQuickActionKind;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
    hoverBorder: string;
  }> = [
    {
      id: 'lead',
      label: 'Add Lead',
      mobileLabel: 'Lead',
      icon: UserPlus,
      iconColor: 'text-[#7C3AED]',
      hoverBorder: 'hover:border-[#C4B5FD] hover:bg-[#FAF7FF]',
    },
    {
      id: 'property',
      label: 'Add Property',
      mobileLabel: 'Property',
      icon: Building2,
      iconColor: 'text-[#0284C7]',
      hoverBorder: 'hover:border-[#BAE6FD] hover:bg-[#F5FBFF]',
    },
    {
      id: 'followup',
      label: 'Add Follow-up',
      mobileLabel: 'Follow-up',
      icon: CalendarPlus,
      iconColor: 'text-[#EA580C]',
      hoverBorder: 'hover:border-[#FED7AA] hover:bg-[#FFF9F5]',
    },
    {
      id: 'deal',
      label: 'Add Deal',
      mobileLabel: 'Deal',
      icon: Handshake,
      iconColor: 'text-[#16A34A]',
      hoverBorder: 'hover:border-[#BBF7D0] hover:bg-[#F4FDF7]',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Row 1: 4 Essential Soft-Tinted KPI Cards (Real Database Data) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Total Leads */}
        <button
          type="button"
          onClick={() => onNavigate('leads-all')}
          className="group flex items-start gap-3 sm:gap-3.5 rounded-2xl bg-[#F3EEFF] p-4 sm:p-5 text-left transition-colors hover:bg-[#ECE4FF]"
        >
          <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#7C3AED]">
            <Users className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs sm:text-[13px] font-medium text-[#4C3F6B]">
              <span className="sm:hidden">Leads</span>
              <span className="hidden sm:inline">Total Leads</span>
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-[28px] leading-tight font-bold text-[#18122B] tabular-nums">
              {filteredLeads.length}
            </p>
            <p className="mt-1 hidden sm:flex items-center gap-1 text-xs font-semibold text-[#15803D] tabular-nums">
              {leadsDelta !== null ? (
                <>
                  <ArrowUp className={`h-3.5 w-3.5 ${leadsDelta < 0 ? 'rotate-180 text-[#DC2626]' : ''}`} />
                  <span className={leadsDelta < 0 ? 'text-[#DC2626]' : ''}>
                    {leadsDelta >= 0 ? `+${leadsDelta}%` : `${leadsDelta}%`}
                  </span>
                </>
              ) : (
                <span className="font-medium text-[#645E78]">{crm.leads.length} total in CRM</span>
              )}
            </p>
          </div>
        </button>

        {/* Card 2: Active Properties */}
        <button
          type="button"
          onClick={() => onNavigate('properties-available')}
          className="group flex items-start gap-3 sm:gap-3.5 rounded-2xl bg-[#ECF9F1] p-4 sm:p-5 text-left transition-colors hover:bg-[#E2F5EA]"
        >
          <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#16A34A]">
            <Building2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs sm:text-[13px] font-medium text-[#2E523C]">
              <span className="sm:hidden">Properties</span>
              <span className="hidden sm:inline">Active Properties</span>
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-[28px] leading-tight font-bold text-[#18122B] tabular-nums">
              {availableProps}
            </p>
            <p className="mt-1 hidden sm:block truncate text-xs font-medium text-[#15803D] tabular-nums">
              {pendingProps > 0 ? `${pendingProps} pending review` : `${properties.length} total flats`}
            </p>
          </div>
        </button>

        {/* Card 3: Follow-ups Due */}
        <button
          type="button"
          onClick={() => onNavigate('follow-ups')}
          className="group flex items-start gap-3 sm:gap-3.5 rounded-2xl bg-[#FFF2EB] p-4 sm:p-5 text-left transition-colors hover:bg-[#FFE9DD]"
        >
          <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#EA580C]">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs sm:text-[13px] font-medium text-[#6B3E26]">
              <span className="sm:hidden">Follow-ups</span>
              <span className="hidden sm:inline">Follow-ups Due</span>
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-[28px] leading-tight font-bold text-[#18122B] tabular-nums">
              {dueFollowUpsCount}
            </p>
            <p
              className={`mt-1 hidden sm:flex items-center gap-1 text-xs font-semibold tabular-nums ${
                dueFollowUpsCount > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
              }`}
            >
              {dueFollowUpsCount > 0 ? (
                <>
                  <ArrowUp className="h-3.5 w-3.5" />
                  <span>{overdueTasks.length > 0 ? `${overdueTasks.length} Overdue` : 'Due Today'}</span>
                </>
              ) : (
                <span>All clear</span>
              )}
            </p>
          </div>
        </button>

        {/* Card 4: Successful Rentals */}
        <button
          type="button"
          onClick={() => onNavigate('deals')}
          className="group flex items-start gap-3 sm:gap-3.5 rounded-2xl bg-[#ECF9EE] p-4 sm:p-5 text-left transition-colors hover:bg-[#E1F5E5]"
        >
          <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#15803D]">
            <Handshake className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs sm:text-[13px] font-medium text-[#2C5234]">
              <span className="sm:hidden">Rentals</span>
              <span className="hidden sm:inline">Successful Rentals</span>
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-[28px] leading-tight font-bold text-[#18122B] tabular-nums">
              {successfulRentals}
            </p>
            <p className="mt-1 hidden sm:flex items-center gap-1 text-xs font-semibold text-[#15803D] tabular-nums">
              {dealsDelta !== null ? (
                <>
                  <ArrowUp className={`h-3.5 w-3.5 ${dealsDelta < 0 ? 'rotate-180 text-[#DC2626]' : ''}`} />
                  <span className={dealsDelta < 0 ? 'text-[#DC2626]' : ''}>
                    {dealsDelta >= 0 ? `+${dealsDelta}%` : `${dealsDelta}%`}
                  </span>
                </>
              ) : (
                <span className="font-medium text-[#2E523C]">
                  {formatPaiseInr(revSummary.totalReceivedPaise)} received
                </span>
              )}
            </p>
          </div>
        </button>
      </div>

      {/* Row 2: Leads Pipeline (Chevron Funnel) + Leads Trend (Clean Minimal Curve) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Leads Pipeline Card */}
        <section className="lg:col-span-6 flex flex-col justify-between rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[17px] sm:text-lg font-bold text-[#18122B]">
              Leads Pipeline
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('pipeline')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] hover:text-[#5B21B6]"
            >
              <span>Pipeline Board</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 sm:mt-6 grid grid-cols-4 items-stretch gap-1">
            {pipelineStages.map((stage) => (
              <button
                key={stage.label}
                type="button"
                onClick={() => onNavigate('pipeline')}
                style={{
                  clipPath: stage.isFirst
                    ? 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)'
                    : 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)',
                }}
                className={`${stage.bg} ${
                  stage.isFirst ? 'rounded-l-xl pl-2.5 pr-4' : 'pl-4 pr-3.5'
                } flex flex-col items-center justify-center py-4 sm:py-5 text-center transition-opacity hover:opacity-90`}
              >
                <span className={`text-[11px] sm:text-xs font-semibold whitespace-nowrap ${stage.labelColor}`}>
                  <span className="sm:hidden">{stage.mobileLabel}</span>
                  <span className="hidden sm:inline">{stage.label}</span>
                </span>
                <span className={`mt-1 font-display text-lg sm:text-2xl font-bold tabular-nums ${stage.countColor}`}>
                  {stage.count}
                </span>
              </button>
            ))}
          </div>

          <p className="mt-4 hidden sm:block text-xs text-[#645E78]">
            Click any stage to manage leads across all pipeline steps.
          </p>
        </section>

        {/* Leads Trend Card (Hidden on small mobile to keep mobile clean like reference, visible sm+) */}
        <section className="hidden sm:flex lg:col-span-6 flex-col justify-between rounded-2xl border border-[#ECE8F6] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#18122B]">Leads Trend</h2>
            <span className="text-xs font-medium text-[#645E78] tabular-nums">
              {filteredLeads.length} leads in period
            </span>
          </div>

          {leadTrendSeries.length === 0 ? (
            <div className="mt-4 flex h-[156px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E0F5] bg-[#FAF9FE] px-4 text-center">
              <p className="text-xs font-medium text-[#645E78]">
                No leads captured in this date range yet.
              </p>
              <button
                type="button"
                onClick={() => onQuickAction?.('lead')}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add First Lead</span>
              </button>
            </div>
          ) : (
            <div className="mt-3">
              <svg
                viewBox="0 0 480 148"
                className="h-[148px] w-full overflow-visible"
                role="img"
                aria-label="Daily leads trend chart"
              >
                <defs>
                  <linearGradient id="wbLeadTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line
                  x1="12"
                  y1="130"
                  x2="468"
                  y2="130"
                  stroke="#ECE8F6"
                  strokeWidth="1"
                />
                {svgPaths.areaPath && (
                  <path d={svgPaths.areaPath} fill="url(#wbLeadTrendFill)" />
                )}
                {svgPaths.linePath && (
                  <path
                    d={svgPaths.linePath}
                    fill="none"
                    stroke="#7C3AED"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {svgPaths.lastPoint && (
                  <circle
                    cx={svgPaths.lastPoint.x}
                    cy={svgPaths.lastPoint.y}
                    r="4.5"
                    fill="#FFFFFF"
                    stroke="#7C3AED"
                    strokeWidth="2.5"
                  />
                )}
              </svg>
              <div className="mt-1 flex items-center justify-between px-2 text-[11px] font-medium text-[#645E78] tabular-nums">
                {axisLabels.map((lbl) => (
                  <span key={lbl}>{lbl}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Quick Actions + Recent Leads (Order puts Quick Actions above Recent Leads on mobile like reference) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Recent Leads Card */}
        <section className="order-2 lg:order-1 lg:col-span-6 rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[17px] sm:text-lg font-bold text-[#18122B]">
              Recent Leads
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('leads-all')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] hover:text-[#5B21B6]"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentLeads.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E0F5] bg-[#FAF9FE] px-4 py-8 text-center">
              <p className="text-xs font-medium text-[#645E78]">
                No leads yet. Add a lead or convert a website enquiry to see them here.
              </p>
              <button
                type="button"
                onClick={() => onQuickAction?.('lead')}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Lead</span>
              </button>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-[#F2EFFA]">
              {recentLeads.map((lead, idx) => {
                const badge = getCompactStageLabel(lead.stage);
                const propSummary =
                  lead.leadType === 'Roommate Seeker' ||
                  lead.leadType === 'Existing Tenant (Roommate Needed)'
                    ? 'Roommate'
                    : lead.propertyTypes[0] || lead.leadType;
                const areaSummary = lead.preferredLocations[0] || 'Pune';
                const waUrl = buildWhatsAppCrmLink(
                  lead.whatsapp || lead.phone,
                  `Hi ${lead.name}, reaching out from WithBroker Pune regarding your ${propSummary} requirement in ${areaSummary} (Ref: ${lead.leadCode}).`
                );

                return (
                  <div
                    key={lead.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('leads-all')}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          AVATAR_TONES[idx % AVATAR_TONES.length]
                        }`}
                      >
                        {getInitials(lead.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#18122B]">
                          {lead.name}
                        </p>
                        <p className="truncate text-xs text-[#645E78]">
                          {propSummary} · {areaSummary}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span
                        className={`inline-flex min-w-[78px] items-center justify-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Message ${lead.name} on WhatsApp`}
                        title={`WhatsApp ${lead.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#22C55E] text-white transition-colors hover:bg-[#16A34A]"
                      >
                        <WhatsAppIcon className="h-4 w-4 text-white" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Actions Card */}
        <section className="order-1 lg:order-2 lg:col-span-6 flex flex-col justify-between rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
          <h2 className="font-display text-[17px] sm:text-lg font-bold text-[#18122B]">
            Quick Actions
          </h2>

          <div className="mt-4 grid grid-cols-4 gap-2.5 sm:gap-3.5">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  data-testid={`crm-quick-action-${act.id}`}
                  onClick={() => onQuickAction?.(act.id)}
                  className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] px-2 py-4 sm:py-6 text-center transition-colors ${act.hoverBorder}`}
                >
                  <Icon className={`h-6 w-6 sm:h-7 sm:w-7 ${act.iconColor}`} />
                  <span className="text-[11px] sm:text-xs font-semibold text-[#18122B] whitespace-nowrap">
                    <span className="sm:hidden">{act.mobileLabel}</span>
                    <span className="hidden sm:inline">{act.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

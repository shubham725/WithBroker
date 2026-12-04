import type { CrmDateRange, CrmDeal, CrmLead, CrmLeadStage } from '../types/crm';
import { getIstDateKey, isWithinDateRange, resolveDateBounds } from './crmLogic';

export interface PipelineChevronSummary {
  newCount: number;
  contactedCount: number;
  siteVisitCount: number;
  dealWonCount: number;
}

export interface LeadTrendPoint {
  dateKey: string;
  label: string;
  count: number;
}

export function getAdminGreeting(date: Date = new Date()): string {
  // Compute current hour in Asia/Kolkata (IST = UTC+5:30)
  const istMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + 330;
  const istHour = Math.floor(((istMinutes % 1440) + 1440) % 1440 / 60);
  if (istHour < 12) return 'Good Morning, Admin';
  if (istHour < 17) return 'Good Afternoon, Admin';
  return 'Good Evening, Admin';
}

/**
 * Computes real 4-stage executive pipeline buckets from CRM leads.
 * - New: 'New Lead'
 * - Contacted: 'Contacted', 'Requirement Captured', 'Properties Suggested', 'Interested'
 * - Site Visit: 'Visit Scheduled', 'Visit Completed', 'Negotiation', 'Token / Advance Received', 'Agreement in Progress'
 * - Deal Won: 'Closed Won'
 */
export function computeExecutivePipeline(leads: CrmLead[]): PipelineChevronSummary {
  const contactedStages = new Set<CrmLeadStage>([
    'Contacted',
    'Requirement Captured',
    'Properties Suggested',
    'Interested',
  ]);
  const visitStages = new Set<CrmLeadStage>([
    'Visit Scheduled',
    'Visit Completed',
    'Negotiation',
    'Token / Advance Received',
    'Agreement in Progress',
  ]);

  let newCount = 0;
  let contactedCount = 0;
  let siteVisitCount = 0;
  let dealWonCount = 0;

  for (const lead of leads) {
    if (lead.stage === 'New Lead') newCount += 1;
    else if (contactedStages.has(lead.stage)) contactedCount += 1;
    else if (visitStages.has(lead.stage)) siteVisitCount += 1;
    else if (lead.stage === 'Closed Won') dealWonCount += 1;
  }

  return { newCount, contactedCount, siteVisitCount, dealWonCount };
}

/**
 * Computes real period-over-period percentage change for bounded date ranges.
 * Returns null if the range is 'all' or prior period has 0 baseline items (so we never fabricate fake %).
 */
export function computePeriodDeltaPercent(
  items: Array<{ createdAt: string }>,
  dateRange: CrmDateRange,
  now: Date = new Date()
): number | null {
  if (dateRange.preset === 'all') return null;
  const bounds = resolveDateBounds(dateRange, now);
  if (bounds.startMs === null || bounds.endMs === null) return null;

  const spanMs = Math.max(24 * 3600 * 1000, bounds.endMs - bounds.startMs);
  const prevBounds = {
    startMs: bounds.startMs - spanMs,
    endMs: bounds.startMs - 1,
  };

  let currentCount = 0;
  let previousCount = 0;
  for (const item of items) {
    if (isWithinDateRange(item.createdAt, bounds)) currentCount += 1;
    else if (isWithinDateRange(item.createdAt, prevBounds)) previousCount += 1;
  }

  if (previousCount === 0) return null;
  return Math.round(((currentCount - previousCount) / previousCount) * 100);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortIstDay(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const monthIdx = Number(parts[1]) - 1;
  const dayNum = Number(parts[2]);
  if (monthIdx < 0 || monthIdx > 11 || !Number.isFinite(dayNum)) return dateKey;
  return `${dayNum} ${SHORT_MONTHS[monthIdx]}`;
}

/**
 * Aggregates real daily lead counts across the selected date window (up to 30 days) for the Leads Trend SVG chart.
 */
export function buildRealLeadTrendSeries(
  leads: CrmLead[],
  dateRange: CrmDateRange,
  now: Date = new Date()
): LeadTrendPoint[] {
  const bounds = resolveDateBounds(dateRange, now);
  const filtered = leads.filter((l) => isWithinDateRange(l.createdAt, bounds));
  if (filtered.length === 0) return [];

  const counts = new Map<string, number>();
  for (const lead of filtered) {
    const key = getIstDateKey(lead.createdAt);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  // If bounded to 7d or 30d, fill intervening calendar days for a true time-series curve
  if (dateRange.preset === '7d' || dateRange.preset === '30d') {
    const totalDays = dateRange.preset === '7d' ? 7 : 30;
    const points: LeadTrendPoint[] = [];
    for (let i = totalDays - 1; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86400 * 1000);
      const key = getIstDateKey(d.toISOString());
      points.push({
        dateKey: key,
        label: formatShortIstDay(key),
        count: counts.get(key) || 0,
      });
    }
    return points;
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-30)
    .map(([dateKey, count]) => ({
      dateKey,
      label: formatShortIstDay(dateKey),
      count,
    }));
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'WB';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getCompactStageLabel(stage: CrmLeadStage): {
  label: string;
  className: string;
} {
  if (stage === 'New Lead') {
    return { label: 'New', className: 'bg-[#EFE8FF] text-[#6D28D9]' };
  }
  if (
    stage === 'Contacted' ||
    stage === 'Requirement Captured' ||
    stage === 'Properties Suggested' ||
    stage === 'Interested'
  ) {
    return { label: 'Contacted', className: 'bg-[#E0F2FE] text-[#0369A1]' };
  }
  if (
    stage === 'Visit Scheduled' ||
    stage === 'Visit Completed' ||
    stage === 'Negotiation' ||
    stage === 'Token / Advance Received' ||
    stage === 'Agreement in Progress'
  ) {
    return { label: 'Site Visit', className: 'bg-[#FEF3C7] text-[#B45309]' };
  }
  if (stage === 'Closed Won') {
    return { label: 'Deal Won', className: 'bg-[#DCFCE7] text-[#15803D]' };
  }
  return { label: stage === 'Closed Lost' ? 'Closed Lost' : 'On Hold', className: 'bg-[#F3F4F6] text-[#4B5563]' };
}

export function countSuccessfulRentals(deals: CrmDeal[], rentedPropertiesCount: number): number {
  const closedWonDeals = deals.filter((d) => d.dealStatus === 'Closed Won').length;
  return Math.max(closedWonDeals, rentedPropertiesCount);
}

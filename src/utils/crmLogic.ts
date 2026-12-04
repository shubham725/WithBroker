import { WHATSAPP_NUMBER_DIGITS } from '../data/properties';
import type { AdminPropertyRecord } from '../types/property';
import type {
  CrmAnalyticsEvent,
  CrmContact,
  CrmDateRange,
  CrmDeal,
  CrmExpense,
  CrmLead,
  CrmLeadStage,
  CrmMessageTemplate,
  CrmRequirement,
  CrmSiteVisit,
  CrmTask,
} from '../types/crm';

export const PUNE_CORE_LOCALITIES: readonly string[] = [
  'Viman Nagar',
  'Kharadi',
  'Wadgaon Sheri',
  'Kalyani Nagar',
  'Magarpatta',
  'Hadapsar',
  'Koregaon Park',
  'Wagholi',
  'Baner',
  'Wakad',
  'Hinjewadi',
  'Aundh',
  'Kothrud',
  'Pimpri-Chinchwad',
  'Balewadi',
  'Kondhwa',
  'Dhanori',
  'Lohegaon',
] as const;

export const DEFAULT_MATCHING_WEIGHTS = {
  location: 30,
  rent: 30,
  propertyType: 15,
  availability: 10,
  furnishing: 10,
  amenities: 5,
} as const;

// ─── Phone & Duplicate Helpers ─────────────────────────────────────────────────

export function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    return digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return digits.slice(1);
  }
  return digits.slice(-10);
}

export function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export interface DuplicateMatchResult {
  hasDuplicates: boolean;
  matchedLeadIds: string[];
  matchedContactIds: string[];
  reasons: string[];
}

/**
 * Detects potential duplicate leads or contacts by normalized 10-digit phone or email.
 * Never auto-merges; returns candidate IDs for explicit human review.
 */
export function detectDuplicates(
  candidate: { phone?: string; email?: string; excludeLeadId?: string; excludeContactId?: string },
  leads: CrmLead[],
  contacts: CrmContact[] = []
): DuplicateMatchResult {
  const normPhone = normalizeIndianPhone(candidate.phone || '');
  const normEmail = normalizeEmail(candidate.email || '');

  const matchedLeadIds: string[] = [];
  const matchedContactIds: string[] = [];
  const reasons: string[] = [];

  for (const lead of leads) {
    if (candidate.excludeLeadId && lead.id === candidate.excludeLeadId) continue;
    const leadPhone = lead.normalizedPhone || normalizeIndianPhone(lead.phone);
    const leadEmail = normalizeEmail(lead.email);
    const phoneMatch = normPhone.length === 10 && leadPhone === normPhone;
    const emailMatch = normEmail.length > 3 && leadEmail === normEmail;
    if (phoneMatch || emailMatch) {
      matchedLeadIds.push(lead.id);
      reasons.push(
        `Lead ${lead.leadCode} (${lead.name}) matches by ${
          phoneMatch && emailMatch ? 'phone & email' : phoneMatch ? 'phone' : 'email'
        }`
      );
    }
  }

  for (const contact of contacts) {
    if (candidate.excludeContactId && contact.id === candidate.excludeContactId) continue;
    const cPhone = contact.normalizedPhone || normalizeIndianPhone(contact.phone);
    const cEmail = normalizeEmail(contact.email);
    const phoneMatch = normPhone.length === 10 && cPhone === normPhone;
    const emailMatch = normEmail.length > 3 && cEmail === normEmail;
    if (phoneMatch || emailMatch) {
      matchedContactIds.push(contact.id);
      reasons.push(
        `Contact ${contact.contactCode} (${contact.name}) matches by ${
          phoneMatch && emailMatch ? 'phone & email' : phoneMatch ? 'phone' : 'email'
        }`
      );
    }
  }

  return {
    hasDuplicates: matchedLeadIds.length > 0 || matchedContactIds.length > 0,
    matchedLeadIds,
    matchedContactIds,
    reasons,
  };
}

// ─── Integer Minor-Unit (Paise) Financial Engine ──────────────────────────────

export function inrToPaise(inr: number | string): number {
  const cleaned = typeof inr === 'string' ? Number(inr.replace(/[^\d.-]/g, '')) : Number(inr);
  if (!Number.isFinite(cleaned)) return 0;
  return Math.round(cleaned * 100);
}

export function paiseToInr(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function formatPaiseInr(paise: number, showDecimals = false): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const negative = safe < 0;
  const absPaise = Math.abs(safe);
  const wholeRupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;
  const formattedWhole = wholeRupees.toLocaleString('en-IN');
  const decimals =
    showDecimals || remPaise > 0 ? `.${String(remPaise).padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}₹${formattedWhole}${decimals}`;
}

export interface DealFinancialBreakdown {
  grossBrokeragePaise: number;
  netPayableBrokeragePaise: number;
  receivedPaise: number;
  outstandingPaise: number;
  netCommissionAfterBrokerSharePaise: number;
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
}

export function computeDealFinancials(deal: {
  agreedBrokeragePaise: number;
  discountPaise: number;
  brokerSharePaise: number;
  amountReceivedPaise: number;
}): DealFinancialBreakdown {
  const gross = Math.max(0, Math.round(deal.agreedBrokeragePaise || 0));
  const discount = Math.max(0, Math.min(gross, Math.round(deal.discountPaise || 0)));
  const netPayable = Math.max(0, gross - discount);
  const received = Math.max(0, Math.round(deal.amountReceivedPaise || 0));
  const outstanding = Math.max(0, netPayable - received);
  const brokerShare = Math.max(0, Math.round(deal.brokerSharePaise || 0));
  const netAfterShare = netPayable - brokerShare;

  let paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid' = 'Unpaid';
  if (netPayable > 0 && received >= netPayable) {
    paymentStatus = 'Paid';
  } else if (received > 0) {
    paymentStatus = 'Partially Paid';
  }

  return {
    grossBrokeragePaise: gross,
    netPayableBrokeragePaise: netPayable,
    receivedPaise: received,
    outstandingPaise: outstanding,
    netCommissionAfterBrokerSharePaise: netAfterShare,
    paymentStatus,
  };
}

export interface RevenueSummary {
  totalDeals: number;
  closedWonDeals: number;
  totalAgreedBrokeragePaise: number;
  totalNetBrokeragePaise: number;
  totalReceivedPaise: number;
  totalPendingPaise: number;
  totalBrokerPayoutsPaise: number;
  totalExpensesPaise: number;
  netBusinessIncomePaise: number;
}

export function aggregateRevenueSummary(
  deals: CrmDeal[],
  expenses: CrmExpense[]
): RevenueSummary {
  let closedWonDeals = 0;
  let totalAgreedBrokeragePaise = 0;
  let totalNetBrokeragePaise = 0;
  let totalReceivedPaise = 0;
  let totalPendingPaise = 0;
  let totalBrokerPayoutsPaise = 0;

  for (const deal of deals) {
    if (deal.dealStatus === 'Closed Lost') continue;
    if (deal.dealStatus === 'Closed Won') {
      closedWonDeals += 1;
    }
    const calc = computeDealFinancials(deal);
    totalAgreedBrokeragePaise += calc.grossBrokeragePaise;
    totalNetBrokeragePaise += calc.netPayableBrokeragePaise;
    totalReceivedPaise += calc.receivedPaise;
    totalPendingPaise += calc.outstandingPaise;
    totalBrokerPayoutsPaise += Math.max(0, Math.round(deal.brokerSharePaise || 0));
  }

  let totalExpensesPaise = 0;
  for (const exp of expenses) {
    totalExpensesPaise += Math.max(0, Math.round(exp.amountPaise || 0));
  }

  const netBusinessIncomePaise =
    totalReceivedPaise - totalBrokerPayoutsPaise - totalExpensesPaise;

  return {
    totalDeals: deals.length,
    closedWonDeals,
    totalAgreedBrokeragePaise,
    totalNetBrokeragePaise,
    totalReceivedPaise,
    totalPendingPaise,
    totalBrokerPayoutsPaise,
    totalExpensesPaise,
    netBusinessIncomePaise,
  };
}

// ─── Smart Property Matching Engine ───────────────────────────────────────────

export interface PropertyMatchHardFilters {
  strictLocality?: boolean;
  strictMaxBudget?: boolean;
  strictFurnishing?: boolean;
  minScore?: number;
}

export interface PropertyMatchResult {
  property: AdminPropertyRecord;
  score: number; // 0-100
  breakdown: {
    location: number;
    rent: number;
    propertyType: number;
    availability: number;
    furnishing: number;
    amenities: number;
  };
  matchedReasons: string[];
  unmatchedReasons: string[];
  rentDeltaInr: number; // negative = under max budget, positive = over max budget
}

function normalizeText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPropertyAvailableForMatching(p: AdminPropertyRecord): boolean {
  return p.workflowStatus === 'Available';
}

export function matchPropertiesForRequirement(
  requirement: CrmRequirement,
  properties: AdminPropertyRecord[],
  hardFilters: PropertyMatchHardFilters = {},
  weights = DEFAULT_MATCHING_WEIGHTS
): PropertyMatchResult[] {
  const results: PropertyMatchResult[] = [];
  const prefLocs = requirement.preferredLocations.map(normalizeText).filter(Boolean);
  const reqTypes = requirement.propertyTypes;
  const maxBudget = Math.max(0, Number(requirement.budgetMax || 0));
  const minBudget = Math.max(0, Number(requirement.budgetMin || 0));

  for (const prop of properties) {
    if (!isPropertyAvailableForMatching(prop)) continue;

    const propLocText = normalizeText(`${prop.locality} ${prop.subLocality} ${prop.title}`);
    const exactLocHit =
      prefLocs.length === 0 ||
      prefLocs.some((loc) => propLocText.includes(loc) || loc.includes(normalizeText(prop.locality)));

    if (hardFilters.strictLocality && prefLocs.length > 0 && !exactLocHit) {
      continue;
    }

    if (hardFilters.strictMaxBudget && maxBudget > 0 && prop.monthlyRent > maxBudget) {
      continue;
    }

    if (
      hardFilters.strictFurnishing &&
      requirement.furnishingPreference !== 'Any' &&
      prop.furnishing !== requirement.furnishingPreference
    ) {
      continue;
    }

    // Hard check: occupancy compatibility if clearly exclusive
    const propSuit = normalizeText(prop.suitableFor || '');
    if (
      requirement.occupancyType === 'Family' &&
      propSuit.includes('bachelor') &&
      !propSuit.includes('family')
    ) {
      continue;
    }

    const matchedReasons: string[] = [];
    const unmatchedReasons: string[] = [];

    // 1. Location Score (default 30)
    let locScore = 0;
    if (prefLocs.length === 0) {
      locScore = weights.location;
      matchedReasons.push(`Open to Pune (${prop.locality})`);
    } else if (exactLocHit) {
      locScore = weights.location;
      matchedReasons.push(`Location match: ${prop.locality}`);
    } else {
      // Partial proximity credit for nearby East Pune / West Pune clusters
      const eastCluster = ['viman nagar', 'kharadi', 'wadgaon sheri', 'kalyani nagar', 'magarpatta', 'hadapsar', 'koregaon park', 'wagholi', 'dhanori', 'lohegaon'];
      const westCluster = ['baner', 'wakad', 'hinjewadi', 'aundh', 'balewadi', 'kothrud', 'pimpri chinchwad'];
      const inSameCluster = (cluster: string[]) =>
        cluster.some((c) => propLocText.includes(c)) &&
        prefLocs.some((loc) => cluster.some((c) => loc.includes(c)));
      if (inSameCluster(eastCluster) || inSameCluster(westCluster)) {
        locScore = Math.round(weights.location * 0.45);
        unmatchedReasons.push(`Nearby area (${prop.locality}) instead of ${requirement.preferredLocations.join(', ')}`);
      } else {
        unmatchedReasons.push(`Outside preferred areas (${prop.locality})`);
      }
    }

    // 2. Rent Score (default 30)
    let rentScore = 0;
    const rentDeltaInr = maxBudget > 0 ? prop.monthlyRent - maxBudget : 0;
    if (maxBudget <= 0) {
      rentScore = weights.rent;
    } else if (prop.monthlyRent <= maxBudget && (minBudget === 0 || prop.monthlyRent >= minBudget * 0.8)) {
      rentScore = weights.rent;
      matchedReasons.push(`Within budget (₹${prop.monthlyRent.toLocaleString('en-IN')}/mo)`);
    } else if (prop.monthlyRent <= maxBudget * 1.1) {
      rentScore = Math.round(weights.rent * 0.6);
      unmatchedReasons.push(`₹${rentDeltaInr.toLocaleString('en-IN')} slightly above max budget`);
    } else if (prop.monthlyRent <= maxBudget * 1.2) {
      rentScore = Math.round(weights.rent * 0.25);
      unmatchedReasons.push(`₹${rentDeltaInr.toLocaleString('en-IN')} over max budget`);
    } else {
      unmatchedReasons.push(`Over budget by ₹${rentDeltaInr.toLocaleString('en-IN')}`);
    }

    // 3. Property Type Score (default 15)
    let typeScore = 0;
    if (reqTypes.length === 0 || reqTypes.includes(prop.propertyType)) {
      typeScore = weights.propertyType;
      matchedReasons.push(`${prop.propertyType} match`);
    } else {
      unmatchedReasons.push(`Is ${prop.propertyType} (wants ${reqTypes.join('/')})`);
    }

    // 4. Availability Score (default 10)
    let availScore = 0;
    const availLower = normalizeText(prop.availableFrom);
    const isImmediate = availLower.includes('immediate') || availLower.includes('ready') || availLower.includes('now');
    if (requirement.urgency === 'Immediate') {
      if (isImmediate) {
        availScore = weights.availability;
        matchedReasons.push('Available immediately');
      } else {
        availScore = Math.round(weights.availability * 0.5);
        unmatchedReasons.push(`Available ${prop.availableFrom}`);
      }
    } else {
      availScore = weights.availability;
      matchedReasons.push(`Available (${prop.availableFrom})`);
    }

    // 5. Furnishing Score (default 10)
    let furnishScore = 0;
    if (requirement.furnishingPreference === 'Any' || prop.furnishing === requirement.furnishingPreference) {
      furnishScore = weights.furnishing;
      matchedReasons.push(prop.furnishing);
    } else if (
      requirement.furnishingPreference === 'Semi-Furnished' &&
      prop.furnishing === 'Fully Furnished'
    ) {
      furnishScore = Math.round(weights.furnishing * 0.8);
      matchedReasons.push('Upgraded furnishing (Fully Furnished)');
    } else {
      furnishScore = Math.round(weights.furnishing * 0.3);
      unmatchedReasons.push(`Furnishing is ${prop.furnishing}`);
    }

    // 6. Amenities Score (default 5)
    const propAmenityText = normalizeText(
      `${prop.parking} ${prop.liftAvailability} ${prop.facilities.join(' ')} ${(prop.balconies ?? 0) > 0 ? 'balcony' : ''}`
    );
    const wantedChecks: Array<{ label: string; ok: boolean }> = [];
    if (requirement.parkingRequired) {
      wantedChecks.push({
        label: 'Parking',
        ok: propAmenityText.includes('parking') && !propAmenityText.includes('no parking'),
      });
    }
    if (requirement.liftRequired) {
      wantedChecks.push({
        label: 'Lift',
        ok: propAmenityText.includes('lift') && !propAmenityText.includes('no lift'),
      });
    }
    if (requirement.balconyRequired) {
      wantedChecks.push({
        label: 'Balcony',
        ok: (prop.balconies ?? 0) > 0 || propAmenityText.includes('balcony'),
      });
    }
    for (const am of requirement.amenities) {
      const n = normalizeText(am);
      if (n) {
        wantedChecks.push({ label: am, ok: propAmenityText.includes(n) });
      }
    }

    let amenityScore: number = weights.amenities;
    if (wantedChecks.length > 0) {
      const hits = wantedChecks.filter((c) => c.ok);
      const misses = wantedChecks.filter((c) => !c.ok);
      amenityScore = Math.round((hits.length / wantedChecks.length) * weights.amenities);
      if (hits.length > 0) {
        matchedReasons.push(`Amenities: ${hits.map((h) => h.label).join(', ')}`);
      }
      if (misses.length > 0) {
        unmatchedReasons.push(`Missing: ${misses.map((m) => m.label).join(', ')}`);
      }
    }

    const totalScore = Math.min(
      100,
      Math.max(0, locScore + rentScore + typeScore + availScore + furnishScore + amenityScore)
    );

    if (hardFilters.minScore && totalScore < hardFilters.minScore) {
      continue;
    }

    results.push({
      property: prop,
      score: totalScore,
      breakdown: {
        location: locScore,
        rent: rentScore,
        propertyType: typeScore,
        availability: availScore,
        furnishing: furnishScore,
        amenities: amenityScore,
      },
      matchedReasons,
      unmatchedReasons,
      rentDeltaInr,
    });
  }

  return results.sort((a, b) => b.score - a.score || a.property.monthlyRent - b.property.monthlyRent);
}

export function buildPropertyRecommendationMessage(
  customerName: string,
  properties: AdminPropertyRecord[],
  origin = 'https://www.withbrokers.in'
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const greeting = customerName ? `Hello ${customerName},` : 'Hello,';
  const lines = [
    `${greeting}`,
    `Here are verified Pune rental options from *WithBroker* matching your requirement:`,
    '',
  ];

  properties.forEach((p, idx) => {
    const dep = p.securityDeposit != null ? `₹${p.securityDeposit.toLocaleString('en-IN')}` : 'On request';
    lines.push(
      `${idx + 1}. *${p.propertyType} in ${p.locality}* (${p.propertyCode})`,
      `   Rent: ₹${p.monthlyRent.toLocaleString('en-IN')}/month | Deposit: ${dep} | ${p.furnishing}`,
      `   Link: ${cleanOrigin}/property/${encodeURIComponent(p.propertyCode)}`,
      ''
    );
  });

  lines.push('Reply with your preferred flat code & timing to schedule a visit!');
  return lines.join('\n');
}

// ─── Lead Score Calculator ────────────────────────────────────────────────────

export function computeLeadScore(lead: {
  phone?: string;
  preferredLocations?: string[];
  budgetMax?: number | null;
  moveInTimeline?: string;
  stage?: CrmLeadStage;
  notes?: unknown[];
}): number {
  let score = 20;
  if (normalizeIndianPhone(lead.phone || '').length === 10) score += 15;
  if (lead.preferredLocations && lead.preferredLocations.length > 0) score += 15;
  if (lead.budgetMax && lead.budgetMax > 0) score += 15;
  const timeline = normalizeText(lead.moveInTimeline || '');
  if (timeline.includes('immediate') || timeline.includes('urgent') || timeline.includes('week')) {
    score += 15;
  } else if (timeline.length > 0) {
    score += 8;
  }
  const highIntentStages: CrmLeadStage[] = [
    'Interested',
    'Visit Scheduled',
    'Visit Completed',
    'Negotiation',
    'Token / Advance Received',
    'Agreement in Progress',
    'Closed Won',
  ];
  if (lead.stage && highIntentStages.includes(lead.stage)) score += 15;
  if (lead.notes && lead.notes.length > 0) score += 5;
  return Math.min(100, Math.max(0, score));
}

// ─── CSV Sanitizer (Formula-Injection Safe) ───────────────────────────────────

export function sanitizeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize Excel / Google Sheets / LibreOffice CSV formula injection
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSafeCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  // UTF-8 BOM for clean Excel INR ₹ rendering
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

// ─── WhatsApp Mode A Link & UTM Campaign Builder ──────────────────────────────

export function buildWhatsAppCrmLink(
  phoneRaw: string,
  message: string,
  fallbackNumber = WHATSAPP_NUMBER_DIGITS
): string {
  const norm = normalizeIndianPhone(phoneRaw);
  const fullNumber = norm.length === 10 ? `91${norm}` : fallbackNumber;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(message)}`;
}

export function renderMessageTemplate(
  templateBody: string,
  vars: Record<string, string>
): string {
  return templateBody.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    return vars[key] ?? '';
  });
}

export function buildUtmCampaignUrl(params: {
  baseOrigin?: string;
  targetPath: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent?: string;
  utmTerm?: string;
}): string {
  const origin = (params.baseOrigin || 'https://www.withbrokers.in').replace(/\/+$/, '');
  const cleanPath = params.targetPath.startsWith('/') ? params.targetPath : `/${params.targetPath}`;
  const url = new URL(`${origin}${cleanPath}`);
  if (params.utmSource.trim()) url.searchParams.set('utm_source', params.utmSource.trim());
  if (params.utmMedium.trim()) url.searchParams.set('utm_medium', params.utmMedium.trim());
  if (params.utmCampaign.trim()) url.searchParams.set('utm_campaign', params.utmCampaign.trim());
  if (params.utmContent?.trim()) url.searchParams.set('utm_content', params.utmContent.trim());
  if (params.utmTerm?.trim()) url.searchParams.set('utm_term', params.utmTerm.trim());
  return url.toString();
}

// ─── Asia/Kolkata Date Range Filtering & Real Analytics Aggregator ────────────

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function getIstDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

export function resolveDateBounds(
  range: CrmDateRange,
  now = new Date()
): { startMs: number | null; endMs: number | null } {
  if (range.preset === 'all') {
    return { startMs: null, endMs: null };
  }

  const todayIstStr = getIstDateKey(now);
  const startOfIstDayMs = (yyyyMmDd: string) =>
    new Date(`${yyyyMmDd}T00:00:00.000+05:30`).getTime();
  const endOfIstDayMs = (yyyyMmDd: string) =>
    new Date(`${yyyyMmDd}T23:59:59.999+05:30`).getTime();

  const todayStart = startOfIstDayMs(todayIstStr);
  const todayEnd = endOfIstDayMs(todayIstStr);
  const dayMs = 24 * 60 * 60 * 1000;

  switch (range.preset) {
    case 'today':
      return { startMs: todayStart, endMs: todayEnd };
    case 'yesterday':
      return { startMs: todayStart - dayMs, endMs: todayStart - 1 };
    case '7d':
      return { startMs: todayStart - 6 * dayMs, endMs: todayEnd };
    case '30d':
      return { startMs: todayStart - 29 * dayMs, endMs: todayEnd };
    case 'this_month': {
      const monthStartStr = `${todayIstStr.slice(0, 7)}-01`;
      return { startMs: startOfIstDayMs(monthStartStr), endMs: todayEnd };
    }
    case 'last_month': {
      const [y, m] = todayIstStr.split('-').map(Number);
      const prevYear = m === 1 ? y - 1 : y;
      const prevMonth = m === 1 ? 12 : m - 1;
      const firstStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
      const thisFirstStr = `${y}-${String(m).padStart(2, '0')}-01`;
      return { startMs: startOfIstDayMs(firstStr), endMs: startOfIstDayMs(thisFirstStr) - 1 };
    }
    case 'custom': {
      const s = range.startDate ? startOfIstDayMs(range.startDate) : null;
      const e = range.endDate ? endOfIstDayMs(range.endDate) : null;
      return {
        startMs: s && !Number.isNaN(s) ? s : null,
        endMs: e && !Number.isNaN(e) ? e : null,
      };
    }
  }
}

export function isWithinDateRange(
  isoString: string | null | undefined,
  bounds: { startMs: number | null; endMs: number | null }
): boolean {
  if (!bounds.startMs && !bounds.endMs) return true;
  if (!isoString) return false;
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return false;
  if (bounds.startMs !== null && ts < bounds.startMs) return false;
  if (bounds.endMs !== null && ts > bounds.endMs) return false;
  return true;
}

export interface PuneLocalityDemandStat {
  locality: string;
  searches: number;
  propertyViews: number;
  tenantDemandCount: number;
  availableSupply: number;
  avgRentInr: number;
  gapLabel: 'High Demand / Low Supply' | 'Balanced' | 'Surplus Supply' | 'No Activity Yet';
}

export function computePuneDemandIntelligence(
  events: CrmAnalyticsEvent[],
  leads: CrmLead[],
  requirements: CrmRequirement[],
  properties: AdminPropertyRecord[]
): PuneLocalityDemandStat[] {
  const map = new Map<
    string,
    { searches: number; views: number; demand: number; supply: number; rents: number[] }
  >();

  for (const loc of PUNE_CORE_LOCALITIES) {
    map.set(loc, { searches: 0, views: 0, demand: 0, supply: 0, rents: [] });
  }

  const findCanonicalLocality = (raw: string): string | null => {
    const n = normalizeText(raw);
    if (!n) return null;
    for (const loc of PUNE_CORE_LOCALITIES) {
      if (n.includes(normalizeText(loc))) return loc;
    }
    return null;
  };

  for (const ev of events) {
    const loc = findCanonicalLocality(ev.locality || ev.searchQuery || ev.pagePath);
    if (!loc) continue;
    const entry = map.get(loc)!;
    if (ev.eventName === 'location_search' || ev.eventName === 'property_search') {
      entry.searches += 1;
    } else if (ev.eventName === 'property_view') {
      entry.views += 1;
    }
  }

  for (const lead of leads) {
    if (lead.stage === 'Closed Lost') continue;
    for (const rawLoc of lead.preferredLocations) {
      const loc = findCanonicalLocality(rawLoc);
      if (loc) map.get(loc)!.demand += 1;
    }
  }

  for (const req of requirements) {
    if (req.status !== 'Active') continue;
    for (const rawLoc of req.preferredLocations) {
      const loc = findCanonicalLocality(rawLoc);
      if (loc) map.get(loc)!.demand += 1;
    }
  }

  for (const prop of properties) {
    if (prop.workflowStatus !== 'Available') continue;
    const loc = findCanonicalLocality(`${prop.locality} ${prop.subLocality}`);
    if (!loc) continue;
    const entry = map.get(loc)!;
    entry.supply += 1;
    if (prop.monthlyRent > 0) entry.rents.push(prop.monthlyRent);
  }

  const stats: PuneLocalityDemandStat[] = [];
  for (const [locality, d] of map.entries()) {
    const totalInterest = d.searches + d.views + d.demand * 3;
    let gapLabel: PuneLocalityDemandStat['gapLabel'] = 'No Activity Yet';
    if (totalInterest === 0 && d.supply === 0) {
      gapLabel = 'No Activity Yet';
    } else if ((d.demand >= 2 || totalInterest >= 5) && d.supply <= Math.max(1, Math.floor(d.demand / 2))) {
      gapLabel = 'High Demand / Low Supply';
    } else if (d.supply >= 3 && totalInterest <= 1) {
      gapLabel = 'Surplus Supply';
    } else {
      gapLabel = 'Balanced';
    }

    const avgRentInr =
      d.rents.length > 0
        ? Math.round(d.rents.reduce((acc, r) => acc + r, 0) / d.rents.length)
        : 0;

    stats.push({
      locality,
      searches: d.searches,
      propertyViews: d.views,
      tenantDemandCount: d.demand,
      availableSupply: d.supply,
      avgRentInr,
      gapLabel,
    });
  }

  return stats.sort(
    (a, b) =>
      b.tenantDemandCount * 3 +
      b.propertyViews +
      b.searches -
      (a.tenantDemandCount * 3 + a.propertyViews + a.searches) ||
      b.availableSupply - a.availableSupply
  );
}

// ─── Global Search Across CRM Entities ────────────────────────────────────────

export interface GlobalSearchResultItem {
  kind: 'lead' | 'property' | 'contact' | 'deal' | 'requirement';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
}

export function searchCrmEntities(
  rawQuery: string,
  data: {
    leads: CrmLead[];
    properties: AdminPropertyRecord[];
    contacts: CrmContact[];
    deals: CrmDeal[];
    requirements: CrmRequirement[];
  },
  limit = 16
): GlobalSearchResultItem[] {
  const q = rawQuery.trim().toLowerCase();
  const qDigits = rawQuery.replace(/\D/g, '');
  if (!q) return [];

  const out: GlobalSearchResultItem[] = [];

  for (const lead of data.leads) {
    const hay = `${lead.leadCode} ${lead.name} ${lead.phone} ${lead.email} ${lead.preferredLocations.join(' ')} ${lead.propertyIdRef}`.toLowerCase();
    if (hay.includes(q) || (qDigits.length >= 4 && lead.normalizedPhone.includes(qDigits))) {
      out.push({
        kind: 'lead',
        id: lead.id,
        title: `${lead.name} (${lead.leadCode})`,
        subtitle: `${lead.leadType} • ${lead.phone} • ${lead.preferredLocations.join(', ') || 'Pune'}`,
        badge: lead.stage,
      });
    }
  }

  for (const prop of data.properties) {
    const hay = `${prop.propertyCode} ${prop.title} ${prop.locality} ${prop.subLocality} ${prop.submitterName} ${prop.submitterMobile}`.toLowerCase();
    if (hay.includes(q) || (qDigits.length >= 4 && prop.submitterMobile.includes(qDigits))) {
      out.push({
        kind: 'property',
        id: prop.id,
        title: `${prop.propertyCode} — ${prop.propertyType} in ${prop.locality}`,
        subtitle: `₹${prop.monthlyRent.toLocaleString('en-IN')}/mo • ${prop.submitterName} (${prop.submitterRole})`,
        badge: prop.workflowStatus,
      });
    }
  }

  for (const contact of data.contacts) {
    const hay = `${contact.contactCode} ${contact.name} ${contact.phone} ${contact.email} ${contact.operatingAreas.join(' ')}`.toLowerCase();
    if (hay.includes(q) || (qDigits.length >= 4 && contact.normalizedPhone.includes(qDigits))) {
      out.push({
        kind: 'contact',
        id: contact.id,
        title: `${contact.name} (${contact.contactCode})`,
        subtitle: `${contact.category} • ${contact.phone}`,
        badge: contact.verificationStatus,
      });
    }
  }

  for (const deal of data.deals) {
    const hay = `${deal.dealCode} ${deal.customerName} ${deal.propertyCode} ${deal.locality} ${deal.ownerName}`.toLowerCase();
    if (hay.includes(q)) {
      out.push({
        kind: 'deal',
        id: deal.id,
        title: `${deal.dealCode} — ${deal.customerName}`,
        subtitle: `${deal.propertyCode} (${deal.locality}) • ${formatPaiseInr(deal.agreedBrokeragePaise)}`,
        badge: deal.dealStatus,
      });
    }
  }

  for (const req of data.requirements) {
    const hay = `${req.requirementCode} ${req.customerName} ${req.customerPhone} ${req.preferredLocations.join(' ')}`.toLowerCase();
    if (hay.includes(q)) {
      out.push({
        kind: 'requirement',
        id: req.id,
        title: `${req.requirementCode} — ${req.customerName}`,
        subtitle: `${req.propertyTypes.join('/')} in ${req.preferredLocations.join(', ')} up to ₹${req.budgetMax.toLocaleString('en-IN')}`,
        badge: req.status,
      });
    }
  }

  return out.slice(0, limit);
}

// ─── Overdue & Upcoming Helpers (IST) ─────────────────────────────────────────

export function classifyTaskTiming(task: CrmTask, now = new Date()): 'completed' | 'overdue' | 'today' | 'upcoming' {
  if (task.status === 'Completed' || task.status === 'Cancelled') return 'completed';
  const todayKey = getIstDateKey(now);
  const dueKey = getIstDateKey(task.dueDate);
  if (!dueKey) return 'upcoming';
  if (dueKey < todayKey) return 'overdue';
  if (dueKey === todayKey) return 'today';
  return 'upcoming';
}

export function countUpcomingSiteVisits(visits: CrmSiteVisit[], now = new Date()): number {
  const nowMs = now.getTime();
  return visits.filter((v) => {
    if (v.status === 'Cancelled' || v.status === 'Completed' || v.status === 'No-show') return false;
    const ms = new Date(v.scheduledAt).getTime();
    return !Number.isNaN(ms) && ms >= nowMs - 2 * 60 * 60 * 1000;
  }).length;
}

// ─── Default Starter Message Templates (EN / HI / MR) ─────────────────────────

export const DEFAULT_CRM_TEMPLATES: Omit<CrmMessageTemplate, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'New Lead Welcome (English)',
    category: 'New Lead Welcome',
    language: 'English',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'Hello {{name}}, thank you for connecting with WithBroker Pune! Could you share your preferred Pune area, flat type (1RK/1BHK/2BHK), monthly budget, and move-in date so we can send verified matching flats right away?',
  },
  {
    name: 'New Lead Welcome (Hindi)',
    category: 'New Lead Welcome',
    language: 'Hindi',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'नमस्ते {{name}} जी, WithBroker Pune में संपर्क करने के लिए धन्यवाद! कृपया अपना पसंदीदा पुणे एरिया, फ्लैट टाइप (1RK/1BHK/2BHK), बजट और शिफ्टिंग डेट बताएं ताकि हम आपको वेरिफाइड ऑप्शन भेज सकें।',
  },
  {
    name: 'New Lead Welcome (Marathi)',
    category: 'New Lead Welcome',
    language: 'Marathi',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'नमस्कार {{name}}, WithBroker Pune शी संपर्क साधल्याबद्दल धन्यवाद! कृपया तुमचा पसंतीचा पुणे परिसर, फ्लॅट प्रकार (1RK/1BHK/2BHK), बजेट आणि शिफ्टिंगची तारीख कळवा, म्हणजे आम्ही तुम्हाला योग्य फ्लॅट्स पाठवू शकू.',
  },
  {
    name: 'Site Visit Confirmation (English)',
    category: 'Site Visit Confirmation',
    language: 'English',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'Hi {{name}}, your WithBroker site visit for {{propertyCode}} ({{locality}}) is confirmed for {{visitTime}}. Please reply YES to confirm or let us know if you need to reschedule.',
  },
  {
    name: 'Owner Availability Reconfirmation',
    category: 'Owner Availability Check',
    language: 'English',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'Hello {{name}}, checking in from WithBroker Pune regarding your listing {{propertyCode}} in {{locality}}. Is the flat still available for rent at ₹{{rent}}/month? Please reply AVAILABLE or RENTED so we keep your listing accurate.',
  },
  {
    name: 'Roommate Match Introduction',
    category: 'Roommate Match Intro',
    language: 'English',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'Hi {{name}}, we found a matching Roommate Connect vacancy in {{locality}} on WithBroker within your budget. Let us know a good time to share details and arrange a flat visit!',
  },
  {
    name: 'Inactive Lead Reactivation',
    category: 'Inactive Lead Reactivation',
    language: 'English',
    channel: 'WhatsApp',
    isDefault: true,
    body: 'Hi {{name}}, hope you are doing well! Are you still looking for a rental flat in {{locality}}, Pune? We have fresh verified listings added this week on withbrokers.in.',
  },
];

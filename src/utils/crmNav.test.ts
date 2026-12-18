import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRM_WORKSPACES,
  getNavSectionTitle,
  getWorkspaceForSection,
} from '../components/crm/CrmNavigation';
import {
  buildRealLeadTrendSeries,
  computeExecutivePipeline,
  computePeriodDeltaPercent,
  countSuccessfulRentals,
  getAdminGreeting,
  getCompactStageLabel,
  getInitials,
} from './crmDashboardStats';
import type { CrmDeal, CrmLead, CrmNavSection } from '../types/crm';

const ALL_CRM_SECTIONS: CrmNavSection[] = [
  'dashboard',
  'live-activity',
  'performance',
  'leads-all',
  'leads-new',
  'requirements',
  'owners',
  'brokers',
  'roommate-crm',
  'contacts',
  'pipeline',
  'properties-all',
  'properties-pending',
  'properties-available',
  'properties-rented',
  'roommate-listings',
  'property-matching',
  'inbox',
  'channel-whatsapp',
  'channel-telegram',
  'channel-website',
  'templates',
  'comm-history',
  'follow-ups',
  'tasks',
  'site-visits',
  'deals',
  'revenue',
  'calendar',
  'instagram-marketing',
  'analytics-website',
  'analytics-users',
  'analytics-search',
  'analytics-sources',
  'analytics-conversion',
  'analytics-areas',
  'analytics-campaigns',
  'reports',
  'notifications',
  'integrations',
  'automations',
  'users-roles',
  'audit-logs',
  'settings',
];

function makeLead(overrides: Partial<CrmLead> = {}): CrmLead {
  return {
    id: 'l-1',
    leadCode: 'WBL-101',
    name: 'Aman Sharma',
    phone: '9876543210',
    normalizedPhone: '9876543210',
    whatsapp: '9876543210',
    email: '',
    leadType: 'Tenant',
    source: 'WhatsApp',
    stage: 'New Lead',
    priority: 'Warm',
    score: 65,
    preferredLocations: ['Wadgaon Sheri'],
    budgetMin: null,
    budgetMax: 18000,
    propertyTypes: ['1BHK'],
    moveInTimeline: 'Immediate',
    occupancyType: '',
    propertyIdRef: '',
    tags: [],
    notes: [],
    stageHistory: [],
    lostReason: '',
    assignedTo: 'admin@withbrokers.in',
    nextFollowUpAt: null,
    lastContactedAt: null,
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    optOutWhatsApp: false,
    optOutTelegram: false,
    consentNote: '',
    contactId: '',
    createdAt: '2026-01-20T10:00:00.000Z',
    updatedAt: '2026-01-20T10:00:00.000Z',
    ...overrides,
  };
}

test('sidebar matches reference primary workspaces cleanly including Instagram Marketing', () => {
  assert.deepEqual(
    CRM_WORKSPACES.map((w) => w.label),
    ['Dashboard', 'Leads', 'Properties', 'Requirements', 'Follow-ups', 'Deals', 'Instagram Marketing', 'Reports', 'Settings']
  );
  assert.equal(CRM_WORKSPACES[0].items.length, 1);
});

test('all CRM sections are uniquely reachable across the workspaces', () => {
  const mappedIds = CRM_WORKSPACES.flatMap((ws) => ws.items.map((item) => item.id));
  assert.equal(mappedIds.length, ALL_CRM_SECTIONS.length);
  assert.equal(new Set(mappedIds).size, ALL_CRM_SECTIONS.length);

  for (const section of ALL_CRM_SECTIONS) {
    const ws = getWorkspaceForSection(section);
    assert.ok(
      ws.items.some((i) => i.id === section),
      `Section ${section} must resolve to a workspace containing it`
    );
    const title = getNavSectionTitle(section);
    assert.ok(title.length > 0, `Section ${section} must have a non-empty title`);
  }
});

test('each workspace defaultSection exists in its items', () => {
  for (const ws of CRM_WORKSPACES) {
    assert.ok(
      ws.items.some((item) => item.id === ws.defaultSection),
      `Workspace ${ws.id} defaultSection ${ws.defaultSection} must exist in items`
    );
  }
});

test('executive dashboard pipeline, greeting, initials, trend, and delta helpers compute real values accurately', () => {
  assert.equal(getAdminGreeting(new Date('2026-01-20T04:00:00.000Z')), 'Good Morning, Admin'); // 09:30 IST
  assert.equal(getAdminGreeting(new Date('2026-01-20T09:00:00.000Z')), 'Good Afternoon, Admin'); // 14:30 IST
  assert.equal(getAdminGreeting(new Date('2026-01-20T14:00:00.000Z')), 'Good Evening, Admin'); // 19:30 IST

  assert.equal(getInitials('Aman Sharma'), 'AS');
  assert.equal(getInitials('Pooja'), 'PO');
  assert.equal(getCompactStageLabel('Visit Scheduled').label, 'Site Visit');

  const sampleLeads = [
    makeLead({ id: '1', stage: 'New Lead', createdAt: '2026-01-25T10:00:00.000Z' }),
    makeLead({ id: '2', stage: 'Contacted', createdAt: '2026-01-26T10:00:00.000Z' }),
    makeLead({ id: '3', stage: 'Visit Scheduled', createdAt: '2026-01-27T10:00:00.000Z' }),
    makeLead({ id: '4', stage: 'Closed Won', createdAt: '2026-01-28T10:00:00.000Z' }),
    makeLead({ id: '5', stage: 'New Lead', createdAt: '2026-01-18T10:00:00.000Z' }),
  ];

  const pipe = computeExecutivePipeline(sampleLeads);
  assert.deepEqual(pipe, {
    newCount: 2,
    contactedCount: 1,
    siteVisitCount: 1,
    dealWonCount: 1,
  });

  const now = new Date('2026-01-29T12:00:00.000Z');
  const trend7d = buildRealLeadTrendSeries(sampleLeads, { preset: '7d' }, now);
  assert.equal(trend7d.length, 7);
  assert.equal(trend7d.reduce((acc, p) => acc + p.count, 0), 4);

  const delta = computePeriodDeltaPercent(sampleLeads, { preset: '7d' }, now);
  assert.equal(delta, 300); // 4 vs 1 in prior 7-day window

  assert.equal(computePeriodDeltaPercent(sampleLeads, { preset: 'all' }, now), null);
  assert.equal(countSuccessfulRentals([{ dealStatus: 'Closed Won' } as CrmDeal], 3), 3);
  assert.equal(
    countSuccessfulRentals([{ dealStatus: 'Closed Won' } as CrmDeal, { dealStatus: 'Closed Won' } as CrmDeal], 1),
    2
  );
});

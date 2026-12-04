import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateRevenueSummary,
  buildPropertyRecommendationMessage,
  buildSafeCsv,
  buildUtmCampaignUrl,
  classifyTaskTiming,
  computeDealFinancials,
  computeLeadScore,
  computePuneDemandIntelligence,
  detectDuplicates,
  formatPaiseInr,
  inrToPaise,
  matchPropertiesForRequirement,
  normalizeIndianPhone,
  renderMessageTemplate,
  resolveDateBounds,
  sanitizeCsvCell,
  searchCrmEntities,
} from './crmLogic';
import type { AdminPropertyRecord } from '../types/property';
import type { CrmDeal, CrmExpense, CrmLead, CrmRequirement, CrmTask } from '../types/crm';

function makeProperty(overrides: Partial<AdminPropertyRecord>): AdminPropertyRecord {
  return {
    id: 'prop-1',
    dbId: 1,
    propertyCode: 'WB-1001',
    title: '1BHK in Viman Nagar',
    propertyType: '1BHK',
    locality: 'Viman Nagar',
    subLocality: 'Viman Nagar',
    localitySlug: 'viman-nagar',
    societyName: 'Skyline Residency',
    publicAreaNote: 'Viman Nagar',
    coordinates: { lat: 18.5679, lng: 73.9143 },
    monthlyRent: 20000,
    securityDeposit: 40000,
    brokerageStatus: 'Applicable',
    brokerageAmount: 20000,
    furnishing: 'Semi-Furnished',
    bathrooms: 1,
    bathroomType: '1 Bathroom',
    balconies: 1,
    parking: 'Covered 2-Wheeler & Car Parking',
    waterAvailability: '24 Hours',
    liftAvailability: 'Lift Available',
    suitableFor: 'Family / Bachelors',
    availableFrom: 'Immediate',
    availabilityLabel: 'Available',
    listingStatus: 'active',
    workflowStatus: 'Available',
    submitterRole: 'Owner',
    submittedAt: '2026-12-01T10:00:00.000Z',
    approvedAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    isDemoListing: false,
    shortDescription: 'Spacious 1BHK',
    fullDescription: 'Spacious 1BHK in Viman Nagar',
    additionalNotes: '',
    facilities: ['Lift', 'Parking', 'Security', 'Balcony'],
    images: [],
    submitterName: 'Rajesh Sharma',
    submitterMobile: '9876543210',
    submitterWhatsapp: '9876543210',
    rejectionReason: null,
    ...overrides,
  };
}

function makeRequirement(overrides: Partial<CrmRequirement>): CrmRequirement {
  return {
    id: 'req-1',
    requirementCode: 'WB-REQ-101',
    leadId: 'lead-1',
    contactId: 'cnt-1',
    customerName: 'Sneha Joshi',
    customerPhone: '9822011223',
    category: 'Rental Flat',
    preferredLocations: ['Viman Nagar'],
    propertyTypes: ['1BHK'],
    budgetMin: 15000,
    budgetMax: 22000,
    depositLimit: 50000,
    moveInDate: 'Immediate',
    furnishingPreference: 'Semi-Furnished',
    occupancyType: 'Any',
    roommatePreference: '',
    parkingRequired: true,
    liftRequired: true,
    balconyRequired: true,
    amenities: ['Security'],
    urgency: 'Immediate',
    specialNotes: '',
    status: 'Active',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('CRM Phone Normalization & Duplicate Detection', () => {
  it('normalizes +91 and 0-prefixed Indian mobile numbers to 10 digits', () => {
    assert.equal(normalizeIndianPhone('+91 98346-26078'), '9834626078');
    assert.equal(normalizeIndianPhone('09834626078'), '9834626078');
    assert.equal(normalizeIndianPhone('9834626078'), '9834626078');
  });

  it('flags duplicate leads by phone or email without mutating or auto-merging', () => {
    const existing: CrmLead[] = [
      {
        id: 'l-1',
        leadCode: 'WB-LD-1001',
        name: 'Aarav Kulkarni',
        phone: '+91 98220 11223',
        normalizedPhone: '9822011223',
        whatsapp: '9822011223',
        email: 'aarav@example.com',
        leadType: 'Tenant',
        source: 'Website',
        stage: 'New Lead',
        priority: 'Hot',
        score: 80,
        preferredLocations: ['Kharadi'],
        budgetMin: 15000,
        budgetMax: 22000,
        propertyTypes: ['1BHK'],
        moveInTimeline: 'Immediate',
        occupancyType: 'Bachelors',
        propertyIdRef: '',
        tags: [],
        notes: [],
        stageHistory: [],
        lostReason: '',
        assignedTo: 'admin',
        nextFollowUpAt: null,
        lastContactedAt: null,
        utmSource: '',
        utmMedium: '',
        utmCampaign: '',
        optOutWhatsApp: false,
        optOutTelegram: false,
        consentNote: '',
        contactId: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ];

    const res = detectDuplicates({ phone: '09822011223', email: 'other@example.com' }, existing);
    assert.equal(res.hasDuplicates, true);
    assert.deepEqual(res.matchedLeadIds, ['l-1']);
    assert.equal(existing.length, 1);

    const noDup = detectDuplicates({ phone: '9822011223', excludeLeadId: 'l-1' }, existing);
    assert.equal(noDup.hasDuplicates, false);
  });
});

describe('CRM Integer Paise Financial Engine', () => {
  it('computes exact brokerage revenue, pending balance, and net income without floating-point drift', () => {
    assert.equal(inrToPaise(21500.5), 2150050);
    assert.equal(formatPaiseInr(2150000), '₹21,500');
    assert.equal(formatPaiseInr(2150050), '₹21,500.50');

    const dealCalc = computeDealFinancials({
      agreedBrokeragePaise: inrToPaise(25000),
      discountPaise: inrToPaise(2000),
      brokerSharePaise: inrToPaise(5000),
      amountReceivedPaise: inrToPaise(15000),
    });
    assert.equal(dealCalc.netPayableBrokeragePaise, 2300000);
    assert.equal(dealCalc.outstandingPaise, 800000);
    assert.equal(dealCalc.paymentStatus, 'Partially Paid');
    assert.equal(dealCalc.netCommissionAfterBrokerSharePaise, 1800000);

    const deals: CrmDeal[] = [
      {
        id: 'd1',
        dealCode: 'WB-DL-1',
        leadId: 'l1',
        customerName: 'A',
        customerPhone: '9822000001',
        propertyCode: 'WB-1001',
        propertyTitle: '1BHK',
        locality: 'Kharadi',
        ownerName: 'Owner',
        monthlyRentPaise: inrToPaise(20000),
        securityDepositPaise: inrToPaise(40000),
        agreedBrokeragePaise: inrToPaise(20000),
        tenantBrokeragePaise: inrToPaise(20000),
        ownerBrokeragePaise: 0,
        brokerSharePaise: inrToPaise(4000),
        discountPaise: inrToPaise(1000),
        amountReceivedPaise: inrToPaise(19000),
        paymentStatus: 'Paid',
        paymentMethod: 'UPI',
        dealStatus: 'Closed Won',
        moveInDate: '2026-12-10',
        closedAt: '2026-12-03T10:00:00.000Z',
        notes: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
      },
    ];
    const expenses: CrmExpense[] = [
      {
        id: 'e1',
        title: 'Instagram Ads',
        category: 'Ads & Marketing',
        amountPaise: inrToPaise(3500),
        incurredOn: '2026-12-02',
        notes: '',
        createdAt: '2026-12-02T10:00:00.000Z',
      },
    ];

    const summary = aggregateRevenueSummary(deals, expenses);
    assert.equal(summary.closedWonDeals, 1);
    assert.equal(summary.totalReceivedPaise, 1900000);
    assert.equal(summary.totalPendingPaise, 0);
    assert.equal(summary.netBusinessIncomePaise, 1150000); // 19000 - 4000 - 3500 = 11500
  });
});

describe('Smart Property Matching Engine', () => {
  it('scores exact available matches at 100 and excludes rented/pending/rejected properties', () => {
    const req = makeRequirement({});
    const props = [
      makeProperty({ id: 'p1', propertyCode: 'WB-1001', workflowStatus: 'Available' }),
      makeProperty({ id: 'p2', propertyCode: 'WB-1002', workflowStatus: 'Rented' }),
      makeProperty({ id: 'p3', propertyCode: 'WB-1003', workflowStatus: 'Pending' }),
      makeProperty({
        id: 'p4',
        propertyCode: 'WB-1004',
        locality: 'Kharadi',
        monthlyRent: 24000,
        propertyType: '2BHK',
        furnishing: 'Unfurnished',
        workflowStatus: 'Available',
      }),
    ];

    const matches = matchPropertiesForRequirement(req, props);
    assert.equal(matches.length, 2);
    assert.equal(matches[0].property.propertyCode, 'WB-1001');
    assert.equal(matches[0].score, 100);
    assert.ok(matches[1].score < matches[0].score);

    const strictBudgetMatches = matchPropertiesForRequirement(req, props, { strictMaxBudget: true });
    assert.equal(strictBudgetMatches.length, 1);

    const msg = buildPropertyRecommendationMessage('Sneha', [matches[0].property]);
    assert.ok(msg.includes('WB-1001'));
    assert.ok(msg.includes('https://www.withbrokers.in/property/WB-1001'));
  });
});

describe('CSV Injection Sanitizer & UTM Builder', () => {
  it('neutralizes leading formula characters in CSV cells', () => {
    assert.equal(sanitizeCsvCell('=HYPERLINK("http://evil")'), `"'=HYPERLINK(""http://evil"")"` );
    assert.equal(sanitizeCsvCell('+cmd|"/C calc"!A0'), `"'+cmd|""/C calc""!A0"`);
    assert.equal(sanitizeCsvCell('-1+1'), `'-1+1`);
    assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), `'@SUM(A1:A2)`);
    assert.equal(sanitizeCsvCell('Normal Name'), 'Normal Name');

    const csv = buildSafeCsv(['Name', 'Note'], [['Test', '=2+2']]);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes("'=2+2"));
  });

  it('builds valid UTM campaign links and renders template variables', () => {
    const url = buildUtmCampaignUrl({
      targetPath: '/flats-for-rent-in-kharadi',
      utmSource: 'instagram',
      utmMedium: 'reel',
      utmCampaign: 'pune_dec_2026',
    });
    assert.equal(
      url,
      'https://www.withbrokers.in/flats-for-rent-in-kharadi?utm_source=instagram&utm_medium=reel&utm_campaign=pune_dec_2026'
    );

    const rendered = renderMessageTemplate('Hi {{name}}, flat {{code}} is ready.', {
      name: 'Rohan',
      code: 'WB-101',
    });
    assert.equal(rendered, 'Hi Rohan, flat WB-101 is ready.');
  });
});

describe('Pune Demand Intelligence, Task Timing & Global Search', () => {
  it('computes high-demand low-supply insights from real leads & supply without fake numbers', () => {
    const stats = computePuneDemandIntelligence(
      [],
      [
        {
          id: 'l1',
          leadCode: 'WB-LD-1',
          name: 'Priya',
          phone: '9822000011',
          normalizedPhone: '9822000011',
          whatsapp: '9822000011',
          email: '',
          leadType: 'Tenant',
          source: 'Website',
          stage: 'New Lead',
          priority: 'Hot',
          score: 75,
          preferredLocations: ['Kharadi'],
          budgetMin: 15000,
          budgetMax: 22000,
          propertyTypes: ['1BHK'],
          moveInTimeline: 'Immediate',
          occupancyType: 'Female',
          propertyIdRef: '',
          tags: [],
          notes: [],
          stageHistory: [],
          lostReason: '',
          assignedTo: 'admin',
          nextFollowUpAt: null,
          lastContactedAt: null,
          utmSource: '',
          utmMedium: '',
          utmCampaign: '',
          optOutWhatsApp: false,
          optOutTelegram: false,
          consentNote: '',
          contactId: '',
          createdAt: '2026-12-03T10:00:00.000Z',
          updatedAt: '2026-12-03T10:00:00.000Z',
        },
        {
          id: 'l2',
          leadCode: 'WB-LD-2',
          name: 'Nikhil',
          phone: '9822000012',
          normalizedPhone: '9822000012',
          whatsapp: '9822000012',
          email: '',
          leadType: 'Tenant',
          source: 'WhatsApp',
          stage: 'Contacted',
          priority: 'Warm',
          score: 70,
          preferredLocations: ['Kharadi'],
          budgetMin: 18000,
          budgetMax: 25000,
          propertyTypes: ['2BHK'],
          moveInTimeline: 'Immediate',
          occupancyType: 'Family',
          propertyIdRef: '',
          tags: [],
          notes: [],
          stageHistory: [],
          lostReason: '',
          assignedTo: 'admin',
          nextFollowUpAt: null,
          lastContactedAt: null,
          utmSource: '',
          utmMedium: '',
          utmCampaign: '',
          optOutWhatsApp: false,
          optOutTelegram: false,
          consentNote: '',
          contactId: '',
          createdAt: '2026-12-03T11:00:00.000Z',
          updatedAt: '2026-12-03T11:00:00.000Z',
        },
      ],
      [],
      []
    );

    const kharadi = stats.find((s) => s.locality === 'Kharadi');
    assert.ok(kharadi);
    assert.equal(kharadi.tenantDemandCount, 2);
    assert.equal(kharadi.availableSupply, 0);
    assert.equal(kharadi.gapLabel, 'High Demand / Low Supply');

    const baner = stats.find((s) => s.locality === 'Baner');
    assert.equal(baner?.gapLabel, 'No Activity Yet');
  });

  it('classifies IST task due timing and resolves date bounds', () => {
    const now = new Date('2026-12-04T06:00:00.000Z'); // 11:30 AM IST on Dec 4
    const baseTask: CrmTask = {
      id: 't1',
      title: 'Call lead',
      description: '',
      category: 'Follow-up Call',
      priority: 'Hot',
      status: 'Pending',
      dueDate: '2026-12-03T10:00:00.000Z',
      leadId: '',
      leadName: '',
      propertyCode: '',
      assignedTo: 'admin',
      completedAt: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    assert.equal(classifyTaskTiming(baseTask, now), 'overdue');
    assert.equal(classifyTaskTiming({ ...baseTask, dueDate: '2026-12-04T08:00:00.000Z' }, now), 'today');
    assert.equal(classifyTaskTiming({ ...baseTask, status: 'Completed' }, now), 'completed');

    const bounds = resolveDateBounds({ preset: '7d' }, now);
    assert.ok(bounds.startMs !== null && bounds.endMs !== null && bounds.endMs > bounds.startMs);
    assert.ok(computeLeadScore({ phone: '9822000011', preferredLocations: ['Baner'], budgetMax: 20000 }) >= 65);
  });

  it('searches across properties and leads by code or phone', () => {
    const results = searchCrmEntities('WB-1001', {
      leads: [],
      properties: [makeProperty({ propertyCode: 'WB-1001' })],
      contacts: [],
      deals: [],
      requirements: [],
    });
    assert.equal(results.length, 1);
    assert.equal(results[0].kind, 'property');
  });
});

describe('Omnichannel Webhook Security & Bot Commands', () => {
  it('validates Meta WhatsApp HMAC-SHA256 signatures and Telegram secret headers', async () => {
    const crypto = await import('crypto');
    const serverMod = await import('../lib/crmServer');
    const rawBody = JSON.stringify({ entry: [] });
    const secret = 'test-app-secret-123';
    const validSig =
      'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');

    assert.equal(serverMod.verifyWhatsAppHubSignature(rawBody, validSig, secret), true);
    assert.equal(serverMod.verifyWhatsAppHubSignature(rawBody, 'sha256=deadbeef', secret), false);
    assert.equal(serverMod.verifyWhatsAppHubSignature(rawBody, undefined, secret), false);

    assert.equal(serverMod.verifyTelegramSecretHeader('my-secret', 'my-secret'), true);
    assert.equal(serverMod.verifyTelegramSecretHeader('wrong', 'my-secret'), false);

    const parsed = serverMod.parseWhatsAppCloudWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: '919822011223', profile: { name: 'Riya Patil' } }],
                messages: [
                  {
                    id: 'wamid.TEST001',
                    from: '919822011223',
                    type: 'text',
                    text: { body: 'Interested in WB-1001 1BHK' },
                  },
                  {
                    id: 'wamid.TEST001',
                    from: '919822011223',
                    type: 'text',
                    text: { body: 'Duplicate replay' },
                  },
                  {
                    id: 'wamid.TEST002',
                    from: '919822011223',
                    type: 'text',
                    text: { body: 'STOP' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].propertyCode, 'WB-1001');
    assert.equal(parsed[0].duplicate, false);
    assert.equal(parsed[1].duplicate, true);
    assert.equal(parsed[2].isOptOut, true);

    const tgReply = serverMod.buildTelegramBotReply('/findflat');
    assert.equal(tgReply.enquiryType, 'Tenant');
    assert.ok(tgReply.replyText.includes('Pune'));
  });
});


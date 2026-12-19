import test from 'node:test';
import assert from 'node:assert/strict';
import type { AdminPropertyRecord } from '../types/property';
import type { RoommateListingRecord } from '../types/roommate';
import {
  DEFAULT_INSTAGRAM_CONNECTION,
  detectInstagramListingConflicts,
  filterSelectableListings,
  formatHashtagsBlock,
  generateInstagramCaption,
  generateInstagramHashtags,
  getEligibleInstagramListings,
  normalizeHashtag,
  parseHashtagInput,
  summarizeInstagramQueue,
  validateInstagramPostAction,
  type InstagramPostRecord,
} from './instagramMarketing';

function makeProperty(overrides: Partial<AdminPropertyRecord> = {}): AdminPropertyRecord {
  return {
    id: 'WB-1001',
    dbId: 1,
    propertyCode: 'WB-1001',
    title: '2BHK Furnished Flat in Viman Nagar',
    propertyType: '2BHK',
    locality: 'Viman Nagar',
    subLocality: 'Viman Nagar',
    localitySlug: 'viman-nagar',
    societyName: 'Clover Park',
    publicAreaNote: 'Near Symbiosis',
    coordinates: { lat: 18.5679, lng: 73.9143 },
    monthlyRent: 28000,
    securityDeposit: 60000,
    brokerageStatus: 'No Brokerage',
    brokerageAmount: 0,
    furnishing: 'Fully Furnished',
    bathroomType: '2 Bathrooms',
    bathrooms: 2,
    balconies: 1,
    parking: 'Covered Car Parking',
    waterAvailability: '24 Hours',
    liftAvailability: 'Yes',
    suitableFor: 'Family / Bachelors',
    availableFrom: 'Immediate',
    availabilityLabel: 'Available',
    listingStatus: 'active',
    workflowStatus: 'Available',
    submitterRole: 'Owner',
    submitterName: 'Rajesh',
    submitterMobile: '9876543210',
    submitterWhatsapp: '9876543210',
    rejectionReason: null,
    submittedAt: '2026-12-01T10:00:00.000Z',
    approvedAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    isDemoListing: false,
    shortDescription: 'Spacious 2BHK',
    fullDescription: 'Well-ventilated 2BHK apartment near Symbiosis.',
    additionalNotes: '',
    facilities: ['Lift', 'Parking'],
    images: ['fbphoto://photo-1', 'fbphoto://photo-2'],
    ...overrides,
  };
}

function makeRoommate(overrides: Partial<RoommateListingRecord> = {}): RoommateListingRecord {
  return {
    id: 'rm-1',
    listingCode: 'WB-RM-2001',
    userId: 'user-1',
    listingType: 'have_room',
    flatOccupancy: 'Pre-Occupied Flat',
    name: 'Ananya',
    contactNumber: '9876543211',
    whatsappNumber: '9876543211',
    gender: 'Female',
    age: 25,
    occupation: 'Working Professional',
    roomType: '2BHK Sharing',
    location: 'Kharadi',
    localitySlug: 'kharadi-bypass',
    buildingName: 'EON Homes',
    showExactAddress: false,
    showPublicContact: false,
    rent: 12500,
    deposit: 25000,
    brokerage: 0,
    furnishing: 'Semi-Furnished',
    availableFrom: '2026-12-20',
    existingRoommates: 1,
    peopleRequired: 1,
    preferredGender: 'Female',
    preferredOccupation: 'Working Professional',
    preferredAgeRange: '22-30',
    foodPreference: 'Any',
    smokingPreference: 'No',
    description: 'Single occupancy room in 2BHK near EON IT Park.',
    images: ['fbphoto://rm-photo-1'],
    status: 'Active',
    rejectionReason: null,
    reportCount: 0,
    createdAt: '2026-12-03T10:00:00.000Z',
    approvedAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
    expiresAt: '2027-01-05T10:00:00.000Z',
    ...overrides,
  };
}

test('getEligibleInstagramListings includes only Available properties and Active roommates', () => {
  const properties: AdminPropertyRecord[] = [
    makeProperty({ propertyCode: 'WB-1001', workflowStatus: 'Available' }),
    makeProperty({ propertyCode: 'WB-1002', workflowStatus: 'Pending' }),
    makeProperty({ propertyCode: 'WB-1003', workflowStatus: 'Rejected' }),
    makeProperty({ propertyCode: 'WB-1004', workflowStatus: 'Rented' }),
  ];
  const roommates: RoommateListingRecord[] = [
    makeRoommate({ listingCode: 'WB-RM-2001', status: 'Active' }),
    makeRoommate({ listingCode: 'WB-RM-2002', status: 'Pending' }),
    makeRoommate({ listingCode: 'WB-RM-2003', status: 'Fulfilled' }),
    makeRoommate({ listingCode: 'WB-RM-2004', status: 'Rejected' }),
  ];

  const eligible = getEligibleInstagramListings(properties, roommates);
  assert.equal(eligible.length, 2);
  assert.deepEqual(
    eligible.map((l) => l.code),
    ['WB-RM-2001', 'WB-1001']
  );
  assert.deepEqual(eligible[1].images, ['fbphoto://photo-1', 'fbphoto://photo-2']);
});

test('filterSelectableListings filters by listing kind and search text', () => {
  const eligible = getEligibleInstagramListings([makeProperty()], [makeRoommate()]);
  assert.equal(filterSelectableListings(eligible, 'all', '').length, 2);
  assert.equal(filterSelectableListings(eligible, 'property', '').length, 1);
  assert.equal(filterSelectableListings(eligible, 'roommate', '').length, 1);
  assert.equal(filterSelectableListings(eligible, 'all', 'viman').length, 1);
  assert.equal(filterSelectableListings(eligible, 'all', 'WB-RM-2001').length, 1);
  assert.equal(filterSelectableListings(eligible, 'all', 'nonexistent').length, 0);
});

test('caption and hashtag generators build real listing copy and deduplicated hashtags', () => {
  const [roommate, property] = getEligibleInstagramListings([makeProperty()], [makeRoommate()]);

  const propCaption = generateInstagramCaption(property);
  assert.match(propCaption, /Viman Nagar/);
  assert.match(propCaption, /WB-1001/);
  assert.match(propCaption, /₹28,000\/month/);

  const rmCaption = generateInstagramCaption(roommate);
  assert.match(rmCaption, /Kharadi/);
  assert.match(rmCaption, /WB-RM-2001/);

  const tags = generateInstagramHashtags(property);
  assert.ok(tags.includes('#WithBroker'));
  assert.ok(tags.includes('#VimanNagar'));
  assert.ok(tags.includes('#NoBrokeragePune'));

  assert.equal(normalizeHashtag('  ##Pune Rentals! '), '#PuneRentals');
  const parsed = parseHashtagInput('#punerentals, viman_nagar  #Kharadi', ['#WithBroker']);
  assert.deepEqual(parsed, ['#WithBroker', '#punerentals', '#viman_nagar', '#Kharadi']);
  assert.equal(formatHashtagsBlock(['WithBroker', '#Pune']), '#WithBroker #Pune');
});

test('validateInstagramPostAction blocks publishing when Instagram API is not connected', () => {
  assert.equal(DEFAULT_INSTAGRAM_CONNECTION.connected, false);
  assert.equal(DEFAULT_INSTAGRAM_CONNECTION.statusLabel, 'Not configured');

  const [listing] = getEligibleInstagramListings([makeProperty()], []);

  const pubResult = validateInstagramPostAction({
    listing,
    caption: 'Available 2BHK in Viman Nagar',
    hashtags: ['#WithBroker'],
    instagramConnected: false,
    action: 'publish',
  });
  assert.equal(pubResult.ok, false);
  assert.match(pubResult.error || '', /disabled/i);

  const pubPendingAutoResult = validateInstagramPostAction({
    listing,
    caption: 'Available 2BHK in Viman Nagar',
    hashtags: ['#WithBroker'],
    instagramConnected: true,
    autoPublishingEnabled: false,
    action: 'publish',
  });
  assert.equal(pubPendingAutoResult.ok, false);
  assert.match(pubPendingAutoResult.error || '', /disabled/i);

  const draftResult = validateInstagramPostAction({
    listing,
    caption: 'Available 2BHK in Viman Nagar',
    hashtags: ['#WithBroker'],
    instagramConnected: false,
    action: 'draft',
  });
  assert.equal(draftResult.ok, true);

  const pastSchedule = validateInstagramPostAction({
    listing,
    caption: 'Available 2BHK in Viman Nagar',
    hashtags: ['#WithBroker'],
    scheduledFor: '2026-01-01T10:00',
    instagramConnected: false,
    action: 'schedule',
    nowMs: new Date('2026-12-10T10:00:00.000Z').getTime(),
  });
  assert.equal(pastSchedule.ok, false);

  const futureSchedule = validateInstagramPostAction({
    listing,
    caption: 'Available 2BHK in Viman Nagar',
    hashtags: ['#WithBroker'],
    scheduledFor: '2026-12-20T10:00',
    instagramConnected: false,
    action: 'schedule',
    nowMs: new Date('2026-12-10T10:00:00.000Z').getTime(),
  });
  assert.equal(futureSchedule.ok, true);
});

test('summarizeInstagramQueue computes exact counts without fabricated numbers', () => {
  const posts: InstagramPostRecord[] = [
    {
      id: 'ig-1',
      listingKind: 'property',
      listingCode: 'WB-1001',
      listingTitle: '2BHK',
      locality: 'Viman Nagar',
      monthlyRent: 28000,
      imageUrl: '',
      posterHeadline: '2BHK in Viman Nagar',
      posterSubheadline: 'Fully Furnished',
      posterBadgeText: 'No Brokerage',
      posterTheme: 'purple',
      caption: 'Draft caption',
      hashtags: ['#WithBroker'],
      status: 'draft',
      scheduledFor: null,
      publishedAt: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      createdBy: 'admin@withbrokers.in',
    },
    {
      id: 'ig-2',
      listingKind: 'roommate',
      listingCode: 'WB-RM-2001',
      listingTitle: '2BHK Sharing',
      locality: 'Kharadi',
      monthlyRent: 12500,
      imageUrl: '',
      posterHeadline: 'Roommate Wanted',
      posterSubheadline: 'Kharadi',
      posterBadgeText: 'Room Available',
      posterTheme: 'midnight',
      caption: 'Scheduled caption',
      hashtags: ['#WithBroker'],
      status: 'scheduled',
      scheduledFor: '2026-12-20T10:00:00.000Z',
      publishedAt: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      createdBy: 'admin@withbrokers.in',
    },
  ];

  assert.deepEqual(summarizeInstagramQueue(posts), {
    published: 0,
    drafts: 1,
    scheduled: 1,
  });
});

test('generateInstagramCaption formats dates naturally, omits missing fields, and matches clean emoji format', () => {
  const [roommate, property] = getEligibleInstagramListings(
    [
      makeProperty({
        propertyType: '1RK',
        locality: 'Warje',
        monthlyRent: 11000,
        securityDeposit: undefined,
        furnishing: 'Unfurnished',
        brokerageStatus: 'Applicable',
        brokerageAmount: 11000,
        availableFrom: '2026-12-15',
      }),
    ],
    [makeRoommate({ availableFrom: '2026-12-20' })]
  );

  const propCaption = generateInstagramCaption({ ...property, furnishing: '' });
  assert.match(propCaption, /^🏠 1RK Flat Available for Rent – Warje, Pune/);
  assert.match(propCaption, /💰 Rent: ₹11,000\/month/);
  assert.doesNotMatch(propCaption, /Deposit:/);
  assert.doesNotMatch(propCaption, /Furnishing:/);
  assert.match(propCaption, /📅 Available from: 15 Dec 2026/);
  assert.doesNotMatch(propCaption, /Zero Brokerage/);
  assert.match(propCaption, /🌐 withbrokers\.in/);

  const rmCaption = generateInstagramCaption(roommate);
  assert.match(rmCaption, /^🤝 Room Available/);
  assert.match(rmCaption, /📅 Available from: 20 Dec 2026/);
});

test('detectInstagramListingConflicts catches rent, deposit, brokerage, photo, and title conflicts', () => {
  const [listing] = getEligibleInstagramListings(
    [
      makeProperty({
        title: 'Extremely Long Property Title That Repeats Locality Name And Details In Viman Nagar Pune',
        monthlyRent: 28000,
        securityDeposit: 400000, // > 12x rent
        brokerageStatus: 'No Brokerage',
        brokerageAmount: 14000, // conflicts with No Brokerage
        fullDescription: 'Rent: ₹30,000 and deposit ₹75,000. Brokerage applicable for direct deals.',
        images: [],
      }),
    ],
    []
  );

  const conflicts = detectInstagramListingConflicts(
    listing,
    '💰 Rent: ₹26,000/month\n🔐 Deposit: ₹60,000'
  );
  const ids = new Set(conflicts.map((c) => c.id));
  assert.ok(ids.has('missing-photo'));
  assert.ok(ids.has('long-title'));
  assert.ok(ids.has('rent-desc-conflict'));
  assert.ok(ids.has('rent-caption-conflict'));
  assert.ok(ids.has('deposit-ratio'));
  assert.ok(ids.has('deposit-desc-conflict'));
  assert.ok(ids.has('deposit-caption-conflict'));
  assert.ok(ids.has('brokerage-amount-conflict'));
  assert.ok(ids.has('brokerage-text-conflict'));

  // Clean listing with matching caption has zero conflicts
  const [clean] = getEligibleInstagramListings([makeProperty()], []);
  assert.deepEqual(detectInstagramListingConflicts(clean, generateInstagramCaption(clean)), []);
});


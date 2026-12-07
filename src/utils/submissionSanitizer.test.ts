import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCanonicalPublicPropertyPayload,
  buildCanonicalSubmissionPayload,
  buildPublicPropertyStatusPatch,
  buildSubmissionStatusPatch,
  buildUpdatePatchSpec,
  sanitizeIndianPhone10,
} from './submissionSanitizer';

const MOCK_TS = { seconds: 1764050490, nanoseconds: 382000000 };
const NOW_TS = { seconds: 1764820000, nanoseconds: 0 };

test('buildCanonicalSubmissionPayload strips legacy extra keys and fills missing required fields', () => {
  const legacyRaw: Record<string, unknown> = {
    propertyCode: 'WB-1001',
    title: '1BHK Furnished Flat Near Phoenix Mall',
    propertyType: '1BHK',
    locality: 'Near Phoenix Mall, Wadgaon Sheri, Pune',
    subLocality: 'Near Phoenix Mall',
    localitySlug: 'wadgaon-sheri',
    monthlyRent: 21000,
    furnishing: 'Fully Furnished',
    // Legacy extra keys that would fail Firestore hasOnly()
    availabilityLabel: 'Available',
    listingStatus: 'active',
    isDemoListing: false,
    id: 'wb-flat-1',
    coordinates: { lat: 18.5608, lng: 73.9206 },
    // Missing bathrooms, balconies, brokerageAmount, additionalNotes, submitterMobile, etc.
  };

  const payload = buildCanonicalSubmissionPayload(
    'WB-1001',
    legacyRaw,
    { workflowStatus: 'Rented' },
    { submittedAt: MOCK_TS, approvedAt: MOCK_TS, updatedAt: NOW_TS }
  );

  assert.equal(payload.propertyCode, 'WB-1001');
  assert.equal(payload.workflowStatus, 'Rented');
  assert.equal('availabilityLabel' in payload, false);
  assert.equal('listingStatus' in payload, false);
  assert.equal('isDemoListing' in payload, false);
  assert.equal('id' in payload, false);
  assert.equal('coordinates' in payload, false);

  assert.equal(payload.bathrooms, 1);
  assert.equal(payload.balconies, 0);
  assert.equal(payload.brokerageAmount, 0);
  assert.match(String(payload.submitterMobile), /^[6-9][0-9]{9}$/);
  assert.match(String(payload.submitterWhatsapp), /^[6-9][0-9]{9}$/);
  assert.ok(String(payload.fullDescription).length >= 10);
  assert.equal(payload.submittedAt, MOCK_TS);
  assert.equal(payload.updatedAt, NOW_TS);
});

test('buildCanonicalSubmissionPayload clamps out-of-range edits and short descriptions safely', () => {
  const payload = buildCanonicalSubmissionPayload(
    'WB-1001',
    {
      propertyCode: 'WB-1001',
      submitterName: 'WithBroker Team',
      submitterMobile: '9834626078',
      submitterWhatsapp: '9834626078',
    },
    {
      title: 'A', // too short (< 3)
      locality: 'Wadgaon Sheri',
      monthlyRent: 100, // below min 500
      securityDeposit: -50,
      brokerageAmount: -10,
      fullDescription: 'short', // too short (< 10)
      submitterMobile: '+91 98346 26078',
      workflowStatus: 'Available',
    },
    { submittedAt: MOCK_TS, approvedAt: MOCK_TS, updatedAt: NOW_TS }
  );

  assert.ok(String(payload.title).length >= 3);
  assert.equal(payload.monthlyRent, 500);
  assert.equal(payload.securityDeposit, 0);
  assert.equal(payload.brokerageAmount, 0);
  assert.ok(String(payload.fullDescription).length >= 10);
  assert.equal(payload.submitterMobile, '9834626078');
  assert.equal(payload.localitySlug, 'wadgaon-sheri');
});

test('buildCanonicalPublicPropertyPayload removes all private submitter PII', () => {
  const pub = buildCanonicalPublicPropertyPayload(
    'WB-1001',
    {
      propertyCode: 'WB-1001',
      title: '1BHK Furnished Flat Near Phoenix Mall',
      propertyType: '1BHK',
      locality: 'Wadgaon Sheri, Pune',
      subLocality: 'Wadgaon Sheri',
      localitySlug: 'wadgaon-sheri',
      monthlyRent: 21000,
      furnishing: 'Fully Furnished',
      submitterName: 'Private Owner',
      submitterMobile: '9876543210',
      submitterWhatsapp: '9876543210',
      rejectionReason: 'Internal note',
    },
    'Rented',
    { submittedAt: MOCK_TS, approvedAt: MOCK_TS, updatedAt: NOW_TS }
  );

  assert.equal('submitterName' in pub, false);
  assert.equal('submitterMobile' in pub, false);
  assert.equal('submitterWhatsapp' in pub, false);
  assert.equal('rejectionReason' in pub, false);
  assert.equal(pub.workflowStatus, 'Rented');
  assert.equal(pub.availabilityLabel, 'Rented Out');
  assert.equal(pub.availableFrom, 'Rented Out');
});

test('sanitizeIndianPhone10 handles +91 prefixes and invalid inputs safely', () => {
  assert.equal(sanitizeIndianPhone10('+91 98346-26078'), '9834626078');
  assert.equal(sanitizeIndianPhone10('12345', '9876543210'), '9876543210');
  assert.equal(sanitizeIndianPhone10('', ''), '9834626078');
});

test('buildCanonicalSubmissionPayload repairs malformed propertyCode, emoji short strings, and videos list', () => {
  const payload = buildCanonicalSubmissionPayload(
    'WB-769490',
    {
      propertyCode: 'INVALID_CODE',
      title: '🏠🏠', // 4 UTF-16 code units but only 2 Unicode chars (< 3)
      fullDescription: '🏠🏠🏠🏠🏠', // 10 UTF-16 code units but only 5 Unicode chars (< 10)
      videos: ['fbvideo://video-1', '', 'fbvideo://video-2', 'fbvideo://video-3', 'fbvideo://video-4', 'fbvideo://video-5'],
    },
    { workflowStatus: 'Available' },
    { submittedAt: MOCK_TS, approvedAt: MOCK_TS, updatedAt: NOW_TS }
  );

  assert.equal(payload.propertyCode, 'WB-769490');
  assert.ok(Array.from(String(payload.title)).length >= 3);
  assert.ok(Array.from(String(payload.fullDescription)).length >= 10);
  assert.deepEqual(payload.videos, [
    'fbvideo://video-1',
    'fbvideo://video-2',
    'fbvideo://video-3',
    'fbvideo://video-4',
  ]);
});

test('buildUpdatePatchSpec preserves valid immutable server fields and marks legacy keys for deletion', () => {
  const raw: Record<string, unknown> = {
    propertyCode: 'WB-883204',
    submittedAt: MOCK_TS,
    approvedAt: null,
    videos: [],
    availabilityLabel: 'Available',
    listingStatus: 'active',
    coordinates: { lat: 18.55, lng: 73.92 },
  };

  const canonical = buildCanonicalSubmissionPayload(
    'WB-883204',
    raw,
    { workflowStatus: 'Available' },
    { submittedAt: MOCK_TS, approvedAt: NOW_TS, updatedAt: NOW_TS }
  );

  const patch = buildUpdatePatchSpec(raw, canonical, {
    preserveServerSubmittedAt: true,
    preserveServerApprovedAt: false,
  });

  // Immutable valid fields stay untouched on the server
  assert.equal('submittedAt' in patch.fieldsToSet, false);
  assert.equal('propertyCode' in patch.fieldsToSet, false);
  // Newly set approvedAt & updatedAt ARE sent
  assert.equal(patch.fieldsToSet.approvedAt, NOW_TS);
  assert.equal(patch.fieldsToSet.updatedAt, NOW_TS);
  assert.equal(patch.fieldsToSet.workflowStatus, 'Available');
  // Legacy / empty-videos keys not in canonical are marked for deleteField()
  assert.deepEqual(
    patch.keysToDelete.sort(),
    ['availabilityLabel', 'coordinates', 'listingStatus', 'videos'].sort()
  );
});

test('buildUpdatePatchSpec repairs missing or invalid submittedAt, approvedAt, and propertyCode', () => {
  const raw: Record<string, unknown> = {
    propertyCode: 'BROKEN',
    submittedAt: 'not-a-timestamp',
    approvedAt: MOCK_TS,
  };

  const canonical = buildCanonicalSubmissionPayload(
    'WB-883204',
    raw,
    { workflowStatus: 'Rejected', rejectionReason: 'Duplicate' },
    { submittedAt: NOW_TS, approvedAt: MOCK_TS, updatedAt: NOW_TS }
  );

  const patch = buildUpdatePatchSpec(raw, canonical, {
    preserveServerSubmittedAt: false,
    preserveServerApprovedAt: true,
  });

  assert.equal(patch.fieldsToSet.propertyCode, 'WB-883204');
  assert.equal(patch.fieldsToSet.submittedAt, NOW_TS);
  assert.equal('approvedAt' in patch.fieldsToSet, false);
  assert.deepEqual(patch.keysToDelete, []);
});

test('buildSubmissionStatusPatch emits ONLY the 3–4 workflow status fields allowed by firestore.rules', () => {
  const approvePatch = buildSubmissionStatusPatch('Available', {
    setApprovedAt: true,
    approvedAtValue: NOW_TS,
    updatedAtValue: NOW_TS,
  });
  assert.deepEqual(Object.keys(approvePatch).sort(), [
    'approvedAt',
    'rejectionReason',
    'updatedAt',
    'workflowStatus',
  ]);
  assert.equal(approvePatch.workflowStatus, 'Available');
  assert.equal(approvePatch.rejectionReason, null);
  assert.equal(approvePatch.approvedAt, NOW_TS);

  const rejectPatch = buildSubmissionStatusPatch('Rejected', {
    rejectionReason: 'Incomplete flat details',
    setApprovedAt: false,
    updatedAtValue: NOW_TS,
  });
  assert.deepEqual(Object.keys(rejectPatch).sort(), [
    'rejectionReason',
    'updatedAt',
    'workflowStatus',
  ]);
  assert.equal(rejectPatch.workflowStatus, 'Rejected');
  assert.equal(rejectPatch.rejectionReason, 'Incomplete flat details');
});

test('buildPublicPropertyStatusPatch emits ONLY the allowed public status fields', () => {
  const rentedPatch = buildPublicPropertyStatusPatch('Rented', {
    rawAvailableFrom: 'Immediate',
    setApprovedAt: false,
    updatedAtValue: NOW_TS,
  });
  assert.deepEqual(Object.keys(rentedPatch).sort(), [
    'availabilityLabel',
    'availableFrom',
    'updatedAt',
    'workflowStatus',
  ]);
  assert.equal(rentedPatch.workflowStatus, 'Rented');
  assert.equal(rentedPatch.availabilityLabel, 'Rented Out');
  assert.equal(rentedPatch.availableFrom, 'Rented Out');

  const availPatch = buildPublicPropertyStatusPatch('Available', {
    rawAvailableFrom: 'Rented Out',
    setApprovedAt: true,
    approvedAtValue: NOW_TS,
    updatedAtValue: NOW_TS,
  });
  assert.equal(availPatch.workflowStatus, 'Available');
  assert.equal(availPatch.availabilityLabel, 'Available');
  assert.equal(availPatch.availableFrom, 'Immediate');
  assert.equal(availPatch.approvedAt, NOW_TS);
});

test('firestore.rules enforces verified sole-admin authorization on approval and blocks non-admin updates', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // Verify admin emails match authorized list and require email_verified == true
  assert.match(rulesText, /function isVerifiedUser\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;/);
  assert.match(rulesText, /'yogeshbkumbhar0\.2@gmail\.com'/);
  assert.match(rulesText, /'shubhamkumbhar726@gmail\.com'/);

  // Verify zero wildcard open-write rules
  assert.equal(/allow\s+(read,\s*)?write\s*:\s*if\s+true/.test(rulesText), false);

  // Verify property_submissions allow update requires isSoleAdmin() and supports minimal status fields
  const subBlock = rulesText.slice(
    rulesText.indexOf('match /property_submissions/{submissionId}'),
    rulesText.indexOf('match /roommate_listings/{listingId}')
  );
  assert.match(subBlock, /allow update:\s*if isSoleAdmin\(\)/);
  assert.match(
    subBlock,
    /affectedKeys\(\)\.hasOnly\(\[\s*'workflowStatus',\s*'rejectionReason',\s*'approvedAt',\s*'updatedAt'\s*\]\)/
  );
  // Public create still strictly enforces Pending and blocks self-approval
  assert.match(subBlock, /incoming\(\)\.workflowStatus == 'Pending'/);

  // Verify public_properties create & update require isSoleAdmin()
  const pubBlock = rulesText.slice(
    rulesText.indexOf('match /public_properties/{propertyId}'),
    rulesText.indexOf('match /property_submissions/{submissionId}')
  );
  assert.match(pubBlock, /allow create:\s*if isSoleAdmin\(\)/);
  assert.match(pubBlock, /allow update:\s*if isSoleAdmin\(\)/);
});




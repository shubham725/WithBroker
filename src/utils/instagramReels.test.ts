import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REEL_DURATION_OPTIONS,
  REEL_FPS,
  REEL_HEIGHT,
  REEL_MAX_PHOTOS,
  REEL_MUSIC_TRACKS,
  REEL_SAFE_ZONE,
  REEL_TEMPLATES,
  REEL_WIDTH,
  buildReelMp4Filename,
  buildReelTimeline,
  estimateReelMp4Bytes,
  formatBytesCompact,
  getDefaultCtaText,
  getDefaultOpeningHook,
  getReelTemplateById,
  getReelTransitionDurationSec,
  reorderReelPhotos,
  sanitizeReelConfig,
  validatePublicReelVideoUrl,
} from './instagramReels.ts';

test('REEL_TEMPLATES defines all 5 required professional templates with distinct palettes', () => {
  assert.equal(REEL_TEMPLATES.length, 5);
  assert.deepEqual(
    REEL_TEMPLATES.map((t) => t.id),
    [
      'royal_purple',
      'luxury_black_gold',
      'modern_minimal',
      'bold_property_showcase',
      'roommate_flatmate',
    ]
  );
  assert.equal(getReelTemplateById('unknown_tpl').id, 'royal_purple');
  assert.equal(getReelTemplateById('luxury_black_gold').palette.isLight, false);
  assert.equal(getReelTemplateById('modern_minimal').palette.isLight, true);
});

test('buildReelTimeline hits exact duration targets (15s, 20s, 30s) with hook -> photos -> details -> cta', () => {
  const photos = [
    'https://images.example.com/1.jpg',
    'https://images.example.com/2.jpg',
    'https://images.example.com/3.jpg',
  ];
  for (const durationSec of REEL_DURATION_OPTIONS) {
    const scenes = buildReelTimeline({
      durationSec,
      photos,
      openingHook: 'Verified 2BHK in Baner',
      listingTitle: 'Sunlit 2BHK Flat',
      locality: 'Baner',
      ctaText: 'DM WB-201 for visit',
    });
    assert.equal(scenes[0].kind, 'hook');
    assert.equal(scenes[scenes.length - 2].kind, 'details');
    assert.equal(scenes[scenes.length - 1].kind, 'cta');
    const photoScenes = scenes.filter((s) => s.kind === 'photo');
    assert.equal(photoScenes.length, 3);
    assert.equal(scenes[0].startSec, 0);
    assert.ok(Math.abs(scenes[scenes.length - 1].endSec - durationSec) < 0.01);
  }
});

test('buildReelTimeline deduplicates photos, caps at 10, and handles empty photos safely', () => {
  const emptyScenes = buildReelTimeline({
    durationSec: 15,
    photos: [],
    openingHook: '',
    listingTitle: 'Cozy 1BHK',
    locality: 'Wakad',
    ctaText: '',
  });
  assert.equal(emptyScenes.filter((s) => s.kind === 'photo').length, 1);

  const manyPhotos = Array.from({ length: 14 }, (_, i) => `https://images.example.com/${i}.jpg`);
  const capped = buildReelTimeline({
    durationSec: 30,
    photos: [...manyPhotos, manyPhotos[0]],
    openingHook: 'Tour',
    listingTitle: 'Tour',
    locality: 'Pune',
    ctaText: 'Call now',
  });
  assert.equal(capped.filter((s) => s.kind === 'photo').length, REEL_MAX_PHOTOS);
});

test('reorderReelPhotos reorders immutably and handles invalid indices safely', () => {
  const original = ['a', 'b', 'c', 'd'];
  const moved = reorderReelPhotos(original, 0, 2);
  assert.deepEqual(moved, ['b', 'c', 'a', 'd']);
  assert.deepEqual(original, ['a', 'b', 'c', 'd']);
  assert.deepEqual(reorderReelPhotos(original, -1, 2), original);
  assert.deepEqual(reorderReelPhotos(original, 1, 99), original);
});

test('Instagram safe zone constants keep usable frame inside 1080x1920 9:16 bounds', () => {
  assert.equal(REEL_WIDTH, 1080);
  assert.equal(REEL_HEIGHT, 1920);
  assert.equal(REEL_FPS, 30);
  const usableW = REEL_WIDTH - REEL_SAFE_ZONE.left - REEL_SAFE_ZONE.right;
  const usableH = REEL_HEIGHT - REEL_SAFE_ZONE.top - REEL_SAFE_ZONE.bottom;
  assert.ok(usableW >= 800);
  assert.ok(usableH >= 1200);
  assert.ok(getReelTransitionDurationSec('slow') > getReelTransitionDurationSec('normal'));
  assert.ok(getReelTransitionDurationSec('normal') > getReelTransitionDurationSec('fast'));
});

test('validatePublicReelVideoUrl rejects HTTP, localhost, private IPs, and embedded creds', () => {
  assert.equal(validatePublicReelVideoUrl('https://cdn.withbrokers.in/reel.mp4').valid, true);
  assert.equal(validatePublicReelVideoUrl('http://cdn.withbrokers.in/reel.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://localhost/reel.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://127.0.0.1/reel.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://192.168.1.5/reel.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://10.0.0.1/reel.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://169.254.169.254/latest').valid, false);
  assert.equal(validatePublicReelVideoUrl('https://user:pass@cdn.example.com/v.mp4').valid, false);
  assert.equal(validatePublicReelVideoUrl('').valid, false);
});

test('sanitizeReelConfig preserves valid settings, strips unsafe URLs, and normalizes defaults', () => {
  const clean = sanitizeReelConfig({
    templateId: 'luxury_black_gold',
    durationSec: 20,
    transitionSpeed: 'fast',
    transitionStyle: 'zoom',
    musicTrackId: 'luxury_ambient',
    musicVolume: 0.72,
    muted: false,
    openingHook: '  Signature 3BHK in Koregaon Park  ',
    ctaText: '  DM WB-305  ',
    selectedPhotos: ['https://img.example.com/1.jpg', 'https://img.example.com/1.jpg', 'https://img.example.com/2.jpg'],
    publicVideoUrl: 'http://insecure.example.com/bad.mp4',
  });
  assert.ok(clean);
  assert.equal(clean.templateId, 'luxury_black_gold');
  assert.equal(clean.durationSec, 20);
  assert.equal(clean.transitionSpeed, 'fast');
  assert.equal(clean.transitionStyle, 'zoom');
  assert.equal(clean.musicTrackId, 'luxury_ambient');
  assert.equal(clean.musicVolume, 0.72);
  assert.equal(clean.muted, false);
  assert.equal(clean.openingHook, 'Signature 3BHK in Koregaon Park');
  assert.equal(clean.ctaText, 'DM WB-305');
  assert.deepEqual(clean.selectedPhotos, [
    'https://img.example.com/1.jpg',
    'https://img.example.com/2.jpg',
  ]);
  assert.equal(clean.publicVideoUrl, null);
  assert.equal(REEL_MUSIC_TRACKS.some((m) => m.id === 'none'), true);
});

test('estimateReelMp4Bytes, formatBytesCompact, filename, hook, and CTA helpers behave deterministically', () => {
  const s15Silent = estimateReelMp4Bytes(15, false);
  const s15Audio = estimateReelMp4Bytes(15, true);
  const s30Audio = estimateReelMp4Bytes(30, true);
  assert.ok(s15Audio > s15Silent);
  assert.ok(s30Audio > s15Audio);
  assert.match(formatBytesCompact(s15Audio), /MB$/);
  assert.equal(
    buildReelMp4Filename('WB-101!', 'royal_purple', 15, 'mp4'),
    'wb-101-reel-royal_purple-15s.mp4'
  );
  assert.match(getDefaultOpeningHook({ kind: 'roommate', locality: 'Wakad' }), /flatmate/i);
  assert.match(getDefaultCtaText('WB-99'), /WB-99/);
});

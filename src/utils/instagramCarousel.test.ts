import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_CAROUSEL_SLIDES,
  addPhotoSlideToCarousel,
  buildCarouselSlideFilename,
  buildDefaultCarouselSlides,
  estimateCarouselStorageBytes,
  moveCarouselSlide,
  removeCarouselSlide,
  sanitizeCarouselConfig,
  setCarouselContactSlide,
  setCarouselCoverSlide,
  validateCarouselSlides,
} from './instagramCarousel.ts';

test('buildDefaultCarouselSlides puts cover first, dedupes original photos, and appends contact slide', () => {
  const photos = [
    'https://images.example.com/1.jpg',
    'https://images.example.com/2.jpg',
    'https://images.example.com/1.jpg', // duplicate
    '', // empty
  ];
  const slides = buildDefaultCarouselSlides(photos, { includeContactSlide: true });
  assert.equal(slides.length, 4);
  assert.equal(slides[0].kind, 'cover');
  assert.equal(slides[1].kind, 'photo');
  assert.equal(slides[1].photoUrl, 'https://images.example.com/1.jpg');
  assert.equal(slides[2].kind, 'photo');
  assert.equal(slides[2].photoUrl, 'https://images.example.com/2.jpg');
  assert.equal(slides[3].kind, 'contact');
});

test('buildDefaultCarouselSlides enforces MAX_CAROUSEL_SLIDES cap of 10 with cover + contact', () => {
  const photos = Array.from({ length: 14 }, (_, i) => `https://images.example.com/${i + 1}.jpg`);
  const slides = buildDefaultCarouselSlides(photos, { includeContactSlide: true });
  assert.equal(slides.length, MAX_CAROUSEL_SLIDES);
  assert.equal(slides[0].kind, 'cover');
  assert.equal(slides[slides.length - 1].kind, 'contact');
  assert.equal(slides.filter((s) => s.kind === 'photo').length, 8);
});

test('buildDefaultCarouselSlides allows omitting the contact slide', () => {
  const photos = ['https://images.example.com/a.jpg', 'https://images.example.com/b.jpg'];
  const slides = buildDefaultCarouselSlides(photos, { includeContactSlide: false });
  assert.equal(slides.length, 3);
  assert.equal(slides.some((s) => s.kind === 'contact'), false);
});

test('moveCarouselSlide reorders slides accurately without mutating input array', () => {
  const original = buildDefaultCarouselSlides(
    ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
    { includeContactSlide: true }
  );
  const snapshotIds = original.map((s) => s.id);
  const moved = moveCarouselSlide(original, 2, 1);

  assert.deepEqual(original.map((s) => s.id), snapshotIds);
  assert.equal(moved[0].kind, 'cover');
  assert.equal(moved[1].photoUrl, 'https://images.example.com/2.jpg');
  assert.equal(moved[2].photoUrl, 'https://images.example.com/1.jpg');
  assert.equal(moved[3].kind, 'contact');
});

test('addPhotoSlideToCarousel inserts before trailing contact slide, rejects duplicates and >10', () => {
  const base = buildDefaultCarouselSlides(['https://images.example.com/1.jpg'], {
    includeContactSlide: true,
  });

  const dup = addPhotoSlideToCarousel(base, 'https://images.example.com/1.jpg');
  assert.equal(dup.added, false);

  const added = addPhotoSlideToCarousel(base, 'https://images.example.com/2.jpg');
  assert.equal(added.added, true);
  assert.equal(added.slides.length, 4);
  assert.equal(added.slides[2].photoUrl, 'https://images.example.com/2.jpg');
  assert.equal(added.slides[3].kind, 'contact');

  // Fill up to 10
  let full = added.slides;
  for (let i = 3; i <= 10; i += 1) {
    const r = addPhotoSlideToCarousel(full, `https://images.example.com/${i}.jpg`);
    full = r.slides;
  }
  assert.equal(full.length, MAX_CAROUSEL_SLIDES);
  const overflow = addPhotoSlideToCarousel(full, 'https://images.example.com/overflow.jpg');
  assert.equal(overflow.added, false);
  assert.match(overflow.reason || '', /10/);
});

test('removeCarouselSlide, setCarouselCoverSlide, and setCarouselContactSlide manage special slides safely', () => {
  const base = buildDefaultCarouselSlides(['https://images.example.com/1.jpg'], {
    includeContactSlide: true,
  });
  const withoutContact = setCarouselContactSlide(base, false);
  assert.equal(withoutContact.changed, true);
  assert.equal(withoutContact.slides.some((s) => s.kind === 'contact'), false);

  const withoutCover = setCarouselCoverSlide(withoutContact.slides, false);
  assert.equal(withoutCover.changed, true);
  assert.equal(withoutCover.slides.length, 1);

  const withCoverBack = setCarouselCoverSlide(withoutCover.slides, true);
  assert.equal(withCoverBack.changed, true);
  assert.equal(withCoverBack.slides[0].kind, 'cover');

  const withContactBack = setCarouselContactSlide(withCoverBack.slides, true);
  assert.equal(withContactBack.changed, true);
  assert.equal(withContactBack.slides[withContactBack.slides.length - 1].kind, 'contact');

  const removed = removeCarouselSlide(withContactBack.slides, withContactBack.slides[1].id);
  assert.equal(removed.length, 2);
});

test('validateCarouselSlides enforces 2-10 bounds and requires photoUrl for photo slides', () => {
  assert.equal(validateCarouselSlides([]).ok, false);
  assert.equal(validateCarouselSlides([{ id: 'cover', kind: 'cover' }]).ok, false);

  const valid = buildDefaultCarouselSlides(['https://images.example.com/1.jpg'], {
    includeContactSlide: false,
  });
  assert.equal(valid.length, MIN_CAROUSEL_SLIDES);
  assert.equal(validateCarouselSlides(valid).ok, true);

  assert.equal(
    validateCarouselSlides([
      { id: 'cover', kind: 'cover' },
      { id: 'p1', kind: 'photo', photoUrl: '' },
    ]).ok,
    false
  );

  const eleven = Array.from({ length: 11 }, (_, i) => ({
    id: `p-${i}`,
    kind: 'photo' as const,
    photoUrl: `https://images.example.com/${i}.jpg`,
  }));
  assert.equal(validateCarouselSlides(eleven).ok, false);
});

test('sanitizeCarouselConfig strips duplicate covers/contacts, invalid URLs, and keeps valid slide order', () => {
  const sanitized = sanitizeCarouselConfig({
    includeContactSlide: true,
    slides: [
      { id: 'cover', kind: 'cover', label: 'Cover Poster' },
      { id: 'cover-dup', kind: 'cover' },
      { id: 'p1', kind: 'photo', photoUrl: 'https://images.example.com/1.jpg', label: 'Living Room' },
      { id: 'p-bad', kind: 'photo', photoUrl: '' },
      { id: 'contact', kind: 'contact', label: 'Contact & Enquiry' },
      { id: 'contact-dup', kind: 'contact' },
    ],
    posterIds: ['11111111-1111-4111-8111-111111111111', 'not-a-uuid'],
    posterUrls: ['https://www.withbrokers.in/api/instagram/poster/a.jpg', 'http://insecure.local/x.jpg'],
    childContainerIds: ['child_1', ''],
  });

  assert.ok(sanitized);
  assert.equal(sanitized.slides.length, 3);
  assert.deepEqual(
    sanitized.slides.map((s) => s.kind),
    ['cover', 'photo', 'contact']
  );
  assert.equal(sanitized.slideCount, 3);
  assert.deepEqual(sanitized.posterIds, ['11111111-1111-4111-8111-111111111111']);
  assert.deepEqual(sanitized.posterUrls, ['https://www.withbrokers.in/api/instagram/poster/a.jpg']);
  assert.deepEqual(sanitized.childContainerIds, ['child_1']);
  assert.equal(sanitizeCarouselConfig(null), null);
});

test('buildCarouselSlideFilename and estimateCarouselStorageBytes produce clean deterministic output', () => {
  const coverName = buildCarouselSlideFilename('WB-1042', '4:5', 0, 'cover', 'royal_purple');
  assert.equal(coverName, 'withbroker-wb-1042-slide-01-cover-royal-purple-1080x1350.jpg');

  const photoName = buildCarouselSlideFilename('WB-1042', '1:1', 2, 'photo');
  assert.equal(photoName, 'withbroker-wb-1042-slide-03-photo-1080x1080.jpg');

  const est = estimateCarouselStorageBytes(5);
  assert.equal(est.neonLimitMb, 512);
  assert.ok(est.estimatedBytes > 0);
  assert.match(est.estimatedMb, /^\d+\.\d{2}$/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_VIDEO_BYTES,
  base64ToUint8Array,
  extractVideoId,
  formatFileSize,
  formatVideoDuration,
  isFirestoreVideoRef,
  normalizeVideoMimeType,
  reassembleBase64Chunks,
  sanitizeVideoFilename,
  splitBase64IntoChunks,
  uint8ArrayToBase64,
  validateVideoFileMeta,
} from './videoMedia';

test('normalizeVideoMimeType supports standard MIME types and extension fallbacks', () => {
  assert.equal(normalizeVideoMimeType('video/mp4', 'tour.mp4'), 'video/mp4');
  assert.equal(normalizeVideoMimeType('video/mp4; codecs="avc1"', 'tour.mp4'), 'video/mp4');
  assert.equal(normalizeVideoMimeType('video/webm', 'clip.webm'), 'video/webm');
  assert.equal(normalizeVideoMimeType('video/quicktime', 'iphone.MOV'), 'video/quicktime');
  assert.equal(normalizeVideoMimeType('', 'walkthrough.mp4'), 'video/mp4');
  assert.equal(normalizeVideoMimeType('', 'living-room.MOV'), 'video/quicktime');
  assert.equal(normalizeVideoMimeType('application/octet-stream', 'flat.webm'), 'video/webm');
  assert.equal(normalizeVideoMimeType('image/jpeg', 'flat.jpg'), null);
  assert.equal(normalizeVideoMimeType('video/x-msvideo', 'clip.avi'), null);
});

test('validateVideoFileMeta enforces format, non-empty size, and 8 MB ceiling', () => {
  const ok = validateVideoFileMeta({
    name: '2bhk-tour.mp4',
    type: 'video/mp4',
    size: 3 * 1024 * 1024,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.mimeType, 'video/mp4');

  const tooBig = validateVideoFileMeta({
    name: 'huge.mp4',
    type: 'video/mp4',
    size: MAX_VIDEO_BYTES + 1,
  });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error ?? '', /8 MB/);

  const empty = validateVideoFileMeta({
    name: 'empty.mp4',
    type: 'video/mp4',
    size: 0,
  });
  assert.equal(empty.valid, false);

  const unsupported = validateVideoFileMeta({
    name: 'document.pdf',
    type: 'application/pdf',
    size: 1024,
  });
  assert.equal(unsupported.valid, false);
});

test('binary -> base64 -> chunk split -> out-of-order reassembly -> binary round-trips identically', () => {
  const sample = new Uint8Array(5000);
  for (let i = 0; i < sample.length; i += 1) {
    sample[i] = (i * 31 + 17) & 0xff;
  }

  const base64 = uint8ArrayToBase64(sample);
  const chunks = splitBase64IntoChunks(base64, 1500);
  assert.ok(chunks.length > 3);

  // Shuffle chunks into reverse order before reassembly
  const indexed = chunks.map((data, index) => ({ index, data })).reverse();
  const reassembled = reassembleBase64Chunks(indexed, chunks.length);
  assert.equal(reassembled, base64);

  const decoded = base64ToUint8Array(reassembled);
  assert.deepEqual(decoded, sample);
});

test('reassembleBase64Chunks rejects missing or out-of-sequence chunks', () => {
  assert.throws(() => reassembleBase64Chunks([], 1));
  assert.throws(() => reassembleBase64Chunks([{ index: 0, data: 'abc' }], 2));
  assert.throws(() =>
    reassembleBase64Chunks([
      { index: 0, data: 'abc' },
      { index: 2, data: 'def' },
    ])
  );
});

test('video ref parsing and formatting helpers behave predictably', () => {
  assert.equal(isFirestoreVideoRef('fbvideo://vid-123'), true);
  assert.equal(isFirestoreVideoRef('fbvideo://'), false);
  assert.equal(isFirestoreVideoRef('https://example.com/v.mp4'), false);
  assert.equal(extractVideoId('fbvideo://vid-123'), 'vid-123');
  assert.equal(extractVideoId('https://example.com/v.mp4'), null);

  assert.equal(formatFileSize(512 * 1024), '512 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(formatVideoDuration(75), '1:15');
  assert.equal(formatVideoDuration(9), '0:09');
  assert.equal(formatVideoDuration(0), '');
  assert.equal(sanitizeVideoFilename('my flat tour (1).mp4'), 'my_flat_tour__1_.mp4');
});

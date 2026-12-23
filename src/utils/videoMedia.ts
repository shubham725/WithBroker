export const MAX_VIDEO_COUNT = 2;
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024; // 8 MB max per walkthrough clip
export const VIDEO_CHUNK_BASE64_SIZE = 380_000; // ~285 KB raw per chunk -> max ~29 chunks, safely under 1 MiB Firestore doc limit
export const MAX_VIDEO_CHUNKS = 32;
export const VIDEO_PREFIX = 'fbvideo://';

export type AllowedVideoMimeType = 'video/mp4' | 'video/webm' | 'video/quicktime';

export const ALLOWED_VIDEO_MIME_TYPES: readonly AllowedVideoMimeType[] = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

export const VIDEO_FILE_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov';

export interface VideoFileValidationInput {
  name: string;
  type: string;
  size: number;
}

export interface VideoFileValidationResult {
  valid: boolean;
  mimeType: AllowedVideoMimeType | null;
  error?: string;
}

/**
 * Resolves a normalized video MIME type from browser `file.type` or filename extension fallback
 * (many mobile browsers leave `file.type` empty or return `video/x-m4v`).
 */
export function normalizeVideoMimeType(
  rawType: string,
  filename: string
): AllowedVideoMimeType | null {
  const lowerType = (rawType || '').trim().toLowerCase().split(';')[0].trim();
  if (lowerType === 'video/mp4' || lowerType === 'video/x-m4v') {
    return 'video/mp4';
  }
  if (lowerType === 'video/webm') {
    return 'video/webm';
  }
  if (lowerType === 'video/quicktime') {
    return 'video/quicktime';
  }

  const lowerName = (filename || '').trim().toLowerCase();
  if (lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v')) {
    return 'video/mp4';
  }
  if (lowerName.endsWith('.webm')) {
    return 'video/webm';
  }
  if (lowerName.endsWith('.mov')) {
    return 'video/quicktime';
  }
  return null;
}

/**
 * Validates a video file's format and byte size before chunked upload.
 */
export function validateVideoFileMeta(
  file: VideoFileValidationInput
): VideoFileValidationResult {
  const mimeType = normalizeVideoMimeType(file.type, file.name);
  if (!mimeType) {
    return {
      valid: false,
      mimeType: null,
      error: `"${file.name}" is not a supported video format. Please upload MP4, WebM, or MOV videos.`,
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      mimeType,
      error: `"${file.name}" appears to be empty. Please choose another video.`,
    };
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return {
      valid: false,
      mimeType,
      error: `"${file.name}" is ${formatFileSize(file.size)}. Please upload a short flat tour video up to ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))} MB.`,
    };
  }
  return { valid: true, mimeType };
}

/**
 * Sanitizes a video filename to match Firestore rules (`1..140` chars).
 */
export function sanitizeVideoFilename(filename: string): string {
  const cleaned = (filename || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'flat-tour.mp4';
}

interface NodeBufferLike {
  from(arrayBuffer: ArrayBufferLike, byteOffset?: number, length?: number): {
    toString(encoding: string): string;
    buffer: ArrayBufferLike;
    byteOffset: number;
    byteLength: number;
  };
  from(input: string, encoding: string): {
    buffer: ArrayBufferLike;
    byteOffset: number;
    byteLength: number;
  };
}

function getNodeBuffer(): NodeBufferLike | undefined {
  return (globalThis as { Buffer?: NodeBufferLike }).Buffer;
}

/**
 * Converts a Uint8Array to a standard base64 string without overflowing call stacks.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const nodeBuffer = getNodeBuffer();
  if (nodeBuffer) {
    return nodeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const CHUNK = 0x8000; // 32 KiB slices keep String.fromCharCode fast and stack-safe
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

/**
 * Converts a base64 string back to a Uint8Array.
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  const nodeBuffer = getNodeBuffer();
  if (nodeBuffer) {
    const buf = nodeBuffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Splits a base64 string into bounded chunks safe for Firestore subcollection documents.
 */
export function splitBase64IntoChunks(
  base64: string,
  chunkSize: number = VIDEO_CHUNK_BASE64_SIZE
): string[] {
  if (!base64) return [];
  const safeSize = Math.max(1024, Math.floor(chunkSize));
  const chunks: string[] = [];
  for (let offset = 0; offset < base64.length; offset += safeSize) {
    chunks.push(base64.slice(offset, offset + safeSize));
  }
  return chunks;
}

export interface IndexedVideoChunk {
  index: number;
  data: string;
}

/**
 * Sorts and reassembles indexed base64 chunks back into the full base64 payload.
 */
export function reassembleBase64Chunks(
  chunks: IndexedVideoChunk[],
  expectedCount?: number
): string {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error('Video data is unavailable.');
  }
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  if (typeof expectedCount === 'number' && expectedCount > 0 && sorted.length < expectedCount) {
    throw new Error('Video upload appears incomplete. Please try again later.');
  }
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].index !== i) {
      throw new Error('Video segments are out of sequence.');
    }
  }
  return sorted.map((c) => c.data).join('');
}

export function isFirestoreVideoRef(ref: string | null | undefined): boolean {
  return typeof ref === 'string' && ref.startsWith(VIDEO_PREFIX) && ref.length > VIDEO_PREFIX.length;
}

export function extractVideoId(ref: string): string | null {
  if (!isFirestoreVideoRef(ref)) return null;
  return ref.slice(VIDEO_PREFIX.length);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '';
  }
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

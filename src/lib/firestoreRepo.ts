import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SAMPLE_PROPERTIES } from '../data/properties';
import type {
  AdminDashboardStats,
  AdminNotification,
  AdminPropertyRecord,
  FurnishingStatus,
  PropertyListing,
  PropertySubmissionInput,
  PropertyType,
  SubmitterRole,
  SuitableFor,
  WorkflowStatus,
} from '../types/property';
import {
  buildDynamicLocalities,
  generateAutoPropertyDescription,
  inferAreaMeta,
} from '../utils/propertyLogic';
import {
  buildCanonicalPublicPropertyPayload,
  buildCanonicalSubmissionPayload,
  buildPublicPropertyStatusPatch,
  buildSubmissionStatusPatch,
  buildUpdatePatchSpec,
} from '../utils/submissionSanitizer';
import {
  MAX_VIDEO_CHUNKS,
  MAX_VIDEO_COUNT,
  VIDEO_CHUNK_BASE64_SIZE,
  VIDEO_PREFIX,
  base64ToUint8Array,
  extractVideoId,
  isFirestoreVideoRef,
  reassembleBase64Chunks,
  sanitizeVideoFilename,
  splitBase64IntoChunks,
  uint8ArrayToBase64,
  validateVideoFileMeta,
} from '../utils/videoMedia';
import type { AiExtractedPropertyDraft } from '../types/aiPropertyChat';
import { OperationType, db, handleFirestoreError } from './firebase';

export { buildDynamicLocalities, inferAreaMeta };

const PUBLIC_COLLECTION = 'public_properties';
const SUBMISSIONS_COLLECTION = 'property_submissions';
const PHOTOS_COLLECTION = 'property_photos';
const VIDEOS_COLLECTION = 'property_videos';
const NOTIFICATIONS_COLLECTION = 'admin_notifications';
const META_COLLECTION = 'app_meta';
const CATALOG_META_DOC = 'catalog';

const PHOTO_PREFIX = 'fbphoto://';
const photoDataUrlCache = new Map<string, string>();

export interface PropertyVideoMetadata {
  videoId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  durationSeconds: number | null;
  posterDataUrl: string | null;
}

const videoMetaCache = new Map<string, PropertyVideoMetadata>();
const videoBlobUrlCache = new Map<string, string>();
const SPAM_COOLDOWN_KEY = 'withbroker-last-submit-ts';

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

function generatePropertyCode(): string {
  const rand = Math.floor(2000 + Math.random() * 7999);
  const suffix = String(Date.now()).slice(-2);
  return `WB-${rand}${suffix}`;
}

function generateDocId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now()}-${randomPart}`;
}

function extractValidTimestamp(val: unknown): Timestamp | null {
  if (val instanceof Timestamp) {
    return val;
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    typeof (val as { seconds?: unknown }).seconds === 'number' &&
    typeof (val as { nanoseconds?: unknown }).nanoseconds === 'number'
  ) {
    const secs = (val as { seconds: number }).seconds;
    const nanos = (val as { nanoseconds: number }).nanoseconds;
    if (Number.isFinite(secs) && Number.isFinite(nanos)) {
      return new Timestamp(secs, nanos);
    }
  }
  return null;
}

async function getAuthoritativeDoc(ref: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

function buildFirestoreUpdateObject(
  raw: Record<string, unknown>,
  canonical: Record<string, unknown>,
  options: {
    preserveServerSubmittedAt: boolean;
    preserveServerApprovedAt: boolean;
  }
): Record<string, unknown> {
  const { fieldsToSet, keysToDelete } = buildUpdatePatchSpec(raw, canonical, options);
  const patch: Record<string, unknown> = { ...fieldsToSet };
  for (const key of keysToDelete) {
    patch[key] = deleteField();
  }
  return patch;
}

function toIsoString(val: unknown): string {
  const ts = extractValidTimestamp(val);
  if (ts) {
    return ts.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function toOptionalIsoString(val: unknown): string | null {
  const ts = extractValidTimestamp(val);
  if (ts) {
    return ts.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return null;
}

function mapDocToPublicProperty(
  id: string,
  data: Record<string, unknown>
): PropertyListing {
  const workflowStatus = (data.workflowStatus as WorkflowStatus) || 'Available';
  const isRented = workflowStatus === 'Rented';
  const propertyCode = String(data.propertyCode || id);
  const locality = String(data.locality || 'Pune');
  const subLocality = String(data.subLocality || locality);
  const inferred = inferAreaMeta(`${subLocality} ${locality}`);
  const rawSlug = String(data.localitySlug || '');
  const localitySlug = rawSlug && rawSlug !== 'other' ? rawSlug : inferred.slug;

  return {
    id: propertyCode,
    propertyCode,
    title: String(data.title || 'Rental Flat in Pune'),
    propertyType: (data.propertyType as PropertyType) || '1BHK',
    locality,
    subLocality,
    localitySlug,
    societyName: data.societyName ? String(data.societyName) : null,
    publicAreaNote: String(data.publicAreaNote || `${locality} (exact address shared upon inquiry)`),
    coordinates: {
      lat: typeof data.lat === 'number' ? data.lat : inferred.lat,
      lng: typeof data.lng === 'number' ? data.lng : inferred.lng,
    },
    monthlyRent: Number(data.monthlyRent || 0),
    securityDeposit:
      typeof data.securityDeposit === 'number' ? data.securityDeposit : null,
    brokerageStatus: (data.brokerageStatus as PropertyListing['brokerageStatus']) || 'Applicable',
    brokerageAmount: Number(data.brokerageAmount || 0),
    maintenanceCharges: data.maintenanceCharges ? String(data.maintenanceCharges) : undefined,
    furnishing: (data.furnishing as FurnishingStatus) || 'Unfurnished',
    carpetArea: data.carpetArea ? String(data.carpetArea) : undefined,
    builtUpArea: data.builtUpArea ? String(data.builtUpArea) : undefined,
    floorNumber: data.floorNumber ? String(data.floorNumber) : undefined,
    totalFloors: data.totalFloors ? String(data.totalFloors) : undefined,
    floorInfo: data.floorInfo ? String(data.floorInfo) : undefined,
    facing: data.facing ? String(data.facing) : undefined,
    bathrooms: Number(data.bathrooms || 1),
    bathroomType: String(data.bathroomType || '1 Bathroom'),
    balconies: Number(data.balconies || 0),
    parking: String(data.parking || 'Ask on inquiry'),
    waterAvailability: String(data.waterAvailability || '24 Hours Water Supply'),
    liftAvailability: String(data.liftAvailability || 'Ask on inquiry'),
    suitableFor: (data.suitableFor as SuitableFor) || 'Family / Bachelors',
    availableFrom: isRented ? 'Rented Out' : String(data.availableFrom || 'Immediate'),
    availabilityLabel: isRented ? 'Rented Out' : 'Available',
    listingStatus: 'active',
    workflowStatus,
    submitterRole: (data.submitterRole as SubmitterRole) || 'Owner',
    submittedAt: toIsoString(data.submittedAt),
    approvedAt: toOptionalIsoString(data.approvedAt),
    isDemoListing: false,
    shortDescription: String(data.shortDescription || ''),
    fullDescription: String(data.fullDescription || ''),
    additionalNotes: String(data.additionalNotes || ''),
    facilities: Array.isArray(data.facilities)
      ? data.facilities.map((f) => String(f)).slice(0, 15)
      : [],
    images: Array.isArray(data.images)
      ? data.images.map((img) => String(img)).slice(0, 15)
      : [],
    videos: Array.isArray(data.videos)
      ? data.videos.map((v) => String(v)).slice(0, 4)
      : [],
  };
}

function mapDocToAdminSubmission(
  docId: string,
  data: Record<string, unknown>,
  index: number
): AdminPropertyRecord {
  const base = mapDocToPublicProperty(docId, data);
  const workflowStatus = (data.workflowStatus as WorkflowStatus) || 'Pending';
  return {
    ...base,
    id: docId,
    dbId: index + 1,
    workflowStatus,
    availabilityLabel: workflowStatus === 'Rented' ? 'Rented Out' : 'Available',
    submitterName: String(data.submitterName || 'WithBroker'),
    submitterMobile: String(data.submitterMobile || '9834626078'),
    submitterWhatsapp: String(data.submitterWhatsapp || '9834626078'),
    submitterRole: (data.submitterRole as SubmitterRole) || 'Owner',
    rejectionReason: data.rejectionReason ? String(data.rejectionReason) : null,
    submittedAt: toIsoString(data.submittedAt),
    approvedAt: toOptionalIsoString(data.approvedAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

/**
 * Compresses an uploaded image file cleanly under 380KB for Firestore document storage.
 * Uses zero-copy Object URLs + immediate canvas buffer release so mobile devices never spike RAM or blank out.
 */
export async function compressImageFileToDataUrl(
  file: File
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; filename: string }> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'photo.jpg';

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      cb();
    };

    const timer = window.setTimeout(() => {
      finish(() =>
        reject(new Error(`Photo "${file.name}" took too long to process. Please try a JPG or PNG photo.`))
      );
    }, 15_000);

    const img = new Image();
    img.decoding = 'async';
    img.onerror = () =>
      finish(() =>
        reject(new Error(`Photo "${file.name}" could not be read. Please select a JPG, PNG, or WebP photo.`))
      );

    img.onload = () => {
      try {
        let maxDim = 1024;
        let width = img.naturalWidth || img.width || 800;
        let height = img.naturalHeight || img.height || 600;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const renderToJpeg = (w: number, h: number, q: number): string => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) {
            throw new Error('Browser canvas unavailable for image compression.');
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const result = c.toDataURL('image/jpeg', q);
          // Immediately free mobile GPU/RAM backing store
          c.width = 0;
          c.height = 0;
          return result;
        };

        let quality = 0.76;
        let dataUrl = renderToJpeg(width, height, quality);

        while (dataUrl.length > 380_000 && quality > 0.32) {
          quality -= 0.14;
          dataUrl = renderToJpeg(width, height, quality);
        }

        // Guarantee <= 380KB even for ultra-detailed phone camera shots (Firestore rule ceiling is 450KB)
        let attempts = 0;
        while (dataUrl.length > 380_000 && attempts < 4) {
          attempts += 1;
          width = Math.max(240, Math.round(width * 0.72));
          height = Math.max(180, Math.round(height * 0.72));
          dataUrl = renderToJpeg(width, height, 0.55);
        }

        if (dataUrl.length > 440_000) {
          throw new Error(`Photo "${file.name}" is too large even after compression.`);
        }

        finish(() =>
          resolve({
            dataUrl,
            mimeType: 'image/jpeg',
            filename: safeName,
          })
        );
      } catch (err) {
        finish(() =>
          reject(err instanceof Error ? err : new Error(`Could not compress "${file.name}".`))
        );
      }
    };

    img.src = objectUrl;
  });
}

/**
 * Resolves `fbphoto://<photoId>` URLs via Firestore with in-memory caching.
 */
export async function resolveFirestorePhotoUrl(rawUrl: string): Promise<string> {
  if (!rawUrl || !rawUrl.startsWith(PHOTO_PREFIX)) {
    return rawUrl;
  }
  const photoId = rawUrl.slice(PHOTO_PREFIX.length);
  const cached = photoDataUrlCache.get(photoId);
  if (cached) return cached;

  try {
    const snap = await getDoc(doc(db, PHOTOS_COLLECTION, photoId));
    if (!snap.exists()) return '';
    const dataUrl = String(snap.data()?.dataUrl || '');
    if (dataUrl) {
      photoDataUrlCache.set(photoId, dataUrl);
    }
    return dataUrl;
  } catch (error) {
    console.warn('Unable to load Firestore photo:', photoId, error);
    return '';
  }
}

/**
 * Extracts a lightweight JPEG poster thumbnail and duration from a local video file.
 * Gracefully falls back to nulls if the browser cannot decode the video codec.
 */
async function captureVideoPosterAndDuration(
  file: File
): Promise<{ posterDataUrl: string | null; durationSeconds: number | null }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { posterDataUrl: null, durationSeconds: null };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    let settled = false;
    const finish = (posterDataUrl: string | null, durationSeconds: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve({ posterDataUrl, durationSeconds });
    };

    const timer = window.setTimeout(() => finish(null, null), 4500);

    video.onerror = () => finish(null, null);

    video.onloadedmetadata = () => {
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(600, Math.round(video.duration))
          : null;
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0.6
          ? Math.min(0.4, video.duration / 4)
          : 0;
      try {
        video.currentTime = targetTime;
      } catch {
        finish(null, duration);
      }
    };

    video.onseeked = () => {
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(600, Math.round(video.duration))
          : null;
      try {
        const vw = video.videoWidth || 480;
        const vh = video.videoHeight || 270;
        const maxDim = 480;
        const ratio = Math.min(1, maxDim / Math.max(vw, vh));
        const cw = Math.max(1, Math.round(vw * ratio));
        const ch = Math.max(1, Math.round(vh * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null, duration);
          return;
        }
        ctx.drawImage(video, 0, 0, cw, ch);
        let poster = canvas.toDataURL('image/jpeg', 0.65);
        canvas.width = 0;
        canvas.height = 0;
        if (poster.length > 130_000) {
          poster = '';
        }
        finish(poster || null, duration);
      } catch {
        finish(null, duration);
      }
    };

    video.src = objectUrl;
  });
}

/**
 * Uploads a single flat walkthrough video (up to 8 MB) as a Firestore parent metadata doc
 * plus immutable bounded base64 subcollection chunks (`/property_videos/{videoId}/chunks/chunk-{i}`).
 */
export async function uploadPropertyVideo(
  file: File,
  propertyCode: string,
  isPublic: boolean,
  onProgress?: (stage: string) => void
): Promise<string> {
  const check = validateVideoFileMeta({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!check.valid || !check.mimeType) {
    throw new Error(check.error || 'Unsupported video file.');
  }

  const filename = sanitizeVideoFilename(file.name);
  onProgress?.(`Preparing video "${filename}"...`);
  const [buffer, previewMeta] = await Promise.all([
    file.arrayBuffer(),
    captureVideoPosterAndDuration(file),
  ]);

  const bytes = new Uint8Array(buffer);
  const base64 = uint8ArrayToBase64(bytes);
  const chunks = splitBase64IntoChunks(base64, VIDEO_CHUNK_BASE64_SIZE);

  if (chunks.length === 0 || chunks.length > MAX_VIDEO_CHUNKS) {
    throw new Error(`Video "${file.name}" is too large to store. Please keep videos under 8 MB.`);
  }

  const videoId = generateDocId('video');
  const videoDocRef = doc(db, VIDEOS_COLLECTION, videoId);

  try {
    await setDoc(videoDocRef, {
      propertyCode,
      filename,
      mimeType: check.mimeType,
      sizeBytes: bytes.byteLength,
      chunkCount: chunks.length,
      durationSeconds: previewMeta.durationSeconds,
      posterDataUrl: previewMeta.posterDataUrl,
      isPublic,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${VIDEOS_COLLECTION}/${videoId}`);
  }

  // Write chunks sequentially in small groups to stay responsive on mobile networks
  for (let i = 0; i < chunks.length; i += 1) {
    const pct = Math.round(((i + 1) / chunks.length) * 100);
    onProgress?.(`Uploading video (${pct}%)...`);
    const chunkId = `chunk-${i}`;
    try {
      await setDoc(doc(db, VIDEOS_COLLECTION, videoId, 'chunks', chunkId), {
        index: i,
        data: chunks[i],
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `${VIDEOS_COLLECTION}/${videoId}/chunks/${chunkId}`
      );
    }
  }

  videoMetaCache.set(videoId, {
    videoId,
    filename,
    mimeType: check.mimeType,
    sizeBytes: bytes.byteLength,
    chunkCount: chunks.length,
    durationSeconds: previewMeta.durationSeconds,
    posterDataUrl: previewMeta.posterDataUrl,
  });

  if (typeof URL !== 'undefined') {
    const blob = new Blob([bytes], { type: check.mimeType });
    videoBlobUrlCache.set(videoId, URL.createObjectURL(blob));
  }

  return `${VIDEO_PREFIX}${videoId}`;
}

/**
 * Fetches lightweight video metadata & poster thumbnail without downloading video chunks yet.
 */
export async function resolveFirestoreVideoMetadata(
  rawRef: string
): Promise<PropertyVideoMetadata | null> {
  const videoId = extractVideoId(rawRef);
  if (!videoId) return null;

  const cached = videoMetaCache.get(videoId);
  if (cached) return cached;

  try {
    const snap = await getDoc(doc(db, VIDEOS_COLLECTION, videoId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const meta: PropertyVideoMetadata = {
      videoId,
      filename: String(data.filename || 'flat-tour.mp4'),
      mimeType: String(data.mimeType || 'video/mp4'),
      sizeBytes: Number(data.sizeBytes || 0),
      chunkCount: Number(data.chunkCount || 0),
      durationSeconds:
        typeof data.durationSeconds === 'number' ? data.durationSeconds : null,
      posterDataUrl:
        typeof data.posterDataUrl === 'string' && data.posterDataUrl.length > 0
          ? data.posterDataUrl
          : null,
    };
    videoMetaCache.set(videoId, meta);
    return meta;
  } catch (error) {
    console.warn('Unable to load Firestore video metadata:', videoId, error);
    return null;
  }
}

/**
 * Resolves a `fbvideo://<videoId>` reference into a cached browser Blob URL for native playback.
 */
export async function resolveFirestoreVideoBlobUrl(rawRef: string): Promise<string> {
  if (!rawRef) return '';
  if (!isFirestoreVideoRef(rawRef)) {
    return rawRef;
  }
  const videoId = extractVideoId(rawRef);
  if (!videoId) return '';

  const cachedUrl = videoBlobUrlCache.get(videoId);
  if (cachedUrl) return cachedUrl;

  const meta = await resolveFirestoreVideoMetadata(rawRef);
  if (!meta) return '';

  try {
    const chunksSnap = await getDocs(collection(db, VIDEOS_COLLECTION, videoId, 'chunks'));
    const indexedChunks = chunksSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        index: Number(data.index ?? 0),
        data: String(data.data ?? ''),
      };
    });

    const fullBase64 = reassembleBase64Chunks(indexedChunks, meta.chunkCount);
    const bytes = base64ToUint8Array(fullBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: meta.mimeType });
    const blobUrl = URL.createObjectURL(blob);
    videoBlobUrlCache.set(videoId, blobUrl);
    return blobUrl;
  } catch (error) {
    console.warn('Unable to load Firestore video chunks:', videoId, error);
    return '';
  }
}

async function setVideosPublicFlag(videos: string[], isPublic: boolean): Promise<void> {
  for (const ref of videos) {
    const videoId = extractVideoId(ref);
    if (!videoId) continue;
    try {
      await updateDoc(doc(db, VIDEOS_COLLECTION, videoId), { isPublic });
    } catch (error) {
      console.warn('Could not update video visibility:', videoId, error);
    }
  }
}

async function deletePropertyVideos(videos: string[]): Promise<void> {
  for (const ref of videos) {
    const videoId = extractVideoId(ref);
    if (!videoId) continue;
    try {
      const chunksSnap = await getDocs(collection(db, VIDEOS_COLLECTION, videoId, 'chunks'));
      for (const chunkDoc of chunksSnap.docs) {
        try {
          await deleteDoc(chunkDoc.ref);
        } catch {
          // Continue deleting remaining chunks
        }
      }
      await deleteDoc(doc(db, VIDEOS_COLLECTION, videoId));
      videoMetaCache.delete(videoId);
      const cachedUrl = videoBlobUrlCache.get(videoId);
      if (cachedUrl) {
        URL.revokeObjectURL(cachedUrl);
        videoBlobUrlCache.delete(videoId);
      }
    } catch {
      // Ignore already-deleted video docs
    }
  }
}

/**
 * Sole Admin: Uploads one or more new photos directly for an existing property during editing.
 */
export async function adminUploadPropertyPhotos(
  propertyCode: string,
  photoFiles: File[],
  isPublic: boolean,
  onProgress?: (stage: string) => void
): Promise<string[]> {
  const uploaded: string[] = [];
  for (let i = 0; i < photoFiles.length; i += 1) {
    const file = photoFiles[i];
    onProgress?.(`Processing photo ${i + 1} of ${photoFiles.length}...`);
    await new Promise((r) => window.setTimeout(r, 0));
    const compressed = await compressImageFileToDataUrl(file);
    onProgress?.(`Uploading photo ${i + 1} of ${photoFiles.length}...`);
    const photoId = generateDocId('photo');
    try {
      await setDoc(doc(db, PHOTOS_COLLECTION, photoId), {
        propertyCode,
        filename: compressed.filename,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        isPublic,
        createdAt: serverTimestamp(),
      });
      photoDataUrlCache.set(photoId, compressed.dataUrl);
      uploaded.push(`${PHOTO_PREFIX}${photoId}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${PHOTOS_COLLECTION}/${photoId}`);
    }
  }
  return uploaded;
}

function getFallbackSeedListings(): PropertyListing[] {
  return SAMPLE_PROPERTIES.filter((prop) => prop.listingStatus === 'active').map((prop) => {
    const inferred = inferAreaMeta(`${prop.subLocality} ${prop.locality}`);
    const isRented =
      prop.availabilityLabel === 'Rented Out' || prop.propertyCode === 'WB-1006';
    return {
      ...prop,
      localitySlug:
        prop.localitySlug && prop.localitySlug !== 'other'
          ? prop.localitySlug
          : inferred.slug,
      workflowStatus: isRented ? 'Rented' : 'Available',
      availabilityLabel: isRented ? 'Rented Out' : 'Available',
      availableFrom: isRented ? 'Rented Out' : prop.availableFrom,
    };
  });
}

/**
 * Real-time public subscription to approved properties (`Available` and `Rented`).
 * Works natively on Vercel & AI Studio with zero Express backend required!
 */
export function subscribePublicProperties(
  onUpdate: (listings: PropertyListing[]) => void,
  onError?: (err: Error) => void
): () => void {
  const publicQuery = query(
    collection(db, PUBLIC_COLLECTION),
    where('workflowStatus', 'in', ['Available', 'Rented'])
  );

  let seededFlagChecked = false;
  let isCatalogSeeded = false;

  const checkSeededMeta = async () => {
    if (seededFlagChecked) return isCatalogSeeded;
    seededFlagChecked = true;
    try {
      const metaSnap = await getDoc(doc(db, META_COLLECTION, CATALOG_META_DOC));
      isCatalogSeeded = metaSnap.exists() && metaSnap.data()?.seeded === true;
    } catch {
      isCatalogSeeded = false;
    }
    return isCatalogSeeded;
  };

  return onSnapshot(
    publicQuery,
    async (snapshot) => {
      const firestoreItems = snapshot.docs.map((d) =>
        mapDocToPublicProperty(d.id, d.data() as Record<string, unknown>)
      );

      // Sort newest approved / submitted first
      firestoreItems.sort((a, b) => {
        const tA = new Date(a.approvedAt || a.submittedAt || 0).getTime();
        const tB = new Date(b.approvedAt || b.submittedAt || 0).getTime();
        return tB - tA;
      });

      if (firestoreItems.length > 0) {
        onUpdate(firestoreItems);
        return;
      }

      // Before the sole admin's first sign-in seeds the 9 real Pune listings into Firestore,
      // show the 9 real Pune listings immediately so Vercel never shows empty or error!
      const alreadySeeded = await checkSeededMeta();
      if (!alreadySeeded) {
        onUpdate(getFallbackSeedListings());
      } else {
        onUpdate([]);
      }
    },
    (error) => {
      console.error('Public properties snapshot error:', error);
      // Graceful fallback to verified baseline listings rather than locking visitors out
      onUpdate(getFallbackSeedListings());
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  );
}

/**
 * Public property submission (NO login required — owners & brokers submit free!).
 * Strictly saved as workflowStatus: 'Pending' + private photos (`isPublic: false`).
 */
export async function submitPublicProperty(
  input: PropertySubmissionInput,
  photoFiles: File[],
  onProgress?: (stage: string) => void,
  videoFiles: File[] = []
): Promise<{ propertyCode: string; submittedAt: string; photoCount: number; videoCount: number }> {
  // Light client anti-spam cooldown (15s between submissions from the same browser)
  if (typeof window !== 'undefined') {
    try {
      const lastTs = Number(window.localStorage.getItem(SPAM_COOLDOWN_KEY) || '0');
      if (lastTs && Date.now() - lastTs < 15_000) {
        throw new Error('Please wait a few seconds before submitting another property.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Please wait')) {
        throw err;
      }
    }
  }

  const propertyCode = generatePropertyCode();
  const area = inferAreaMeta(input.location);
  const mobile = normalizePhone10(input.mobile);
  const whatsapp = normalizePhone10(input.whatsapp || input.mobile);

  const monthlyRent = Math.round(Number(input.monthlyRent));
  const securityDeposit = Math.round(Number(input.securityDeposit));
  const brokerageAmount = Math.round(Number(input.brokerageAmount || '0'));
  const bathrooms = Math.max(1, Math.min(10, Math.round(Number(input.bathrooms || '1'))));
  const balconies = Math.max(0, Math.min(10, Math.round(Number(input.balconies || '0'))));

  const titlePrefix = input.furnishingStatus === 'Unfurnished' ? '' : `${input.furnishingStatus} `;
  const title = `${titlePrefix}${input.propertyType} in ${input.societyName.trim() || area.label}`.slice(
    0,
    180
  );
  const floorInfo =
    input.floorNumber.trim() && input.totalFloors.trim()
      ? `Floor ${input.floorNumber.trim()} of ${input.totalFloors.trim()}`
      : input.floorNumber.trim()
        ? `Floor ${input.floorNumber.trim()}`
        : null;

  // Compress & upload photos ONE AT A TIME on mobile so RAM never spikes and the screen stays responsive
  const filesToUpload = photoFiles.slice(0, 8);
  const photoRefs: string[] = [];
  for (let i = 0; i < filesToUpload.length; i += 1) {
    const file = filesToUpload[i];
    onProgress?.(`Processing photo ${i + 1} of ${filesToUpload.length}...`);
    // Yield to browser paint loop so mobile UI never freezes
    await new Promise((r) => window.setTimeout(r, 0));
    const compressed = await compressImageFileToDataUrl(file);

    onProgress?.(`Uploading photo ${i + 1} of ${filesToUpload.length}...`);
    const photoId = generateDocId('photo');
    try {
      await setDoc(doc(db, PHOTOS_COLLECTION, photoId), {
        propertyCode,
        filename: compressed.filename,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        isPublic: false,
        createdAt: serverTimestamp(),
      });
      photoDataUrlCache.set(photoId, compressed.dataUrl);
      photoRefs.push(`${PHOTO_PREFIX}${photoId}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${PHOTOS_COLLECTION}/${photoId}`);
    }
  }

  // Upload optional flat walkthrough videos (kept private while Pending)
  const videosToUpload = videoFiles.slice(0, MAX_VIDEO_COUNT);
  const videoRefs: string[] = [];
  for (let i = 0; i < videosToUpload.length; i += 1) {
    const file = videosToUpload[i];
    const ref = await uploadPropertyVideo(file, propertyCode, false, (stage) => {
      onProgress?.(
        videosToUpload.length > 1 ? `Video ${i + 1}/${videosToUpload.length}: ${stage}` : stage
      );
    });
    videoRefs.push(ref);
  }

  onProgress?.('Saving property listing...');

  const hasExactCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng) &&
    input.lat >= -90 &&
    input.lat <= 90 &&
    input.lng >= -180 &&
    input.lng <= 180;

  const resolvedLat = hasExactCoords ? (input.lat as number) : area.lat;
  const resolvedLng = hasExactCoords ? (input.lng as number) : area.lng;

  const finalDescription =
    input.description.trim().length >= 10
      ? input.description.trim()
      : generateAutoPropertyDescription(input);

  const submissionPayload = {
    propertyCode,
    title,
    propertyType: input.propertyType as PropertyType,
    locality: input.location.trim().slice(0, 180),
    subLocality: area.label.slice(0, 140),
    localitySlug: area.slug,
    societyName: input.societyName.trim() ? input.societyName.trim().slice(0, 160) : null,
    publicAreaNote: `${input.location.trim().slice(0, 160)} (exact address shared upon inquiry)`,
    lat: resolvedLat,
    lng: resolvedLng,
    monthlyRent,
    securityDeposit,
    brokerageStatus: brokerageAmount > 0 ? 'Applicable' : 'No Brokerage',
    brokerageAmount,
    maintenanceCharges: null,
    furnishing: input.furnishingStatus,
    carpetArea: input.carpetArea.trim() ? input.carpetArea.trim().slice(0, 60) : null,
    builtUpArea: null,
    floorNumber: input.floorNumber.trim() ? input.floorNumber.trim().slice(0, 30) : null,
    totalFloors: input.totalFloors.trim() ? input.totalFloors.trim().slice(0, 30) : null,
    floorInfo: floorInfo ? floorInfo.slice(0, 80) : null,
    facing: null,
    bathrooms,
    bathroomType: `${bathrooms} Bathroom${bathrooms > 1 ? 's' : ''}`,
    balconies,
    parking: input.facilities.some((f) => f.toLowerCase().includes('parking'))
      ? 'Available'
      : 'Ask on inquiry',
    waterAvailability: input.facilities.some((f) => f.toLowerCase().includes('water'))
      ? '24 Hours Water Supply'
      : 'Ask on inquiry',
    liftAvailability: input.facilities.some((f) => f.toLowerCase().includes('lift'))
      ? 'Lift Available'
      : 'Ask on inquiry',
    suitableFor: 'Family / Bachelors',
    availableFrom: (input.availableFrom.trim() || 'Immediate').slice(0, 60),
    shortDescription: finalDescription.slice(0, 220),
    fullDescription: finalDescription.slice(0, 2500),
    additionalNotes:
      brokerageAmount > 0
        ? `Brokerage ₹${brokerageAmount.toLocaleString('en-IN')}.`
        : 'Direct owner / zero brokerage listing.',
    facilities: input.facilities.slice(0, 15),
    images: photoRefs,
    ...(videoRefs.length > 0 ? { videos: videoRefs } : {}),
    submitterName: input.name.trim().slice(0, 100),
    submitterMobile: mobile,
    submitterWhatsapp: whatsapp,
    submitterRole: input.submitterRole,
    workflowStatus: 'Pending',
    rejectionReason: null,
    submittedAt: serverTimestamp(),
    approvedAt: null,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, SUBMISSIONS_COLLECTION, propertyCode), submissionPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  // Create unread notification for the sole admin
  const notifId = generateDocId('notif');
  try {
    await setDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      type: 'submission',
      propertyCode,
      title: `New ${input.submitterRole} Submission (${propertyCode})`,
      message: `${input.name.trim()} submitted a ${input.propertyType} in ${input.location.trim()} at ₹${monthlyRent.toLocaleString('en-IN')}/month.`,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Submission already saved safely; log notification failure cleanly
    console.warn('Admin notification creation skipped:', error);
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SPAM_COOLDOWN_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  }

  return {
    propertyCode,
    submittedAt: new Date().toISOString(),
    photoCount: photoRefs.length,
    videoCount: videoRefs.length,
  };
}

/**
 * Sole Admin: Automatically seeds the 9 existing real Pune listings into Firestore once
 * so all existing flats are fully manageable, editable, rentable, and deletable on Vercel & AI Studio.
 */
export async function ensureInitialCatalogSeededByAdmin(): Promise<void> {
  try {
    const metaRef = doc(db, META_COLLECTION, CATALOG_META_DOC);
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
      return;
    }

    const batch = writeBatch(db);
    const baselines = getFallbackSeedListings();

    for (const prop of baselines) {
      const code = prop.propertyCode;
      const status: WorkflowStatus = prop.workflowStatus === 'Rented' ? 'Rented' : 'Available';
      const inferred = inferAreaMeta(`${prop.subLocality} ${prop.locality}`);
      const slug =
        prop.localitySlug && prop.localitySlug !== 'other'
          ? prop.localitySlug
          : inferred.slug;

      const commonFields = {
        propertyCode: code,
        title: prop.title.slice(0, 180),
        propertyType: prop.propertyType,
        locality: prop.locality.slice(0, 180),
        subLocality: prop.subLocality.slice(0, 140),
        localitySlug: slug,
        societyName: prop.societyName ? prop.societyName.slice(0, 160) : null,
        publicAreaNote: prop.publicAreaNote.slice(0, 260),
        lat: prop.coordinates.lat,
        lng: prop.coordinates.lng,
        monthlyRent: prop.monthlyRent,
        securityDeposit: prop.securityDeposit ?? null,
        brokerageStatus: prop.brokerageStatus,
        brokerageAmount: prop.brokerageAmount ?? 0,
        maintenanceCharges: prop.maintenanceCharges ?? null,
        furnishing: prop.furnishing,
        carpetArea: prop.carpetArea ?? null,
        builtUpArea: prop.builtUpArea ?? null,
        floorNumber: prop.floorNumber ?? null,
        totalFloors: prop.totalFloors ?? null,
        floorInfo: prop.floorInfo ?? null,
        facing: prop.facing ?? null,
        bathrooms: prop.bathrooms ?? 1,
        bathroomType: prop.bathroomType,
        balconies: prop.balconies ?? 0,
        parking: prop.parking,
        waterAvailability: prop.waterAvailability,
        liftAvailability: prop.liftAvailability,
        suitableFor: prop.suitableFor,
        availableFrom: status === 'Rented' ? 'Rented Out' : prop.availableFrom,
        shortDescription: prop.shortDescription.slice(0, 400),
        fullDescription: prop.fullDescription.slice(0, 2500),
        additionalNotes: prop.additionalNotes.slice(0, 500),
        facilities: prop.facilities.slice(0, 15),
        images: prop.images.slice(0, 15),
        submitterRole: prop.submitterRole || 'Broker',
        workflowStatus: status,
        submittedAt: serverTimestamp(),
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(doc(db, SUBMISSIONS_COLLECTION, code), {
        ...commonFields,
        submitterName: 'WithBroker Team',
        submitterMobile: '9834626078',
        submitterWhatsapp: '9834626078',
        rejectionReason: null,
      });

      batch.set(doc(db, PUBLIC_COLLECTION, code), {
        ...commonFields,
        availabilityLabel: status === 'Rented' ? 'Rented Out' : 'Available',
      });
    }

    batch.set(metaRef, {
      seeded: true,
      seededAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${META_COLLECTION}/${CATALOG_META_DOC}`);
  }
}

/**
 * Sole Admin: Fetch all submissions + 8 KPI metrics.
 */
export async function listAdminSubmissionsAndStats(): Promise<{
  properties: AdminPropertyRecord[];
  stats: AdminDashboardStats;
}> {
  try {
    const snap = await getDocs(collection(db, SUBMISSIONS_COLLECTION));
    const records = snap.docs.map((d, idx) =>
      mapDocToAdminSubmission(d.id, d.data() as Record<string, unknown>, idx)
    );

    records.sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );

    const stats: AdminDashboardStats = {
      total: records.length,
      pending: records.filter((r) => r.workflowStatus === 'Pending').length,
      approved: records.filter(
        (r) => r.workflowStatus === 'Available' || r.workflowStatus === 'Rented'
      ).length,
      rejected: records.filter((r) => r.workflowStatus === 'Rejected').length,
      available: records.filter((r) => r.workflowStatus === 'Available').length,
      rented: records.filter((r) => r.workflowStatus === 'Rented').length,
      ownerSubmissions: records.filter((r) => r.submitterRole === 'Owner').length,
      brokerSubmissions: records.filter((r) => r.submitterRole === 'Broker').length,
    };

    return { properties: records, stats };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SUBMISSIONS_COLLECTION);
  }
}

function buildPublicDocPayloadFromRaw(
  propertyCode: string,
  raw: Record<string, unknown>,
  status: 'Available' | 'Rented',
  existingPublicSubmittedAt?: unknown
): Record<string, unknown> {
  const submittedAt =
    extractValidTimestamp(existingPublicSubmittedAt) ??
    extractValidTimestamp(raw.submittedAt) ??
    serverTimestamp();
  const approvedAt = extractValidTimestamp(raw.approvedAt) ?? serverTimestamp();

  return buildCanonicalPublicPropertyPayload(propertyCode, raw, status, {
    submittedAt,
    approvedAt,
    updatedAt: serverTimestamp(),
  });
}

async function setPhotosPublicFlag(images: string[], isPublic: boolean): Promise<void> {
  for (const img of images) {
    if (!img.startsWith(PHOTO_PREFIX)) continue;
    const photoId = img.slice(PHOTO_PREFIX.length);
    try {
      await updateDoc(doc(db, PHOTOS_COLLECTION, photoId), { isPublic });
    } catch (error) {
      console.warn('Could not update photo visibility:', photoId, error);
    }
  }
}

async function createAdminAuditNotification(
  type: AdminNotification['type'],
  propertyCode: string,
  title: string,
  message: string
): Promise<void> {
  const notifId = generateDocId('notif');
  try {
    await setDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), {
      type,
      propertyCode,
      title: title.slice(0, 140),
      message: message.slice(0, 400),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Failed to log admin notification:', error);
  }
}

/**
 * Sole Admin: Approve, Reject, Mark as Rented, or Mark as Available.
 * Atomically updates `property_submissions/{docId}` (sending ONLY the allowed status fields)
 * and publishes/updates/removes `public_properties/{propertyCode}` in a single Firestore writeBatch,
 * then updates media visibility and logs an audit notification.
 */
export async function adminUpdateSubmissionStatus(
  propertyCode: string,
  nextStatus: WorkflowStatus,
  rejectionReason?: string,
  submissionDocId?: string
): Promise<void> {
  const targetSubId = (submissionDocId || propertyCode).trim();
  const subRef = doc(db, SUBMISSIONS_COLLECTION, targetSubId);
  let snap;
  try {
    snap = await getAuthoritativeDoc(subRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${SUBMISSIONS_COLLECTION}/${targetSubId}`);
  }

  if (!snap.exists()) {
    throw new Error('Property record not found.');
  }

  const raw = snap.data() as Record<string, unknown>;
  const images = Array.isArray(raw.images) ? raw.images.map(String) : [];
  const videos = Array.isArray(raw.videos) ? raw.videos.map(String) : [];

  const existingApprovedAt = extractValidTimestamp(raw.approvedAt);
  const shouldSetNewApprovedAt = nextStatus === 'Available' && !existingApprovedAt;

  const statusPatch = buildSubmissionStatusPatch(nextStatus, {
    rejectionReason,
    setApprovedAt: shouldSetNewApprovedAt,
    approvedAtValue: serverTimestamp(),
    updatedAtValue: serverTimestamp(),
  });

  const pubRef = doc(db, PUBLIC_COLLECTION, propertyCode);
  let existingPubRaw: Record<string, unknown> | null = null;
  try {
    const existingPubSnap = await getAuthoritativeDoc(pubRef);
    if (existingPubSnap.exists()) {
      existingPubRaw = existingPubSnap.data() as Record<string, unknown>;
    }
  } catch {
    // If lookup fails on a non-existent public doc, treat as not yet published
  }

  const batch = writeBatch(db);
  batch.update(subRef, statusPatch);

  if (nextStatus === 'Available' || nextStatus === 'Rented') {
    if (existingPubRaw) {
      const pubStatusPatch = buildPublicPropertyStatusPatch(nextStatus, {
        rawAvailableFrom: raw.availableFrom ?? existingPubRaw.availableFrom,
        setApprovedAt: !(existingPubRaw.approvedAt instanceof Timestamp),
        approvedAtValue: existingApprovedAt ?? serverTimestamp(),
        updatedAtValue: serverTimestamp(),
      });
      batch.update(pubRef, pubStatusPatch);
    } else {
      const publicPayload = buildPublicDocPayloadFromRaw(
        propertyCode,
        {
          ...raw,
          workflowStatus: nextStatus,
          approvedAt: existingApprovedAt ?? serverTimestamp(),
        },
        nextStatus
      );
      batch.set(pubRef, publicPayload);
    }
  } else if (existingPubRaw) {
    batch.delete(pubRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${SUBMISSIONS_COLLECTION}/${targetSubId}`
    );
  }

  if (nextStatus === 'Available' || nextStatus === 'Rented') {
    await setPhotosPublicFlag(images, true);
    await setVideosPublicFlag(videos, true);
  } else {
    await setPhotosPublicFlag(images, false);
    await setVideosPublicFlag(videos, false);
  }

  const notifType: AdminNotification['type'] =
    nextStatus === 'Available'
      ? raw.workflowStatus === 'Rented'
        ? 'available'
        : 'approved'
      : nextStatus === 'Rejected'
        ? 'rejected'
        : 'rented';

  await createAdminAuditNotification(
    notifType,
    propertyCode,
    `${propertyCode} marked ${nextStatus}`,
    `${String(raw.title || propertyCode)} status updated to ${nextStatus}.`
  );
}

/**
 * Sole Admin: Edit property details (automatically syncs live public listing if approved!).
 */
export async function adminEditSubmission(
  propertyCode: string,
  edits: {
    title: string;
    propertyType: PropertyType;
    locality: string;
    societyName: string | null;
    monthlyRent: number;
    securityDeposit: number | null;
    brokerageAmount: number;
    furnishing: FurnishingStatus;
    availableFrom: string;
    bathrooms: number;
    balconies: number;
    floorNumber: string | null;
    totalFloors: string | null;
    carpetArea: string | null;
    fullDescription: string;
    submitterRole: SubmitterRole;
    submitterName?: string;
    submitterMobile?: string;
    images?: string[];
    videos?: string[];
  }
): Promise<void> {
  const subRef = doc(db, SUBMISSIONS_COLLECTION, propertyCode);
  let snap;
  try {
    snap = await getAuthoritativeDoc(subRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  if (!snap.exists()) {
    throw new Error('Property record not found.');
  }

  const raw = snap.data() as Record<string, unknown>;
  const area = inferAreaMeta(edits.locality);
  const floorInfo =
    edits.floorNumber && edits.totalFloors
      ? `Floor ${edits.floorNumber} of ${edits.totalFloors}`
      : edits.floorNumber
        ? `Floor ${edits.floorNumber}`
        : raw.floorInfo ?? null;

  const trimmedDesc = edits.fullDescription.trim();
  const existingSubmittedAt = extractValidTimestamp(raw.submittedAt);
  const existingApprovedAt = extractValidTimestamp(raw.approvedAt);
  const submittedAtValue = existingSubmittedAt ?? serverTimestamp();
  const approvedAtValue = existingApprovedAt;

  const updatedSubData = buildCanonicalSubmissionPayload(
    propertyCode,
    raw,
    {
      title: edits.title,
      propertyType: edits.propertyType,
      locality: edits.locality,
      subLocality: area.label,
      localitySlug: area.slug,
      societyName: edits.societyName,
      publicAreaNote: `${edits.locality.trim().slice(0, 160)} (exact address shared upon inquiry)`,
      lat: area.lat,
      lng: area.lng,
      monthlyRent: edits.monthlyRent,
      securityDeposit: edits.securityDeposit,
      brokerageAmount: edits.brokerageAmount,
      brokerageStatus: edits.brokerageAmount > 0 ? 'Applicable' : 'No Brokerage',
      furnishing: edits.furnishing,
      availableFrom: edits.availableFrom.trim() || 'Immediate',
      bathrooms: edits.bathrooms,
      balconies: edits.balconies,
      floorNumber: edits.floorNumber,
      totalFloors: edits.totalFloors,
      floorInfo,
      carpetArea: edits.carpetArea,
      shortDescription: trimmedDesc.slice(0, 220),
      fullDescription: trimmedDesc,
      submitterRole: edits.submitterRole,
      ...(edits.submitterName !== undefined ? { submitterName: edits.submitterName } : {}),
      ...(edits.submitterMobile !== undefined ? { submitterMobile: edits.submitterMobile } : {}),
      ...(edits.images !== undefined ? { images: edits.images } : {}),
      ...(edits.videos !== undefined ? { videos: edits.videos } : {}),
    },
    {
      submittedAt: submittedAtValue,
      approvedAt: approvedAtValue,
      updatedAt: serverTimestamp(),
    }
  );

  const subUpdatePatch = buildFirestoreUpdateObject(raw, updatedSubData, {
    preserveServerSubmittedAt: raw.submittedAt instanceof Timestamp,
    preserveServerApprovedAt:
      raw.approvedAt instanceof Timestamp || raw.approvedAt === null,
  });

  try {
    await updateDoc(subRef, subUpdatePatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  // Auto-sync live public listing if currently live (`Available` or `Rented`)
  const status = String(updatedSubData.workflowStatus || 'Pending');
  if (status === 'Available' || status === 'Rented') {
    const pubRef = doc(db, PUBLIC_COLLECTION, propertyCode);
    let existingPubRaw: Record<string, unknown> | null = null;
    try {
      const existingPubSnap = await getAuthoritativeDoc(pubRef);
      if (existingPubSnap.exists()) {
        existingPubRaw = existingPubSnap.data() as Record<string, unknown>;
      }
    } catch {
      // Proceed with create if lookup fails
    }

    const publicPayload = buildPublicDocPayloadFromRaw(
      propertyCode,
      updatedSubData,
      status as 'Available' | 'Rented',
      existingPubRaw?.submittedAt
    );
    try {
      if (existingPubRaw) {
        const pubPatch = buildFirestoreUpdateObject(existingPubRaw, publicPayload, {
          preserveServerSubmittedAt: existingPubRaw.submittedAt instanceof Timestamp,
          preserveServerApprovedAt: existingPubRaw.approvedAt instanceof Timestamp,
        });
        await updateDoc(pubRef, pubPatch);
      } else {
        await setDoc(pubRef, publicPayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${PUBLIC_COLLECTION}/${propertyCode}`);
    }
  }

  // Clean up any photos or videos that the admin explicitly removed during editing
  if (edits.images !== undefined) {
    const prevImages = Array.isArray(raw.images) ? raw.images.map(String) : [];
    const nextSet = new Set(edits.images);
    for (const oldImg of prevImages) {
      if (!nextSet.has(oldImg) && oldImg.startsWith(PHOTO_PREFIX)) {
        const photoId = oldImg.slice(PHOTO_PREFIX.length);
        try {
          await deleteDoc(doc(db, PHOTOS_COLLECTION, photoId));
          photoDataUrlCache.delete(photoId);
        } catch {
          // Ignore already-deleted photo
        }
      }
    }
  }
  if (edits.videos !== undefined) {
    const prevVideos = Array.isArray(raw.videos) ? raw.videos.map(String) : [];
    const nextSet = new Set(edits.videos);
    const removedVideos = prevVideos.filter((v) => !nextSet.has(v));
    if (removedVideos.length > 0) {
      await deletePropertyVideos(removedVideos);
    }
  }
}

/**
 * Sole Admin: Permanently delete property from submissions, public catalog, and photo docs.
 */
export async function adminDeleteSubmission(propertyCode: string): Promise<void> {
  const subRef = doc(db, SUBMISSIONS_COLLECTION, propertyCode);
  let snap;
  try {
    snap = await getDoc(subRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  const raw = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  const images = raw && Array.isArray(raw.images) ? raw.images.map(String) : [];
  const videos = raw && Array.isArray(raw.videos) ? raw.videos.map(String) : [];

  for (const img of images) {
    if (!img.startsWith(PHOTO_PREFIX)) continue;
    const photoId = img.slice(PHOTO_PREFIX.length);
    try {
      await deleteDoc(doc(db, PHOTOS_COLLECTION, photoId));
      photoDataUrlCache.delete(photoId);
    } catch {
      // Ignore already-deleted photo docs
    }
  }

  if (videos.length > 0) {
    await deletePropertyVideos(videos);
  }

  try {
    await deleteDoc(doc(db, PUBLIC_COLLECTION, propertyCode));
  } catch {
    // Public doc might not exist for pending/rejected items
  }

  try {
    await deleteDoc(subRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  await createAdminAuditNotification(
    'deleted',
    propertyCode,
    `${propertyCode} deleted`,
    `${String(raw?.title || propertyCode)} was permanently removed by admin.`
  );
}

export async function listAdminNotificationsFromFirestore(): Promise<{
  notifications: Array<AdminNotification & { docId: string }>;
  unreadCount: number;
}> {
  try {
    const snap = await getDocs(collection(db, NOTIFICATIONS_COLLECTION));
    const list = snap.docs.map((d, idx) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: idx + 1,
        docId: d.id,
        type: (data.type as AdminNotification['type']) || 'submission',
        propertyId: null,
        propertyCode: String(data.propertyCode || ''),
        title: String(data.title || 'Update'),
        message: String(data.message || ''),
        isRead: Boolean(data.isRead),
        createdAt: toIsoString(data.createdAt),
      };
    });

    list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return {
      notifications: list.slice(0, 40),
      unreadCount: list.filter((n) => !n.isRead).length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, NOTIFICATIONS_COLLECTION);
  }
}

export async function markAllAdminNotificationsRead(docIds: string[]): Promise<void> {
  if (docIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of docIds) {
      batch.update(doc(db, NOTIFICATIONS_COLLECTION, id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, NOTIFICATIONS_COLLECTION);
  }
}

/**
 * Sole Admin: Directly creates a new rental property (with uploaded photos) from the Admin AI Chatbot.
 * Supports publishing live immediately (`workflowStatus: 'Available'`) or saving as `'Pending'`.
 * Strictly adheres to every field boundary in `firestore.rules`.
 */
export async function adminCreatePropertyFromAiDraft(
  draft: AiExtractedPropertyDraft,
  photoFiles: File[],
  publishMode: 'Available' | 'Pending' = 'Available',
  onProgress?: (stage: string) => void,
  videoFiles: File[] = [],
  imported?: { id: string; revision: number; data: Record<string, string> }
): Promise<{
  propertyCode: string;
  workflowStatus: WorkflowStatus;
  photoCount: number;
  videoCount: number;
  title: string;
}> {
  if (!draft.propertyType) {
    throw new Error('Property type (1RK, 1BHK, 2BHK, or 3BHK) is required.');
  }
  const cleanLocation = draft.location.trim().slice(0, 180);
  if (cleanLocation.length < 2) {
    throw new Error('Property location is required.');
  }
  const monthlyRent = Math.round(Number(draft.monthlyRent || 0));
  if (!Number.isFinite(monthlyRent) || monthlyRent < 1000 || monthlyRent > 500000) {
    throw new Error('Monthly rent must be between ₹1,000 and ₹5,00,000.');
  }

  const propertyCode = generatePropertyCode();
  const area = inferAreaMeta(cleanLocation);
  const isPublicListing = publishMode === 'Available';

  const rawMobile = normalizePhone10(draft.submitterMobile || '9834626078');
  const submitterMobile = /^[6-9]\d{9}$/.test(rawMobile) ? rawMobile : '9834626078';
  const rawWhatsapp = normalizePhone10(draft.submitterWhatsapp || submitterMobile);
  const submitterWhatsapp = /^[6-9]\d{9}$/.test(rawWhatsapp) ? rawWhatsapp : submitterMobile;
  const submitterName =
    draft.submitterName.trim().length >= 2
      ? draft.submitterName.trim().slice(0, 100)
      : 'WithBroker Team';

  const securityDeposit =
    draft.securityDeposit !== null &&
    Number.isFinite(draft.securityDeposit) &&
    draft.securityDeposit >= 0
      ? Math.min(5000000, Math.round(draft.securityDeposit))
      : null;

  const brokerageAmount =
    draft.brokerageAmount !== null &&
    Number.isFinite(draft.brokerageAmount) &&
    draft.brokerageAmount >= 0
      ? Math.min(1000000, Math.round(draft.brokerageAmount))
      : 0;

  const bathrooms = Math.max(1, Math.min(10, Math.round(Number(draft.bathrooms || 1))));
  const balconies = Math.max(0, Math.min(10, Math.round(Number(draft.balconies || 0))));

  const titlePrefix = draft.furnishingStatus === 'Unfurnished' ? '' : `${draft.furnishingStatus} `;
  const fallbackTitle = `${titlePrefix}${draft.propertyType} in ${draft.societyName.trim() || area.label}`;
  const title = (draft.title.trim().length >= 3 ? draft.title.trim() : fallbackTitle).slice(0, 180);

  const floorNum = draft.floorNumber.trim().slice(0, 30);
  const totalFl = draft.totalFloors.trim().slice(0, 30);
  const floorInfo =
    floorNum && totalFl
      ? `Floor ${floorNum} of ${totalFl}`
      : floorNum
        ? `Floor ${floorNum}`
        : null;

  const facilities = Array.from(
    new Set(
      (draft.facilities || [])
        .map((f) => String(f).trim().slice(0, 60))
        .filter((f) => f.length >= 2)
    )
  ).slice(0, 15);

  const filesToUpload = photoFiles.slice(0, 8);
  const photoRefs: string[] = [];
  for (let i = 0; i < filesToUpload.length; i += 1) {
    const file = filesToUpload[i];
    onProgress?.(`Processing photo ${i + 1} of ${filesToUpload.length}...`);
    await new Promise((r) => window.setTimeout(r, 0));
    const compressed = await compressImageFileToDataUrl(file);

    onProgress?.(`Uploading photo ${i + 1} of ${filesToUpload.length}...`);
    const photoId = generateDocId('photo');
    try {
      await setDoc(doc(db, PHOTOS_COLLECTION, photoId), {
        propertyCode,
        filename: compressed.filename,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        isPublic: isPublicListing,
        createdAt: serverTimestamp(),
      });
      photoDataUrlCache.set(photoId, compressed.dataUrl);
      photoRefs.push(`${PHOTO_PREFIX}${photoId}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${PHOTOS_COLLECTION}/${photoId}`);
    }
  }

  const videosToUpload = videoFiles.slice(0, MAX_VIDEO_COUNT);
  const videoRefs: string[] = [];
  for (let i = 0; i < videosToUpload.length; i += 1) {
    const file = videosToUpload[i];
    const ref = await uploadPropertyVideo(file, propertyCode, isPublicListing, (stage) => {
      onProgress?.(
        videosToUpload.length > 1 ? `Video ${i + 1}/${videosToUpload.length}: ${stage}` : stage
      );
    });
    videoRefs.push(ref);
  }

  onProgress?.(isPublicListing ? 'Publishing flat live on WithBroker...' : 'Saving flat as Pending...');

  const fallbackDesc = generateAutoPropertyDescription({
    name: submitterName,
    mobile: submitterMobile,
    whatsapp: submitterWhatsapp,
    submitterRole: draft.submitterRole,
    propertyType: draft.propertyType,
    location: cleanLocation,
    societyName: draft.societyName,
    monthlyRent: String(monthlyRent),
    securityDeposit: securityDeposit !== null ? String(securityDeposit) : '0',
    brokerageAmount: String(brokerageAmount),
    furnishingStatus: draft.furnishingStatus,
    availableFrom: draft.availableFrom || 'Immediate',
    bathrooms: String(bathrooms),
    balconies: String(balconies),
    floorNumber: floorNum,
    totalFloors: totalFl,
    carpetArea: draft.carpetArea,
    description: '',
    facilities,
    photoNames: [],
  });

  const finalDescription = (
    draft.description.trim().length >= 15 ? draft.description.trim() : fallbackDesc
  ).slice(0, 2500);

  const commonFields = {
    propertyCode,
    title,
    propertyType: draft.propertyType as PropertyType,
    locality: cleanLocation,
    subLocality: (area.label || cleanLocation).slice(0, 140),
    localitySlug: area.slug || 'other',
    societyName: draft.societyName.trim() ? draft.societyName.trim().slice(0, 160) : null,
    publicAreaNote: `${cleanLocation.slice(0, 160)} (exact address shared upon inquiry)`,
    lat: area.lat,
    lng: area.lng,
    monthlyRent,
    securityDeposit,
    brokerageStatus: brokerageAmount > 0 ? 'Applicable' : 'No Brokerage',
    brokerageAmount,
    maintenanceCharges: null,
    furnishing: draft.furnishingStatus,
    carpetArea: draft.carpetArea.trim() ? draft.carpetArea.trim().slice(0, 60) : null,
    builtUpArea: null,
    floorNumber: floorNum || null,
    totalFloors: totalFl || null,
    floorInfo: floorInfo ? floorInfo.slice(0, 80) : null,
    facing: null,
    bathrooms,
    bathroomType: `${bathrooms} Bathroom${bathrooms > 1 ? 's' : ''}`,
    balconies,
    parking: (draft.parking.trim() || 'Ask on inquiry').slice(0, 100),
    waterAvailability: (draft.waterAvailability.trim() || '24 Hours Water Supply').slice(0, 100),
    liftAvailability: (draft.liftAvailability.trim() || 'Ask on inquiry').slice(0, 100),
    suitableFor: draft.suitableFor || 'Family / Bachelors',
    availableFrom: (draft.availableFrom.trim() || 'Immediate').slice(0, 60),
    shortDescription: finalDescription.slice(0, 220),
    fullDescription: finalDescription,
    additionalNotes:
      brokerageAmount > 0
        ? `Brokerage ₹${brokerageAmount.toLocaleString('en-IN')}.`
        : 'Direct owner / zero brokerage listing.',
    facilities,
    images: photoRefs,
    ...(videoRefs.length > 0 ? { videos: videoRefs } : {}),
    submitterRole: draft.submitterRole,
    workflowStatus: publishMode as WorkflowStatus,
    submittedAt: serverTimestamp(),
    approvedAt: isPublicListing ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, SUBMISSIONS_COLLECTION, propertyCode), {
      ...commonFields,
      submitterName,
      submitterMobile,
      submitterWhatsapp,
      rejectionReason: null,
    });

    if (isPublicListing) {
      batch.set(doc(db, PUBLIC_COLLECTION, propertyCode), {
        ...commonFields,
        availabilityLabel: 'Available',
      });
    }

    if (imported) {
      batch.update(doc(db, 'wb_imports', imported.id), {
        state: 'submitted',
        propertyCode,
        data: imported.data,
        revision: imported.revision + 1,
        verifiedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${SUBMISSIONS_COLLECTION}/${propertyCode}`);
  }

  await createAdminAuditNotification(
    isPublicListing ? 'approved' : 'submission',
    propertyCode,
    isPublicListing
      ? `AI Assistant added & published ${propertyCode}`
      : `AI Assistant saved ${propertyCode} (Pending)`,
    `${title} in ${cleanLocation} at ₹${monthlyRent.toLocaleString('en-IN')}/month (${photoRefs.length} photo${photoRefs.length === 1 ? '' : 's'}${videoRefs.length > 0 ? `, ${videoRefs.length} video${videoRefs.length === 1 ? '' : 's'}` : ''}).`
  );

  return {
    propertyCode,
    workflowStatus: publishMode,
    photoCount: photoRefs.length,
    videoCount: videoRefs.length,
    title,
  };
}


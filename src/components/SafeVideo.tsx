import React, { useEffect, useState } from 'react';
import { AlertCircle, Film, Loader2, Play } from 'lucide-react';
import {
  type PropertyVideoMetadata,
  resolveFirestoreVideoBlobUrl,
  resolveFirestoreVideoMetadata,
} from '../lib/firestoreRepo';
import {
  formatFileSize,
  formatVideoDuration,
  isFirestoreVideoRef,
} from '../utils/videoMedia';

interface SafeVideoProps {
  src: string;
  title?: string;
  className?: string;
  autoLoad?: boolean;
  compact?: boolean;
}

/**
 * Quota-friendly video player for uploaded flat walkthrough videos (`fbvideo://...`)
 * and external video URLs. Loads lightweight metadata + poster first, and downloads
 * chunks on demand (or automatically when `autoLoad` is true) with in-memory caching.
 */
export const SafeVideo: React.FC<SafeVideoProps> = ({
  src,
  title = 'Flat tour video',
  className = '',
  autoLoad = false,
  compact = false,
}) => {
  const isFirestoreRef = isFirestoreVideoRef(src);
  const [meta, setMeta] = useState<PropertyVideoMetadata | null>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string>(isFirestoreRef ? '' : src);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);

    if (!src) {
      setMeta(null);
      setResolvedUrl('');
      setLoading(false);
      return;
    }

    if (!isFirestoreRef) {
      setMeta(null);
      setResolvedUrl(src);
      setLoading(false);
      return;
    }

    setResolvedUrl('');
    void resolveFirestoreVideoMetadata(src).then((loadedMeta) => {
      if (active) setMeta(loadedMeta);
    });

    if (autoLoad) {
      setLoading(true);
      void resolveFirestoreVideoBlobUrl(src)
        .then((blobUrl) => {
          if (!active) return;
          if (!blobUrl) {
            setError('Video could not be loaded right now.');
          } else {
            setResolvedUrl(blobUrl);
          }
        })
        .catch(() => {
          if (active) setError('Video could not be loaded right now.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [src, isFirestoreRef, autoLoad]);

  const handleLoadAndPlay = async () => {
    if (!src || loading) return;
    if (!isFirestoreRef) {
      setResolvedUrl(src);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const blobUrl = await resolveFirestoreVideoBlobUrl(src);
      if (!blobUrl) {
        setError('Unable to load this flat video right now.');
      } else {
        setResolvedUrl(blobUrl);
      }
    } catch {
      setError('Unable to load this flat video right now.');
    } finally {
      setLoading(false);
    }
  };

  if (resolvedUrl) {
    return (
      <div className={`relative overflow-hidden bg-[#0E0B1A] ${className}`}>
        <video
          src={resolvedUrl}
          poster={meta?.posterDataUrl || undefined}
          controls
          playsInline
          autoPlay={!autoLoad}
          preload="metadata"
          aria-label={title}
          className="h-full w-full object-contain bg-[#0E0B1A]"
        />
      </div>
    );
  }

  const durationText = formatVideoDuration(meta?.durationSeconds);
  const sizeText = meta?.sizeBytes ? formatFileSize(meta.sizeBytes) : '';

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden bg-[#140A29] text-white ${className}`}
    >
      {meta?.posterDataUrl && (
        <img
          src={meta.posterDataUrl}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#090A14]/80 via-[#090A14]/35 to-[#090A14]/20" />

      {error ? (
        <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
          <AlertCircle className="h-6 w-6 text-amber-300" aria-hidden="true" />
          <p className="text-xs font-medium text-white/90">{error}</p>
          <button
            type="button"
            onClick={() => void handleLoadAndPlay()}
            className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
          >
            Retry Video
          </button>
        </div>
      ) : loading ? (
        <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-white" aria-hidden="true" />
          <p className="text-xs font-semibold text-white/90">Loading flat video...</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleLoadAndPlay()}
          aria-label={`Play ${title}`}
          className="group relative z-10 flex flex-col items-center gap-2.5 px-4 text-center focus:outline-none"
        >
          <span
            className={`inline-flex items-center justify-center rounded-full bg-[#6B1CD4] text-white shadow-lg ring-4 ring-white/20 transition-transform group-hover:scale-105 group-hover:bg-[#7C2AE8] ${
              compact ? 'h-11 w-11' : 'h-14 w-14'
            }`}
          >
            <Play className={`${compact ? 'h-4 w-4' : 'h-6 w-6'} translate-x-0.5 fill-current`} aria-hidden="true" />
          </span>
          {!compact && (
            <div className="space-y-0.5">
              <span className="block text-sm font-bold text-white drop-shadow">
                Play Flat Walkthrough Video
              </span>
              {(durationText || sizeText) && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/80">
                  <Film className="h-3 w-3" aria-hidden="true" />
                  {[durationText, sizeText].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
          )}
        </button>
      )}

      {durationText && (
        <span className="absolute right-2.5 bottom-2.5 z-10 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {durationText}
        </span>
      )}
    </div>
  );
};

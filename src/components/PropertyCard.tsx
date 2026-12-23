import React, { useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Share2,
  Video,
} from 'lucide-react';
import { buildSeoPropertyAltText } from '../data/seoCatalog';
import { PropertyListing } from '../types/property';
import {
  buildWhatsAppInquiryUrl,
  formatCleanPropertyTitle,
  formatDepositLabel,
  formatINR,
  formatShortLocation,
  getPublicPropertyShareUrl,
  isPropertyRentedOut,
} from '../utils/propertyLogic';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppButton';
import { pushDataLayerEvent, trackAnalyticsEvent } from '../lib/analyticsTracker';

interface PropertyCardProps {
  property: PropertyListing;
  isSaved: boolean;
  onToggleSave: (propertyId: string) => void;
  onViewDetails: (property: PropertyListing) => void;
  onShare: (property: PropertyListing) => void;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  isSaved,
  onToggleSave,
  onViewDetails,
  onShare,
}) => {
  const [photoIdx, setPhotoIdx] = useState(0);
  const images = property.images.length > 0 ? property.images : [''];
  const videos = property.videos ?? [];
  const currentImg = images[photoIdx] ?? images[0];

  const propertySlugHref = `/property/${encodeURIComponent(property.propertyCode || property.id)}`;
  const pageUrl = getPublicPropertyShareUrl(property.propertyCode || property.id);
  const whatsAppUrl = buildWhatsAppInquiryUrl(property, pageUrl);
  const shortLocation = formatShortLocation(property);
  const displayTitle = formatCleanPropertyTitle(property);

  const handleOpenDetailsLink = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onViewDetails(property);
  };

  const handlePrevPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPhotoIdx((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNextPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPhotoIdx((prev) => (prev + 1) % images.length);
  };

  const brokerageShort =
    property.brokerageStatus === 'No Brokerage'
      ? 'Zero'
      : property.brokerageAmount > 0
        ? formatINR(property.brokerageAmount)
        : property.brokerageStatus;

  const furnishingShort =
    property.furnishing === 'Fully Furnished'
      ? 'Furnished'
      : property.furnishing === 'Semi-Furnished'
        ? 'Semi-Furn.'
        : property.furnishing;

  const isRentedOut = isPropertyRentedOut(property);

  return (
    <article
      data-testid={`property-card-${property.id}`}
      data-rented={isRentedOut ? 'true' : 'false'}
      className={`group flex h-full w-full flex-col overflow-hidden rounded-2xl border transition-all duration-200 ${
        isRentedOut
          ? 'border-[#140A29]/[0.07] bg-[#FAF8FE]'
          : 'border-[#140A29]/[0.08] bg-white shadow-[0_10px_28px_-20px_rgba(42,19,86,0.2)] hover:border-[#6B1CD4]/32 hover:shadow-[0_20px_38px_-22px_rgba(95,24,200,0.24)]'
      }`}
    >
      {/* Uniform 16:10 Image Frame */}
      <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#EFEAF9]">
        <a
          href={propertySlugHref}
          onClick={handleOpenDetailsLink}
          aria-label={`View photos and details for ${displayTitle} in ${shortLocation}`}
          className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4]"
        >
          <SafeImage
            src={currentImg}
            alt={buildSeoPropertyAltText(property, photoIdx)}
            width={800}
            height={500}
            className={`h-full w-full object-cover object-center transition-transform duration-300 ${
              isRentedOut
                ? 'grayscale-[35%] brightness-[0.82] group-hover:scale-[1.02]'
                : 'group-hover:scale-[1.03]'
            }`}
          />
        </a>

        {/* Subtle Bottom Gradient Scrim for Badge Legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#140A29]/45 to-transparent"
        />

        {/* Rented Out Stamp Overlay */}
        {isRentedOut && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#140A29]/28">
            <span className="rounded-lg bg-[#DC2626] px-3.5 py-1.5 text-xs font-bold tracking-wider text-white uppercase shadow-md">
              Rented Out
            </span>
          </div>
        )}

        {/* Top-Left Property Type Tag */}
        <span
          className={`pointer-events-none absolute top-3 left-3 rounded-lg px-2.5 py-1 text-[11px] font-bold tracking-wide text-white backdrop-blur-xs ${
            isRentedOut ? 'bg-[#2C2440]/90' : 'bg-[#2A1454]/85'
          }`}
        >
          {property.propertyType}
        </span>

        {/* Top-Right Save / Favorite Heart Button */}
        <button
          type="button"
          aria-pressed={isSaved}
          onClick={() => onToggleSave(property.id)}
          aria-label={isSaved ? `Remove ${property.title} from saved flats` : `Save ${property.title}`}
          className={`absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-sm transition-colors duration-150 ${
            isSaved ? 'text-[#6B1CD4]' : 'text-[#58526A] hover:text-[#6B1CD4]'
          }`}
        >
          <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>

        {/* Inline Carousel Controls */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrevPhoto}
              aria-label={`Previous photo of ${property.title}`}
              className="absolute top-1/2 left-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#140A29] opacity-90 shadow-sm transition-opacity duration-150 hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNextPhoto}
              aria-label={`Next photo of ${property.title}`}
              className="absolute top-1/2 right-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#140A29] opacity-90 shadow-sm transition-opacity duration-150 hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Bottom-Right Media Count Badges */}
        <div className="pointer-events-none absolute right-3 bottom-2.5 flex items-center gap-1.5">
          {videos.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#6B1CD4]/90 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
              <Video className="h-3 w-3" aria-hidden="true" />
              <span>{videos.length === 1 ? 'Video' : `${videos.length} Videos`}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-md bg-[#140A29]/75 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
            <Camera className="h-3 w-3" aria-hidden="true" />
            <span>
              {photoIdx + 1}/{images.length}
            </span>
          </span>
        </div>
      </div>

      {/* Equal-Height Card Body */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* Prominent Price Row + Listing Code */}
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span
              className={`font-display text-[22px] leading-none font-extrabold tracking-[-0.02em] tabular-nums ${
                isRentedOut ? 'text-[#7A748B] line-through' : 'text-[#140A29]'
              }`}
            >
              {formatINR(property.monthlyRent)}
            </span>
            <span className="text-xs font-medium text-[#6B647D]">/mo</span>
          </div>
          <span className="text-[11px] font-medium text-[#847C99] tabular-nums">
            {property.propertyCode}
          </span>
        </div>

        {/* Strict 2-Line Clamped Title (Consistent Card Alignment) */}
        <a
          href={propertySlugHref}
          onClick={handleOpenDetailsLink}
          className="mt-2 block text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4]"
        >
          <h3 className="line-clamp-1 font-display text-[15px] font-bold leading-snug text-[#140A29] transition-colors group-hover:text-[#6B1CD4]">
            {displayTitle}
          </h3>
        </a>

        {/* Concise Short Location Only (Zero Raw Coordinates or Long Addresses) */}
        <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#58526A]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
          <span className="truncate">{shortLocation}</span>
        </p>

        {/* Scannable 3-Column Financial & Furnishing Strip */}
        <div className="mt-3.5 grid grid-cols-3 divide-x divide-[#140A29]/[0.08] border-y border-[#140A29]/[0.08] py-2.5 text-left">
          <div className="min-w-0 pr-2">
            <span className="block text-[11px] font-medium text-[#756E87]">Deposit</span>
            <p className="mt-0.5 truncate text-xs font-bold text-[#140A29] tabular-nums">
              {formatDepositLabel(property.securityDeposit)}
            </p>
          </div>

          <div className="min-w-0 px-2">
            <span className="block text-[11px] font-medium text-[#756E87]">Brokerage</span>
            <p className="mt-0.5 truncate text-xs font-bold text-[#140A29] tabular-nums">
              {brokerageShort}
            </p>
          </div>

          <div className="min-w-0 pl-2">
            <span className="block text-[11px] font-medium text-[#756E87]">Furnishing</span>
            <p className="mt-0.5 truncate text-xs font-bold text-[#140A29]">
              {furnishingShort}
            </p>
          </div>
        </div>

        {/* Clean Details Link */}
        <a
          href={propertySlugHref}
          aria-label={`View details for ${property.title}`}
          onClick={handleOpenDetailsLink}
          className="mt-2.5 self-start text-xs font-semibold text-[#6B1CD4] transition-colors hover:text-[#5412AD] hover:underline"
        >
          View {images.length} {images.length === 1 ? 'photo' : 'photos'}
          {videos.length > 0 ? `, ${videos.length} ${videos.length === 1 ? 'video' : 'videos'}` : ''}{' '}
          &amp; details →
        </a>

        {/* Clean Action Row: Secondary Share + Primary WhatsApp */}
        <div className="mt-auto flex items-center gap-2.5 pt-3.5">
          {isRentedOut ? (
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void trackAnalyticsEvent('whatsapp_click', {
                  propertyCode: property.propertyCode || property.id,
                  locality: property.locality,
                  propertyType: property.propertyType,
                  channel: 'property_card_similar',
                });
                pushDataLayerEvent('property_whatsapp_click', {
                  property_code: property.propertyCode || property.id,
                  locality: property.locality,
                  property_type: property.propertyType,
                  source: 'card_similar',
                });
              }}
              aria-label={`Ask WithBroker on WhatsApp for flats similar to ${property.title}`}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#140A29]/14 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] transition-colors duration-150 hover:border-[#16A34A] hover:text-[#15803D] sm:text-[13px]"
            >
              <WhatsAppIcon className="h-4 w-4 text-[#16A34A]" />
              <span>Ask for Similar Flats</span>
            </a>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  void trackAnalyticsEvent('property_shared', {
                    propertyCode: property.propertyCode || property.id,
                    locality: property.locality,
                    propertyType: property.propertyType,
                    channel: 'property_card_share',
                  });
                  pushDataLayerEvent('property_share', {
                    property_code: property.propertyCode || property.id,
                    locality: property.locality,
                    channel: 'card_share',
                  });
                  onShare(property);
                }}
                aria-label={`Share ${property.title} as text post`}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#140A29]/12 bg-white px-3.5 py-2 text-xs font-semibold text-[#140A29] transition-colors duration-150 hover:border-[#6B1CD4]/45 hover:bg-[#FAF7FF] hover:text-[#6B1CD4] sm:text-[13px]"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share</span>
              </button>

              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  void trackAnalyticsEvent('whatsapp_click', {
                    propertyCode: property.propertyCode || property.id,
                    locality: property.locality,
                    propertyType: property.propertyType,
                    channel: 'property_card_whatsapp',
                  });
                  pushDataLayerEvent('property_whatsapp_click', {
                    property_code: property.propertyCode || property.id,
                    locality: property.locality,
                    property_type: property.propertyType,
                    source: 'card',
                  });
                }}
                aria-label={`Contact WithBroker on WhatsApp about ${property.title}`}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_18px_-10px_rgba(22,163,74,0.65)] transition-colors duration-150 hover:bg-[#15803D] sm:text-[13px]"
              >
                <WhatsAppIcon className="h-4 w-4 text-white" />
                <span>WhatsApp</span>
              </a>
            </>
          )}
        </div>
      </div>
    </article>
  );
};

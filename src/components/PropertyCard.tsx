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

  const handleWhatsAppClick = (source: 'card' | 'card_similar') => {
    void trackAnalyticsEvent('whatsapp_click', {
      propertyCode: property.propertyCode || property.id,
      locality: property.locality,
      propertyType: property.propertyType,
      channel: source === 'card_similar' ? 'property_card_similar' : 'property_card_whatsapp',
    });
    pushDataLayerEvent('property_whatsapp_click', {
      property_code: property.propertyCode || property.id,
      locality: property.locality,
      property_type: property.propertyType,
      source,
    });
  };

  const handleShareClick = () => {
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
  };

  // Show actual brokerage strictly from the record — never invent ₹0
  const brokerageLabel =
    property.brokerageStatus === 'No Brokerage'
      ? '₹0'
      : property.brokerageAmount > 0
        ? formatINR(property.brokerageAmount)
        : property.brokerageStatus;

  const furnishingLabel =
    property.furnishing === 'Fully Furnished'
      ? 'Furnished'
      : property.furnishing === 'Semi-Furnished'
        ? 'Semi-furnished'
        : property.furnishing;

  const isRentedOut = isPropertyRentedOut(property);

  return (
    <article
      data-testid={`property-card-${property.id}`}
      data-rented={isRentedOut ? 'true' : 'false'}
      className={`group flex h-full w-full flex-col overflow-hidden rounded-[15px] border transition-shadow duration-200 ${
        isRentedOut
          ? 'border-[#E8E5ED] bg-[#F4F2F8]'
          : 'border-[#E8E5ED] bg-white shadow-[0_2px_10px_-4px_rgba(21,17,38,0.06)] hover:shadow-[0_12px_24px_-12px_rgba(21,17,38,0.14)]'
      }`}
    >
      {/* Property Photograph */}
      <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#F1EEF6]">
        <a
          href={propertySlugHref}
          onClick={handleOpenDetailsLink}
          aria-label={`View photos and details for ${displayTitle} in ${shortLocation}`}
          className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7024D8]"
        >
          <SafeImage
            src={currentImg}
            alt={buildSeoPropertyAltText(property, photoIdx)}
            width={800}
            height={500}
            className={`h-full w-full object-cover object-center transition-transform duration-300 ${
              isRentedOut ? 'grayscale-[35%] brightness-[0.82]' : 'group-hover:scale-[1.02]'
            }`}
          />
        </a>

        {/* Rented Out Stamp */}
        {isRentedOut && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#151126]/36">
            <span className="rounded-[8px] bg-[#DC2626] px-3 py-1 text-xs font-bold tracking-wider text-white uppercase">
              Rented Out
            </span>
          </div>
        )}

        {/* Top-Left Dark Property Type Badge */}
        <span className="pointer-events-none absolute top-3 left-3 rounded-[8px] bg-[#151126]/82 px-2.5 py-1 text-[12px] leading-none font-bold tracking-[-0.01em] text-white backdrop-blur-[2px]">
          {property.propertyType}
        </span>

        {/* Top-Right Single White Circular Save Button */}
        <button
          type="button"
          aria-pressed={isSaved}
          onClick={() => onToggleSave(property.id)}
          aria-label={
            isSaved ? `Remove ${property.title} from saved flats` : `Save ${property.title}`
          }
          title={isSaved ? 'Saved' : 'Save flat'}
          className={`absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-[0_2px_8px_rgba(21,17,38,0.16)] transition-colors ${
            isSaved ? 'text-[#7024D8]' : 'text-[#4B465A] hover:text-[#7024D8]'
          }`}
        >
          <Heart className={`h-[17px] w-[17px] ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>

        {/* Inline Carousel Controls on Hover */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrevPhoto}
              aria-label={`Previous photo of ${property.title}`}
              className="absolute top-1/2 left-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#151126] opacity-0 shadow-sm transition-opacity hover:bg-white group-hover:opacity-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNextPhoto}
              aria-label={`Next photo of ${property.title}`}
              className="absolute top-1/2 right-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#151126] opacity-0 shadow-sm transition-opacity hover:bg-white group-hover:opacity-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Bottom-Right Media Counter */}
        <div className="pointer-events-none absolute right-3 bottom-2.5 flex items-center gap-1">
          {videos.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#7024D8]/92 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              <Video className="h-3 w-3" aria-hidden="true" />
              <span>{videos.length}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#151126]/78 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
            <Camera className="h-3 w-3" aria-hidden="true" />
            <span>
              {photoIdx + 1}/{images.length}
            </span>
          </span>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4 sm:p-[18px]">
        {/* Bold Dark Rent /mo + Right Property Code */}
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span
              className={`text-[22px] leading-none font-extrabold tracking-[-0.025em] tabular-nums sm:text-[24px] ${
                isRentedOut ? 'text-[#787384] line-through' : 'text-[#151126]'
              }`}
            >
              {formatINR(property.monthlyRent)}
            </span>
            <span className="text-[13px] font-medium text-[#787384]">/mo</span>
          </div>
          <span className="text-[11.5px] font-medium text-[#787384] tabular-nums">
            {property.propertyCode}
          </span>
        </div>

        {/* Clean Title */}
        <a
          href={propertySlugHref}
          onClick={handleOpenDetailsLink}
          className="mt-2 block truncate text-[15px] leading-snug font-bold text-[#151126] transition-colors hover:text-[#7024D8]"
          title={displayTitle}
        >
          {displayTitle}
        </a>

        {/* Location */}
        <p className="mt-1 flex items-center gap-1 text-[13px] font-medium text-[#4B465A]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7024D8]" aria-hidden="true" />
          <span className="truncate">{shortLocation}</span>
        </p>

        {/* 3-Column Financial Details Row */}
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E8E5ED] pt-3">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-[#787384]">Deposit</span>
            <span className="mt-0.5 block truncate text-[13px] font-bold text-[#151126] tabular-nums">
              {formatDepositLabel(property.securityDeposit)}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-[#787384]">Brokerage</span>
            <span className="mt-0.5 block truncate text-[13px] font-bold text-[#151126] tabular-nums">
              {brokerageLabel}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-[#787384]">Furnishing</span>
            <span className="mt-0.5 block truncate text-[13px] font-bold text-[#151126]">
              {furnishingLabel}
            </span>
          </div>
        </div>

        {/* Bottom Action Bar: Square Share + Outlined Purple View Details + Solid Green WhatsApp */}
        <div className="mt-auto flex items-center gap-2 pt-3.5">
          <button
            type="button"
            onClick={handleShareClick}
            aria-label={`Share ${property.title}`}
            title="Share flat"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#E8E5ED] bg-white text-[#4B465A] transition-colors hover:border-[#7024D8]/45 hover:bg-[#F4EFFF] hover:text-[#7024D8]"
          >
            <Share2 className="h-[16px] w-[16px]" aria-hidden="true" />
          </button>

          <a
            href={propertySlugHref}
            aria-label={`View details for ${property.title}`}
            onClick={handleOpenDetailsLink}
            className="inline-flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-[10px] border border-[#7024D8]/45 bg-white px-3 text-[13.5px] font-semibold text-[#7024D8] transition-colors hover:border-[#7024D8] hover:bg-[#F4EFFF]"
          >
            View details
          </a>

          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleWhatsAppClick(isRentedOut ? 'card_similar' : 'card')}
            aria-label={
              isRentedOut
                ? `Ask on WhatsApp for flats similar to ${property.title}`
                : `Message WithBroker on WhatsApp about ${property.title}`
            }
            title={isRentedOut ? 'Ask for similar flats' : 'WhatsApp enquiry'}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#16A34A] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#15803D]"
          >
            <WhatsAppIcon className="h-[16px] w-[16px]" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>
    </article>
  );
};

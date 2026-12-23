import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bath,
  Building2,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  ExternalLink,
  Heart,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Play,
  Share2,
  Sofa,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  PUNE_SEO_AREA_MAP,
  buildSeoPropertyAltText,
  findBestSeoAreaForProperty,
} from '../data/seoCatalog';
import { PropertyListing } from '../types/property';
import {
  buildWhatsAppInquiryUrl,
  buildWhatsAppPropertyShareText,
  buildWhatsAppSharePostUrl,
  formatBrokerageLabel,
  formatCleanPropertyTitle,
  formatCleanPublicAreaNote,
  formatDepositLabel,
  formatINR,
  formatShortLocation,
  getPublicPropertyShareUrl,
  isPropertyRentedOut,
  sanitizePropertyCopyText,
} from '../utils/propertyLogic';
import {
  decorateWhatsAppUrlWithAttribution,
  trackInstagramWhatsAppClick,
} from '../utils/instagramAttributionClient';
import { PuneListingsMap } from './PuneListingsMap';
import { SafeImage } from './SafeImage';
import { SafeVideo } from './SafeVideo';
import { WhatsAppIcon } from './WhatsAppButton';
import { pushDataLayerEvent, trackAnalyticsEvent } from '../lib/analyticsTracker';

interface PropertyDetailsProps {
  property: PropertyListing | null;
  isSaved: boolean;
  onToggleSave: (propertyId: string) => void;
  onClose: () => void;
  onShare: (property: PropertyListing) => void;
  relatedProperties?: PropertyListing[];
  onSelectProperty?: (property: PropertyListing) => void;
  onNavigatePath?: (path: string) => void;
}

export const PropertyDetails: React.FC<PropertyDetailsProps> = ({
  property,
  isSaved,
  onToggleSave,
  onClose,
  onShare,
  relatedProperties = [],
  onSelectProperty,
  onNavigatePath,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [property?.id]);

  useEffect(() => {
    if (!property) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const photoCount = property.images.length > 0 ? property.images.length : 1;
    const videoCount = property.videos?.length ?? 0;
    const totalMedia = photoCount + videoCount;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && totalMedia > 1) {
        setActiveIndex((prev) => (prev - 1 + totalMedia) % totalMedia);
      } else if (e.key === 'ArrowRight' && totalMedia > 1) {
        setActiveIndex((prev) => (prev + 1) % totalMedia);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [property, onClose]);

  if (!property) return null;

  const images = property.images.length > 0 ? property.images : [''];
  const videos = property.videos ?? [];
  const totalMediaCount = images.length + videos.length;
  const isViewingVideo = activeIndex >= images.length && videos.length > 0;
  const activeVideoIndex = isViewingVideo ? activeIndex - images.length : 0;
  const currentImage = images[Math.min(activeIndex, images.length - 1)] ?? images[0];
  const currentVideo = isViewingVideo ? videos[activeVideoIndex] : null;
  const isRentedOut = isPropertyRentedOut(property);
  const shortLocation = formatShortLocation(property);
  const displayTitle = formatCleanPropertyTitle(property);
  const cleanAreaNote = formatCleanPublicAreaNote(property);
  const cleanDescription = sanitizePropertyCopyText(property.fullDescription, property);
  const cleanAdditionalNotes = sanitizePropertyCopyText(property.additionalNotes || '', property);

  const listingRefCode = property.propertyCode || property.id;
  const pageUrl = getPublicPropertyShareUrl(listingRefCode);
  const whatsAppUrl = decorateWhatsAppUrlWithAttribution(
    buildWhatsAppInquiryUrl(property, pageUrl),
    listingRefCode
  );
  const whatsAppShareText = buildWhatsAppPropertyShareText(property, pageUrl);
  const whatsAppShareUrl = buildWhatsAppSharePostUrl(whatsAppShareText);
  const matchedSeoArea = findBestSeoAreaForProperty(property);
  const nearbySeoAreas = matchedSeoArea
    ? matchedSeoArea.nearbySlugs
        .map((s) => PUNE_SEO_AREA_MAP.get(s))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .slice(0, 4)
    : [];

  const handleSeoLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
    if (!onNavigatePath) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onClose();
    onNavigatePath(targetPath);
  };

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + totalMediaCount) % totalMediaCount);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % totalMediaCount);
  };

  const specRows = [
    { icon: Sofa, label: 'Furnishing', value: property.furnishing },
    ...(property.carpetArea
      ? [{ icon: Maximize2, label: 'Carpet Area', value: property.carpetArea }]
      : []),
    ...(property.builtUpArea
      ? [{ icon: Maximize2, label: 'Built-up Area', value: property.builtUpArea }]
      : []),
    ...(property.floorInfo
      ? [{ icon: Layers, label: 'Floor', value: property.floorInfo }]
      : []),
    ...(property.facing
      ? [{ icon: Compass, label: 'Facing', value: property.facing }]
      : []),
    { icon: Bath, label: 'Bathroom', value: property.bathroomType },
    ...(typeof property.balconies === 'number'
      ? [
          {
            icon: Building2,
            label: 'Balconies',
            value: property.balconies === 0 ? 'None' : String(property.balconies),
          },
        ]
      : []),
    { icon: Car, label: 'Parking', value: property.parking },
    { icon: Droplets, label: 'Water Supply', value: property.waterAvailability },
    { icon: Building2, label: 'Building / Lift', value: property.liftAvailability },
    { icon: Users, label: 'Suitable For', value: property.suitableFor },
    { icon: Calendar, label: 'Available From', value: property.availableFrom },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="property-details-title"
      data-testid="property-details-overlay"
      className="fixed inset-0 z-50 flex flex-col bg-[#F8F6FC] sm:items-center sm:justify-center sm:bg-[#140A29]/60 sm:p-5 sm:backdrop-blur-xs lg:p-7"
      onClick={onClose}
    >
      <div
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#F8F6FC] sm:max-h-[92vh] sm:max-w-6xl sm:rounded-3xl sm:border sm:border-[#140A29]/10 sm:bg-white sm:shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Header — Full-Screen App Header on Mobile, Refined Sheet Bar on Desktop */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#140A29]/[0.08] bg-white px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to rental listings"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#140A29]/10 bg-white text-[#140A29] transition-colors hover:bg-[#F8F6FC] sm:hidden"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[#6B1CD4] sm:text-xs">
                <span className="font-bold tabular-nums">{property.propertyCode}</span>
                <span aria-hidden="true" className="text-[#140A29]/25">
                  ·
                </span>
                <span>{property.propertyType}</span>
                <span aria-hidden="true" className="text-[#140A29]/25">
                  ·
                </span>
                <span className={isRentedOut ? 'font-bold text-[#DC2626]' : 'text-[#15803D]'}>
                  {property.availabilityLabel}
                </span>
                <span aria-hidden="true" className="hidden text-[#140A29]/25 sm:inline">
                  ·
                </span>
                <span className="hidden text-[#58526A] sm:inline">{property.furnishing}</span>
              </p>
              <h2
                id="property-details-title"
                className="mt-0.5 truncate font-display text-base font-bold text-[#140A29] sm:text-xl"
              >
                {displayTitle}
              </h2>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-pressed={isSaved}
              onClick={() => onToggleSave(property.id)}
              aria-label={isSaved ? 'Remove from saved flats' : 'Save flat'}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors duration-150 ${
                isSaved
                  ? 'border-[#6B1CD4] bg-[#F4EEFE] text-[#6B1CD4]'
                  : 'border-[#140A29]/12 bg-white text-[#140A29] hover:border-[#6B1CD4]/45 hover:text-[#6B1CD4]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">{isSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void trackAnalyticsEvent('property_shared', {
                  propertyCode: listingRefCode,
                  locality: property.locality,
                  propertyType: property.propertyType,
                  channel: 'property_detail_mobile_share',
                });
                pushDataLayerEvent('property_share', {
                  property_code: listingRefCode,
                  locality: property.locality,
                  channel: 'detail_mobile_share',
                });
                onShare(property);
              }}
              aria-label="Share property"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#140A29]/12 bg-white text-[#140A29] transition-colors hover:border-[#6B1CD4]/45 hover:text-[#6B1CD4] sm:hidden"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close property details"
              className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#140A29]/12 bg-white text-[#140A29] transition-colors hover:bg-[#F8F6FC] sm:inline-flex"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-4 pt-4 pb-28 sm:px-6 sm:pt-5 sm:pb-8">
          {/* Accessible SEO Breadcrumb Navigation */}
          <nav
            aria-label="Breadcrumb"
            className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B647D]"
          >
            <a
              href="/"
              onClick={(e) => handleSeoLinkClick(e, '/')}
              className="hover:text-[#6B1CD4] hover:underline"
            >
              Home
            </a>
            <ChevronRight className="h-3 w-3 text-[#9C94B0]" aria-hidden="true" />
            <a
              href="/flats-for-rent-in-pune"
              onClick={(e) => handleSeoLinkClick(e, '/flats-for-rent-in-pune')}
              className="hover:text-[#6B1CD4] hover:underline"
            >
              Flats for Rent in Pune
            </a>
            {matchedSeoArea && (
              <>
                <ChevronRight className="h-3 w-3 text-[#9C94B0]" aria-hidden="true" />
                <a
                  href={`/flats-for-rent-in-${matchedSeoArea.slug}-pune`}
                  onClick={(e) =>
                    handleSeoLinkClick(e, `/flats-for-rent-in-${matchedSeoArea.slug}-pune`)
                  }
                  className="hover:text-[#6B1CD4] hover:underline"
                >
                  {matchedSeoArea.name}
                </a>
              </>
            )}
            <ChevronRight className="h-3 w-3 text-[#9C94B0]" aria-hidden="true" />
            <span className="truncate font-semibold text-[#140A29]" aria-current="page">
              {property.propertyCode}
            </span>
          </nav>

          {isRentedOut && (
            <div
              role="status"
              data-testid="rented-out-banner"
              className="mb-4 flex flex-col gap-1 rounded-2xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:text-sm"
            >
              <div className="flex items-center gap-2 font-semibold text-[#B91C1C]">
                <span className="inline-flex rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
                  Rented Out
                </span>
                <span>This flat has been rented out.</span>
              </div>
              <span className="text-xs text-[#7F1D1D]">
                Message WithBroker on WhatsApp for similar available flats near {shortLocation}.
              </span>
            </div>
          )}

          {/* Hero Gallery Container (Photos + Optional Flat Videos) */}
          <div className="overflow-hidden rounded-2xl border border-[#140A29]/[0.07] bg-white p-2 sm:p-2.5">
            {videos.length > 0 && (
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <div className="inline-flex rounded-xl bg-[#F4F2FA] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isViewingVideo) setActiveIndex(0);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      !isViewingVideo
                        ? 'bg-white text-[#6B1CD4] shadow-xs'
                        : 'text-[#58526A] hover:text-[#140A29]'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Photos ({images.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isViewingVideo) setActiveIndex(images.length);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isViewingVideo
                        ? 'bg-white text-[#6B1CD4] shadow-xs'
                        : 'text-[#58526A] hover:text-[#140A29]'
                    }`}
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {videos.length === 1 ? 'Flat Video' : `Videos (${videos.length})`}
                    </span>
                  </button>
                </div>
                <span className="text-[11px] font-medium text-[#6B647D] tabular-nums">
                  {activeIndex + 1} / {totalMediaCount}
                </span>
              </div>
            )}

            <div className="relative aspect-[16/10] max-h-[340px] w-full overflow-hidden rounded-xl bg-[#EFEAF9] sm:aspect-[16/9] sm:max-h-[420px]">
              {isViewingVideo && currentVideo ? (
                <SafeVideo
                  key={currentVideo}
                  src={currentVideo}
                  title={`${displayTitle} flat tour video ${activeVideoIndex + 1}`}
                  className="h-full w-full"
                />
              ) : (
                <>
                  <SafeImage
                    src={currentImage}
                    alt={buildSeoPropertyAltText(property, activeIndex)}
                    width={1200}
                    height={675}
                    eager
                    className={`h-full w-full object-cover object-center ${
                      isRentedOut ? 'grayscale-[30%] brightness-[0.85]' : ''
                    }`}
                  />
                  {isRentedOut && (
                    <span className="pointer-events-none absolute top-3 left-3 rounded-lg border border-white/40 bg-[#DC2626] px-3 py-1 text-xs font-extrabold tracking-wider text-white uppercase shadow-md">
                      Rented Out
                    </span>
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-[#140A29]/80 via-[#140A29]/30 to-transparent px-4 py-3 text-xs font-semibold text-white">
                    <span className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{shortLocation}</span>
                    </span>
                    <span className="shrink-0 rounded-md bg-black/35 px-2 py-0.5 tabular-nums backdrop-blur-xs">
                      {activeIndex + 1} / {totalMediaCount}
                    </span>
                  </div>
                </>
              )}
              {totalMediaCount > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous media"
                    className="absolute top-1/2 left-3 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#140A29] shadow-md transition-colors hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next media"
                    className="absolute top-1/2 right-3 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#140A29] shadow-md transition-colors hover:bg-white"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            {totalMediaCount > 1 && (
              <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-0.5">
                {images.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Select photo ${idx + 1}`}
                    className={`h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all sm:h-16 sm:w-24 ${
                      activeIndex === idx
                        ? 'border-[#6B1CD4] opacity-100 ring-2 ring-[#6B1CD4]/20'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <SafeImage
                      src={img}
                      alt={buildSeoPropertyAltText(property, idx)}
                      width={160}
                      height={100}
                      className="h-full w-full object-cover object-center"
                    />
                  </button>
                ))}
                {videos.map((vid, vIdx) => {
                  const mediaIdx = images.length + vIdx;
                  const isActive = activeIndex === mediaIdx;
                  return (
                    <button
                      key={`${vid}-${vIdx}`}
                      type="button"
                      onClick={() => setActiveIndex(mediaIdx)}
                      aria-label={`Select flat video ${vIdx + 1}`}
                      className={`relative flex h-14 w-20 shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border-2 bg-[#140A29] text-white transition-all sm:h-16 sm:w-24 ${
                        isActive
                          ? 'border-[#6B1CD4] opacity-100 ring-2 ring-[#6B1CD4]/20'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#6B1CD4] text-white">
                        <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" aria-hidden="true" />
                      </span>
                      <span className="text-[10px] font-semibold">
                        Video {videos.length > 1 ? vIdx + 1 : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2-Column Editorial Detail Layout */}
          <div className="mt-5 grid grid-cols-1 gap-5 sm:mt-6 lg:grid-cols-12 lg:gap-7">
            {/* Right Rent Breakdown — Shown First on Mobile for Instant Pricing Clarity */}
            <div className="order-1 space-y-5 lg:order-2 lg:col-span-5">
              <div className="rounded-2xl border border-[#140A29]/[0.08] bg-white p-5 shadow-[0_12px_30px_-22px_rgba(42,19,86,0.22)] lg:sticky lg:top-4">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#140A29]/8 pb-4">
                  <div>
                    <span className="block text-xs font-medium text-[#6B647D]">Monthly Rent</span>
                    <div className="mt-0.5 flex items-baseline gap-1">
                      <span
                        className={`font-display text-3xl font-extrabold tracking-[-0.02em] tabular-nums ${
                          isRentedOut ? 'text-[#767287] line-through' : 'text-[#140A29]'
                        }`}
                      >
                        {formatINR(property.monthlyRent)}
                      </span>
                      <span className="text-xs font-medium text-[#6B647D]">/month</span>
                    </div>
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      isRentedOut
                        ? 'bg-[#FEF2F2] text-[#DC2626]'
                        : 'bg-[#ECFDF5] text-[#15803D]'
                    }`}
                  >
                    {property.availabilityLabel}
                  </span>
                </div>

                <dl className="mt-4 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#58526A]">Security Deposit</dt>
                    <dd className="font-bold text-[#140A29] tabular-nums">
                      {formatDepositLabel(property.securityDeposit)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#140A29]/6 pt-3">
                    <dt className="text-[#58526A]">Brokerage</dt>
                    <dd className="font-bold text-[#140A29] tabular-nums">
                      {formatBrokerageLabel(property)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#140A29]/6 pt-3">
                    <dt className="text-[#58526A]">Maintenance</dt>
                    <dd className="text-right font-semibold text-[#140A29]">
                      {property.maintenanceCharges || 'Included / Ask on inquiry'}
                    </dd>
                  </div>
                </dl>

                {/* Primary & Secondary Action Stack */}
                <div className="mt-5 flex flex-col gap-2.5">
                  <a
                    href={whatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      trackInstagramWhatsAppClick(listingRefCode);
                      void trackAnalyticsEvent('whatsapp_click', {
                        propertyCode: listingRefCode,
                        locality: property.locality,
                        propertyType: property.propertyType,
                        channel: isRentedOut ? 'property_detail_similar' : 'property_whatsapp',
                      });
                      pushDataLayerEvent('property_whatsapp_click', {
                        property_code: listingRefCode,
                        locality: property.locality,
                        property_type: property.propertyType,
                        source: isRentedOut ? 'detail_similar' : 'detail',
                      });
                    }}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-12px_rgba(22,163,74,0.65)] transition-colors duration-150 hover:bg-[#15803D]"
                  >
                    <WhatsAppIcon className="h-4 w-4 text-white" />
                    <span>{isRentedOut ? 'Ask for Similar Flats' : 'Enquire on WhatsApp'}</span>
                  </a>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <a
                      href={whatsAppShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="whatsapp-share-property-btn"
                      onClick={() => {
                        void trackAnalyticsEvent('property_shared', {
                          propertyCode: listingRefCode,
                          locality: property.locality,
                          propertyType: property.propertyType,
                          channel: 'property_wa_share',
                        });
                        pushDataLayerEvent('property_share', {
                          property_code: listingRefCode,
                          locality: property.locality,
                          channel: 'wa_share',
                        });
                      }}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#140A29]/12 bg-[#FAF8FE] px-3 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4]/45 hover:bg-[#F4EEFE] hover:text-[#6B1CD4]"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>Share on WhatsApp</span>
                    </a>

                    {!isRentedOut && (
                      <button
                        type="button"
                        onClick={() => {
                          void trackAnalyticsEvent('property_shared', {
                            propertyCode: listingRefCode,
                            locality: property.locality,
                            propertyType: property.propertyType,
                            channel: 'property_detail_share',
                          });
                          pushDataLayerEvent('property_share', {
                            property_code: listingRefCode,
                            locality: property.locality,
                            channel: 'detail_share',
                          });
                          onShare(property);
                        }}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#140A29]/12 bg-white px-3 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4]/45 hover:bg-[#FAF7FF] hover:text-[#6B1CD4]"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy &amp; Share</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Left Detailed Content Column */}
            <div className="order-2 space-y-5 lg:order-1 lg:col-span-7">
              {/* Location & Overview Card */}
              <div className="rounded-2xl border border-[#140A29]/[0.08] bg-white p-5">
                <div className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F4EEFE] text-[#6B1CD4]">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-[#140A29]">{shortLocation}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#58526A]">
                      {cleanAreaNote}
                    </p>
                  </div>
                </div>

                <div className="mt-5 border-t border-[#140A29]/8 pt-5">
                  <h3 className="font-display text-base font-bold text-[#140A29]">
                    Property Overview
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4E4861]">
                    {cleanDescription}
                  </p>
                </div>
              </div>

              {/* Specifications Card */}
              <div className="rounded-2xl border border-[#140A29]/[0.08] bg-white p-5">
                <h3 className="font-display text-base font-bold text-[#140A29]">
                  Apartment Specifications
                </h3>
                <dl className="mt-3.5 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                  {specRows.map(({ icon: Icon, label, value }) => (
                    <div
                      key={label}
                      className="flex items-start gap-2.5 border-b border-[#140A29]/6 pb-2.5"
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="text-[11px] font-medium text-[#6B647D]">{label}</dt>
                        <dd className="text-sm font-semibold text-[#140A29]">{value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Facilities Card */}
              {property.facilities.length > 0 && (
                <div className="rounded-2xl border border-[#140A29]/[0.08] bg-white p-5">
                  <h3 className="font-display text-base font-bold text-[#140A29]">
                    Facilities &amp; Utilities
                  </h3>
                  <ul className="mt-3.5 grid grid-cols-1 gap-2.5 text-sm text-[#140A29] sm:grid-cols-2">
                    {property.facilities.map((facility) => (
                      <li key={facility} className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                        <span>{facility}</span>
                      </li>
                    ))}
                  </ul>
                  {cleanAdditionalNotes && (
                    <div className="mt-4 border-t border-[#140A29]/8 pt-4 text-xs leading-relaxed text-[#58526A]">
                      <span className="font-semibold text-[#140A29]">Additional Notes: </span>
                      {cleanAdditionalNotes}
                    </div>
                  )}
                </div>
              )}

              {/* Neighborhood Map Card */}
              <div className="rounded-2xl border border-[#140A29]/[0.08] bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-[#140A29]">
                    Location Pin ({shortLocation})
                  </h3>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${property.coordinates.lat},${property.coordinates.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B1CD4] hover:underline"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open in Google Maps</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                <PuneListingsMap
                  properties={[property]}
                  focusedProperty={property}
                  heightClass="h-[220px] sm:h-[250px]"
                />
              </div>
            </div>
          </div>

          {/* Similar Properties & Pune Locality Internal Links */}
          {(relatedProperties.length > 0 || matchedSeoArea) && (
            <div className="mt-6 rounded-2xl border border-[#140A29]/[0.08] bg-white p-5">
              {relatedProperties.length > 0 && (
                <div>
                  <h3 className="font-display text-sm font-bold text-[#140A29]">
                    Similar Rental Flats in Pune
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {relatedProperties.slice(0, 3).map((rel) => {
                      const relHref = `/property/${encodeURIComponent(rel.propertyCode || rel.id)}`;
                      return (
                        <a
                          key={rel.id}
                          href={relHref}
                          onClick={(e) => {
                            if (!onSelectProperty) return;
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            onSelectProperty(rel);
                          }}
                          className="flex flex-col rounded-xl border border-[#140A29]/10 bg-[#FAF8FE] p-3.5 text-left transition-colors hover:border-[#6B1CD4]/40 hover:bg-white"
                        >
                          <span className="text-xs font-bold text-[#6B1CD4] tabular-nums">
                            {formatINR(rel.monthlyRent)}/mo · {rel.propertyType}
                          </span>
                          <span className="mt-1 line-clamp-1 text-xs font-bold text-[#140A29]">
                            {formatCleanPropertyTitle(rel)}
                          </span>
                          <span className="mt-0.5 truncate text-[11px] text-[#58526A]">
                            {formatShortLocation(rel)}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedSeoArea && (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#140A29]/8 pt-4 text-xs text-[#58526A]">
                  <span className="font-semibold text-[#140A29]">Explore More:</span>
                  <a
                    href={`/flats-for-rent-in-${matchedSeoArea.slug}-pune`}
                    onClick={(e) =>
                      handleSeoLinkClick(e, `/flats-for-rent-in-${matchedSeoArea.slug}-pune`)
                    }
                    className="font-semibold text-[#6B1CD4] hover:underline"
                  >
                    Flats in {matchedSeoArea.name}
                  </a>
                  <a
                    href={`/roommates-in-${matchedSeoArea.slug}-pune`}
                    onClick={(e) =>
                      handleSeoLinkClick(e, `/roommates-in-${matchedSeoArea.slug}-pune`)
                    }
                    className="font-semibold text-[#6B1CD4] hover:underline"
                  >
                    Roommates in {matchedSeoArea.name}
                  </a>
                  {nearbySeoAreas.map((nearby) => (
                    <a
                      key={nearby.slug}
                      href={`/flats-for-rent-in-${nearby.slug}-pune`}
                      onClick={(e) =>
                        handleSeoLinkClick(e, `/flats-for-rent-in-${nearby.slug}-pune`)
                      }
                      className="text-[#58526A] hover:text-[#6B1CD4] hover:underline"
                    >
                      Flats in {nearby.name}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Mobile Bottom Action Bar (Always Keeps WhatsApp CTA Visible) */}
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[#140A29]/10 bg-white/96 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_-16px_rgba(20,10,41,0.22)] backdrop-blur-md lg:hidden">
          <div className="min-w-0">
            <span className="block text-[10px] font-medium text-[#6B647D]">Monthly Rent</span>
            <p className="font-display text-lg font-extrabold text-[#140A29] tabular-nums">
              {formatINR(property.monthlyRent)}
              <span className="text-xs font-medium text-[#6B647D]">/mo</span>
            </p>
          </div>

          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackInstagramWhatsAppClick(listingRefCode)}
            className="inline-flex min-h-[44px] flex-1 max-w-[230px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_18px_-10px_rgba(22,163,74,0.65)] transition-colors hover:bg-[#15803D]"
          >
            <WhatsAppIcon className="h-4 w-4 text-white" />
            <span>{isRentedOut ? 'Ask Similar Flats' : 'WhatsApp Now'}</span>
          </a>
        </div>
      </div>
    </div>
  );
};

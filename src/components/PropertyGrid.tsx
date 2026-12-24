import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  LayoutGrid,
  Map as MapIcon,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  FurnishingStatus,
  LocalityConfig,
  PropertyListing,
  PropertyType,
  SearchFiltersState,
  SortOrder,
  SubmitterRole,
} from '../types/property';
import { buildGeneralWhatsAppUrl, isPropertyRentedOut } from '../utils/propertyLogic';
import { PropertyCard } from './PropertyCard';
import { PuneListingsMap } from './PuneListingsMap';
import { WhatsAppIcon } from './WhatsAppButton';

interface PropertyGridProps {
  allProperties: PropertyListing[];
  properties: PropertyListing[];
  localities: LocalityConfig[];
  filters: SearchFiltersState;
  savedIds: string[];
  onToggleSave: (propertyId: string) => void;
  onFilterChange: (next: SearchFiltersState) => void;
  onResetFilters: () => void;
  onViewDetails: (property: PropertyListing) => void;
  onShare: (property: PropertyListing) => void;
}

const PROPERTY_TYPE_TABS: Array<{ value: 'all' | PropertyType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: '1RK', label: '1RK' },
  { value: '1BHK', label: '1BHK' },
  { value: '2BHK', label: '2BHK' },
  { value: '3BHK', label: '3BHK' },
];

const FURNISHING_OPTIONS: Array<{ value: 'all' | FurnishingStatus; label: string }> = [
  { value: 'all', label: 'Any Furnishing' },
  { value: 'Fully Furnished', label: 'Fully Furnished' },
  { value: 'Semi-Furnished', label: 'Semi-Furnished' },
  { value: 'Unfurnished', label: 'Unfurnished' },
];

const SORT_OPTIONS: Array<{ value: SortOrder; label: string }> = [
  { value: 'recent', label: 'Sort: Newest' },
  { value: 'rent-asc', label: 'Rent: Low to High' },
  { value: 'rent-desc', label: 'Rent: High to Low' },
];

const MIN_RENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Any Min Rent' },
  { value: '5000', label: 'Min ₹5,000' },
  { value: '10000', label: 'Min ₹10,000' },
  { value: '15000', label: 'Min ₹15,000' },
  { value: '20000', label: 'Min ₹20,000' },
  { value: '25000', label: 'Min ₹25,000' },
];

const MAX_RENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Any Max Rent' },
  { value: '10000', label: 'Max ₹10,000' },
  { value: '15000', label: 'Max ₹15,000' },
  { value: '22000', label: 'Max ₹22,000' },
  { value: '25000', label: 'Max ₹25,000' },
  { value: '35000', label: 'Max ₹35,000' },
];

const SOURCE_OPTIONS: Array<{ value: 'all' | SubmitterRole; label: string }> = [
  { value: 'all', label: 'Owner & Broker' },
  { value: 'Owner', label: 'Owner Only' },
  { value: 'Broker', label: 'Broker Only' },
];

export const PropertyGrid: React.FC<PropertyGridProps> = ({
  allProperties,
  properties,
  localities,
  filters,
  savedIds,
  onToggleSave,
  onFilterChange,
  onResetFilters,
  onViewDetails,
  onShare,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  const [showFilters, setShowFilters] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [mobileSheetOpen]);

  const furnishingValue = filters.furnishing ?? 'all';
  const submitterRoleValue = filters.submitterRole ?? 'all';
  const sortValue = filters.sortBy ?? 'recent';
  const onlySavedValue = Boolean(filters.onlySaved);
  const onlyAvailableValue = Boolean(filters.onlyAvailable);

  const extraFilterCount = [
    filters.minRent !== undefined && filters.minRent !== null,
    filters.maxRent !== null,
    furnishingValue !== 'all',
    submitterRoleValue !== 'all',
  ].filter(Boolean).length;

  const mobileActiveCount =
    extraFilterCount +
    (filters.location !== 'all' ? 1 : 0) +
    (onlyAvailableValue ? 1 : 0) +
    (onlySavedValue ? 1 : 0) +
    (sortValue !== 'recent' ? 1 : 0);

  const hasActiveFilter =
    filters.location !== 'all' ||
    filters.propertyType !== 'all' ||
    extraFilterCount > 0 ||
    onlyAvailableValue ||
    sortValue !== 'recent' ||
    onlySavedValue;

  const activeSavedCount = allProperties.filter(
    (p) => p.listingStatus === 'active' && savedIds.includes(p.id)
  ).length;

  const activeLocalityName =
    filters.location === 'all'
      ? null
      : localities.find((l) => l.slug === filters.location)?.name ?? filters.location;

  const availableCount = properties.filter((p) => !isPropertyRentedOut(p)).length;
  const rentedCount = properties.length - availableCount;

  return (
    <section id="flats" className="scroll-mt-20 bg-[#FAF9FC] pt-7 pb-8 sm:pt-8 sm:pb-10">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {/* Clean Single-Row Section Header matching approved reference */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#151126] sm:text-[28px]">
              Available Rental Flats
            </h2>
            {activeLocalityName && (
              <p className="mt-0.5 text-[12.5px] font-medium text-[#4B465A]">
                Showing {availableCount} available in{' '}
                <span className="font-semibold text-[#7024D8]">{activeLocalityName}</span>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="ml-2 font-semibold text-[#7024D8] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </p>
            )}
          </div>

          {/* Mobile Right Trigger: Compact Filters Button */}
          <div className="flex shrink-0 items-center gap-2 md:hidden">
            <button
              type="button"
              data-testid="mobile-filters-trigger"
              onClick={() => setMobileSheetOpen(true)}
              className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 text-[13px] font-semibold transition-colors ${
                mobileActiveCount > 0
                  ? 'border-[#7024D8] bg-[#F4EFFF] text-[#7024D8]'
                  : 'border-[#E8E5ED] bg-white text-[#151126]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filters</span>
              {mobileActiveCount > 0 ? (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#7024D8] px-1 text-[10px] font-bold text-white tabular-nums">
                  {mobileActiveCount}
                </span>
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[#787384]" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Desktop & Tablet Right Controls: Filters + Sort: Newest */}
          <div className="hidden shrink-0 items-center gap-2.5 md:flex">
            <button
              type="button"
              aria-expanded={showFilters}
              data-testid="desktop-filters-toggle"
              onClick={() => setShowFilters((prev) => !prev)}
              className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[10px] border px-3.5 text-[13.5px] font-semibold transition-colors ${
                showFilters || hasActiveFilter
                  ? 'border-[#7024D8] bg-[#F4EFFF] text-[#7024D8]'
                  : 'border-[#E8E5ED] bg-white text-[#151126] hover:border-[#7024D8]/50'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Filters</span>
              {extraFilterCount + (filters.propertyType !== 'all' ? 1 : 0) + (onlyAvailableValue ? 1 : 0) + (onlySavedValue ? 1 : 0) > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#7024D8] px-1.5 text-[11px] font-bold text-white tabular-nums">
                  {extraFilterCount +
                    (filters.propertyType !== 'all' ? 1 : 0) +
                    (onlyAvailableValue ? 1 : 0) +
                    (onlySavedValue ? 1 : 0)}
                </span>
              )}
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-150 ${
                  showFilters ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <div className="relative">
              <label htmlFor="toolbar-sort" className="sr-only">
                Sort Properties
              </label>
              <ArrowUpDown
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#787384]"
                aria-hidden="true"
              />
              <select
                id="toolbar-sort"
                value={sortValue}
                onChange={(e) =>
                  onFilterChange({
                    ...filters,
                    sortBy: e.target.value as SortOrder,
                  })
                }
                className="h-10 cursor-pointer appearance-none rounded-[10px] border border-[#E8E5ED] bg-white pr-8.5 pl-8.5 text-[13.5px] font-semibold text-[#151126] transition-colors hover:border-[#7024D8]/50 focus:border-[#7024D8] focus:outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#787384]"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Desktop & Tablet Collapsible Filter Drawer (Preserves BHK, Availability, Saved, Map, Rent, Furnishing, Source) */}
        {showFilters && (
          <div className="mt-4 hidden rounded-[14px] border border-[#E8E5ED] bg-white p-4 shadow-[0_2px_10px_-4px_rgba(21,17,38,0.05)] md:block">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E5ED] pb-3">
              {/* BHK Tabs */}
              <div
                role="group"
                aria-label="Filter by property type"
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#E8E5ED] bg-[#FAF9FC] p-1"
              >
                {PROPERTY_TYPE_TABS.map((tab) => {
                  const isActive = filters.propertyType === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() =>
                        onFilterChange({
                          ...filters,
                          propertyType: tab.value,
                        })
                      }
                      className={`inline-flex h-8 shrink-0 items-center justify-center rounded-[7px] px-3 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#7024D8] text-white'
                          : 'text-[#4B465A] hover:text-[#7024D8]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="listings-count"
                  className="mr-1 text-xs font-semibold text-[#181627] tabular-nums"
                >
                  {availableCount} available
                  {rentedCount > 0 ? (
                    <span className="font-medium text-[#B91C1C]"> · {rentedCount} rented</span>
                  ) : null}
                </span>

                <button
                  type="button"
                  aria-pressed={onlyAvailableValue}
                  onClick={() =>
                    onFilterChange({
                      ...filters,
                      onlyAvailable: !onlyAvailableValue,
                    })
                  }
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors ${
                    onlyAvailableValue
                      ? 'border-[#16A34A] bg-[#16A34A] text-white'
                      : 'border-[#E5E2E9] bg-white text-[#181627] hover:border-[#6D28D9]/40'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Available Only</span>
                </button>

                <button
                  type="button"
                  aria-pressed={onlySavedValue}
                  onClick={() =>
                    onFilterChange({
                      ...filters,
                      onlySaved: !onlySavedValue,
                    })
                  }
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors ${
                    onlySavedValue
                      ? 'border-[#7024D8] bg-[#7024D8] text-white'
                      : 'border-[#E8E5ED] bg-white text-[#151126] hover:border-[#7024D8]/40'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${onlySavedValue ? 'fill-current' : 'text-[#7024D8]'}`}
                    aria-hidden="true"
                  />
                  <span>Saved ({activeSavedCount})</span>
                </button>

                <div
                  role="group"
                  aria-label="Listings view mode"
                  className="inline-flex items-center rounded-[8px] border border-[#E8E5ED] bg-white p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors ${
                      viewMode === 'grid'
                        ? 'bg-[#F4EFFF] text-[#7024D8]'
                        : 'text-[#4B465A] hover:text-[#151126]'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('map')}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors ${
                      viewMode === 'map'
                        ? 'bg-[#F4EFFF] text-[#7024D8]'
                        : 'text-[#4B465A] hover:text-[#151126]'
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Map</span>
                  </button>
                </div>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="inline-flex h-8 items-center gap-1 px-2 text-xs font-semibold text-[#7024D8] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="toolbar-min-rent"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Minimum Rent
                </label>
                <select
                  id="toolbar-min-rent"
                  value={filters.minRent ? String(filters.minRent) : ''}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      minRent: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  {MIN_RENT_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="toolbar-max-rent"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Maximum Rent
                </label>
                <select
                  id="toolbar-max-rent"
                  value={filters.maxRent ? String(filters.maxRent) : ''}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      maxRent: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  {MAX_RENT_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="toolbar-furnishing"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Furnishing
                </label>
                <select
                  id="toolbar-furnishing"
                  value={furnishingValue}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      furnishing: e.target.value as 'all' | FurnishingStatus,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  {FURNISHING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="toolbar-source"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Posted By
                </label>
                <select
                  id="toolbar-source"
                  value={submitterRoleValue}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      submitterRole: e.target.value as 'all' | SubmitterRole,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  {SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Listings Content: Empty / Map / Equal-Height 3-Col Grid */}
        <MotionConfig reducedMotion="user">
          {properties.length === 0 ? (
            <motion.div
              key="empty-listings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              data-testid="empty-listings-state"
              className="mt-5 rounded-[14px] border border-[#E5E2E9] bg-white px-6 py-14 text-center"
            >
              <h3 className="text-lg font-bold text-[#181627]">
                {onlySavedValue ? 'No saved flats yet' : 'No matching flats found'}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[#575466]">
                {onlySavedValue
                  ? 'Tap the heart icon on any flat card to shortlist apartments for quick comparison.'
                  : 'Try selecting another Pune locality, relaxing furnishing filters, or adjusting your monthly budget.'}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#6D28D9] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5B21B6]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Show All Flats</span>
                </button>
                <a
                  href={buildGeneralWhatsAppUrl(
                    'Hello WithBroker, I did not find an exact match on the website. Can you share available flats in Pune?'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[#E5E2E9] bg-white px-5 py-2.5 text-sm font-semibold text-[#181627] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
                >
                  <WhatsAppIcon className="h-4 w-4 text-[#16A34A]" />
                  <span>Ask on WhatsApp</span>
                </a>
              </div>
            </motion.div>
          ) : viewMode === 'map' ? (
            <motion.div
              key="map-listings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="mt-5"
            >
              <PuneListingsMap
                properties={properties}
                activeAreaName={activeLocalityName}
                onSelectProperty={onViewDetails}
                heightClass="h-[480px] sm:h-[520px]"
              />
            </motion.div>
          ) : (
            <div className="mt-4 grid grid-cols-1 items-stretch gap-5 sm:mt-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              <AnimatePresence mode="popLayout" initial={false}>
                {properties.map((property) => (
                  <motion.div
                    key={property.id}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      transition: { duration: 0.14, ease: 'easeOut' },
                    }}
                    transition={{
                      layout: { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 },
                      opacity: { duration: 0.16, ease: 'easeOut' },
                      y: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
                    }}
                    className="flex h-full w-full"
                  >
                    <PropertyCard
                      property={property}
                      isSaved={savedIds.includes(property.id)}
                      onToggleSave={onToggleSave}
                      onViewDetails={onViewDetails}
                      onShare={onShare}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </MotionConfig>
      </div>

      {/* Mobile Bottom Sheet Filter Modal */}
      {mobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-filter-sheet-title"
          data-testid="mobile-filter-sheet"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#140A29]/55 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Grab Handle + Header */}
            <div className="flex flex-col border-b border-[#140A29]/8 px-5 pt-2.5 pb-3.5">
              <span
                aria-hidden="true"
                className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#140A29]/15"
              />
              <div className="flex items-center justify-between gap-3">
                <h3
                  id="mobile-filter-sheet-title"
                  className="font-display text-base font-bold text-[#140A29]"
                >
                  Filters &amp; Sort
                </h3>
                <div className="flex items-center gap-2">
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={onResetFilters}
                      className="text-xs font-semibold text-[#6B1CD4]"
                    >
                      Reset All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label="Close filters"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#140A29]/10 text-[#140A29]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable Filter Controls */}
            <div className="space-y-4 overflow-y-auto px-5 py-4">
              {/* BHK Tabs */}
              <div>
                <span className="block text-xs font-semibold text-[#575466]">Property Type</span>
                <div className="mt-1.5 grid grid-cols-5 gap-1 rounded-[10px] border border-[#E5E2E9] bg-[#F8F7FA] p-1">
                  {PROPERTY_TYPE_TABS.map((tab) => {
                    const isActive = filters.propertyType === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        onClick={() => onFilterChange({ ...filters, propertyType: tab.value })}
                        className={`h-9 rounded-[7px] text-xs font-semibold transition-colors ${
                          isActive ? 'bg-[#6D28D9] text-white' : 'text-[#575466]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cards / Map View Mode */}
              <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#E5E2E9] bg-[#F8F7FA] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-xs font-semibold transition-colors ${
                    viewMode === 'grid' ? 'bg-white text-[#6D28D9] shadow-2xs' : 'text-[#575466]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Card View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-xs font-semibold transition-colors ${
                    viewMode === 'map' ? 'bg-white text-[#6D28D9] shadow-2xs' : 'text-[#575466]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Map View</span>
                </button>
              </div>

              {/* Quick Toggles */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={onlyAvailableValue}
                  onClick={() =>
                    onFilterChange({
                      ...filters,
                      onlyAvailable: !onlyAvailableValue,
                    })
                  }
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
                    onlyAvailableValue
                      ? 'border-[#16A34A] bg-[#16A34A] text-white'
                      : 'border-[#E5E2E9] bg-[#F8F7FA] text-[#181627]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Available Only</span>
                </button>

                <button
                  type="button"
                  aria-pressed={onlySavedValue}
                  onClick={() =>
                    onFilterChange({
                      ...filters,
                      onlySaved: !onlySavedValue,
                    })
                  }
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
                    onlySavedValue
                      ? 'border-[#6D28D9] bg-[#6D28D9] text-white'
                      : 'border-[#E5E2E9] bg-[#F8F7FA] text-[#181627]'
                  }`}
                >
                  <Bookmark
                    className={`h-4 w-4 ${onlySavedValue ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Saved ({activeSavedCount})</span>
                </button>
              </div>

              {/* Sort */}
              <div>
                <label
                  htmlFor="mobile-sheet-sort"
                  className="block text-xs font-semibold text-[#575466]"
                >
                  Sort By
                </label>
                <select
                  id="mobile-sheet-sort"
                  value={sortValue}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      sortBy: e.target.value as SortOrder,
                    })
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3.5 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Area */}
              <div>
                <label
                  htmlFor="mobile-sheet-location"
                  className="block text-xs font-semibold text-[#58526A]"
                >
                  Pune Area
                </label>
                <select
                  id="mobile-sheet-location"
                  value={filters.location}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      location: e.target.value,
                    })
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3.5 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                >
                  <option value="all">All Pune Areas</option>
                  {localities.map((loc) => (
                    <option key={loc.slug} value={loc.slug}>
                      {loc.slug === 'other' ? 'Nearby Pune Areas' : loc.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Rent Range */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="mobile-sheet-min-rent"
                    className="block text-xs font-semibold text-[#58526A]"
                  >
                    Min Rent
                  </label>
                  <select
                    id="mobile-sheet-min-rent"
                    value={filters.minRent ? String(filters.minRent) : ''}
                    onChange={(e) =>
                      onFilterChange({
                        ...filters,
                        minRent: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                  >
                    {MIN_RENT_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mobile-sheet-max-rent"
                    className="block text-xs font-semibold text-[#58526A]"
                  >
                    Max Rent
                  </label>
                  <select
                    id="mobile-sheet-max-rent"
                    value={filters.maxRent ? String(filters.maxRent) : ''}
                    onChange={(e) =>
                      onFilterChange({
                        ...filters,
                        maxRent: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                  >
                    {MAX_RENT_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Furnishing & Posted By */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="mobile-sheet-furnishing"
                    className="block text-xs font-semibold text-[#58526A]"
                  >
                    Furnishing
                  </label>
                  <select
                    id="mobile-sheet-furnishing"
                    value={furnishingValue}
                    onChange={(e) =>
                      onFilterChange({
                        ...filters,
                        furnishing: e.target.value as 'all' | FurnishingStatus,
                      })
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                  >
                    {FURNISHING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mobile-sheet-source"
                    className="block text-xs font-semibold text-[#58526A]"
                  >
                    Posted By
                  </label>
                  <select
                    id="mobile-sheet-source"
                    value={submitterRoleValue}
                    onChange={(e) =>
                      onFilterChange({
                        ...filters,
                        submitterRole: e.target.value as 'all' | SubmitterRole,
                      })
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#140A29]/12 bg-[#F8F6FC] px-3 text-sm font-medium text-[#140A29] focus:border-[#6B1CD4] focus:bg-white focus:outline-none"
                  >
                    {SOURCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Sticky Bottom Apply CTA */}
            <div className="border-t border-[#140A29]/8 bg-white px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[10px] bg-[#7024D8] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#5B16B8]"
              >
                Show {properties.length} {properties.length === 1 ? 'Flat' : 'Flats'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

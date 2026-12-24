import React, { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  Calendar,
  ChevronDown,
  Flame,
  IndianRupee,
  LayoutDashboard,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  PreferredGender,
  PublicRoommateListing,
  ROOMMATE_ROOM_TYPES,
  RoommateFiltersState,
  RoommateFlatOccupancy,
  RoommateFurnishing,
  RoommateRoomType,
  RoommateSortOrder,
} from '../types/roommate';
import { formatINR } from '../utils/propertyLogic';
import {
  INITIAL_ROOMMATE_FILTERS,
  filterAndSortRoommates,
  formatRoommateDate,
  getRoommateDirectPhone,
  getRoommatePrimaryContactUrl,
} from '../utils/roommateLogic';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppButton';

interface RoommateSectionProps {
  allRoommates: PublicRoommateListing[];
  loading: boolean;
  externalFilterPreset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
    ts: number;
  } | null;
  onViewDetails: (listing: PublicRoommateListing) => void;
  onShareListing: (listing: PublicRoommateListing) => void;
  onOpenPostRoommate: (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => void;
  onOpenMyRoommates: () => void;
}

const ROOMMATE_BUDGET_OPTIONS = [
  { value: '', label: 'Any budget' },
  { value: '5000', label: 'Up to ₹5,000' },
  { value: '8000', label: 'Up to ₹8,000' },
  { value: '10000', label: 'Up to ₹10,000' },
  { value: '15000', label: 'Up to ₹15,000' },
  { value: '20000', label: 'Up to ₹20,000' },
];

export const RoommateSection: React.FC<RoommateSectionProps> = ({
  allRoommates,
  loading,
  externalFilterPreset,
  onViewDetails,
  onShareListing,
  onOpenPostRoommate,
  onOpenMyRoommates,
}) => {
  const [filters, setFilters] = useState<RoommateFiltersState>(INITIAL_ROOMMATE_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [roommateMode, setRoommateMode] = useState<'need_room' | 'have_room'>('need_room');

  useEffect(() => {
    if (!externalFilterPreset) return;
    setRoommateMode('need_room');
    setFilters((prev) => ({
      ...prev,
      flatOccupancy: externalFilterPreset.flatOccupancy ?? prev.flatOccupancy ?? 'all',
      preferredGender: externalFilterPreset.preferredGender ?? prev.preferredGender,
    }));
  }, [externalFilterPreset]);

  const locationOptions = useMemo(() => {
    const counts = new Map<string, number>();
    allRoommates.forEach((item) => {
      const loc = item.location.trim();
      if (!loc) return;
      counts.set(loc, (counts.get(loc) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([loc]) => loc);
  }, [allRoommates]);

  const filteredListings = useMemo(
    () => filterAndSortRoommates(allRoommates, filters),
    [allRoommates, filters]
  );

  const extraFilterCount = [
    filters.roomType !== 'all',
    filters.minBudget !== null,
    filters.furnishing !== 'all',
    Boolean(filters.availableFrom),
  ].filter(Boolean).length;

  const hasActiveFilters =
    (filters.flatOccupancy && filters.flatOccupancy !== 'all') ||
    filters.location !== 'all' ||
    filters.preferredGender !== 'all' ||
    filters.maxBudget !== null ||
    extraFilterCount > 0;

  const resetFilters = () => setFilters(INITIAL_ROOMMATE_FILTERS);

  return (
    <section
      id="roommates"
      aria-labelledby="roommates-section-heading"
      className="scroll-mt-16 border-t border-[#E5E2E9]/70 bg-white pt-5 pb-10 md:scroll-mt-20 md:py-12"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {/* ==================== MOBILE HEADER (Matches approved Screen 3) ==================== */}
        <div className="md:hidden">
          <h2 className="text-[30px] leading-[1.13] font-extrabold tracking-[-0.8px] text-[#181627]">
            Find a room or
            <br />
            <span className="relative inline-block">
              flatmate
              <svg
                aria-hidden="true"
                viewBox="0 0 150 10"
                fill="none"
                preserveAspectRatio="none"
                className="pointer-events-none absolute -bottom-0.5 left-0 h-2 w-full"
              >
                <path
                  d="M2 6.5C40 2.5 104 2.5 148 6.5"
                  stroke="#F4B52B"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h2>

          {/* Two Equal-Width Side-by-Side Action Cards */}
          <div
            role="tablist"
            aria-label="Choose your roommate option"
            className="mt-5 grid grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roommateMode === 'need_room'}
              data-testid="roommate-mobile-need-room"
              onClick={() => setRoommateMode('need_room')}
              className={`flex flex-col items-center justify-center rounded-[14px] border px-3 py-4 text-center transition-colors ${
                roommateMode === 'need_room'
                  ? 'border-[#6D28D9] bg-[#F3EDFF]'
                  : 'border-[#E5E2E9] bg-[#F8F7FA]'
              }`}
            >
              <BedDouble
                className={`h-6 w-6 ${
                  roommateMode === 'need_room' ? 'text-[#6D28D9]' : 'text-[#575466]'
                }`}
                aria-hidden="true"
              />
              <span className="mt-2 text-[14.5px] font-bold text-[#181627]">I need a room</span>
              <span className="mt-0.5 text-[11.5px] text-[#575466]">Find a room to stay</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roommateMode === 'have_room'}
              data-testid="roommate-mobile-have-room"
              onClick={() => setRoommateMode('have_room')}
              className={`flex flex-col items-center justify-center rounded-[14px] border px-3 py-4 text-center transition-colors ${
                roommateMode === 'have_room'
                  ? 'border-[#6D28D9] bg-[#F3EDFF]'
                  : 'border-[#E5E2E9] bg-[#F8F7FA]'
              }`}
            >
              <Users
                className={`h-6 w-6 ${
                  roommateMode === 'have_room' ? 'text-[#6D28D9]' : 'text-[#575466]'
                }`}
                aria-hidden="true"
              />
              <span className="mt-2 text-[14.5px] font-bold text-[#181627]">I have a room</span>
              <span className="mt-0.5 text-[11.5px] text-[#575466]">Find a flatmate</span>
            </button>
          </div>

          {/* Side-by-Side Area & Budget Dropdowns */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="flex h-[50px] items-center gap-2 rounded-[10px] border border-[#E5E2E9] bg-white px-3 focus-within:border-[#6D28D9]">
              <MapPin className="h-4 w-4 shrink-0 text-[#575466]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="rm-mobile-area"
                  className="block text-[10.5px] leading-tight font-medium text-[#575466]"
                >
                  Area
                </label>
                <select
                  id="rm-mobile-area"
                  value={filters.location}
                  onChange={(e) => setFilters((prev) => ({ ...prev, location: e.target.value }))}
                  className="w-full truncate bg-transparent text-[13px] font-semibold text-[#181627] focus:outline-none"
                >
                  <option value="all">Select area</option>
                  {locationOptions.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex h-[50px] items-center gap-2 rounded-[10px] border border-[#E5E2E9] bg-white px-3 focus-within:border-[#6D28D9]">
              <IndianRupee className="h-4 w-4 shrink-0 text-[#575466]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="rm-mobile-budget"
                  className="block text-[10.5px] leading-tight font-medium text-[#575466]"
                >
                  Budget
                </label>
                <select
                  id="rm-mobile-budget"
                  value={filters.maxBudget ? String(filters.maxBudget) : ''}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      maxBudget: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full truncate bg-transparent text-[13px] font-semibold text-[#181627] focus:outline-none"
                >
                  {ROOMMATE_BUDGET_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Compact Utility Strip: More Filters + My Listings + Post */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={showMoreFilters}
              onClick={() => setShowMoreFilters((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors ${
                showMoreFilters ||
                extraFilterCount > 0 ||
                filters.preferredGender !== 'all' ||
                (filters.flatOccupancy && filters.flatOccupancy !== 'all')
                  ? 'border-[#6D28D9] bg-[#F3EDFF] text-[#6D28D9]'
                  : 'border-[#E5E2E9] bg-white text-[#181627]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>More filters</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showMoreFilters ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenMyRoommates}
                className="text-[12px] font-semibold text-[#575466] hover:text-[#6D28D9]"
              >
                My posts
              </button>
              <button
                type="button"
                onClick={() => onOpenPostRoommate()}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-[#6D28D9] px-2.5 text-[12px] font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Post free</span>
              </button>
            </div>
          </div>
        </div>

        {/* ==================== DESKTOP HEADER ==================== */}
        <div className="hidden md:block">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2
                id="roommates-section-heading"
                className="text-[26px] font-bold tracking-[-0.02em] text-[#181627]"
              >
                Roommate vacancies in Pune
              </h2>
              <p className="mt-1 max-w-2xl text-[14px] text-[#575466]">
                Free roommate listings across Pune — connect directly with the person who posted a
                pre-occupied flat, with clear per-person rent and joining dates.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenMyRoommates}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#E5E2E9] bg-white px-4 text-[13.5px] font-semibold text-[#181627] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
              >
                <LayoutDashboard className="h-4 w-4 text-[#6D28D9]" aria-hidden="true" />
                <span>My Listings</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPostRoommate()}
                className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#6D28D9] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#5B21B6]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Post Roommate Vacancy</span>
              </button>
            </div>
          </div>

          {/* Two Desktop Action Cards */}
          <div
            role="tablist"
            aria-label="Choose your roommate option desktop"
            className="mt-5 grid grid-cols-2 gap-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roommateMode === 'need_room'}
              data-testid="roommate-mode-need-room"
              onClick={() => setRoommateMode('need_room')}
              className={`flex items-center justify-between gap-3 rounded-[14px] border p-4 text-left transition-colors ${
                roommateMode === 'need_room'
                  ? 'border-[#6D28D9] bg-[#F3EDFF]'
                  : 'border-[#E5E2E9] bg-[#F8F7FA] hover:border-[#6D28D9]/40'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#6D28D9]">
                  <BedDouble className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[15px] font-bold text-[#181627]">I need a room</p>
                  <p className="text-[12.5px] text-[#575466]">
                    Browse pre-occupied &amp; new flat vacancies across Pune
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-[8px] px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  roommateMode === 'need_room'
                    ? 'bg-[#6D28D9] text-white'
                    : 'bg-white text-[#6D28D9]'
                }`}
              >
                {allRoommates.length} Open
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roommateMode === 'have_room'}
              data-testid="roommate-mode-have-room"
              onClick={() => setRoommateMode('have_room')}
              className={`flex items-center justify-between gap-3 rounded-[14px] border p-4 text-left transition-colors ${
                roommateMode === 'have_room'
                  ? 'border-[#6D28D9] bg-[#FFF7E5]'
                  : 'border-[#E5E2E9] bg-[#F8F7FA] hover:border-[#6D28D9]/40'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#6D28D9]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[15px] font-bold text-[#181627]">
                    I have a room / need a flatmate
                  </p>
                  <p className="text-[12.5px] text-[#575466]">
                    Post free — pre-occupied enquiries go directly to your WhatsApp
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-[6px] bg-[#F4B52B] px-2 py-1 text-[10.5px] font-bold tracking-wide text-[#181627] uppercase">
                Free
              </span>
            </button>
          </div>
        </div>

        {/* Dedicated Quick-Post Panel when 'I Have a Room' is active (Mobile & Desktop) */}
        {roommateMode === 'have_room' && (
          <div className="mt-4 rounded-[14px] border border-[#F4B52B]/40 bg-[#FFF7E5] p-4 sm:p-5">
            <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h3 className="text-[15.5px] font-bold text-[#181627]">
                  Post your flatmate requirement in 30 seconds
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[#575466]">
                  For <strong>Pre-Occupied Flats</strong>, interested flatmates message or call you
                  directly on your posted number — zero middleman.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenPostRoommate({ flatOccupancy: 'Pre-Occupied Flat' })}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#6D28D9] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#5B21B6] sm:flex-none"
                >
                  <BedDouble className="h-4 w-4" aria-hidden="true" />
                  <span>Post Pre-Occupied Flat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPostRoommate({ flatOccupancy: 'New Flat' })}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#6D28D9] bg-white px-4 text-[13px] font-semibold text-[#6D28D9] transition-colors hover:bg-[#F3EDFF] sm:flex-none"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Post New Flat</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Desktop Filter Bar */}
        <div className="mt-5 hidden rounded-[12px] border border-[#E5E2E9] bg-[#F8F7FA] p-3 md:block">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter by flat occupancy"
                className="inline-flex rounded-[10px] border border-[#E5E2E9] bg-white p-0.5"
              >
                {(
                  [
                    { key: 'all', label: `All (${allRoommates.length})` },
                    { key: 'Pre-Occupied Flat', label: 'Pre-Occupied' },
                    { key: 'New Flat', label: 'New Flat' },
                  ] as const
                ).map((tab) => {
                  const active = (filters.flatOccupancy || 'all') === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, flatOccupancy: tab.key }))
                      }
                      className={`rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#F3EDFF] text-[#6D28D9]'
                          : 'text-[#575466] hover:text-[#181627]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Filter by Male or Female roommate"
                className="inline-flex rounded-[10px] border border-[#E5E2E9] bg-white p-0.5"
              >
                {(['all', 'Male', 'Female'] as const).map((g) => {
                  const active = filters.preferredGender === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({
                          ...prev,
                          preferredGender: g as 'all' | PreferredGender,
                        }))
                      }
                      className={`rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#F3EDFF] text-[#6D28D9]'
                          : 'text-[#575466] hover:text-[#181627]'
                      }`}
                    >
                      {g === 'all' ? 'All Gender' : g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="rm-filter-loc" className="sr-only">
                Pune Area / Location
              </label>
              <select
                id="rm-filter-loc"
                value={filters.location}
                onChange={(e) => setFilters((prev) => ({ ...prev, location: e.target.value }))}
                className="h-9 rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="all">All Pune Areas</option>
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <label htmlFor="rm-sort" className="sr-only">
                Sort roommate vacancies
              </label>
              <select
                id="rm-sort"
                value={filters.sortBy}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    sortBy: e.target.value as RoommateSortOrder,
                  }))
                }
                className="h-9 rounded-[8px] border border-[#E5E2E9] bg-white px-3 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="recent">Sort: Newest</option>
                <option value="rent-asc">Lowest Rent</option>
                <option value="rent-desc">Highest Rent</option>
              </select>

              <button
                type="button"
                aria-expanded={showMoreFilters}
                onClick={() => setShowMoreFilters((prev) => !prev)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors ${
                  showMoreFilters || extraFilterCount > 0 || filters.maxBudget !== null
                    ? 'border-[#6D28D9] bg-[#F3EDFF] text-[#6D28D9]'
                    : 'border-[#E5E2E9] bg-white text-[#181627] hover:border-[#6D28D9]/40'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Filters</span>
                {extraFilterCount + (filters.maxBudget !== null ? 1 : 0) > 0 && (
                  <span className="tabular-nums">
                    ({extraFilterCount + (filters.maxBudget !== null ? 1 : 0)})
                  </span>
                )}
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-9 items-center gap-1 px-2 text-xs font-semibold text-[#6D28D9] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Shared Expandable Extra Filters Panel (Mobile + Desktop) */}
        {showMoreFilters && (
          <div className="mt-3 rounded-[12px] border border-[#E5E2E9] bg-[#F8F7FA] p-3.5">
            {/* Mobile-only Occupancy & Gender quick selectors inside expandable panel */}
            <div className="mb-3 grid grid-cols-2 gap-2.5 md:hidden">
              <div>
                <label
                  htmlFor="rm-mobile-occupancy"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Occupancy
                </label>
                <select
                  id="rm-mobile-occupancy"
                  value={filters.flatOccupancy || 'all'}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      flatOccupancy: e.target.value as 'all' | RoommateFlatOccupancy,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  <option value="all">All Occupancy</option>
                  <option value="Pre-Occupied Flat">Pre-Occupied Flat</option>
                  <option value="New Flat">New Flat</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="rm-mobile-gender"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Gender
                </label>
                <select
                  id="rm-mobile-gender"
                  value={filters.preferredGender}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      preferredGender: e.target.value as 'all' | PreferredGender,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  <option value="all">Any Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <div>
                <label
                  htmlFor="rm-filter-room"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Room Type
                </label>
                <select
                  id="rm-filter-room"
                  value={filters.roomType}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      roomType: e.target.value as 'all' | RoommateRoomType,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  <option value="all">All Types</option>
                  {ROOMMATE_ROOM_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rm-filter-furnishing"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Furnishing
                </label>
                <select
                  id="rm-filter-furnishing"
                  value={filters.furnishing}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      furnishing: e.target.value as 'all' | RoommateFurnishing,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-semibold text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                >
                  <option value="all">Any Furnishing</option>
                  <option value="Furnished">Furnished</option>
                  <option value="Semi-Furnished">Semi-Furnished</option>
                  <option value="Unfurnished">Unfurnished</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="rm-filter-min"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Min Rent (₹)
                </label>
                <input
                  id="rm-filter-min"
                  type="number"
                  min={0}
                  step={500}
                  placeholder="e.g. 3000"
                  value={filters.minBudget ?? ''}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      minBudget: e.target.value.trim() ? Number(e.target.value) : null,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-medium text-[#181627] tabular-nums focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="rm-filter-max"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Max Rent (₹)
                </label>
                <input
                  id="rm-filter-max"
                  type="number"
                  min={0}
                  step={500}
                  placeholder="e.g. 12000"
                  value={filters.maxBudget ?? ''}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      maxBudget: e.target.value.trim() ? Number(e.target.value) : null,
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-medium text-[#181627] tabular-nums focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label
                  htmlFor="rm-filter-date"
                  className="block text-[11px] font-medium text-[#575466]"
                >
                  Joining On / Before
                </label>
                <input
                  id="rm-filter-date"
                  type="date"
                  value={filters.availableFrom}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, availableFrom: e.target.value }))
                  }
                  className="mt-1 h-9 w-full rounded-[8px] border border-[#E5E2E9] bg-white px-2.5 text-xs font-medium text-[#181627] focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
            </div>

            {hasActiveFilters && (
              <div className="mt-2.5 flex justify-end md:hidden">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Results Count */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#575466]">
          <p>
            Showing{' '}
            <strong className="font-semibold text-[#181627] tabular-nums">
              {filteredListings.length}
            </strong>{' '}
            active {filteredListings.length === 1 ? 'vacancy' : 'vacancies'}
          </p>
          <p className="hidden text-[11.5px] font-medium text-[#16A34A] sm:block">
            Free · Direct connect with pre-occupied flat poster
          </p>
        </div>

        {/* Results Grid / Empty State */}
        {loading && allRoommates.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#6D28D9]" />
            <p className="text-sm font-medium text-[#575466]">
              Loading roommate vacancies...
            </p>
          </div>
        ) : filteredListings.length === 0 ? (
          <div
            data-testid="roommates-empty-state"
            className="mt-4 rounded-[14px] border border-[#E5E2E9] bg-[#F8F7FA] px-6 py-10 text-center"
          >
            <h3 className="text-[17px] font-bold text-[#181627]">
              {hasActiveFilters
                ? 'No roommate vacancies match these filters'
                : 'Have a flat or room? Post your roommate vacancy'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-[#575466]">
              {hasActiveFilters
                ? 'Try clearing filters or selecting another Pune locality to view active openings.'
                : 'Looking for a Male or Female flatmate for a pre-occupied or new flat in Pune? Post free in 30 seconds.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[#E5E2E9] bg-white px-4 text-xs font-semibold text-[#181627] hover:border-[#6D28D9] hover:text-[#6D28D9]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenPostRoommate({ flatOccupancy: 'Pre-Occupied Flat' })}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#6D28D9] px-4 text-xs font-semibold text-white hover:bg-[#5B21B6]"
              >
                <BedDouble className="h-4 w-4" aria-hidden="true" />
                <span>Post Pre-Occupied Flat</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPostRoommate({ flatOccupancy: 'New Flat' })}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[#E5E2E9] bg-white px-4 text-xs font-semibold text-[#181627] hover:border-[#6D28D9] hover:text-[#6D28D9]"
              >
                <Plus className="h-4 w-4 text-[#6D28D9]" aria-hidden="true" />
                <span>Post New Flat</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            data-testid="roommates-grid"
            className="mt-3.5 grid grid-cols-1 gap-3 md:mt-5 md:grid-cols-2 md:gap-5 lg:grid-cols-3"
          >
            {filteredListings.map((item) => {
              const occupancy = item.flatOccupancy || 'Pre-Occupied Flat';
              const hasPhoto = item.images.length > 0;
              const fullLoc = [item.publicBuildingName, item.location]
                .filter(Boolean)
                .join(', ');
              const genderHeadline =
                item.preferredGender === 'Any'
                  ? 'Roommate'
                  : `${item.preferredGender} Roommate`;
              const headline = `${item.peopleRequired} ${genderHeadline}${item.peopleRequired > 1 ? 's' : ''} Required · ${item.roomType}`;
              const mobileTitle = `Room in ${item.roomType}`;
              const vacancyText = `${item.peopleRequired} ${
                item.peopleRequired === 1 ? 'vacancy' : 'vacancies'
              }`;
              const primaryContact = getRoommatePrimaryContactUrl(item);
              const directPhone = getRoommateDirectPhone(item);
              const visibleFacilities = (item.facilities || []).slice(0, 3);
              const extraFacCount = Math.max(0, (item.facilities || []).length - 3);

              return (
                <article
                  key={item.listingCode}
                  data-testid={`roommate-card-${item.listingCode}`}
                  className="group overflow-hidden rounded-[12px] border border-[#E5E2E9] bg-white transition-colors hover:border-[#6D28D9]/45 md:flex md:flex-col md:rounded-[14px]"
                >
                  {/* ==================== MOBILE COMPACT HORIZONTAL CARD (Screen 3) ==================== */}
                  <div className="flex items-stretch md:hidden">
                    <a
                      href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        onViewDetails(item);
                      }}
                      aria-label={`View details for ${headline}`}
                      className="relative w-[118px] shrink-0 overflow-hidden bg-[#F3EDFF]"
                    >
                      {hasPhoto ? (
                        <SafeImage
                          src={item.images[0]}
                          alt={`${mobileTitle} in ${item.location}, Pune`}
                          width={240}
                          height={280}
                          className="h-full min-h-[136px] w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full min-h-[136px] w-full flex-col items-center justify-center bg-[#F3EDFF] px-2 text-center">
                          <BedDouble className="h-6 w-6 text-[#6D28D9]" aria-hidden="true" />
                          <span className="mt-1 text-[10.5px] font-semibold text-[#6D28D9]">
                            {item.roomType}
                          </span>
                        </div>
                      )}
                      {item.urgent && (
                        <span className="absolute top-1.5 left-1.5 rounded bg-[#DC2626] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                          Urgent
                        </span>
                      )}
                    </a>

                    <div className="flex min-w-0 flex-1 flex-col justify-between p-3">
                      <div className="min-w-0">
                        <a
                          href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            onViewDetails(item);
                          }}
                          className="block truncate text-[14.5px] font-bold leading-tight text-[#181627]"
                        >
                          {mobileTitle}
                        </a>

                        <p className="mt-1 flex items-baseline gap-1">
                          <span className="text-[16.5px] font-bold tracking-[-0.015em] text-[#6D28D9] tabular-nums">
                            {formatINR(item.rent)}
                          </span>
                          <span className="text-[11.5px] font-medium text-[#575466]">
                            / person
                          </span>
                        </p>

                        <p className="mt-1 flex items-center gap-1 truncate text-[12px] text-[#575466]">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-[#575466]"
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.location}, Pune</span>
                        </p>

                        <p className="mt-1 truncate text-[11.5px] text-[#575466]">
                          {item.furnishing}
                          <span className="mx-1.5 text-[#D2CDD9]">|</span>
                          {vacancyText}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center gap-1.5">
                        <a
                          href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            onViewDetails(item);
                          }}
                          className="inline-flex h-[34px] flex-1 items-center justify-center rounded-[8px] border border-[#DDD0F7] bg-[#F3EDFF] px-2.5 text-[12px] font-semibold text-[#6D28D9] transition-colors active:bg-[#EDE5FA]"
                        >
                          View details
                        </a>

                        {primaryContact.url ? (
                          <a
                            href={primaryContact.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={
                              primaryContact.isDirect
                                ? `roommate-mobile-direct-wa-${item.listingCode}`
                                : `roommate-mobile-wa-${item.listingCode}`
                            }
                            aria-label={
                              primaryContact.isDirect
                                ? `WhatsApp ${item.posterFirstName} directly`
                                : `Message WithBroker on WhatsApp about ${item.listingCode}`
                            }
                            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] border border-[#86EFAC] bg-white text-[#16A34A] active:bg-[#F0FDF4]"
                          >
                            <WhatsAppIcon className="h-4 w-4 text-[#16A34A]" />
                          </a>
                        ) : null}

                        {primaryContact.isDirect && directPhone && (
                          <a
                            href={`tel:+91${directPhone}`}
                            aria-label={`Call ${item.posterFirstName} directly`}
                            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] border border-[#E5E2E9] bg-white text-[#181627]"
                          >
                            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ==================== DESKTOP 3-COLUMN CARD ==================== */}
                  <div className="hidden h-full flex-col md:flex">
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#F3EDFF]">
                      {hasPhoto ? (
                        <a
                          href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            onViewDetails(item);
                          }}
                          aria-label={`View details for ${headline}`}
                          className="block h-full w-full"
                        >
                          <SafeImage
                            src={item.images[0]}
                            alt={`${headline} in ${item.location}, Pune`}
                            width={520}
                            height={292}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </a>
                      ) : (
                        <a
                          href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            onViewDetails(item);
                          }}
                          className="flex h-full w-full flex-col items-start justify-end bg-[#F3EDFF] p-5 text-left"
                        >
                          <span className="text-[11px] font-semibold text-[#6D28D9]">
                            {occupancy} · {item.furnishing}
                          </span>
                          <p className="mt-1 text-base font-bold text-[#181627]">{headline}</p>
                          <p className="mt-0.5 text-xs text-[#575466]">{item.location}</p>
                        </a>
                      )}

                      <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="rounded-[6px] bg-[#181627]/85 px-2 py-0.5 text-[11px] font-semibold text-white">
                          {occupancy}
                        </span>
                        {item.urgent && (
                          <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#DC2626] px-2 py-0.5 text-[11px] font-semibold text-white">
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            <span>Urgent</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1">
                          <span className="text-[21px] font-bold tracking-[-0.02em] text-[#6D28D9] tabular-nums">
                            {formatINR(item.rent)}
                          </span>
                          <span className="text-[13px] font-medium text-[#575466]">/ person</span>
                        </div>
                        <span className="text-[11px] font-medium text-[#7A7587] tabular-nums">
                          {item.listingCode}
                        </span>
                      </div>

                      <a
                        href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                          e.preventDefault();
                          onViewDetails(item);
                        }}
                        className="mt-1 block text-left"
                      >
                        <h3 className="text-[15px] font-bold leading-snug text-[#181627] transition-colors hover:text-[#6D28D9]">
                          {headline}
                        </h3>
                      </a>

                      <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-[#575466]">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#575466]" aria-hidden="true" />
                        <span className="truncate">{fullLoc}</span>
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#575466]">
                        <span>
                          Deposit:{' '}
                          <strong className="font-semibold text-[#181627] tabular-nums">
                            {item.deposit > 0 ? formatINR(item.deposit) : 'None'}
                          </strong>
                        </span>
                        <span className="text-[#D2CDD9]">|</span>
                        <span>
                          For:{' '}
                          <strong className="font-semibold text-[#181627]">
                            {item.preferredGender}
                          </strong>
                        </span>
                        <span className="text-[#D2CDD9]">|</span>
                        <span>{item.electricityBill || 'Shared'}</span>
                      </div>

                      {visibleFacilities.length > 0 && (
                        <p className="mt-1.5 truncate text-[12px] text-[#575466]">
                          {visibleFacilities.join(' · ')}
                          {extraFacCount > 0 ? ` · +${extraFacCount}` : ''}
                        </p>
                      )}

                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E5E2E9]/70 pt-2 text-[12px] text-[#575466]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#181627]">
                          <Calendar className="h-3.5 w-3.5 text-[#6D28D9]" aria-hidden="true" />
                          <span>Joining {formatRoommateDate(item.availableFrom)}</span>
                        </span>
                        {primaryContact.isPreOccupied ? (
                          primaryContact.isDirect ? (
                            <span className="text-[11px] font-semibold text-[#16A34A]">
                              Direct to poster
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-amber-700">
                              WA pending
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] font-medium text-[#575466]">
                            New Flat · Free
                          </span>
                        )}
                      </div>

                      <div className="mt-auto flex items-center gap-2 pt-3">
                        <a
                          href={`/roommate/${encodeURIComponent(item.listingCode)}`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            onViewDetails(item);
                          }}
                          className="inline-flex h-[40px] flex-1 items-center justify-center rounded-[9px] border border-[#DDD0F7] bg-[#F3EDFF] px-3 text-[13.5px] font-semibold text-[#6D28D9] transition-colors hover:bg-[#EDE5FA]"
                        >
                          View details
                        </a>

                        {primaryContact.url ? (
                          <a
                            href={primaryContact.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={
                              primaryContact.isDirect
                                ? `roommate-card-direct-wa-${item.listingCode}`
                                : `roommate-card-wa-${item.listingCode}`
                            }
                            aria-label={
                              primaryContact.isDirect
                                ? `Send WhatsApp directly to ${item.posterFirstName}'s posted flat number`
                                : 'Message WithBroker WhatsApp about this New Flat'
                            }
                            title={
                              primaryContact.isDirect
                                ? `Direct WhatsApp to ${item.posterFirstName}`
                                : 'Message WithBroker WhatsApp'
                            }
                            className="inline-flex h-[40px] w-[42px] shrink-0 items-center justify-center rounded-[9px] border border-[#86EFAC] bg-white text-[#16A34A] transition-colors hover:bg-[#F0FDF4]"
                          >
                            <WhatsAppIcon className="h-[18px] w-[18px] text-[#16A34A]" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            data-testid={`roommate-card-wa-pending-${item.listingCode}`}
                            title="Room partner's direct WhatsApp number has not been synced for this older listing yet"
                            className="inline-flex h-[40px] shrink-0 cursor-not-allowed items-center justify-center gap-1 rounded-[9px] border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800"
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5 text-amber-700" />
                            <span>Pending</span>
                          </button>
                        )}

                        {primaryContact.isDirect && directPhone && (
                          <a
                            href={`tel:+91${directPhone}`}
                            aria-label={`Call ${item.posterFirstName} directly`}
                            title={`Call ${item.posterFirstName} directly`}
                            className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[9px] border border-[#E5E2E9] bg-white text-[#181627] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onShareListing(item)}
                          aria-label={`Share roommate vacancy ${item.listingCode}`}
                          className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[9px] border border-[#E5E2E9] bg-white text-[#575466] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

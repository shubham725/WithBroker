import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  Home,
  IndianRupee,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import heroApartmentsImg from '../assets/images/hero_pune_apartments_1794817950867.jpg';
import { LocalityConfig, PropertyType, SearchFiltersState } from '../types/property';
import type { PreferredGender, RoommateFlatOccupancy } from '../types/roommate';

interface HeroSectionProps {
  filters: SearchFiltersState;
  localities: LocalityConfig[];
  onFilterChange: (next: SearchFiltersState) => void;
  onSearchSubmit: () => void;
  onOpenPostModal: () => void;
  onSwitchToMobileRoommates?: () => void;
  onScrollToRoommates?: (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => void;
  onSelectPopularArea?: (slug: string) => void;
}

const PROPERTY_TYPE_OPTIONS: Array<{ value: 'all' | PropertyType; label: string }> = [
  { value: 'all', label: 'All Types' },
  { value: '1RK', label: '1RK' },
  { value: '1BHK', label: '1BHK' },
  { value: '2BHK', label: '2BHK' },
  { value: '3BHK', label: '3BHK' },
];

const BUDGET_OPTIONS = [
  { value: '', label: 'Any Budget' },
  { value: '10000', label: 'Up to ₹10,000' },
  { value: '15000', label: 'Up to ₹15,000' },
  { value: '20000', label: 'Up to ₹20,000' },
  { value: '25000', label: 'Up to ₹25,000' },
  { value: '35000', label: 'Up to ₹35,000' },
];

export const HeroSection: React.FC<HeroSectionProps> = ({
  filters,
  localities,
  onFilterChange,
  onSearchSubmit,
  onOpenPostModal,
  onSwitchToMobileRoommates,
  onScrollToRoommates,
  onSelectPopularArea,
}) => {
  const [activeService, setActiveService] = useState<'flat' | 'roommate'>('flat');
  const [roommateOccupancy, setRoommateOccupancy] = useState<'all' | RoommateFlatOccupancy>('all');
  const [roommateGender, setRoommateGender] = useState<'all' | PreferredGender>('all');

  const locationOptions = [
    { value: 'all', label: 'All Pune Areas' },
    ...localities.map((loc) => ({
      value: loc.slug,
      label: loc.slug === 'other' ? 'Nearby Pune Areas' : loc.name,
    })),
  ];

  const preferredOrder = [
    'kothrud',
    'warje',
    'mundhwa',
    'keshav-nagar',
    'wadgaon-sheri',
    'kharadi',
    'viman-nagar',
    'chandan-nagar',
  ];
  const nonOther = localities.filter((loc) => loc.slug !== 'other');
  const popularAreas = [
    ...preferredOrder
      .map((slug) => nonOther.find((l) => l.slug === slug))
      .filter((x): x is LocalityConfig => Boolean(x)),
    ...nonOther.filter((l) => !preferredOrder.includes(l.slug)),
  ].slice(0, 7);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeService === 'roommate') {
      const preset: {
        flatOccupancy?: RoommateFlatOccupancy;
        preferredGender?: PreferredGender;
      } = {};
      if (roommateOccupancy !== 'all') preset.flatOccupancy = roommateOccupancy;
      if (roommateGender !== 'all') preset.preferredGender = roommateGender;
      if (onScrollToRoommates) {
        onScrollToRoommates(Object.keys(preset).length > 0 ? preset : undefined);
      } else {
        const el = document.getElementById('roommates');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    onSearchSubmit();
  };

  const handlePopularAreaClick = (slug: string) => {
    if (onSelectPopularArea) {
      onSelectPopularArea(slug);
      return;
    }
    onFilterChange({ ...filters, location: slug });
    onSearchSubmit();
  };

  const handleViewAreasClick = () => {
    const el = document.getElementById('areas');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onFilterChange({ ...filters, location: 'all' });
      onSearchSubmit();
    }
  };

  return (
    <>
      {/* ==================== DESKTOP & TABLET HERO (MATCHING APPROVED REFERENCE) ==================== */}
      <section
        id="home"
        className="relative hidden overflow-hidden border-b border-[#E8E5ED] bg-gradient-to-br from-[#F4EFFF] via-[#F7F3FF] to-[#FAF9FC] md:block"
      >
        {/* Right-Side Realistic Pune Apartment Building softly blended into lavender canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[62%] overflow-hidden lg:w-[58%]"
        >
          <img
            src={heroApartmentsImg}
            alt=""
            width={1376}
            height={768}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-[center_22%]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F4EFFF] via-[#F4EFFF]/65 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#F4EFFF] via-[#F4EFFF]/75 to-transparent" />
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#F4EFFF]/60 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1440px] px-6 pt-9 pb-6 lg:px-10 lg:pt-11 lg:pb-7">
          {/* Headline & Subtitle */}
          <div className="max-w-[610px]">
            <h1 className="text-[44px] leading-[1.1] font-extrabold tracking-[-1.4px] text-[#151126] lg:text-[54px] lg:tracking-[-1.6px]">
              Find Your Perfect
              <br />
              <span className="text-[#7024D8]">Rental Home</span> in Pune
            </h1>
            <p className="mt-3 max-w-[490px] text-[15px] leading-relaxed font-medium text-[#4B465A] lg:text-[16.5px]">
              Explore rental flats, rooms and roommates across Pune.
            </p>
          </div>

          {/* Attached Folder-Style Tabs: Find Flats | Find Roommates */}
          <div
            role="tablist"
            aria-label="Choose what to search"
            className="mt-7 inline-flex items-end gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeService === 'flat'}
              data-testid="hero-tab-flat"
              onClick={() => setActiveService('flat')}
              className={`inline-flex h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-t-[12px] px-5 text-[14px] font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] lg:px-6 ${
                activeService === 'flat'
                  ? 'bg-[#7024D8] text-white shadow-xs'
                  : 'border border-b-0 border-[#E8E5ED] bg-white/95 text-[#151126] hover:text-[#7024D8]'
              }`}
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Find Flats</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeService === 'roommate'}
              data-testid="hero-tab-roommate"
              onClick={() => setActiveService('roommate')}
              className={`inline-flex h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-t-[12px] px-5 text-[14px] font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] lg:px-6 ${
                activeService === 'roommate'
                  ? 'bg-[#7024D8] text-white shadow-xs'
                  : 'border border-b-0 border-[#E8E5ED] bg-white/95 text-[#151126] hover:text-[#7024D8]'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Find Roommates</span>
            </button>
          </div>

          {/* Search Bar Row + Side-by-Side Warm Cream Owner Card */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch lg:gap-4">
            <form
              onSubmit={handleFormSubmit}
              aria-label={
                activeService === 'roommate'
                  ? 'Search roommates in Pune'
                  : 'Search rental flats in Pune'
              }
              className="flex-1 rounded-[14px] rounded-tl-none border border-[#E8E5ED] bg-white p-2 shadow-[0_12px_32px_-14px_rgba(21,17,38,0.14)]"
            >
              {activeService === 'flat' ? (
                <div className="grid grid-cols-[1.25fr_0.95fr_1fr_auto] items-center">
                  {/* Location */}
                  <div className="relative flex h-[54px] min-w-0 items-center gap-2.5 border-r border-[#E8E5ED] pr-3 pl-3 lg:pl-4">
                    <MapPin className="h-[18px] w-[18px] shrink-0 text-[#7024D8]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="hero-location"
                        className="block whitespace-nowrap text-[11px] leading-tight font-medium text-[#787384]"
                      >
                        Location
                      </label>
                      <div className="relative flex items-center">
                        <select
                          id="hero-location"
                          value={filters.location}
                          onChange={(e) => onFilterChange({ ...filters, location: e.target.value })}
                          className="w-full cursor-pointer appearance-none truncate bg-transparent pr-5 text-[13.5px] font-bold text-[#151126] focus:outline-none lg:text-[14px]"
                        >
                          {locationOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Property Type */}
                  <div className="relative flex h-[54px] min-w-0 items-center gap-2.5 border-r border-[#E8E5ED] px-3 lg:px-4">
                    <Building2 className="h-[18px] w-[18px] shrink-0 text-[#7024D8]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="hero-type"
                        className="block whitespace-nowrap text-[11px] leading-tight font-medium text-[#787384]"
                      >
                        Property Type
                      </label>
                      <div className="relative flex items-center">
                        <select
                          id="hero-type"
                          value={filters.propertyType}
                          onChange={(e) =>
                            onFilterChange({
                              ...filters,
                              propertyType: e.target.value as 'all' | PropertyType,
                            })
                          }
                          className="w-full cursor-pointer appearance-none truncate bg-transparent pr-5 text-[13.5px] font-bold text-[#151126] focus:outline-none lg:text-[14px]"
                        >
                          {PROPERTY_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Max Rent */}
                  <div className="relative flex h-[54px] min-w-0 items-center gap-2.5 px-3 lg:px-4">
                    <IndianRupee className="h-[18px] w-[18px] shrink-0 text-[#7024D8]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="hero-budget"
                        className="block whitespace-nowrap text-[11px] leading-tight font-medium text-[#787384]"
                      >
                        Max Rent
                      </label>
                      <div className="relative flex items-center">
                        <select
                          id="hero-budget"
                          value={filters.maxRent !== null ? String(filters.maxRent) : ''}
                          onChange={(e) =>
                            onFilterChange({
                              ...filters,
                              maxRent: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full cursor-pointer appearance-none truncate bg-transparent pr-5 text-[13.5px] font-bold text-[#151126] focus:outline-none lg:text-[14px]"
                        >
                          {BUDGET_OPTIONS.map((opt) => (
                            <option key={opt.label} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Search Flats CTA */}
                  <div className="pl-2">
                    <button
                      type="submit"
                      data-testid="hero-search-btn"
                      className="inline-flex h-[50px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-[#7024D8] px-5 text-[14px] font-bold text-white transition-colors duration-150 hover:bg-[#5B16B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] lg:px-6"
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      <span>Search Flats</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-[1.2fr_1.1fr_auto] items-center">
                  <div className="relative flex h-[54px] min-w-0 items-center gap-2.5 border-r border-[#E8E5ED] pr-3 pl-4">
                    <Home className="h-[18px] w-[18px] shrink-0 text-[#7024D8]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="hero-rm-occupancy"
                        className="block whitespace-nowrap text-[11px] leading-tight font-medium text-[#787384]"
                      >
                        Room or Flat Type
                      </label>
                      <div className="relative flex items-center">
                        <select
                          id="hero-rm-occupancy"
                          value={roommateOccupancy}
                          onChange={(e) =>
                            setRoommateOccupancy(e.target.value as 'all' | RoommateFlatOccupancy)
                          }
                          className="w-full cursor-pointer appearance-none truncate bg-transparent pr-5 text-[14px] font-bold text-[#151126] focus:outline-none"
                        >
                          <option value="all">Pre-Occupied &amp; New</option>
                          <option value="Pre-Occupied Flat">Pre-Occupied Flat</option>
                          <option value="New Flat">New Flat</option>
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="relative flex h-[54px] min-w-0 items-center gap-2.5 px-4">
                    <Users className="h-[18px] w-[18px] shrink-0 text-[#7024D8]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="hero-rm-gender"
                        className="block whitespace-nowrap text-[11px] leading-tight font-medium text-[#787384]"
                      >
                        Preference
                      </label>
                      <div className="relative flex items-center">
                        <select
                          id="hero-rm-gender"
                          value={roommateGender}
                          onChange={(e) =>
                            setRoommateGender(e.target.value as 'all' | PreferredGender)
                          }
                          className="w-full cursor-pointer appearance-none truncate bg-transparent pr-5 text-[14px] font-bold text-[#151126] focus:outline-none"
                        >
                          <option value="all">Male / Female / Any</option>
                          <option value="Male">Male Roommate</option>
                          <option value="Female">Female Roommate</option>
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pl-2">
                    <button
                      type="submit"
                      data-testid="hero-roommate-search-btn"
                      className="inline-flex h-[50px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-[#7024D8] px-6 text-[14px] font-bold text-white transition-colors duration-150 hover:bg-[#5B16B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8]"
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      <span>Search Roommates</span>
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Side-by-Side Warm Cream Owner Card */}
            <button
              type="button"
              data-testid="hero-add-property-btn"
              onClick={onOpenPostModal}
              className="flex shrink-0 items-center justify-center gap-3 rounded-[14px] border border-[#EAB94F]/45 bg-[#FDF3DA] px-5 py-3 text-left shadow-[0_8px_22px_-14px_rgba(21,17,38,0.16)] transition-colors duration-150 hover:bg-[#FBEAC0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] lg:w-[225px] lg:justify-start"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white/90 text-[#C89019]">
                <Home className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block whitespace-nowrap text-[13px] font-bold text-[#151126]">
                  Have a property?
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap text-[13.5px] font-bold text-[#7024D8]">
                  <span>List it free</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
            </button>
          </div>

          {/* Popular Localities Row */}
          {popularAreas.length > 0 && (
            <div className="mt-5 flex items-center gap-3">
              <span className="shrink-0 text-[13px] font-bold text-[#151126]">
                Popular Localities:
              </span>
              <div className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible lg:pb-0">
                {popularAreas.map((loc) => {
                  const isSelected = filters.location === loc.slug;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handlePopularAreaClick(loc.slug)}
                      className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors duration-150 ${
                        isSelected
                          ? 'border-[#7024D8] bg-[#F4EFFF] text-[#7024D8]'
                          : 'border-[#E8E5ED] bg-white text-[#4B465A] hover:border-[#7024D8]/45 hover:text-[#7024D8]'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7024D8]" aria-hidden="true" />
                      <span>{loc.name}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleViewAreasClick}
                  className="inline-flex h-[34px] shrink-0 items-center gap-1 whitespace-nowrap px-2 text-[12.5px] font-bold text-[#7024D8] transition-colors hover:text-[#5B16B8]"
                >
                  <span>View All Areas</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ==================== MOBILE HERO (MATCHING APPROVED MOBILE REFERENCE) ==================== */}
      <section
        id="home-mobile"
        className="relative overflow-hidden border-b border-[#E8E5ED] bg-gradient-to-b from-[#F4EFFF] via-[#F7F3FF] to-[#FAF9FC] pt-5 pb-4 md:hidden"
      >
        {/* Subtle Right-Aligned Apartment Building Artwork Peeking Behind Title */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-20 right-0 h-[155px] w-[72%] overflow-hidden opacity-90"
        >
          <img
            src={heroApartmentsImg}
            alt=""
            width={1000}
            height={560}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-[center_20%]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F6F2FF] via-[#F6F2FF]/45 to-transparent" />
          <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#F5F0FF] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#FAF9FC] to-transparent" />
        </div>

        <div className="relative z-10 px-4">
          <h1 className="max-w-[300px] text-[31px] leading-[1.13] font-extrabold tracking-[-0.8px] text-[#151126]">
            Find Your Perfect
            <br />
            <span className="text-[#7024D8]">Rental Home</span> in Pune
          </h1>
          <p className="mt-2 max-w-[260px] text-[13.5px] leading-snug font-medium text-[#4B465A]">
            Explore rental flats, rooms and roommates across Pune.
          </p>

          {/* Two Equal-Width Attached Tabs: Find Flats | Find Roommates */}
          <div
            role="tablist"
            aria-label="Browse flats or roommates"
            className="mt-14 grid grid-cols-2 gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={true}
              data-testid="hero-mobile-tab-flat"
              className="inline-flex h-[44px] items-center justify-center gap-2 rounded-t-[12px] bg-[#7024D8] text-[13.5px] font-bold text-white"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Find Flats</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              data-testid="hero-mobile-tab-roommate"
              onClick={() => {
                if (onSwitchToMobileRoommates) {
                  onSwitchToMobileRoommates();
                } else if (onScrollToRoommates) {
                  onScrollToRoommates();
                }
              }}
              className="inline-flex h-[44px] items-center justify-center gap-2 rounded-t-[12px] border border-b-0 border-[#E8E5ED] bg-white text-[13.5px] font-bold text-[#7024D8]"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Find Roommates</span>
            </button>
          </div>

          {/* Mobile Stacked Unified Search Panel */}
          <form
            onSubmit={handleFormSubmit}
            aria-label="Search rental flats in Pune"
            className="overflow-hidden rounded-[14px] rounded-tl-none border border-[#E8E5ED] bg-white p-2 shadow-[0_10px_28px_-14px_rgba(21,17,38,0.16)]"
          >
            <div className="divide-y divide-[#E8E5ED]">
              <div className="relative flex h-[50px] items-center gap-2.5 px-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-[#7024D8]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="hero-location-mobile"
                    className="block text-[10.5px] leading-tight font-medium text-[#787384]"
                  >
                    Location
                  </label>
                  <div className="relative flex items-center">
                    <select
                      id="hero-location-mobile"
                      value={filters.location}
                      onChange={(e) => onFilterChange({ ...filters, location: e.target.value })}
                      className="w-full appearance-none truncate bg-transparent pr-5 text-[13.5px] font-bold text-[#151126] focus:outline-none"
                    >
                      {locationOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                    />
                  </div>
                </div>
              </div>

              <div className="relative flex h-[50px] items-center gap-2.5 px-2.5">
                <IndianRupee className="h-4 w-4 shrink-0 text-[#7024D8]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="hero-budget-mobile"
                    className="block text-[10.5px] leading-tight font-medium text-[#787384]"
                  >
                    Max Rent
                  </label>
                  <div className="relative flex items-center">
                    <select
                      id="hero-budget-mobile"
                      value={filters.maxRent !== null ? String(filters.maxRent) : ''}
                      onChange={(e) =>
                        onFilterChange({
                          ...filters,
                          maxRent: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full appearance-none truncate bg-transparent pr-5 text-[13.5px] font-bold text-[#151126] focus:outline-none"
                    >
                      {BUDGET_OPTIONS.map((opt) => (
                        <option key={opt.label} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-0 h-4 w-4 text-[#4B465A]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              data-testid="hero-mobile-search-btn"
              className="mt-2 inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#7024D8] text-[14.5px] font-bold text-white transition-colors active:bg-[#5B16B8]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Search Flats</span>
            </button>
          </form>

          {/* Warm Cream Owner Strip */}
          <button
            type="button"
            onClick={onOpenPostModal}
            className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] border border-[#EAB94F]/45 bg-[#FDF3DA] px-4 py-2.5 text-[13.5px] transition-colors active:bg-[#FBEAC0]"
          >
            <Home className="h-4 w-4 shrink-0 text-[#C89019]" aria-hidden="true" />
            <span className="font-semibold text-[#151126]">Have a property?</span>
            <span className="inline-flex items-center gap-1 font-bold text-[#7024D8]">
              <span>List it free</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>

          {/* Mobile Scrollable Popular Localities */}
          {popularAreas.length > 0 && (
            <div className="relative mt-3.5 flex items-center gap-2">
              <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pr-8">
                {popularAreas.slice(0, 6).map((loc) => {
                  const isSelected = filters.location === loc.slug;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handlePopularAreaClick(loc.slug)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                        isSelected
                          ? 'border-[#7024D8] bg-[#F4EFFF] text-[#7024D8]'
                          : 'border-[#E8E5ED] bg-white text-[#4B465A]'
                      }`}
                    >
                      <MapPin className="h-3 w-3 shrink-0 text-[#7024D8]" aria-hidden="true" />
                      <span>{loc.name}</span>
                    </button>
                  );
                })}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[#FAF9FC] to-transparent"
              />
            </div>
          )}
        </div>
      </section>
    </>
  );
};

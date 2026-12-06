import React from 'react';
import {
  Building,
  Building2,
  CheckCircle2,
  Home,
  IndianRupee,
  MapPin,
  PlusCircle,
  Search,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { LocalityConfig, PropertyType, SearchFiltersState } from '../types/property';

interface HeroSectionProps {
  filters: SearchFiltersState;
  localities: LocalityConfig[];
  onFilterChange: (next: SearchFiltersState) => void;
  onSearchSubmit: () => void;
  onOpenPostModal: () => void;
  onScrollToRoommates?: () => void;
}

const HERO_IMAGE_URL = '/src/assets/images/hero_pune_apartments_1794817950867.jpg';

const PROPERTY_TYPE_OPTIONS: Array<{ value: 'all' | PropertyType; label: string }> = [
  { value: 'all', label: 'All Types' },
  { value: '1RK', label: '1RK' },
  { value: '1BHK', label: '1BHK' },
  { value: '2BHK', label: '2BHK' },
  { value: '3BHK', label: '3BHK' },
];

const QUICK_BHK_TILES: Array<{ value: PropertyType; label: string }> = [
  { value: '1RK', label: '1RK' },
  { value: '1BHK', label: '1BHK' },
  { value: '2BHK', label: '2BHK' },
  { value: '3BHK', label: '3BHK' },
];

const BUDGET_OPTIONS = [
  { value: '', label: 'Any Budget' },
  { value: '10000', label: 'Up to ₹10,000' },
  { value: '15000', label: 'Up to ₹15,000' },
  { value: '22000', label: 'Up to ₹22,000' },
  { value: '25000', label: 'Up to ₹25,000' },
  { value: '35000', label: 'Up to ₹35,000' },
];

const TRUST_ITEMS = [
  { icon: ShieldCheck, label: 'Verified Listings', mobileLabel: 'Verified' },
  { icon: Zap, label: 'Quick Response', mobileLabel: 'Quick' },
  { icon: Users, label: 'Owner & Tenant Connect', mobileLabel: 'Connect' },
  { icon: Building2, label: 'Pune Focused', mobileLabel: 'Pune' },
];

export const HeroSection: React.FC<HeroSectionProps> = ({
  filters,
  localities,
  onFilterChange,
  onSearchSubmit,
  onOpenPostModal,
  onScrollToRoommates,
}) => {
  const locationOptions = [
    { value: 'all', label: 'All Pune Areas' },
    ...localities.map((loc) => ({
      value: loc.slug,
      label: loc.slug === 'other' ? 'Nearby Pune Areas' : loc.name,
    })),
  ];

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
  };

  const handleQuickBhk = (type: PropertyType) => {
    onFilterChange({
      ...filters,
      propertyType: filters.propertyType === type ? 'all' : type,
    });
    onSearchSubmit();
  };

  const handleFindRoommateClick = () => {
    if (onScrollToRoommates) {
      onScrollToRoommates();
      return;
    }
    const el = document.getElementById('roommates');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-gradient-to-br from-[#F7F4FF] via-[#F2ECFE] to-[#EAE2FD] pt-6 pb-8 sm:pt-9 sm:pb-11 lg:pt-11 lg:pb-12"
    >
      {/* Mobile Subtle Corner Architectural Photo (Compact First-Screen Balance with High Text Contrast) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 h-44 w-[48%] overflow-hidden md:hidden"
      >
        <img
          src={HERO_IMAGE_URL}
          alt=""
          width={900}
          height={600}
          decoding="async"
          fetchPriority="high"
          className="h-full w-full object-cover object-[64%_22%] contrast-[1.03] saturate-[1.05]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#F6F2FF] via-[#F6F2FF]/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#F2ECFE] via-[#F2ECFE]/70 to-transparent" />
      </div>

      {/* Desktop / Tablet Seamless Right-Side Architectural Visual */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[64%] overflow-hidden md:block lg:w-[62%] xl:w-[60%]"
      >
        <img
          src={HERO_IMAGE_URL}
          alt="Modern residential apartment building for rent in Pune"
          width={1200}
          height={800}
          decoding="async"
          fetchPriority="high"
          className="h-full w-full object-cover object-[58%_26%] contrast-[1.03] saturate-[1.06] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.06)_10%,rgba(0,0,0,0.48)_25%,rgba(0,0,0,0.92)_40%,black_55%,black_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.06)_10%,rgba(0,0,0,0.48)_25%,rgba(0,0,0,0.92)_40%,black_55%,black_100%)]"
        />
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#F3EEFE]/45 to-transparent" />
      </div>

      {/* Seamless Full-Width Bottom Canvas Blend (Zero Vertical Seam Below Search Bar) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-24 bg-gradient-to-t from-[#F8F6FC] via-[#F8F6FC]/70 to-transparent"
      />

      {/* Main Container */}
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
        <div className="relative flex flex-col lg:flex-row lg:items-end lg:justify-between">
          {/* Left Hero Copy Column */}
          <div className="max-w-xl md:max-w-[565px] lg:max-w-[620px]">
            {/* Location Tag */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6B1CD4]/15 bg-white/95 px-3 py-1 text-xs font-semibold text-[#140A29] shadow-[0_2px_8px_-4px_rgba(20,10,41,0.12)]">
              <MapPin className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
              <span>Pune, Maharashtra</span>
            </div>

            {/* Primary Headline */}
            <h1 className="mt-3.5 max-w-[235px] font-display text-[30px] leading-[1.12] font-extrabold tracking-[-0.03em] text-[#140A29] sm:mt-4 sm:max-w-none sm:text-[44px] lg:text-[50px]">
              Find Your Perfect
              <br />
              <span className="relative inline-block text-[#6B1CD4]">
                Rental Home
                <span
                  aria-hidden="true"
                  className="absolute right-0 -bottom-1 left-0 h-[3px] rounded-full bg-[#6B1CD4]/30"
                />
              </span>{' '}
              in Pune
            </h1>

            {/* Subtitle */}
            <p className="mt-3.5 max-w-[495px] text-[13.5px] leading-relaxed text-[#4E4861] sm:mt-4 sm:text-[15px]">
              Explore verified 1RK, 1BHK, 2BHK and 3BHK flats, rental rooms and roommates across
              Pune with transparent rent, deposit and direct WhatsApp connect.
            </p>

            {/* 4-Item Trust Strip — Compact Icon Grid on Mobile, Single Crisp Row on Desktop */}
            <div className="mt-5 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2 lg:flex-nowrap">
              {TRUST_ITEMS.map(({ icon: Icon, label, mobileLabel }) => (
                <div
                  key={label}
                  className="flex flex-col items-center gap-1.5 text-center sm:flex-row sm:gap-1.5 sm:text-left"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/95 text-[#6B1CD4] shadow-[0_4px_12px_-6px_rgba(107,28,212,0.28)] ring-1 ring-[#6B1CD4]/12 sm:h-7 sm:w-7 sm:rounded-lg">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-semibold text-[#140A29] sm:hidden">
                    {mobileLabel}
                  </span>
                  <span className="hidden whitespace-nowrap text-[12px] font-semibold text-[#140A29] sm:inline">
                    {label}
                  </span>
                </div>
              ))}
            </div>

            {/* Dual Balanced CTA Buttons */}
            <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                data-testid="hero-add-property-btn"
                onClick={onOpenPostModal}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#6B1CD4] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_12px_24px_-12px_rgba(107,28,212,0.58)] transition-colors duration-150 hover:bg-[#5814B5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4] sm:w-auto"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>Add Your Property Free</span>
              </button>

              <button
                type="button"
                onClick={handleFindRoommateClick}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#140A29]/12 bg-white px-5 py-2.5 text-sm font-semibold text-[#140A29] shadow-[0_6px_16px_-12px_rgba(20,10,41,0.18)] transition-colors duration-150 hover:border-[#6B1CD4]/45 hover:bg-[#FAF7FF] hover:text-[#6B1CD4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4] sm:w-auto"
              >
                <Users className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                <span>Find a Roommate</span>
              </button>
            </div>
          </div>

          {/* Subtle Desktop Floating Highlight Card (Zero Text Overlap) */}
          <div className="hidden xl:block">
            <div className="w-[248px] rounded-2xl border border-white/80 bg-white/95 p-4 shadow-[0_18px_40px_-20px_rgba(20,10,41,0.28)] backdrop-blur-md">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#6B1CD4] text-white">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="font-display text-xs font-bold text-[#140A29]">
                  Pune Rental Experts
                </span>
              </div>
              <ul className="mt-3 space-y-2 text-xs font-medium text-[#463F59]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
                  <span>No Login for Listing</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
                  <span>Direct WhatsApp Connect</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
                  <span>Owners &amp; Tenants Welcome</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Desktop & Tablet Elevated 4-Column Search Bar */}
        <form
          onSubmit={handleFormSubmit}
          aria-label="Search rental flats in Pune"
          className="relative z-10 mt-6 hidden rounded-2xl border border-[#140A29]/[0.07] bg-white p-3 shadow-[0_18px_42px_-18px_rgba(42,19,86,0.16)] md:mt-9 md:block lg:mt-10 lg:p-3.5"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center md:gap-0 md:divide-x md:divide-[#140A29]/10">
            {/* Location */}
            <div className="md:col-span-4 md:px-4">
              <label
                htmlFor="hero-location"
                className="block text-[11px] font-medium text-[#6B647D]"
              >
                Location
              </label>
              <div className="mt-0.5 flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                <select
                  id="hero-location"
                  value={filters.location}
                  onChange={(e) => onFilterChange({ ...filters, location: e.target.value })}
                  className="h-8 w-full cursor-pointer bg-transparent text-sm font-semibold text-[#140A29] focus:outline-none"
                >
                  {locationOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Property Type */}
            <div className="md:col-span-3 md:px-4">
              <label htmlFor="hero-type" className="block text-[11px] font-medium text-[#6B647D]">
                Property Type
              </label>
              <div className="mt-0.5 flex items-center gap-2">
                <Building className="h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                <select
                  id="hero-type"
                  value={filters.propertyType}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      propertyType: e.target.value as 'all' | PropertyType,
                    })
                  }
                  className="h-8 w-full cursor-pointer bg-transparent text-sm font-semibold text-[#140A29] focus:outline-none"
                >
                  {PROPERTY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Max Rent */}
            <div className="md:col-span-3 md:px-4">
              <label
                htmlFor="hero-budget"
                className="block text-[11px] font-medium text-[#6B647D]"
              >
                Max Rent
              </label>
              <div className="mt-0.5 flex items-center gap-2">
                <IndianRupee className="h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                <select
                  id="hero-budget"
                  value={filters.maxRent !== null ? String(filters.maxRent) : ''}
                  onChange={(e) =>
                    onFilterChange({
                      ...filters,
                      maxRent: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="h-8 w-full cursor-pointer bg-transparent text-sm font-semibold text-[#140A29] focus:outline-none"
                >
                  {BUDGET_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Search Action */}
            <div className="md:col-span-2 md:pl-4">
              <button
                type="submit"
                className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#6B1CD4] px-5 text-sm font-semibold text-white shadow-[0_10px_22px_-12px_rgba(107,28,212,0.58)] transition-colors duration-150 hover:bg-[#5814B5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Search Flats</span>
              </button>
            </div>
          </div>
        </form>

        {/* Mobile Compact Quick Search + 4 BHK Quick Tiles */}
        <div className="mt-5 space-y-3 md:hidden">
          <form
            onSubmit={handleFormSubmit}
            aria-label="Quick mobile area search"
            className="flex items-center gap-2 rounded-xl border border-[#140A29]/10 bg-white px-3 py-1.5 shadow-[0_8px_22px_-14px_rgba(42,19,86,0.18)]"
          >
            <Search className="h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
            <label htmlFor="hero-location-mobile" className="sr-only">
              Select Pune Area
            </label>
            <select
              id="hero-location-mobile"
              value={filters.location}
              onChange={(e) => {
                onFilterChange({ ...filters, location: e.target.value });
                onSearchSubmit();
              }}
              className="h-10 min-w-0 flex-1 bg-transparent text-sm font-medium text-[#140A29] focus:outline-none"
            >
              {locationOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value === 'all' ? 'Search by area in Pune...' : opt.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[#6B1CD4] px-3.5 text-xs font-semibold text-white"
            >
              Go
            </button>
          </form>

          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Quick flat type filter">
            {QUICK_BHK_TILES.map((tile) => {
              const isActive = filters.propertyType === tile.value;
              return (
                <button
                  key={tile.value}
                  type="button"
                  onClick={() => handleQuickBhk(tile.value)}
                  className={`flex min-h-[62px] flex-col items-center justify-center gap-1 rounded-xl border text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-[#6B1CD4] bg-[#F4EEFE] text-[#6B1CD4]'
                      : 'border-[#140A29]/8 bg-white text-[#140A29] hover:border-[#6B1CD4]/35'
                  }`}
                >
                  <Home className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                  <span>{tile.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};

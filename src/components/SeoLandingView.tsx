import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Instagram,
  Lock,
  MapPin,
  MessageSquareText,
  PhoneCall,
  PlusCircle,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  WEBSITE_URL,
  WHATSAPP_COMMUNITY_URL,
  WHATSAPP_NUMBER_DISPLAY,
} from '../data/properties';
import {
  ABOUT_PAGE_META,
  CONTACT_PAGE_META,
  CORE_PUNE_TARGET_AREA_SLUGS,
  DATA_DELETION_PAGE_META,
  FAQ_PAGE_META,
  OFFICIAL_FAQ_ITEMS,
  PRIVACY_POLICY_PAGE_META,
  PUNE_SEO_AREAS,
  PUNE_SEO_AREA_MAP,
  SEO_CATEGORY_MAP,
  SEO_CATEGORY_PAGES,
  SEO_GUIDES,
  TERMS_PAGE_META,
  type SeoFaqItem,
  type SeoLandingMatch,
  buildLocationSeoCopy,
  propertyMatchesSeoArea,
  roommateMatchesSeoArea,
} from '../data/seoCatalog';
import type { FurnishingStatus, PropertyListing, PropertyType } from '../types/property';
import type {
  PreferredGender,
  PublicRoommateListing,
  RoommateFlatOccupancy,
} from '../types/roommate';
import { buildGeneralWhatsAppUrl, formatINR, isPropertyRentedOut } from '../utils/propertyLogic';
import { formatRoommateDate, getRoommatePrimaryContactUrl } from '../utils/roommateLogic';
import { PropertyCard } from './PropertyCard';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppButton';

interface SeoLandingViewProps {
  match: SeoLandingMatch;
  allProperties: PropertyListing[];
  allRoommates: PublicRoommateListing[];
  savedIds: string[];
  onToggleSave: (propertyId: string) => void;
  onViewProperty: (property: PropertyListing) => void;
  onShareProperty: (property: PropertyListing) => void;
  onViewRoommate: (listing: PublicRoommateListing) => void;
  onNavigatePath: (path: string) => void;
  onResetHome: () => void;
  onOpenPostModal: () => void;
  onOpenPostRoommate: (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => void;
  onOpenContactModal?: () => void;
}

const PROPERTY_TYPES: Array<'all' | PropertyType> = ['all', '1RK', '1BHK', '2BHK', '3BHK'];
const FURNISHING_OPTIONS: Array<'all' | FurnishingStatus> = [
  'all',
  'Unfurnished',
  'Semi-Furnished',
  'Fully Furnished',
];

const FaqAccordion: React.FC<{ items: SeoFaqItem[]; heading?: string }> = ({
  items,
  heading = 'Frequently Asked Questions',
}) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  if (items.length === 0) return null;

  return (
    <section
      aria-label={heading}
      className="mt-12 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8"
    >
      <h2 className="font-display text-xl font-bold tracking-[-0.015em] text-[#140A29] sm:text-2xl">
        {heading}
      </h2>
      <div className="mt-5 divide-y divide-[#6B1CD4]/10">
        {items.map((faq, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={faq.question} className="py-4 first:pt-0 last:pb-0">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full items-start justify-between gap-4 text-left"
              >
                <span className="font-display text-sm font-bold text-[#140A29] sm:text-base">
                  {faq.question}
                </span>
                <ChevronDown
                  className={`mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4] transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {isOpen && (
                <p className="mt-2.5 text-sm leading-relaxed text-[#544E66]">{faq.answer}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const SeoLandingView: React.FC<SeoLandingViewProps> = ({
  match,
  allProperties,
  allRoommates,
  savedIds,
  onToggleSave,
  onViewProperty,
  onShareProperty,
  onViewRoommate,
  onNavigatePath,
  onResetHome,
  onOpenPostModal,
  onOpenPostRoommate,
  onOpenContactModal,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | PropertyType>('all');
  const [furnishingFilter, setFurnishingFilter] = useState<'all' | FurnishingStatus>('all');
  const [maxRentFilter, setMaxRentFilter] = useState<number | null>(null);
  const [genderFilter, setGenderFilter] = useState<'all' | PreferredGender>('all');

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (path === '/') {
      onResetHome();
      return;
    }
    onNavigatePath(path);
  };

  const availableProperties = useMemo(
    () => allProperties.filter((p) => !isPropertyRentedOut(p)),
    [allProperties]
  );

  // =========================================================================
  // 0A. ABOUT US PAGE (/about)
  // =========================================================================
  if (match.type === 'about') {
    const coreAreas = CORE_PUNE_TARGET_AREA_SLUGS.map((slug) => PUNE_SEO_AREA_MAP.get(slug)).filter(
      (a): a is NonNullable<typeof a> => Boolean(a)
    );

    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">About WithBroker Pune</span>
            </nav>

            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B1CD4]">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pune, Maharashtra, India · Official Website: www.withbrokers.in</span>
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {ABOUT_PAGE_META.h1}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {ABOUT_PAGE_META.intro}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="/flats-for-rent-in-pune"
                onClick={(e) => handleLinkClick(e, '/flats-for-rent-in-pune')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-5 py-2.5 text-sm font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <span>Browse Pune Flats</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="/roommates-in-pune"
                onClick={(e) => handleLinkClick(e, '/roommates-in-pune')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-5 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Explore Roommates</span>
              </a>
              <button
                type="button"
                onClick={onOpenPostModal}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-5 py-2.5 text-sm font-semibold text-[#6B1CD4] hover:bg-[#F5EEFF]"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>List Your Property Free</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-5xl space-y-8 px-4 pt-10 sm:px-6">
          <div className="space-y-8 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-9">
            {ABOUT_PAGE_META.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="font-display text-xl font-bold text-[#140A29]">{section.heading}</h2>
                <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#4E4A5E] sm:text-[15px]">
                  {section.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2.5 text-sm text-[#140A29]">
                    {section.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]"
                          aria-hidden="true"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {/* Official Identity & Verification Summary */}
          <section
            aria-label="Official WithBroker Pune Channels"
            className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-6 sm:p-8"
          >
            <h2 className="font-display text-xl font-bold text-[#140A29]">
              Official WithBroker Pune Identity &amp; Channels
            </h2>
            <p className="mt-1.5 text-sm text-[#544E66]">
              Always verify you are using our official domain and social profiles for Pune rental listings and roommate connections.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#6B1CD4]/12 bg-[#FAF8FE] p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#6B1CD4]">
                  <Globe className="h-4 w-4" aria-hidden="true" />
                  <span>Official Website</span>
                </p>
                <a
                  href={WEBSITE_URL}
                  className="mt-1.5 block font-display text-sm font-bold text-[#140A29] hover:text-[#6B1CD4] hover:underline"
                >
                  https://www.withbrokers.in/
                </a>
                <p className="mt-1 text-xs text-[#544E66]">Brand Name: WithBroker · Site Name: WithBroker Pune</p>
              </div>
              <div className="rounded-xl border border-[#6B1CD4]/12 bg-[#FAF8FE] p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#6B1CD4]">
                  <Instagram className="h-4 w-4" aria-hidden="true" />
                  <span>Official Instagram</span>
                </p>
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#140A29] hover:text-[#6B1CD4] hover:underline"
                >
                  <span>{INSTAGRAM_HANDLE}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <p className="mt-1 text-xs text-[#544E66]">Updates on Pune flats, rooms &amp; flatmate openings</p>
              </div>
              <div className="rounded-xl border border-[#6B1CD4]/12 bg-[#FAF8FE] p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#6B1CD4]">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" />
                  <span>WhatsApp Helpdesk</span>
                </p>
                <a
                  href={buildGeneralWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 block font-display text-sm font-bold text-[#140A29] tabular-nums hover:text-[#6B1CD4] hover:underline"
                >
                  {WHATSAPP_NUMBER_DISPLAY}
                </a>
                <p className="mt-1 text-xs text-[#544E66]">Serving Pune, Maharashtra, India</p>
              </div>
              <div className="rounded-xl border border-[#6B1CD4]/12 bg-[#FAF8FE] p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#6B1CD4]">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>WhatsApp Rental Community</span>
                </p>
                <a
                  href={WHATSAPP_COMMUNITY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#140A29] hover:text-[#6B1CD4] hover:underline"
                >
                  <span>Join WithBroker Pune Group</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <p className="mt-1 text-xs text-[#544E66]">Daily alerts for live Pune flats &amp; roommates</p>
              </div>
            </div>
          </section>

          {/* Key Pune Areas Served */}
          <section className="rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8">
            <h2 className="font-display text-xl font-bold text-[#140A29]">
              Key Pune Localities Served by WithBroker Pune
            </h2>
            <p className="mt-1.5 text-sm text-[#544E66]">
              Explore dedicated rental and roommate pages across East, Central, and West Pune neighborhoods.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {coreAreas.map((area) => (
                <a
                  key={area.slug}
                  href={`/flats-for-rent-in-${area.slug}-pune`}
                  onClick={(e) => handleLinkClick(e, `/flats-for-rent-in-${area.slug}-pune`)}
                  className="rounded-xl border border-[#6B1CD4]/16 bg-[#F9F7FD] px-3.5 py-2.5 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  Flats in {area.name}
                </a>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-3 text-xs font-semibold">
              <a
                href="/contact"
                onClick={(e) => handleLinkClick(e, '/contact')}
                className="text-[#6B1CD4] hover:underline"
              >
                Contact WithBroker Pune →
              </a>
              <a
                href="/faq"
                onClick={(e) => handleLinkClick(e, '/faq')}
                className="text-[#6B1CD4] hover:underline"
              >
                Read Frequently Asked Questions →
              </a>
              <a
                href="/guides"
                onClick={(e) => handleLinkClick(e, '/guides')}
                className="text-[#6B1CD4] hover:underline"
              >
                Explore Pune Rental Guides →
              </a>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 0B. CONTACT US PAGE (/contact)
  // =========================================================================
  if (match.type === 'contact') {
    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">Contact Us</span>
            </nav>

            <h1 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {CONTACT_PAGE_META.h1}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {CONTACT_PAGE_META.intro}
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-5xl space-y-8 px-4 pt-10 sm:px-6">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {/* WhatsApp Helpdesk Card */}
            <section className="flex flex-col rounded-2xl border border-[#6B1CD4]/14 bg-white p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C2AE8] to-[#5F18C8] text-white">
                <PhoneCall className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-[#140A29]">
                WhatsApp Helpdesk
              </h2>
              <p className="mt-1 font-display text-base font-bold text-[#6B1CD4] tabular-nums">
                {WHATSAPP_NUMBER_DISPLAY}
              </p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-[#544E66]">
                Message us directly to check live flat availability, book site visits, confirm deposit terms, or update an existing listing in Pune.
              </p>
              <a
                href={buildGeneralWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D]"
              >
                <WhatsAppIcon className="h-4 w-4 text-white" />
                <span>Chat on WhatsApp</span>
              </a>
            </section>

            {/* WhatsApp Community Card */}
            <section className="flex flex-col rounded-2xl border border-[#6B1CD4]/14 bg-white p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1A0B36] text-[#D5B6FF]">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-[#140A29]">
                Pune Rental Community
              </h2>
              <p className="mt-1 text-xs font-semibold text-[#6B1CD4]">
                Official WhatsApp Group
              </p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-[#544E66]">
                Join tenants, flatmates, and Pune property hunters receiving alerts whenever new 1RK, 1BHK, 2BHK, and 3BHK flats or shared rooms go live.
              </p>
              <a
                href={WHATSAPP_COMMUNITY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Join WhatsApp Group</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </section>

            {/* Official Instagram Card */}
            <section className="flex flex-col rounded-2xl border border-[#6B1CD4]/14 bg-white p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F5EFFD] text-[#6B1CD4]">
                <Instagram className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-[#140A29]">
                Official Instagram
              </h2>
              <p className="mt-1 font-display text-sm font-bold text-[#6B1CD4]">
                {INSTAGRAM_HANDLE}
              </p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-[#544E66]">
                Follow our official Instagram profile for Pune flat walkthroughs, rental tips, and verified updates from WithBroker Pune.
              </p>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Visit @with_broker</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </section>
          </div>

          {/* Direct Actions & Service Area */}
          <section className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-2xl">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#6B1CD4]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Service Area: Pune, Maharashtra, India</span>
                </p>
                <h2 className="mt-1.5 font-display text-xl font-bold text-[#140A29]">
                  Share Your Rental Requirement or Post a Free Listing
                </h2>
                <p className="mt-1.5 text-sm text-[#544E66]">
                  Looking for a specific budget or Pune neighborhood? Send your requirement directly to our team, or submit your vacant flat or roommate opening for free.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {onOpenContactModal && (
                  <button
                    type="button"
                    onClick={onOpenContactModal}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-5 py-2.5 text-sm font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
                  >
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    <span>Send Rental Enquiry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPostModal}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>List Property Free</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPostRoommate()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  <BedDouble className="h-4 w-4" aria-hidden="true" />
                  <span>Post Roommate Vacancy</span>
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-4 border-t border-[#6B1CD4]/10 pt-5 text-xs font-semibold">
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, '/about')}
                className="text-[#6B1CD4] hover:underline"
              >
                About WithBroker Pune →
              </a>
              <a
                href="/faq"
                onClick={(e) => handleLinkClick(e, '/faq')}
                className="text-[#6B1CD4] hover:underline"
              >
                Frequently Asked Questions →
              </a>
              <a
                href="/flats-for-rent-in-pune"
                onClick={(e) => handleLinkClick(e, '/flats-for-rent-in-pune')}
                className="text-[#6B1CD4] hover:underline"
              >
                Browse Pune Rental Flats →
              </a>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 0C. FAQ PAGE (/faq)
  // =========================================================================
  if (match.type === 'faq') {
    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">FAQ</span>
            </nav>

            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B1CD4]">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Help &amp; Platform Answers · WithBroker Pune</span>
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {FAQ_PAGE_META.h1}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {FAQ_PAGE_META.intro}
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-4xl space-y-8 px-4 pt-10 sm:px-6">
          <section
            aria-label="WithBroker Pune Frequently Asked Questions"
            className="divide-y divide-[#6B1CD4]/10 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8"
          >
            {OFFICIAL_FAQ_ITEMS.map((item) => (
              <article key={item.question} className="py-5 first:pt-0 last:pb-0">
                <h2 className="font-display text-base font-bold text-[#140A29] sm:text-lg">
                  {item.question}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#4E4A5E]">{item.answer}</p>
              </article>
            ))}
          </section>

          <section className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-6 sm:p-8">
            <h2 className="font-display text-lg font-bold text-[#140A29]">
              Still Have a Question About Renting in Pune?
            </h2>
            <p className="mt-1.5 text-sm text-[#544E66]">
              Reach our WhatsApp helpdesk directly or read our step-by-step Pune rental and flatmate guides.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a
                href="/contact"
                onClick={(e) => handleLinkClick(e, '/contact')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-5 py-2 text-xs font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <span>Contact WithBroker Pune</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, '/about')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>About Us</span>
              </a>
              <a
                href="/guides"
                onClick={(e) => handleLinkClick(e, '/guides')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Pune Rental Guides</span>
              </a>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 0D. LEGAL & META COMPLIANCE PAGES (/privacy-policy, /terms, /data-deletion)
  // =========================================================================
  if (
    match.type === 'privacy-policy' ||
    match.type === 'terms' ||
    match.type === 'data-deletion'
  ) {
    const isPrivacy = match.type === 'privacy-policy';
    const isTerms = match.type === 'terms';
    const legalMeta = isPrivacy
      ? PRIVACY_POLICY_PAGE_META
      : isTerms
        ? TERMS_PAGE_META
        : DATA_DELETION_PAGE_META;
    const breadcrumbLabel = isPrivacy
      ? 'Privacy Policy'
      : isTerms
        ? 'Terms of Service'
        : 'Data Deletion Instructions';
    const eyebrowLabel = isPrivacy
      ? 'Privacy & Security Disclosures · WithBroker Pune'
      : isTerms
        ? 'Platform Usage Terms · WithBroker Pune'
        : 'Meta & Account Data Removal · WithBroker Pune';
    const EyebrowIcon = isPrivacy ? ShieldCheck : isTerms ? FileText : Trash2;
    const whatsappHref = buildGeneralWhatsAppUrl(
      isPrivacy
        ? 'Hi WithBroker Pune, I have a privacy question about my listing or data.'
        : isTerms
          ? 'Hi WithBroker Pune, I have a question regarding the Terms of Service.'
          : 'Hi WithBroker Pune, I would like to submit a Data Deletion Request.'
    );
    const legalNavItems = [
      { path: '/privacy-policy', label: 'Privacy Policy' },
      { path: '/terms', label: 'Terms of Service' },
      { path: '/data-deletion', label: 'Data Deletion' },
    ];

    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
            <nav
              aria-label="Breadcrumb"
              className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]"
            >
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">{breadcrumbLabel}</span>
            </nav>

            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B1CD4]">
              <EyebrowIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{eyebrowLabel}</span>
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {legalMeta.h1}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {legalMeta.intro}
            </p>
            <p className="mt-3 text-xs font-medium text-[#544E66]">
              {legalMeta.effectiveLabel} · Applies to {WEBSITE_URL}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {legalNavItems.map((item) => {
                const isActive = item.path === match.canonicalPath;
                return (
                  <a
                    key={item.path}
                    href={item.path}
                    onClick={(e) => handleLinkClick(e, item.path)}
                    aria-current={isActive ? 'page' : undefined}
                    className={
                      isActive
                        ? 'inline-flex min-h-[40px] items-center rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 py-2 text-xs font-semibold text-white'
                        : 'inline-flex min-h-[40px] items-center rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]'
                    }
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-4xl space-y-6 px-4 pt-8 sm:space-y-8 sm:px-6 sm:pt-10">
          {!isPrivacy && !isTerms && (
            <section
              aria-label="Quick data deletion summary"
              className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
              <div className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#6B1CD4]">
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Step 1 · Admin CRM</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E4A5E]">
                  Click <strong>Disconnect Instagram</strong> inside Admin Dashboard to delete stored
                  encrypted tokens immediately.
                </p>
              </div>
              <div className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#6B1CD4]">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Step 2 · Meta Settings</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E4A5E]">
                  Remove <strong>WithBroker CRM</strong> inside Facebook Settings → Business
                  Integrations to revoke Meta permissions.
                </p>
              </div>
              <div className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#6B1CD4]">
                  <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Step 3 · Full Removal</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E4A5E]">
                  Message WhatsApp <strong>{WHATSAPP_NUMBER_DISPLAY}</strong> with your listing code
                  or identifier to remove stored data.
                </p>
              </div>
            </section>
          )}

          <nav
            aria-label="Page contents"
            className="rounded-2xl border border-[#6B1CD4]/12 bg-white p-5 sm:p-6"
          >
            <h2 className="font-display text-sm font-bold text-[#140A29]">On This Page</h2>
            <ul className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 sm:text-[13px]">
              {legalMeta.sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="inline-flex items-start gap-1.5 text-[#544E66] transition-colors hover:text-[#6B1CD4] hover:underline"
                  >
                    <ChevronRight
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9B8FB8]"
                      aria-hidden="true"
                    />
                    <span>{section.heading}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <article className="space-y-8 rounded-2xl border border-[#6B1CD4]/12 bg-white p-5 sm:p-9">
            {legalMeta.sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <h2 className="font-display text-lg font-bold text-[#140A29] sm:text-xl">
                  {section.heading}
                </h2>
                <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-[#4E4A5E] sm:text-[15px]">
                  {section.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-3.5 space-y-2.5 text-sm leading-relaxed text-[#140A29]">
                    {section.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>

          <section
            aria-label="Privacy and data support contact"
            className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-5 sm:p-8"
          >
            <h2 className="font-display text-lg font-bold text-[#140A29]">
              Need Help With Privacy or Data Removal?
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#544E66]">
              Reach WithBroker Pune (Pune, Maharashtra, India) directly on our official WhatsApp
              helpdesk or visit our contact page. Never share passwords, OTPs, or Meta access tokens
              over chat.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0" />
                <span>WhatsApp {WHATSAPP_NUMBER_DISPLAY}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/contact"
                onClick={(e) => handleLinkClick(e, '/contact')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Contact Page</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Home</span>
              </a>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1. GUIDES INDEX PAGE (/guides)
  // =========================================================================
  if (match.type === 'guides-index') {
    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">Pune Rental Guides</span>
            </nav>

            <h1 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              Pune Rental &amp; Roommate Guides
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              Practical, local advice for tenants, flatmates, students, and property owners in Pune
              — covering area selection, flat inspection checklists, roommate etiquette, and free
              listing best practices.
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {SEO_GUIDES.map((guide) => (
              <article
                key={guide.slug}
                className="flex flex-col rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 transition-all hover:border-[#6B1CD4]/35 hover:shadow-[0_16px_32px_-20px_rgba(95,24,200,0.22)]"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[#6B1CD4]">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pune Rental Guide</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#544E66]">{guide.readTime}</span>
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-[#140A29]">
                  <a
                    href={guide.path}
                    onClick={(e) => handleLinkClick(e, guide.path)}
                    className="hover:text-[#6B1CD4]"
                  >
                    {guide.title}
                  </a>
                </h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#544E66]">
                  {guide.description}
                </p>
                <a
                  href={guide.path}
                  onClick={(e) => handleLinkClick(e, guide.path)}
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#6B1CD4] hover:underline"
                >
                  <span>Read Full Guide</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>

          <section className="mt-12 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8">
            <h2 className="font-display text-lg font-bold text-[#140A29]">
              Browse Live Pune Rental Categories
            </h2>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {SEO_CATEGORY_PAGES.map((cat) => (
                <a
                  key={cat.path}
                  href={cat.path}
                  onClick={(e) => handleLinkClick(e, cat.path)}
                  className="rounded-xl border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3.5 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  {cat.h1}
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. INDIVIDUAL GUIDE ARTICLE (/guides/:slug)
  // =========================================================================
  if (match.type === 'guide') {
    const { guide } = match;
    const otherGuides = SEO_GUIDES.filter((g) => g.slug !== guide.slug).slice(0, 3);

    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <a
                href="/guides"
                onClick={(e) => handleLinkClick(e, '/guides')}
                className="hover:text-[#6B1CD4]"
              >
                Pune Rental Guides
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">{guide.title}</span>
            </nav>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#6B1CD4]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {guide.readTime}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#544E66]">Updated {guide.updatedAt}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#544E66]">Pune, Maharashtra</span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {guide.title}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {guide.intro}
            </p>
          </div>
        </div>

        <article className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
          <div className="space-y-8 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-9">
            {guide.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="font-display text-xl font-bold text-[#140A29]">
                  {section.heading}
                </h2>
                <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#4E4A5E] sm:text-[15px]">
                  {section.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-3 space-y-2 text-sm text-[#140A29]">
                    {section.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]"
                          aria-hidden="true"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            {/* Action Banner inside Guide */}
            <div className="rounded-2xl border border-[#6B1CD4]/15 bg-[#F7F3FF] p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#140A29]">
                Ready to Explore Verified Pune Listings?
              </h2>
              <p className="mt-1.5 text-sm text-[#544E66]">
                Compare live 1RK, 1BHK, and 2BHK flats or connect with verified roommates across
                Pune on WithBroker.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href="/flats-for-rent-in-pune"
                  onClick={(e) => handleLinkClick(e, '/flats-for-rent-in-pune')}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 text-xs font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
                >
                  <span>Browse Pune Flats</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <a
                  href="/roommates-in-pune"
                  onClick={(e) => handleLinkClick(e, '/roommates-in-pune')}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  <span>Find Roommates</span>
                </a>
                <button
                  type="button"
                  onClick={onOpenPostModal}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-4 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EFE7FF]"
                >
                  <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>List Your Property Free</span>
                </button>
              </div>
            </div>
          </div>

          <FaqAccordion items={guide.faqs} heading="Common Questions" />

          {/* Related Pune Areas & Guides */}
          <section className="mt-10 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#140A29]">
              Explore Mentioned Pune Rental Areas
            </h2>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {guide.relatedAreaSlugs.map((slug) => {
                const area = PUNE_SEO_AREA_MAP.get(slug);
                if (!area) return null;
                const areaPath = `/flats-for-rent-in-${area.slug}-pune`;
                return (
                  <a
                    key={area.slug}
                    href={areaPath}
                    onClick={(e) => handleLinkClick(e, areaPath)}
                    className="rounded-xl border border-[#6B1CD4]/16 bg-[#F9F7FD] px-3.5 py-2 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                  >
                    Flats in {area.name}
                  </a>
                );
              })}
            </div>

            <h3 className="mt-6 font-display text-sm font-bold text-[#140A29]">
              More Pune Rental Guides
            </h3>
            <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {otherGuides.map((g) => (
                <li key={g.slug}>
                  <a
                    href={g.path}
                    onClick={(e) => handleLinkClick(e, g.path)}
                    className="block rounded-xl border border-[#6B1CD4]/12 bg-[#FAF8FE] p-3 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                  >
                    {g.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </article>
      </div>
    );
  }

  // =========================================================================
  // 3. OWNER & POST-ROOMMATE LANDING PAGES (/list-your-property-in-pune, /post-roommate-requirement-pune)
  // =========================================================================
  if (
    match.type === 'category' &&
    (match.category.kind === 'owner' || match.category.kind === 'post-roommate')
  ) {
    const isOwner = match.category.kind === 'owner';

    return (
      <div className="bg-[#F9F7FD] pb-16">
        <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]">
              <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
                Home
              </a>
              <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
              <span className="font-semibold text-[#140A29]">{match.category.h1}</span>
            </nav>

            <h1 className="max-w-3xl font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
              {match.category.h1}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
              {match.category.intro}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {isOwner ? (
                <button
                  type="button"
                  onClick={onOpenPostModal}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-6 py-2.5 text-sm font-bold text-white shadow-[0_12px_28px_-10px_rgba(107,28,212,0.52)] hover:from-[#6B1CD4] hover:to-[#4E11A8]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>List Your Flat Free Now</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenPostRoommate()}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-6 py-2.5 text-sm font-bold text-white shadow-[0_12px_28px_-10px_rgba(107,28,212,0.52)] hover:from-[#6B1CD4] hover:to-[#4E11A8]"
                >
                  <BedDouble className="h-4 w-4" aria-hidden="true" />
                  <span>Post Roommate Vacancy Free</span>
                </button>
              )}

              <a
                href={isOwner ? '/flats-for-rent-in-pune' : '/roommates-in-pune'}
                onClick={(e) =>
                  handleLinkClick(e, isOwner ? '/flats-for-rent-in-pune' : '/roommates-in-pune')
                }
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#6B1CD4]/25 bg-white px-5 py-2.5 text-sm font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>{isOwner ? 'Browse Live Pune Flats' : 'Browse Active Roommates'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
          {/* 3-Step Process */}
          <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-[#6B1CD4]/12 bg-white p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5EFFD] text-[#6B1CD4]">
                <Home className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-base font-bold text-[#140A29]">
                1. Submit Details in 2 Minutes
              </h2>
              <p className="mt-1.5 text-sm text-[#544E66]">
                {isOwner
                  ? 'Add flat type (1RK, 1BHK, 2BHK, 3BHK), Pune locality, monthly rent, security deposit, and up to 8 real apartment photos with no login required.'
                  : 'Enter your room type, per-person rent, deposit, preferred gender, furnishing, and joining date in under two minutes.'}
              </p>
            </div>
            <div className="rounded-2xl border border-[#6B1CD4]/12 bg-white p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5EFFD] text-[#6B1CD4]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-base font-bold text-[#140A29]">
                2. Quality Review &amp; Privacy Protection
              </h2>
              <p className="mt-1.5 text-sm text-[#544E66]">
                Every submission is reviewed before publishing so tenants see accurate pricing while
                your personal phone number stays protected from scrapers.
              </p>
            </div>
            <div className="rounded-2xl border border-[#6B1CD4]/12 bg-white p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5EFFD] text-[#6B1CD4]">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-base font-bold text-[#140A29]">
                3. Connect via Direct Link &amp; WhatsApp
              </h2>
              <p className="mt-1.5 text-sm text-[#544E66]">
                Approved listings receive a dedicated withbrokers.in page with rich WhatsApp photo
                previews and appear in Pune search results automatically.
              </p>
            </div>
          </section>

          {/* Supported Pune Areas */}
          <section className="mt-10 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8">
            <h2 className="font-display text-xl font-bold text-[#140A29]">
              Pune Areas Covered on WithBroker
            </h2>
            <p className="mt-1.5 text-sm text-[#544E66]">
              Submit flats or roommate requirements anywhere in Pune &amp; PCMC — including all high-demand
              IT and student hubs below.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {PUNE_SEO_AREAS.map((area) => {
                const target = isOwner
                  ? `/flats-for-rent-in-${area.slug}-pune`
                  : `/roommates-in-${area.slug}-pune`;
                return (
                  <a
                    key={area.slug}
                    href={target}
                    onClick={(e) => handleLinkClick(e, target)}
                    className="rounded-xl border border-[#6B1CD4]/14 bg-[#F9F7FD] px-3 py-1.5 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                  >
                    {area.name}
                  </a>
                );
              })}
            </div>
          </section>

          <FaqAccordion items={match.category.faqs} />
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. LOCATION PAGES & CATEGORY LISTING PAGES (Flats / Rooms / Roommates)
  // =========================================================================
  const isLocation = match.type === 'location';
  const locationCopy = isLocation ? buildLocationSeoCopy(match.area, match.variant) : null;

  const isRoommatePrimary =
    (isLocation && (match.variant === 'roommates' || match.variant === 'shared-room')) ||
    (match.type === 'category' && match.category.kind === 'roommates');

  const baseProperties = useMemo(() => {
    let list = availableProperties;
    if (isLocation) {
      list = list.filter((p) => propertyMatchesSeoArea(p, match.area));
      if (match.variant === 'rooms') {
        const only1rk = list.filter((p) => p.propertyType === '1RK');
        list = only1rk.length > 0 ? only1rk : list;
      }
    } else if (match.type === 'category' && match.category.filterPropertyType) {
      list = list.filter((p) => p.propertyType === match.category.filterPropertyType);
    }
    return list;
  }, [availableProperties, isLocation, match]);

  const filteredProperties = useMemo(() => {
    return baseProperties.filter((p) => {
      if (typeFilter !== 'all' && p.propertyType !== typeFilter) return false;
      if (furnishingFilter !== 'all' && p.furnishing !== furnishingFilter) return false;
      if (maxRentFilter !== null && p.monthlyRent > maxRentFilter) return false;
      return true;
    });
  }, [baseProperties, typeFilter, furnishingFilter, maxRentFilter]);

  const baseRoommates = useMemo(() => {
    let list = allRoommates;
    if (isLocation) {
      list = list.filter((r) => roommateMatchesSeoArea(r, match.area));
    }
    return list;
  }, [allRoommates, isLocation, match]);

  const filteredRoommates = useMemo(() => {
    return baseRoommates.filter((r) => {
      if (genderFilter !== 'all' && r.preferredGender !== genderFilter && r.preferredGender !== 'Any') {
        return false;
      }
      if (maxRentFilter !== null && r.rent > maxRentFilter) return false;
      return true;
    });
  }, [baseRoommates, genderFilter, maxRentFilter]);

  // Nearby fallback listings when a location page currently has 0 local listings
  const nearbyFallbackProperties = useMemo(() => {
    if (!isLocation || baseProperties.length > 0) return [];
    const nearbySet = new Set(match.area.nearbySlugs);
    const nearby = availableProperties.filter((p) =>
      match.area.nearbySlugs.some((slug) => {
        const area = PUNE_SEO_AREA_MAP.get(slug);
        return area ? propertyMatchesSeoArea(p, area) : false;
      })
    );
    if (nearby.length > 0) return nearby.slice(0, 6);
    if (nearbySet.size > 0) return availableProperties.slice(0, 6);
    return availableProperties.slice(0, 6);
  }, [availableProperties, baseProperties.length, isLocation, match]);

  const h1Text = isLocation ? locationCopy!.h1 : match.category.h1;
  const introText = isLocation ? match.area.intro : match.category.intro;
  const faqs = isLocation ? match.area.faqs : match.category.faqs;

  return (
    <div className="bg-[#F9F7FD] pb-16">
      {/* Header Banner */}
      <div className="border-b border-[#6B1CD4]/10 bg-gradient-to-br from-[#F7F3FF] via-[#F2ECFE] to-[#EAE0FC]">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-11">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#544E66]"
          >
            <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#6B1CD4]">
              Home
            </a>
            <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
            {isLocation ? (
              <>
                <a
                  href={isRoommatePrimary ? '/roommates-in-pune' : '/flats-for-rent-in-pune'}
                  onClick={(e) =>
                    handleLinkClick(
                      e,
                      isRoommatePrimary ? '/roommates-in-pune' : '/flats-for-rent-in-pune'
                    )
                  }
                  className="hover:text-[#6B1CD4]"
                >
                  {isRoommatePrimary ? 'Roommates in Pune' : 'Flats for Rent in Pune'}
                </a>
                <ChevronRight className="h-3.5 w-3.5 text-[#9B8FB8]" aria-hidden="true" />
                <span className="font-semibold text-[#140A29]">{match.area.name}</span>
              </>
            ) : (
              <span className="font-semibold text-[#140A29]">{match.category.h1}</span>
            )}
          </nav>

          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              {isLocation && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B1CD4]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {match.area.name} · {match.area.zone}, Pune
                  </span>
                </p>
              )}
              <h1 className="mt-1.5 font-display text-3xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-4xl">
                {h1Text}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#4E4A5E] sm:text-base">
                {introText}
              </p>
              {isLocation && (
                <p className="mt-2 text-xs leading-relaxed text-[#544E66] sm:text-sm">
                  <strong className="text-[#140A29]">Connectivity:</strong> {match.area.commuteNote}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4]/22 bg-white px-4 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All Pune Listings</span>
              </a>
              <button
                type="button"
                onClick={isRoommatePrimary ? () => onOpenPostRoommate() : onOpenPostModal}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 text-xs font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isRoommatePrimary ? 'Post Roommate Vacancy' : 'List Your Flat Free'}
                </span>
              </button>
            </div>
          </div>

          {/* Location Variant Tabs (Flats / Rooms / Roommates) */}
          {isLocation && (
            <div className="mt-6 flex flex-wrap gap-2">
              {[
                {
                  variant: 'flats',
                  label: `Flats in ${match.area.name}`,
                  path: `/flats-for-rent-in-${match.area.slug}-pune`,
                },
                {
                  variant: 'rooms',
                  label: `Rooms & 1RK in ${match.area.name}`,
                  path: `/rooms-for-rent-in-${match.area.slug}-pune`,
                },
                {
                  variant: 'roommates',
                  label: `Roommates in ${match.area.name}`,
                  path: `/roommates-in-${match.area.slug}-pune`,
                },
              ].map((tab) => {
                const active = match.variant === tab.variant;
                return (
                  <a
                    key={tab.path}
                    href={tab.path}
                    onClick={(e) => handleLinkClick(e, tab.path)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#6B1CD4] text-white shadow-xs'
                        : 'border border-[#6B1CD4]/18 bg-white text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]'
                    }`}
                  >
                    {tab.label}
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        {/* Live Filter Bar */}
        {!isRoommatePrimary ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6B1CD4]/12 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="seo-type-filter" className="sr-only">
                Property Type
              </label>
              <select
                id="seo-type-filter"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | PropertyType)}
                className="h-9 rounded-lg border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3 text-xs font-semibold text-[#140A29]"
              >
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'all' ? 'All Flat Types' : t}
                  </option>
                ))}
              </select>

              <label htmlFor="seo-furnishing-filter" className="sr-only">
                Furnishing
              </label>
              <select
                id="seo-furnishing-filter"
                value={furnishingFilter}
                onChange={(e) => setFurnishingFilter(e.target.value as 'all' | FurnishingStatus)}
                className="h-9 rounded-lg border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3 text-xs font-semibold text-[#140A29]"
              >
                {FURNISHING_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f === 'all' ? 'Any Furnishing' : f}
                  </option>
                ))}
              </select>

              <label htmlFor="seo-rent-filter" className="sr-only">
                Max Monthly Rent
              </label>
              <select
                id="seo-rent-filter"
                value={maxRentFilter ?? ''}
                onChange={(e) => setMaxRentFilter(e.target.value ? Number(e.target.value) : null)}
                className="h-9 rounded-lg border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3 text-xs font-semibold text-[#140A29]"
              >
                <option value="">Any Budget</option>
                <option value="12000">Up to ₹12,000</option>
                <option value="18000">Up to ₹18,000</option>
                <option value="25000">Up to ₹25,000</option>
                <option value="35000">Up to ₹35,000</option>
              </select>
            </div>
            <p className="text-xs font-medium text-[#544E66] tabular-nums">
              Showing <strong className="text-[#140A29]">{filteredProperties.length}</strong>{' '}
              available {filteredProperties.length === 1 ? 'listing' : 'listings'}
            </p>
          </div>
        ) : (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6B1CD4]/12 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'Male', 'Female'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenderFilter(g)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    genderFilter === g
                      ? 'bg-[#6B1CD4] text-white'
                      : 'border border-[#6B1CD4]/18 bg-[#F9F7FD] text-[#140A29] hover:border-[#6B1CD4]'
                  }`}
                >
                  {g === 'all' ? 'All Gender' : `${g} Roommate`}
                </button>
              ))}
            </div>
            <p className="text-xs font-medium text-[#544E66] tabular-nums">
              Showing <strong className="text-[#140A29]">{filteredRoommates.length}</strong> active
              roommate {filteredRoommates.length === 1 ? 'vacancy' : 'vacancies'}
            </p>
          </div>
        )}

        {/* Primary Listings Section */}
        {!isRoommatePrimary ? (
          filteredProperties.length > 0 ? (
            <section aria-label="Available rental listings">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredProperties.map((property) => (
                  <PropertyCard
                    key={property.id}
                    property={property}
                    isSaved={savedIds.includes(property.id)}
                    onToggleSave={onToggleSave}
                    onViewDetails={onViewProperty}
                    onShare={onShareProperty}
                  />
                ))}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-8 text-center">
              <Building2 className="mx-auto h-9 w-9 text-[#6B1CD4]/60" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold text-[#140A29]">
                {isLocation
                  ? `No live flats currently listed in ${match.area.name}`
                  : 'No live flats match your current filters'}
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[#544E66]">
                {isLocation
                  ? `We only display verified, currently available apartments — never placeholder or fake listings. If you have a flat in ${match.area.name}, list it free or browse live flats in nearby Pune areas below.`
                  : 'Try resetting your filters above or browse all available Pune rental flats.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenPostModal}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 text-xs font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>List a Flat Here Free</span>
                </button>
                <a
                  href="/flats-for-rent-in-pune"
                  onClick={(e) => handleLinkClick(e, '/flats-for-rent-in-pune')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4]/22 bg-white px-4 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                >
                  <span>View All Available Pune Flats</span>
                </a>
              </div>
            </section>
          )
        ) : filteredRoommates.length > 0 ? (
          <section aria-label="Active roommate vacancies">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredRoommates.map((item) => {
                const genderHeadline =
                  item.preferredGender === 'Any'
                    ? 'Roommate'
                    : `${item.preferredGender} Roommate`;
                const headline = `${item.peopleRequired} ${genderHeadline}${item.peopleRequired > 1 ? 's' : ''} Required · ${item.roomType}`;
                const detailHref = `/roommate/${encodeURIComponent(item.listingCode)}`;
                return (
                  <article
                    key={item.listingCode}
                    className="flex flex-col overflow-hidden rounded-2xl border border-[#6B1CD4]/12 bg-white transition-all hover:border-[#6B1CD4]/36 hover:shadow-[0_18px_36px_-20px_rgba(95,24,200,0.22)]"
                  >
                    <a
                      href={detailHref}
                      onClick={(e) => {
                        e.preventDefault();
                        onViewRoommate(item);
                      }}
                      className="relative block h-44 w-full overflow-hidden bg-[#F1EBFC]"
                    >
                      {item.images[0] ? (
                        <SafeImage
                          src={item.images[0]}
                          alt={`${headline} in ${item.location}, Pune`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col justify-end bg-gradient-to-br from-[#F7F2FF] to-[#EDE2FF] p-5">
                          <span className="text-xs font-semibold text-[#6B1CD4]">
                            {item.flatOccupancy} · {item.furnishing}
                          </span>
                          <p className="mt-1 font-display text-base font-bold text-[#140A29]">
                            {headline}
                          </p>
                        </div>
                      )}
                    </a>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-xl font-bold text-[#140A29] tabular-nums">
                          {formatINR(item.rent)}
                          <span className="text-xs font-medium text-[#544E66]">/person</span>
                        </span>
                        <span className="text-[11px] font-medium text-[#7A7190] tabular-nums">
                          {item.listingCode}
                        </span>
                      </div>
                      <a
                        href={detailHref}
                        onClick={(e) => {
                          e.preventDefault();
                          onViewRoommate(item);
                        }}
                        className="mt-1.5 text-left"
                      >
                        <h3 className="font-display text-base font-bold text-[#140A29] hover:text-[#6B1CD4]">
                          {headline}
                        </h3>
                      </a>
                      <p className="mt-1 text-xs text-[#544E66]">{item.location}</p>
                      <p className="mt-2 text-xs text-[#544E66]">
                        Joining {formatRoommateDate(item.availableFrom)} · Deposit{' '}
                        {item.deposit > 0 ? formatINR(item.deposit) : 'None'}
                      </p>
                      <div className="mt-auto flex items-center gap-2 pt-4">
                        <a
                          href={detailHref}
                          onClick={(e) => {
                            e.preventDefault();
                            onViewRoommate(item);
                          }}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-[#6B1CD4]/20 bg-white px-3 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                        >
                          View Details
                        </a>
                        {(() => {
                          const contact = getRoommatePrimaryContactUrl(item);
                          if (contact.url) {
                            return (
                              <a
                                href={contact.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={
                                  contact.isDirect
                                    ? `Send WhatsApp directly to ${item.posterFirstName}'s posted flat number`
                                    : 'Message WithBroker WhatsApp about this New Flat'
                                }
                                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs font-semibold text-white hover:bg-[#15803D]"
                              >
                                <WhatsAppIcon className="h-3.5 w-3.5 text-white" />
                                <span>WhatsApp</span>
                              </a>
                            );
                          }
                          return (
                            <span
                              title="Room partner's direct WhatsApp number has not been synced yet"
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2 text-[11px] font-semibold text-amber-800"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5 text-amber-700" />
                              <span>WA Pending</span>
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-[#6B1CD4]/14 bg-white p-8 text-center">
            <Users className="mx-auto h-9 w-9 text-[#6B1CD4]/60" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#140A29]">
              {isLocation
                ? `No active roommate vacancies in ${match.area.name} right now`
                : 'No roommate vacancies match this filter'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#544E66]">
              Have a vacant bedroom or looking for a flatmate? Post your requirement free and let
              interested flatmates connect with you directly on WhatsApp &amp; call.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onOpenPostRoommate()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 text-xs font-semibold text-white hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>Post Roommate Vacancy Free</span>
              </button>
              <a
                href="/roommates-in-pune"
                onClick={(e) => handleLinkClick(e, '/roommates-in-pune')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#6B1CD4]/22 bg-white px-4 text-xs font-semibold text-[#140A29] hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
              >
                <span>Browse All Pune Roommates</span>
              </a>
            </div>
          </section>
        )}

        {/* Nearby Live Pune Flats when an Area Page has 0 Local Flats */}
        {nearbyFallbackProperties.length > 0 && (
          <section className="mt-10" aria-label="Nearby Pune rental flats">
            <h2 className="font-display text-xl font-bold text-[#140A29]">
              Available Flats in Nearby Pune Areas
            </h2>
            <p className="mt-1 text-sm text-[#544E66]">
              Explore verified currently available rental properties nearby while new{' '}
              {isLocation ? match.area.name : 'local'} listings are added.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {nearbyFallbackProperties.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  isSaved={savedIds.includes(property.id)}
                  onToggleSave={onToggleSave}
                  onViewDetails={onViewProperty}
                  onShare={onShareProperty}
                />
              ))}
            </div>
          </section>
        )}

        {/* Local Landmarks & Nearby Pune Areas Internal Linking */}
        {isLocation && (
          <section className="mt-12 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8">
            <h2 className="font-display text-xl font-bold text-[#140A29]">
              Key Landmarks &amp; Nearby Rental Areas Around {match.area.name}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {match.area.landmarks.map((lm) => (
                <span
                  key={lm}
                  className="rounded-lg border border-[#6B1CD4]/14 bg-[#F9F7FD] px-3 py-1 text-xs font-medium text-[#4E4A5E]"
                >
                  {lm}
                </span>
              ))}
            </div>

            <h3 className="mt-6 font-display text-sm font-bold text-[#140A29]">
              Explore Nearby Pune Localities
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {match.area.nearbySlugs.map((slug) => {
                const nearby = PUNE_SEO_AREA_MAP.get(slug);
                if (!nearby) return null;
                const href = isRoommatePrimary
                  ? `/roommates-in-${nearby.slug}-pune`
                  : `/flats-for-rent-in-${nearby.slug}-pune`;
                return (
                  <a
                    key={nearby.slug}
                    href={href}
                    onClick={(e) => handleLinkClick(e, href)}
                    className="rounded-xl border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3.5 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                  >
                    {isRoommatePrimary
                      ? `Roommates in ${nearby.name}`
                      : `Flats in ${nearby.name}`}
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {/* Category Related Links */}
        {match.type === 'category' && match.category.relatedPaths.length > 0 && (
          <section className="mt-12 rounded-2xl border border-[#6B1CD4]/12 bg-white p-6 sm:p-8">
            <h2 className="font-display text-lg font-bold text-[#140A29]">
              Related Pune Rental Pages &amp; Guides
            </h2>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {match.category.relatedPaths.map((relPath) => {
                const cat = SEO_CATEGORY_MAP.get(relPath);
                const guide = SEO_GUIDES.find((g) => g.path === relPath);
                const label = cat?.h1 || guide?.title || relPath;
                return (
                  <a
                    key={relPath}
                    href={relPath}
                    onClick={(e) => handleLinkClick(e, relPath)}
                    className="rounded-xl border border-[#6B1CD4]/18 bg-[#F9F7FD] px-3.5 py-2 text-xs font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4]"
                  >
                    {label}
                  </a>
                );
              })}
            </div>
          </section>
        )}

        <FaqAccordion items={faqs} />
      </div>
    </div>
  );
};

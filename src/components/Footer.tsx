import React from 'react';
import { ExternalLink, Instagram, MapPin, PhoneCall } from 'lucide-react';
import {
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  WHATSAPP_COMMUNITY_URL,
  WHATSAPP_NUMBER_DISPLAY,
  WITHBROKER_LOGO_URL,
} from '../data/properties';
import { PUNE_SEO_AREAS, SEO_GUIDES } from '../data/seoCatalog';
import { buildGeneralWhatsAppUrl } from '../utils/propertyLogic';

interface FooterProps {
  onResetHome: () => void;
  onOpenPostModal: () => void;
  onOpenPostRoommate: () => void;
  onOpenMyRoommates: () => void;
  onOpenContactModal: () => void;
  onOpenAdmin: () => void;
  onNavigatePath?: (path: string) => void;
}

const FOOTER_CATEGORY_LINKS = [
  { label: 'Flats for Rent in Pune', path: '/flats-for-rent-in-pune' },
  { label: '1BHK Flats in Pune', path: '/1bhk-flats-for-rent-in-pune' },
  { label: '2BHK Flats in Pune', path: '/2bhk-flats-for-rent-in-pune' },
  { label: 'Rooms & 1RK in Pune', path: '/rooms-for-rent-in-pune' },
  { label: 'Roommates in Pune', path: '/roommates-in-pune' },
  { label: 'Shared Rooms in Pune', path: '/shared-rooms-in-pune' },
  { label: 'Room Partner in Pune', path: '/room-partner-in-pune' },
  { label: 'List Your Property Free', path: '/list-your-property-in-pune' },
  { label: 'Post Roommate Vacancy', path: '/post-roommate-requirement-pune' },
];

export const Footer: React.FC<FooterProps> = ({
  onResetHome,
  onOpenPostModal,
  onOpenPostRoommate,
  onOpenMyRoommates,
  onOpenContactModal,
  onOpenAdmin,
  onNavigatePath,
}) => {
  const scrollToSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (onNavigatePath) {
      onNavigatePath('/');
    }
  };

  const handlePathLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!onNavigatePath) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <footer className="border-t border-[#8B5CF6]/20 bg-[#140928] text-white">
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-8 sm:px-6 sm:pt-14">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div>
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onResetHome();
              }}
              aria-label="WithBroker Home"
              className="inline-flex items-center rounded-xl bg-white px-3 py-2 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <img
                src={WITHBROKER_LOGO_URL}
                alt="WithBroker Pune — Rent, Search, Connect"
                width={136}
                height={32}
                className="h-8 w-auto object-contain"
              />
            </a>
            <p className="mt-4 text-xs leading-relaxed text-[#D6CBEB]">
              WithBroker Pune (www.withbrokers.in) — property rental and roommate discovery across
              Pune, Maharashtra with transparent rent, deposit, and direct WhatsApp connect.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-wider text-[#B6A5DB] uppercase">
              Explore
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-[#EAE2FA]">
              <li>
                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onResetHome();
                  }}
                  className="transition-colors hover:text-white"
                >
                  Home
                </a>
              </li>
              <li>
                <a
                  href="/flats-for-rent-in-pune"
                  onClick={(e) => handlePathLink(e, '/flats-for-rent-in-pune')}
                  className="transition-colors hover:text-white"
                >
                  Find Flats in Pune
                </a>
              </li>
              <li>
                <a
                  href="/roommates-in-pune"
                  onClick={(e) => handlePathLink(e, '/roommates-in-pune')}
                  className="transition-colors hover:text-white"
                >
                  Find a Roommate
                </a>
              </li>
              <li>
                <a
                  href="/about"
                  onClick={(e) => handlePathLink(e, '/about')}
                  className="transition-colors hover:text-white"
                >
                  About Us
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={(e) => handlePathLink(e, '/contact')}
                  className="transition-colors hover:text-white"
                >
                  Contact Us
                </a>
              </li>
              <li>
                <a
                  href="/faq"
                  onClick={(e) => handlePathLink(e, '/faq')}
                  className="transition-colors hover:text-white"
                >
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          {/* Post & Manage */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-wider text-[#B6A5DB] uppercase">
              Listings
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-[#EAE2FA]">
              <li>
                <a
                  href="/list-your-property-in-pune"
                  onClick={(e) => {
                    if (onNavigatePath) {
                      handlePathLink(e, '/list-your-property-in-pune');
                    } else {
                      e.preventDefault();
                      onOpenPostModal();
                    }
                  }}
                  className="transition-colors hover:text-white"
                >
                  List Your Property Free
                </a>
              </li>
              <li>
                <a
                  href="/post-roommate-requirement-pune"
                  onClick={(e) => {
                    if (onNavigatePath) {
                      handlePathLink(e, '/post-roommate-requirement-pune');
                    } else {
                      e.preventDefault();
                      onOpenPostRoommate();
                    }
                  }}
                  className="transition-colors hover:text-white"
                >
                  Post Roommate Vacancy
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenMyRoommates}
                  className="text-left transition-colors hover:text-white"
                >
                  My Roommate Listings
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('flats')}
                  className="text-left text-[#D6CBEB] transition-colors hover:text-white"
                >
                  Browse Verified Flats
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-left text-[#B6A5DB] transition-colors hover:text-white"
                >
                  Admin Dashboard
                </button>
              </li>
            </ul>
          </div>

          {/* Contact & Community */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-wider text-[#B6A5DB] uppercase">
              Contact
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-[#EAE2FA]">
              <li>
                <a
                  href={buildGeneralWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 font-medium text-white tabular-nums transition-colors hover:text-[#D5B6FF]"
                >
                  <PhoneCall className="h-4 w-4 text-[#B6A5DB]" aria-hidden="true" />
                  <span>{WHATSAPP_NUMBER_DISPLAY}</span>
                </a>
              </li>
              <li className="flex items-start gap-2 text-xs leading-relaxed text-[#D6CBEB]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#B6A5DB]" aria-hidden="true" />
                <span>Pune, Maharashtra, India</span>
              </li>
              <li>
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#EAE2FA] transition-colors hover:text-white"
                >
                  <Instagram className="h-4 w-4 text-[#B6A5DB]" aria-hidden="true" />
                  <span>Instagram ({INSTAGRAM_HANDLE})</span>
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenContactModal}
                  className="text-left text-xs font-medium text-[#D5B6FF] transition-colors hover:text-white hover:underline"
                >
                  Send Rental Enquiry →
                </button>
              </li>
            </ul>

            <a
              href={WHATSAPP_COMMUNITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_8px_18px_-8px_rgba(124,42,232,0.55)] transition-all hover:from-[#6B1CD4] hover:to-[#4E11A8]"
            >
              <span>Join WhatsApp Group</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Crawlable Pune Local SEO Directory & Rental Guides */}
        <div className="mt-10 grid grid-cols-1 gap-6 border-t border-white/10 pt-7 lg:grid-cols-3">
          <div>
            <h3 className="font-display text-[11px] font-bold tracking-wider text-[#B6A5DB] uppercase">
              Flats for Rent in Pune Areas
            </h3>
            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[#D6CBEB]">
              {PUNE_SEO_AREAS.map((area) => (
                <a
                  key={area.slug}
                  href={`/flats-for-rent-in-${area.slug}-pune`}
                  onClick={(e) => handlePathLink(e, `/flats-for-rent-in-${area.slug}-pune`)}
                  className="transition-colors hover:text-white hover:underline"
                >
                  {area.name}
                </a>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-display text-[11px] font-bold tracking-wider text-[#B6A5DB] uppercase">
              Rentals &amp; Roommates
            </h3>
            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[#D6CBEB]">
              {FOOTER_CATEGORY_LINKS.map((item) => (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => handlePathLink(e, item.path)}
                  className="transition-colors hover:text-white hover:underline"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-display text-[11px] font-bold tracking-wider text-[#B6A5DB] uppercase">
              Pune Rental Guides
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-xs text-[#D6CBEB]">
              {SEO_GUIDES.map((guide) => (
                <li key={guide.slug}>
                  <a
                    href={guide.path}
                    onClick={(e) => handlePathLink(e, guide.path)}
                    className="transition-colors hover:text-white hover:underline"
                  >
                    {guide.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Legal & Tagline Strip */}
        <div className="mt-8 border-t border-white/12 pt-5 pb-14 text-xs text-[#B6A5DB] sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:pb-0">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-2">
            <p>© 2026 WithBroker Pune (www.withbrokers.in). All Rights Reserved.</p>
            <nav aria-label="Legal and compliance" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[#D6CBEB]">
              <a
                href="/privacy-policy"
                onClick={(e) => handlePathLink(e, '/privacy-policy')}
                className="transition-colors hover:text-white hover:underline"
              >
                Privacy Policy
              </a>
              <a
                href="/terms"
                onClick={(e) => handlePathLink(e, '/terms')}
                className="transition-colors hover:text-white hover:underline"
              >
                Terms of Service
              </a>
              <a
                href="/data-deletion"
                onClick={(e) => handlePathLink(e, '/data-deletion')}
                className="transition-colors hover:text-white hover:underline"
              >
                Data Deletion
              </a>
            </nav>
          </div>
          <p className="mt-3 font-medium tracking-wider text-[#E4D9F7] sm:mt-0">
            RENT · SEARCH · CONNECT
          </p>
        </div>
      </div>
    </footer>
  );
};

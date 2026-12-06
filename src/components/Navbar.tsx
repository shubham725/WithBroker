import React, { useEffect, useState } from 'react';
import {
  Building2,
  Compass,
  HelpCircle,
  Home,
  LayoutDashboard,
  Menu,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { WHATSAPP_NUMBER_DISPLAY, WITHBROKER_LOGO_URL } from '../data/properties';
import { buildGeneralWhatsAppUrl } from '../utils/propertyLogic';
import { WhatsAppIcon } from './WhatsAppButton';

interface NavbarProps {
  onOpenPostModal: () => void;
  onOpenPostRoommate: () => void;
  onOpenMyRoommates: () => void;
  onOpenContactModal: () => void;
  onOpenAdmin: () => void;
  onResetHome: () => void;
  onNavigateSection?: (sectionId: string) => void;
  onNavigatePath?: (path: string) => void;
  activePath?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenPostModal,
  onOpenPostRoommate,
  onOpenMyRoommates,
  onOpenContactModal,
  onOpenAdmin,
  onResetHome,
  onNavigateSection,
  onNavigatePath,
  activePath = '/',
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileMenuOpen]);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (onNavigateSection) {
      onNavigateSection(sectionId);
    } else {
      onResetHome();
    }
  };

  const handleAction = (fn: () => void) => {
    setMobileMenuOpen(false);
    fn();
  };

  const navigateOrScroll = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    fallbackSection?: string,
    fallbackAction?: () => void
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setMobileMenuOpen(false);
    if (onNavigatePath) {
      onNavigatePath(path);
    } else if (fallbackSection) {
      scrollToSection(fallbackSection);
    } else if (fallbackAction) {
      fallbackAction();
    }
  };

  const normalizedPath = (activePath || '/').toLowerCase();
  const isHomeActive = normalizedPath === '/' || normalizedPath === '';
  const isAboutActive = normalizedPath === '/about';
  const isContactActive = normalizedPath === '/contact';

  return (
    <header className="sticky top-0 z-40 border-b border-[#140A29]/[0.07] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-[72px] sm:px-6 lg:gap-8">
        {/* Zone 1: Brand Logo */}
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            handleAction(onResetHome);
          }}
          aria-label="WithBroker Home"
          className="flex shrink-0 items-center whitespace-nowrap rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4]"
        >
          <img
            src={WITHBROKER_LOGO_URL}
            alt="WithBroker Pune — Rent, Search, Connect"
            width={152}
            height={40}
            className="h-8 w-auto max-w-[146px] object-contain sm:h-9 sm:max-w-none"
          />
        </a>

        {/* Zone 2: Clean Single-Line Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 text-[13.5px] font-medium text-[#3F3A52] lg:flex xl:gap-7"
        >
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              handleAction(onResetHome);
            }}
            className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 transition-colors ${
              isHomeActive
                ? 'bg-[#F4EEFE] font-semibold text-[#6B1CD4]'
                : 'hover:text-[#6B1CD4]'
            }`}
          >
            Home
          </a>
          <a
            href="/flats-for-rent-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              scrollToSection('flats');
            }}
            className="whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-[#6B1CD4]"
          >
            Available Flats
          </a>
          <a
            href="/#areas"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              scrollToSection('areas');
            }}
            className="whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-[#6B1CD4]"
          >
            Areas
          </a>
          <a
            href="/roommates-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              scrollToSection('roommates');
            }}
            className="whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-[#6B1CD4]"
          >
            Roommates
          </a>
          <a
            href="/about"
            onClick={(e) => navigateOrScroll(e, '/about', 'about')}
            className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 transition-colors ${
              isAboutActive
                ? 'bg-[#F4EEFE] font-semibold text-[#6B1CD4]'
                : 'hover:text-[#6B1CD4]'
            }`}
          >
            About
          </a>
          <a
            href="/contact"
            onClick={(e) => navigateOrScroll(e, '/contact', undefined, onOpenContactModal)}
            className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 transition-colors ${
              isContactActive
                ? 'bg-[#F4EEFE] font-semibold text-[#6B1CD4]'
                : 'hover:text-[#6B1CD4]'
            }`}
          >
            Contact
          </a>
        </nav>

        {/* Zone 3: Admin + Primary WhatsApp CTA + Mobile Trigger */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            data-testid="navbar-admin-btn"
            onClick={() => handleAction(onOpenAdmin)}
            aria-label="Open WithBroker Admin Dashboard"
            className="hidden h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#140A29]/12 bg-white px-3.5 text-xs font-semibold text-[#3F3A52] transition-colors hover:border-[#6B1CD4]/45 hover:bg-[#FAF7FF] hover:text-[#6B1CD4] sm:inline-flex"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Admin</span>
          </button>

          <a
            href={buildGeneralWhatsAppUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#6B1CD4] px-3.5 text-xs font-semibold text-white shadow-[0_8px_20px_-10px_rgba(107,28,212,0.58)] transition-colors duration-150 hover:bg-[#5814B5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B1CD4] sm:h-10 sm:gap-2.5 sm:px-4"
          >
            <WhatsAppIcon className="h-4 w-4 text-white" />
            <span className="hidden text-left leading-tight sm:inline">
              <span className="block text-[10px] font-medium text-white/80">WhatsApp</span>
              <span className="block text-xs font-bold tabular-nums">
                {WHATSAPP_NUMBER_DISPLAY}
              </span>
            </span>
            <span className="sm:hidden">WhatsApp</span>
          </a>

          <button
            type="button"
            data-testid="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#140A29]/12 bg-white text-[#140A29] transition-colors hover:border-[#6B1CD4]/35 hover:bg-[#F8F6FC] lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Slide-Down Drawer with Backdrop */}
      {mobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-x-0 top-16 bottom-0 z-30 bg-[#140A29]/35 backdrop-blur-[2px] sm:top-[72px] lg:hidden"
          />
          <div
            data-testid="mobile-nav-drawer"
            className="relative z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-[#140A29]/8 bg-white px-4 pt-4 pb-6 shadow-[0_24px_48px_-20px_rgba(20,10,41,0.28)] lg:hidden"
          >
            <div className="space-y-4">
              {/* Primary Navigation Group */}
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#756E87]">
                  Explore Pune Rentals
                </p>
                <div className="space-y-0.5 text-sm font-medium text-[#140A29]">
                  <button
                    type="button"
                    onClick={() => handleAction(onResetHome)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors ${
                      isHomeActive
                        ? 'bg-[#F4EEFE] font-semibold text-[#6B1CD4]'
                        : 'hover:bg-[#F8F6FC]'
                    }`}
                  >
                    <Home className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                    <span>Home</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('flats')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC]"
                  >
                    <Building2 className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                    <span>Available Flats</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('areas')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC]"
                  >
                    <Compass className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                    <span>Top Areas in Pune</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('roommates')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC]"
                  >
                    <Users className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                    <span>Find a Roommate</span>
                  </button>
                </div>
              </div>

              {/* Support & Account Group */}
              <div className="border-t border-[#140A29]/8 pt-3.5">
                <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#756E87]">
                  Account &amp; Support
                </p>
                <div className="space-y-0.5 text-sm font-medium text-[#3F3A52]">
                  <button
                    type="button"
                    onClick={() => handleAction(onOpenMyRoommates)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC] hover:text-[#140A29]"
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#6E6782]" aria-hidden="true" />
                    <span>My Roommate Listings</span>
                  </button>
                  <a
                    href="/about"
                    onClick={(e) => navigateOrScroll(e, '/about', 'about')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC] hover:text-[#140A29]"
                  >
                    <Building2 className="h-4 w-4 text-[#6E6782]" aria-hidden="true" />
                    <span>About WithBroker Pune</span>
                  </a>
                  <a
                    href="/faq"
                    onClick={(e) => navigateOrScroll(e, '/faq')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC] hover:text-[#140A29]"
                  >
                    <HelpCircle className="h-4 w-4 text-[#6E6782]" aria-hidden="true" />
                    <span>FAQ</span>
                  </a>
                  <a
                    href="/contact"
                    onClick={(e) => navigateOrScroll(e, '/contact', undefined, onOpenContactModal)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC] hover:text-[#140A29]"
                  >
                    <MessageCircle className="h-4 w-4 text-[#6E6782]" aria-hidden="true" />
                    <span>Contact &amp; WhatsApp Group</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleAction(onOpenAdmin)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-[#F8F6FC] hover:text-[#140A29]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#6E6782]" aria-hidden="true" />
                    <span>Admin Dashboard</span>
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 gap-2.5 border-t border-[#140A29]/8 pt-4 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleAction(onOpenPostModal)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#6B1CD4] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#5814B5]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Add Your Property Free</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(onOpenPostRoommate)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#140A29]/14 bg-white px-4 text-sm font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:bg-[#FAF7FF] hover:text-[#6B1CD4]"
                >
                  <Users className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                  <span>Post Roommate Vacancy</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </header>
  );
};

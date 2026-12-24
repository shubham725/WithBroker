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

import { WhatsAppIcon } from './WhatsAppButton';

export type DesktopNavSection = 'home' | 'flats' | 'roommates' | 'owners' | 'contact';

interface NavbarProps {
  activeNav?: DesktopNavSection;
  onSelectNav?: (section: DesktopNavSection) => void;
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
  activeNav = 'home',
  onSelectNav,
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
  const isHomeRoute = normalizedPath === '/' || normalizedPath === '';
  const isHomeActive = activeNav === 'home' && isHomeRoute;
  const isFlatsActive =
    (activeNav === 'flats' && !normalizedPath.includes('roommate')) ||
    normalizedPath.includes('flats-for-rent') ||
    normalizedPath.includes('1bhk') ||
    normalizedPath.includes('2bhk');
  const isRoommatesActive =
    activeNav === 'roommates' ||
    normalizedPath.includes('roommate') ||
    normalizedPath.includes('shared-room');
  const isOwnersActive = activeNav === 'owners' || normalizedPath.includes('list-your-property');
  const isContactActive = activeNav === 'contact' || normalizedPath === '/contact';

  const navItemClass = (active: boolean, displayClass = 'inline-flex') =>
    `${displayClass} h-9 shrink-0 items-center whitespace-nowrap rounded-[8px] px-2.5 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] lg:px-3.5 lg:text-[14px] ${
      active
        ? 'bg-[#F4EFFF] font-semibold text-[#7024D8]'
        : 'font-medium text-[#151126] hover:bg-[#F4EFFF]/65 hover:text-[#7024D8]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E8E5ED] bg-white/98 backdrop-blur-sm">
      <div className="mx-auto flex h-[64px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 md:h-[72px] lg:gap-6 lg:px-10">
        {/* Left: Original WithBroker Logo */}
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            if (onSelectNav) onSelectNav('home');
            else handleAction(onResetHome);
          }}
          aria-label="WithBroker Home"
          className="flex shrink-0 items-center whitespace-nowrap rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8]"
        >
          <img
            src={WITHBROKER_LOGO_URL}
            alt="WithBroker — Rent, Search, Connect"
            width={168}
            height={42}
            className="h-[36px] w-auto object-contain sm:h-[38px] md:h-[32px] lg:h-[42px]"
          />
        </a>

        {/* Center: Clean Desktop Navigation with Lavender Active Pill */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-0.5 md:flex lg:gap-2"
        >
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (onSelectNav) onSelectNav('home');
              else handleAction(onResetHome);
            }}
            className={navItemClass(isHomeActive)}
          >
            Home
          </a>

          <a
            href="/flats-for-rent-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (onSelectNav) onSelectNav('flats');
              else scrollToSection('flats');
            }}
            className={navItemClass(isFlatsActive)}
          >
            Find Flats
          </a>

          <a
            href="/roommates-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (onSelectNav) onSelectNav('roommates');
              else scrollToSection('roommates');
            }}
            className={navItemClass(isRoommatesActive)}
          >
            Roommates
          </a>

          <a
            href="#areas"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              scrollToSection('areas');
            }}
            className={navItemClass(false, 'hidden xl:inline-flex')}
          >
            Areas
          </a>

          <a
            href="/list-your-property-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (onSelectNav) onSelectNav('owners');
              handleAction(onOpenPostModal);
            }}
            className={navItemClass(isOwnersActive)}
          >
            For Owners
          </a>

          <a
            href="/contact"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              handleAction(onOpenContactModal);
            }}
            className={navItemClass(isContactActive)}
          >
            Contact
          </a>
        </nav>

        {/* Right: Circular Green WhatsApp Button + Rounded Purple List Property Free Button */}
        <div className="flex shrink-0 items-center gap-2 lg:gap-3">
          <button
            type="button"
            data-testid="navbar-contact-btn"
            onClick={() => handleAction(onOpenContactModal)}
            aria-label={`Contact WithBroker on WhatsApp (${WHATSAPP_NUMBER_DISPLAY})`}
            title={`WhatsApp & Contact ${WHATSAPP_NUMBER_DISPLAY}`}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-white shadow-xs transition-colors duration-150 hover:bg-[#15803D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A] md:inline-flex lg:h-10 lg:w-10"
          >
            <WhatsAppIcon className="h-[18px] w-[18px] lg:h-[20px] lg:w-[20px]" />
          </button>

          <button
            type="button"
            data-testid="navbar-post-free-btn"
            onClick={() => handleAction(onOpenPostModal)}
            className="hidden h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#7024D8] px-3.5 text-[13px] font-semibold text-white shadow-[0_2px_10px_-2px_rgba(112,36,216,0.4)] transition-colors duration-150 hover:bg-[#5B16B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8] md:inline-flex lg:h-10 lg:px-5 lg:text-[14px]"
          >
            <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">List Free</span>
            <span className="hidden lg:inline">List Property Free</span>
          </button>

          <button
            type="button"
            data-testid="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] text-[#151126] transition-colors hover:bg-[#F4EFFF] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-[22px] w-[22px]" />}
          </button>
        </div>
      </div>

      {/* Mobile Slide-Down Drawer with Backdrop */}
      {mobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-x-0 top-[64px] bottom-0 z-30 bg-[#151126]/35 backdrop-blur-[1px] md:hidden"
          />
          <div
            data-testid="mobile-nav-drawer"
            className="relative z-40 max-h-[calc(100dvh-64px)] overflow-y-auto border-t border-[#E8E5ED] bg-white px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] shadow-[0_18px_40px_-20px_rgba(21,17,38,0.28)] md:hidden"
          >
            <div className="space-y-4">
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#4B465A]">
                  Explore Pune Rentals
                </p>
                <div className="space-y-0.5 text-sm font-medium text-[#151126]">
                  <button
                    type="button"
                    onClick={() => handleAction(onResetHome)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors ${
                      isHomeActive
                        ? 'bg-[#F4EFFF] font-semibold text-[#7024D8]'
                        : 'hover:bg-[#F4F2F8]'
                    }`}
                  >
                    <Home className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
                    <span>Home</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectNav) {
                        setMobileMenuOpen(false);
                        onSelectNav('flats');
                      } else {
                        scrollToSection('flats');
                      }
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8]"
                  >
                    <Building2 className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
                    <span>Find Flats</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('areas')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8]"
                  >
                    <Compass className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
                    <span>Top Areas in Pune</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectNav) {
                        setMobileMenuOpen(false);
                        onSelectNav('roommates');
                      } else {
                        scrollToSection('roommates');
                      }
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8]"
                  >
                    <Users className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
                    <span>Roommates</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-[#E8E5ED] pt-3.5">
                <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#4B465A]">
                  Account &amp; Support
                </p>
                <div className="space-y-0.5 text-sm font-medium text-[#4B465A]">
                  <button
                    type="button"
                    onClick={() => handleAction(onOpenMyRoommates)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8] hover:text-[#151126]"
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#4B465A]" aria-hidden="true" />
                    <span>My Roommate Listings</span>
                  </button>
                  <a
                    href="/about"
                    onClick={(e) => navigateOrScroll(e, '/about', 'about')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8] hover:text-[#151126]"
                  >
                    <Building2 className="h-4 w-4 text-[#4B465A]" aria-hidden="true" />
                    <span>About WithBroker Pune</span>
                  </a>
                  <a
                    href="/faq"
                    onClick={(e) => navigateOrScroll(e, '/faq')}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8] hover:text-[#151126]"
                  >
                    <HelpCircle className="h-4 w-4 text-[#4B465A]" aria-hidden="true" />
                    <span>FAQ</span>
                  </a>
                  <a
                    href="/contact"
                    onClick={(e) => navigateOrScroll(e, '/contact', undefined, onOpenContactModal)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8] hover:text-[#151126]"
                  >
                    <MessageCircle className="h-4 w-4 text-[#4B465A]" aria-hidden="true" />
                    <span>Contact &amp; WhatsApp Group</span>
                  </a>
                  <button
                    type="button"
                    data-testid="navbar-admin-btn"
                    onClick={() => handleAction(onOpenAdmin)}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-[#F4F2F8] hover:text-[#151126]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#4B465A]" aria-hidden="true" />
                    <span>Admin Dashboard</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 border-t border-[#E8E5ED] pt-4 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleAction(onOpenPostModal)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#7024D8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5B16B8]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>List Property Free</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(onOpenPostRoommate)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#E8E5ED] bg-white px-4 text-sm font-semibold text-[#151126] transition-colors hover:border-[#7024D8] hover:text-[#7024D8]"
                >
                  <Users className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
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

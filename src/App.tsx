import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, X } from 'lucide-react';
import { BottomSections } from './components/BottomSections';
import { ContactModal } from './components/ContactModal';
import { ExploreAreasSection } from './components/ExploreAreasSection';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { MobileBottomNav, type MobileNavSection } from './components/MobileBottomNav';
import { MyRoommateDashboardModal } from './components/MyRoommateDashboardModal';
import { Navbar, type DesktopNavSection } from './components/Navbar';
import { PostPropertyModal } from './components/PostPropertyModal';
import { PostRoommateModal } from './components/PostRoommateModal';
import { PropertyDetails } from './components/PropertyDetails';
import { PropertyGrid } from './components/PropertyGrid';
import { RoommateBannerSection } from './components/RoommateBannerSection';
import { RoommateDetailModal } from './components/RoommateDetailModal';
import { RoommateSection } from './components/RoommateSection';
import { SeoLandingView } from './components/SeoLandingView';
import { SharePropertyModal } from './components/SharePropertyModal';
import { FloatingWhatsAppButton } from './components/WhatsAppButton';
import { PrivacyNoticeBar } from './components/PrivacyNoticeBar';
import { AuthProvider } from './contexts/AuthContext';
import { pushDataLayerEvent, trackAnalyticsEvent } from './lib/analyticsTracker';
import {
  type SeoLandingMatch,
  propertyMatchesSeoArea,
  roommateMatchesSeoArea,
} from './data/seoCatalog';
import {
  buildDynamicLocalities,
  subscribePublicProperties,
} from './lib/firestoreRepo';
import { subscribePublicRoommates } from './lib/roommateRepo';
import { PropertyListing, SearchFiltersState } from './types/property';
import type {
  PreferredGender,
  PublicRoommateListing,
  RoommateFlatOccupancy,
  RoommateListingRecord,
} from './types/roommate';
import { filterProperties, isPropertyRentedOut } from './utils/propertyLogic';
import {
  buildRoommateShareText,
  buildRoommateShareWhatsAppUrl,
  getPublicRoommateShareUrl,
} from './utils/roommateLogic';
import {
  applyClientDocumentMetadata,
  parseAppRoute,
} from './utils/seoMetadata';
import { captureInstagramVisitIfAttributed } from './utils/instagramAttributionClient';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

const INITIAL_FILTERS: SearchFiltersState = {
  location: 'all',
  propertyType: 'all',
  minRent: null,
  maxRent: null,
  furnishing: 'all',
  submitterRole: 'all',
  onlyAvailable: false,
  sortBy: 'recent',
  onlySaved: false,
};

const SAVED_STORAGE_KEY = 'withbroker-saved-flats';

function readBrowserRoute() {
  if (typeof window === 'undefined') {
    return parseAppRoute('/', '', '');
  }
  return parseAppRoute(
    window.location.pathname,
    window.location.search,
    window.location.hash
  );
}

function WithBrokerAppContent() {
  const initialRoute = useMemo(() => readBrowserRoute(), []);

  const [view, setView] = useState<'public' | 'admin' | 'owner-form'>(() => initialRoute.view);
  const [activeSeoLanding, setActiveSeoLanding] = useState<SeoLandingMatch | null>(
    () => initialRoute.seoPage
  );
  const [requestedPropertyId, setRequestedPropertyId] = useState<string | null>(
    () => initialRoute.propertyId
  );
  const [requestedRoommateId, setRequestedRoommateId] = useState<string | null>(
    () => initialRoute.roommateId
  );
  const [routeNotice, setRouteNotice] = useState<string | null>(() =>
    initialRoute.isUnknownRoute
      ? `We couldn't find "${initialRoute.originalPath}" — showing all available Pune rental flats.`
      : null
  );
  const [allProperties, setAllProperties] = useState<PropertyListing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Roommate Connect live public state
  const [allRoommates, setAllRoommates] = useState<PublicRoommateListing[]>([]);
  const [loadingRoommates, setLoadingRoommates] = useState(true);
  const [selectedRoommate, setSelectedRoommate] = useState<PublicRoommateListing | null>(null);
  const [postRoommateOpen, setPostRoommateOpen] = useState(() =>
    Boolean(initialRoute.openPostRoommateModal)
  );
  const [postRoommatePreset, setPostRoommatePreset] = useState<{
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  } | null>(null);
  const [roommateFilterPreset, setRoommateFilterPreset] = useState<{
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
    ts: number;
  } | null>(null);
  const [editingRoommate, setEditingRoommate] = useState<RoommateListingRecord | null>(null);
  const [myRoommatesOpen, setMyRoommatesOpen] = useState(() =>
    Boolean(initialRoute.openMyRoommatesModal)
  );
  const [userRoommateCache, setUserRoommateCache] = useState<RoommateListingRecord[]>([]);
  const [shareToast, setShareToast] = useState<string | null>(null);

  const [filters, setFilters] = useState<SearchFiltersState>(INITIAL_FILTERS);
  const [selectedProperty, setSelectedProperty] = useState<PropertyListing | null>(null);
  const [shareProperty, setShareProperty] = useState<PropertyListing | null>(null);
  const [postModalOpen, setPostModalOpen] = useState(() => initialRoute.openPostModal);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [desktopNav, setDesktopNav] = useState<DesktopNavSection>('home');
  const [mobileNavSection, setMobileNavSection] = useState<MobileNavSection>('home');
  const [mobileView, setMobileView] = useState<'home' | 'roommates'>('home');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  const [refreshKey, setRefreshKey] = useState(0);

  const triggerPublicRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const showShareToast = useCallback((message: string) => {
    setShareToast(message);
    window.setTimeout(() => {
      setShareToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    setLoadingListings(true);
    setLoadError(null);
    const unsubscribe = subscribePublicProperties(
      (listings) => {
        setAllProperties(listings);
        setLoadError(null);
        setLoadingListings(false);
      },
      () => {
        setLoadingListings(false);
      }
    );
    return () => unsubscribe();
  }, [refreshKey]);

  useEffect(() => {
    setLoadingRoommates(true);
    const unsubscribe = subscribePublicRoommates(
      (listings) => {
        setAllRoommates(listings);
        setLoadingRoommates(false);
      },
      () => {
        setLoadingRoommates(false);
      }
    );
    return () => unsubscribe();
  }, [refreshKey]);

  // Normalize unknown 404 paths gracefully back to "/" on initial load, or scroll to roommates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    captureInstagramVisitIfAttributed();
    if (initialRoute.isUnknownRoute) {
      window.history.replaceState(null, '', '/');
    } else if (initialRoute.scrollToRoommates) {
      window.setTimeout(() => {
        const el = document.getElementById('roommates');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 250);
    }
  }, [initialRoute]);

  // Sync SPA routes (including /property/:id, /admin, /owner-add-property, roommate paths, and 404 fallback)
  useEffect(() => {
    const syncRoute = () => {
      const next = readBrowserRoute();
      setView(next.view);
      setActiveSeoLanding(next.seoPage);
      setRequestedPropertyId(next.propertyId);
      setRequestedRoommateId(next.roommateId);
      if (!next.propertyId) {
        setSelectedProperty(null);
      }
      if (!next.roommateId) {
        setSelectedRoommate(null);
      }
      if (next.openPostModal) {
        setPostModalOpen(true);
      }
      if (next.openPostRoommateModal) {
        setEditingRoommate(null);
        setPostRoommatePreset(null);
        setPostRoommateOpen(true);
      }
      if (next.openMyRoommatesModal) {
        setMyRoommatesOpen(true);
      }
      if (next.scrollToRoommates) {
        const el = document.getElementById('roommates');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (next.isUnknownRoute) {
        setRouteNotice(
          `We couldn't find "${next.originalPath}" — showing all available Pune rental flats.`
        );
        window.history.replaceState(null, '', '/');
      }
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  // Listen for Google Maps Platform demo key quota events
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Persist shortlisted flats locally
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  }, [savedIds]);

  // First-party privacy-safe page view tracking (public site only)
  useEffect(() => {
    if (view !== 'public') return;
    const currentPath =
      activeSeoLanding?.canonicalPath ||
      (typeof window !== 'undefined' ? window.location.pathname : '/');
    void trackAnalyticsEvent('page_view', {
      pagePath: currentPath,
      locality: activeSeoLanding && 'area' in activeSeoLanding ? activeSeoLanding.area.name : '',
    });
  }, [view, activeSeoLanding]);

  // Track public property & roommate detail views
  useEffect(() => {
    if (!selectedProperty || view !== 'public') return;
    void trackAnalyticsEvent('property_view', {
      propertyCode: selectedProperty.propertyCode || selectedProperty.id,
      locality: selectedProperty.locality,
      propertyType: selectedProperty.propertyType,
    });
  }, [selectedProperty, view]);

  useEffect(() => {
    if (!selectedRoommate || view !== 'public') return;
    void trackAnalyticsEvent('roommate_listing_view', {
      propertyCode: selectedRoommate.listingCode,
      locality: selectedRoommate.location,
      propertyType: selectedRoommate.roomType,
    });
    pushDataLayerEvent('roommate_view', {
      listing_code: selectedRoommate.listingCode,
      locality: selectedRoommate.location,
      room_type: selectedRoommate.roomType,
    });
  }, [selectedRoommate, view]);

  // Track search/filter changes when user narrows location, type, or budget
  useEffect(() => {
    if (view !== 'public') return;
    const hasCustomFilter =
      filters.location !== 'all' ||
      filters.propertyType !== 'all' ||
      filters.maxRent !== null ||
      filters.furnishing !== 'all';
    if (!hasCustomFilter) return;
    const timer = window.setTimeout(() => {
      void trackAnalyticsEvent(filters.location !== 'all' ? 'location_search' : 'filter_applied', {
        locality: filters.location !== 'all' ? filters.location : '',
        propertyType: filters.propertyType !== 'all' ? filters.propertyType : '',
        budgetBucket: filters.maxRent ? `<=₹${filters.maxRent}` : '',
      });
      pushDataLayerEvent(filters.location !== 'all' ? 'locality_selected' : 'filter_applied', {
        locality: filters.location !== 'all' ? filters.location : '',
        property_type: filters.propertyType !== 'all' ? filters.propertyType : '',
        budget_bucket: filters.maxRent ? `<=₹${filters.maxRent}` : '',
        furnishing: filters.furnishing !== 'all' ? filters.furnishing : '',
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [filters.location, filters.propertyType, filters.maxRent, filters.furnishing, view]);

  // Resolve /property/:id and ?flat=:id deep links cleanly; redirect gracefully if listing does not exist
  useEffect(() => {
    if (!requestedPropertyId) return;
    const targetLower = requestedPropertyId.trim().toLowerCase();
    const found = allProperties.find(
      (p) =>
        p.propertyCode.toLowerCase() === targetLower ||
        p.id.toLowerCase() === targetLower
    );

    if (found) {
      setSelectedProperty(found);
      setRouteNotice(null);
      if (typeof window !== 'undefined' && window.location.search.includes('flat=')) {
        const canonicalPath = `/property/${encodeURIComponent(found.propertyCode || found.id)}`;
        window.history.replaceState(null, '', canonicalPath);
      }
      return;
    }

    if (!loadingListings) {
      setSelectedProperty(null);
      setRequestedPropertyId(null);
      setRouteNotice(
        `Property "${requestedPropertyId}" is no longer available — browse similar Pune rental flats below.`
      );
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [requestedPropertyId, allProperties, loadingListings]);

  // Resolve /roommate/:code and ?roommate=:code deep links cleanly; redirect gracefully if listing does not exist
  useEffect(() => {
    if (!requestedRoommateId) return;
    const targetLower = requestedRoommateId.trim().toLowerCase();
    const found = allRoommates.find(
      (r) =>
        r.listingCode.toLowerCase() === targetLower ||
        r.id.toLowerCase() === targetLower
    );

    if (found) {
      setSelectedRoommate(found);
      setRouteNotice(null);
      if (
        typeof window !== 'undefined' &&
        (window.location.search.includes('roommate=') ||
          window.location.pathname.toLowerCase().startsWith('/roommates/'))
      ) {
        const canonicalPath = `/roommate/${encodeURIComponent(found.listingCode)}`;
        window.history.replaceState(null, '', canonicalPath);
      }
      return;
    }

    if (!loadingRoommates) {
      setSelectedRoommate(null);
      setRequestedRoommateId(null);
      setRouteNotice(
        `Roommate listing "${requestedRoommateId}" is no longer available — browse active Pune vacancies below.`
      );
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [requestedRoommateId, allRoommates, loadingRoommates]);

  // Dynamically update document.title, OpenGraph tags, Twitter Card, canonical URL, robots, and JSON-LD
  useEffect(() => {
    const isRentedSelected = Boolean(selectedProperty && isPropertyRentedOut(selectedProperty));
    let isLocationNoIndex = false;

    if (view === 'public' && !selectedProperty && !selectedRoommate && activeSeoLanding?.type === 'location') {
      const { variant, area } = activeSeoLanding;
      if (variant === 'rooms' || variant === 'shared-room') {
        isLocationNoIndex = true;
      } else if (variant === 'flats') {
        if (!loadingListings) {
          isLocationNoIndex = !allProperties.some(
            (p) => !isPropertyRentedOut(p) && propertyMatchesSeoArea(p, area)
          );
        } else if (typeof document !== 'undefined') {
          isLocationNoIndex = Boolean(
            document.head.querySelector('meta[name="robots"]')?.getAttribute('content')?.includes('noindex')
          );
        }
      } else if (variant === 'roommates') {
        if (!loadingRoommates) {
          isLocationNoIndex = !allRoommates.some((r) => roommateMatchesSeoArea(r, area));
        } else if (typeof document !== 'undefined') {
          isLocationNoIndex = Boolean(
            document.head.querySelector('meta[name="robots"]')?.getAttribute('content')?.includes('noindex')
          );
        }
      }
    }

    applyClientDocumentMetadata(
      view === 'public' ? selectedProperty : null,
      view,
      view === 'public' ? selectedRoommate : null,
      view === 'public' ? activeSeoLanding : null,
      {
        shouldNoIndex: isRentedSelected || isLocationNoIndex,
        privateNoFollow: view === 'admin' || myRoommatesOpen,
      }
    );
  }, [
    selectedProperty,
    selectedRoommate,
    activeSeoLanding,
    allProperties,
    allRoommates,
    loadingListings,
    loadingRoommates,
    myRoommatesOpen,
    view,
  ]);

  const handleOpenPropertyDetails = (property: PropertyListing) => {
    const code = property.propertyCode || property.id;
    setSelectedRoommate(null);
    setRequestedRoommateId(null);
    setSelectedProperty(property);
    setRequestedPropertyId(code);
    setRouteNotice(null);
    if (typeof window !== 'undefined') {
      const targetPath = `/property/${encodeURIComponent(code)}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  };

  const handleClosePropertyDetails = () => {
    setSelectedProperty(null);
    setRequestedPropertyId(null);
    if (typeof window !== 'undefined') {
      if (
        window.location.pathname.startsWith('/property/') ||
        window.location.search.includes('flat=')
      ) {
        window.history.replaceState(null, '', activeSeoLanding ? activeSeoLanding.canonicalPath : '/');
      }
    }
  };

  const handleOpenRoommateDetails = (listing: PublicRoommateListing) => {
    const code = listing.listingCode || listing.id;
    setSelectedProperty(null);
    setRequestedPropertyId(null);
    setSelectedRoommate(listing);
    setRequestedRoommateId(code);
    setRouteNotice(null);
    if (typeof window !== 'undefined') {
      const targetPath = `/roommate/${encodeURIComponent(code)}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  };

  const handleCloseRoommateDetails = () => {
    setSelectedRoommate(null);
    setRequestedRoommateId(null);
    if (typeof window !== 'undefined') {
      if (
        window.location.pathname.toLowerCase().startsWith('/roommate/') ||
        window.location.pathname.toLowerCase().startsWith('/roommates/') ||
        window.location.search.includes('roommate=')
      ) {
        window.history.replaceState(null, '', activeSeoLanding ? activeSeoLanding.canonicalPath : '/');
      }
    }
  };

  const navigateToSeoPath = useCallback((targetPath: string) => {
    const normalized = (targetPath || '/').trim() || '/';
    const parsed = parseAppRoute(normalized, '', '');
    setSelectedProperty(null);
    setRequestedPropertyId(null);
    setSelectedRoommate(null);
    setRequestedRoommateId(null);
    setRouteNotice(null);
    setView(parsed.view);
    setActiveSeoLanding(parsed.seoPage);
    if (typeof window !== 'undefined') {
      const nextUrl = parsed.seoPage ? parsed.seoPage.canonicalPath : normalized;
      if (window.location.pathname !== nextUrl || window.location.search || window.location.hash) {
        window.history.pushState(null, '', nextUrl);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const dynamicLocalities = useMemo(
    () => buildDynamicLocalities(allProperties),
    [allProperties]
  );

  const filteredListings = useMemo(
    () => filterProperties(allProperties, filters, dynamicLocalities, savedIds),
    [allProperties, filters, dynamicLocalities, savedIds]
  );

  const handleToggleSave = (propertyId: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(propertyId);
      if (!exists) {
        const matched = allProperties.find((p) => p.id === propertyId);
        void trackAnalyticsEvent('property_saved', {
          propertyCode: matched?.propertyCode || propertyId,
          locality: matched?.locality || '',
          propertyType: matched?.propertyType || '',
        });
      }
      return exists ? prev.filter((id) => id !== propertyId) : [...prev, propertyId];
    });
  };

  const scrollToFlats = () => {
    setDesktopNav('flats');
    setMobileView('home');
    if (typeof document === 'undefined') return;
    window.setTimeout(() => {
      const el = document.getElementById('flats');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 40);
  };

  const scrollToRoommates = (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => {
    if (preset) {
      setRoommateFilterPreset({ ...preset, ts: Date.now() });
    }
    setDesktopNav('roommates');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileView('roommates');
      setMobileNavSection('roommates');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    if (typeof document === 'undefined') return;
    const el = document.getElementById('roommates');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openMobileRoommatesView = () => {
    setActiveSeoLanding(null);
    setDesktopNav('roommates');
    setMobileNavSection('roommates');
    setMobileView('roommates');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  const handleOpenPostRoommate = (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => {
    setEditingRoommate(null);
    setPostRoommatePreset(preset ?? null);
    setPostRoommateOpen(true);
  };

  const handleEditMyRoommate = (listing: RoommateListingRecord) => {
    setMyRoommatesOpen(false);
    setEditingRoommate(listing);
    setPostRoommatePreset({
      flatOccupancy: listing.flatOccupancy,
      preferredGender: listing.preferredGender,
    });
    setPostRoommateOpen(true);
  };

  const handleShareRoommateListing = async (listing: PublicRoommateListing) => {
    const directUrl = getPublicRoommateShareUrl(listing.listingCode);
    const text = buildRoommateShareText(listing, directUrl);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `WithBroker Roommate Listing (${listing.listingCode})`,
          text,
          url: directUrl,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showShareToast(
          `Roommate post with direct link (${listing.listingCode}) copied!`
        );
        return;
      }
    } catch {
      // Fallback to WhatsApp share link below
    }
    const waShareUrl = buildRoommateShareWhatsAppUrl(listing);
    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = waShareUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const handleHeroSearchSubmit = () => {
    setFilters((prev) => ({ ...prev, onlyAvailable: true }));
    scrollToFlats();
  };

  const handleSelectArea = (slug: string) => {
    setFilters((prev) => ({ ...prev, location: slug }));
    scrollToFlats();
  };

  const handleResetHome = () => {
    setFilters(INITIAL_FILTERS);
    setActiveSeoLanding(null);
    setSelectedProperty(null);
    setRequestedPropertyId(null);
    setSelectedRoommate(null);
    setRequestedRoommateId(null);
    setRouteNotice(null);
    setDesktopNav('flats');
    setMobileNavSection('home');
    setMobileView('home');
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
        window.history.pushState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNavigateHomeSection = (sectionId: string) => {
    setActiveSeoLanding(null);
    setSelectedProperty(null);
    setRequestedPropertyId(null);
    setSelectedRoommate(null);
    setRequestedRoommateId(null);
    setRouteNotice(null);
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/' || window.location.search) {
        window.history.pushState(null, '', `/#${sectionId}`);
      }
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
    }
  };

  const openAdminDashboard = () => {
    setView('admin');
    setActiveSeoLanding(null);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', '#admin');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  const openPublicWebsite = () => {
    setView('public');
    setActiveSeoLanding(null);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', '/');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    triggerPublicRefresh();
  };

  const relatedSelectedProperties = useMemo(() => {
    if (!selectedProperty) return [];
    return allProperties
      .filter((p) => p.id !== selectedProperty.id && !isPropertyRentedOut(p))
      .sort((a, b) => {
        const aSameArea = a.localitySlug === selectedProperty.localitySlug ? 1 : 0;
        const bSameArea = b.localitySlug === selectedProperty.localitySlug ? 1 : 0;
        if (aSameArea !== bSameArea) return bSameArea - aSameArea;
        const aSameType = a.propertyType === selectedProperty.propertyType ? 1 : 0;
        const bSameType = b.propertyType === selectedProperty.propertyType ? 1 : 0;
        return bSameType - aSameType;
      })
      .slice(0, 3);
  }, [allProperties, selectedProperty]);

  if (view === 'admin') {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F9F7FD] text-[#544E66]">
            <Loader2 className="h-7 w-7 animate-spin text-[#6B1CD4]" />
            <p className="text-sm font-medium">Loading WithBroker Admin Console...</p>
          </div>
        }
      >
        <AdminDashboard
          onBackToWebsite={openPublicWebsite}
          onDataChanged={triggerPublicRefresh}
        />
      </Suspense>
    );
  }

  if (view === 'owner-form') {
    return (
      <PostPropertyModal
        isOpen={true}
        ownerOnly={true}
        standalone={true}
        onClose={openPublicWebsite}
        onSubmitted={triggerPublicRefresh}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9FC] text-[#151126]">
      {mapsQuotaExceeded && (
        <div
          role="status"
          className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900 md:text-sm"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {routeNotice && (
        <div
          role="status"
          data-testid="spa-route-notice"
          className="border-b border-[#6B1CD4]/20 bg-[#F5EFFD] px-4 py-2.5 text-center text-xs font-medium text-[#3B0F7A] sm:text-sm"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-3">
            <span>{routeNotice}</span>
            <button
              type="button"
              onClick={() => setRouteNotice(null)}
              aria-label="Dismiss notice"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#5412AD] transition-colors hover:bg-[#6B1CD4]/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {shareToast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 shadow-lg sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{shareToast}</span>
        </div>
      )}

      <Navbar
        activeNav={desktopNav}
        onSelectNav={(section) => {
          setDesktopNav(section);
          if (section === 'home') {
            setMobileView('home');
            setMobileNavSection('home');
            handleResetHome();
          } else if (section === 'flats') {
            setMobileView('home');
            setMobileNavSection('flats');
            if (activeSeoLanding) handleNavigateHomeSection('flats');
            else scrollToFlats();
          } else if (section === 'roommates') {
            if (activeSeoLanding) {
              setActiveSeoLanding(null);
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                openMobileRoommatesView();
              } else {
                handleNavigateHomeSection('roommates');
              }
            } else {
              scrollToRoommates();
            }
          } else if (section === 'owners') {
            setPostModalOpen(true);
          }
        }}
        onOpenPostModal={() => setPostModalOpen(true)}
        onOpenPostRoommate={() => handleOpenPostRoommate()}
        onOpenMyRoommates={() => setMyRoommatesOpen(true)}
        onOpenContactModal={() => setContactModalOpen(true)}
        onOpenAdmin={openAdminDashboard}
        onResetHome={handleResetHome}
        onNavigateSection={handleNavigateHomeSection}
        onNavigatePath={navigateToSeoPath}
        activePath={activeSeoLanding ? activeSeoLanding.canonicalPath : '/'}
      />

      <main className="flex-1">
        {activeSeoLanding ? (
          <SeoLandingView
            match={activeSeoLanding}
            allProperties={allProperties}
            allRoommates={allRoommates}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onViewProperty={handleOpenPropertyDetails}
            onShareProperty={(property) => setShareProperty(property)}
            onViewRoommate={handleOpenRoommateDetails}
            onNavigatePath={navigateToSeoPath}
            onResetHome={handleResetHome}
            onOpenPostModal={() => setPostModalOpen(true)}
            onOpenPostRoommate={handleOpenPostRoommate}
            onOpenContactModal={() => setContactModalOpen(true)}
          />
        ) : (
          <>
            <div className={mobileView === 'roommates' ? 'hidden md:block' : 'block'}>
              <HeroSection
                filters={filters}
                localities={dynamicLocalities}
                onFilterChange={setFilters}
                onSearchSubmit={() => {
                  setMobileNavSection('flats');
                  setMobileView('home');
                  handleHeroSearchSubmit();
                }}
                onOpenPostModal={() => setPostModalOpen(true)}
                onSwitchToMobileRoommates={openMobileRoommatesView}
                onScrollToRoommates={(preset) => {
                  setMobileNavSection('roommates');
                  scrollToRoommates(preset);
                }}
                onSelectPopularArea={(slug) => {
                  setMobileNavSection('flats');
                  setMobileView('home');
                  handleSelectArea(slug);
                }}
              />

              {loadError ? (
                <section id="flats" className="bg-white py-12">
                  <div className="mx-auto max-w-2xl px-4 text-center">
                    <div className="rounded-[14px] border border-red-200 bg-white p-8">
                      <h2 className="text-lg font-bold text-[#181627]">
                        Unable to Load Rental Flats
                      </h2>
                      <p className="mt-1.5 text-sm text-[#575466]">{loadError}</p>
                      <button
                        type="button"
                        onClick={triggerPublicRefresh}
                        className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#6D28D9] px-5 text-sm font-semibold text-white hover:bg-[#5B21B6]"
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Try Again</span>
                      </button>
                    </div>
                  </div>
                </section>
              ) : loadingListings && allProperties.length === 0 ? (
                <section id="flats" className="bg-white py-14">
                  <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-center gap-3 px-4 text-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[#6D28D9]" />
                    <p className="text-sm font-medium text-[#575466]">
                      Loading verified Pune rental listings...
                    </p>
                  </div>
                </section>
              ) : (
                <PropertyGrid
                  allProperties={allProperties}
                  properties={filteredListings}
                  localities={dynamicLocalities}
                  filters={filters}
                  savedIds={savedIds}
                  onToggleSave={handleToggleSave}
                  onFilterChange={setFilters}
                  onResetFilters={() => setFilters(INITIAL_FILTERS)}
                  onViewDetails={handleOpenPropertyDetails}
                  onShare={(property) => setShareProperty(property)}
                />
              )}

              <RoommateBannerSection
                activeRoommateCount={allRoommates.length}
                onOpenPostModal={() => setPostModalOpen(true)}
                onScrollToRoommates={(preset) => {
                  setMobileNavSection('roommates');
                  scrollToRoommates(preset);
                }}
                onOpenPostRoommate={handleOpenPostRoommate}
                onOpenMyRoommates={() => setMyRoommatesOpen(true)}
              />

              <ExploreAreasSection
                allProperties={allProperties}
                localities={dynamicLocalities}
                selectedLocation={filters.location}
                onSelectLocation={handleSelectArea}
                onNavigatePath={navigateToSeoPath}
              />
            </div>

            <RoommateSection
              allRoommates={allRoommates}
              loading={loadingRoommates}
              externalFilterPreset={roommateFilterPreset}
              onViewDetails={handleOpenRoommateDetails}
              onShareListing={(listing) => void handleShareRoommateListing(listing)}
              onOpenPostRoommate={handleOpenPostRoommate}
              onOpenMyRoommates={() => setMyRoommatesOpen(true)}
            />

            <div className={mobileView === 'roommates' ? 'hidden md:block' : 'block'}>
              <BottomSections onOpenPostModal={() => setPostModalOpen(true)} />
            </div>
          </>
        )}
      </main>

      <Footer
        onResetHome={handleResetHome}
        onOpenPostModal={() => setPostModalOpen(true)}
        onOpenPostRoommate={() => handleOpenPostRoommate()}
        onOpenMyRoommates={() => setMyRoommatesOpen(true)}
        onOpenContactModal={() => setContactModalOpen(true)}
        onOpenAdmin={openAdminDashboard}
        onNavigatePath={navigateToSeoPath}
      />

      {!selectedProperty &&
        !selectedRoommate &&
        !postModalOpen &&
        !postRoommateOpen &&
        !myRoommatesOpen &&
        !contactModalOpen &&
        !shareProperty && (
          <>
            <FloatingWhatsAppButton />
            <MobileBottomNav
              activeSection={mobileNavSection}
              onGoHome={() => {
                setMobileNavSection('home');
                setMobileView('home');
                handleResetHome();
              }}
              onGoFlats={() => {
                setMobileNavSection('flats');
                setMobileView('home');
                if (activeSeoLanding) handleNavigateHomeSection('flats');
                else scrollToFlats();
              }}
              onGoRoommates={() => {
                openMobileRoommatesView();
              }}
              onOpenPostProperty={() => setPostModalOpen(true)}
              onOpenPostRoommate={() => handleOpenPostRoommate()}
              onOpenContact={() => setContactModalOpen(true)}
            />
          </>
        )}

      <PropertyDetails
        property={selectedProperty}
        isSaved={selectedProperty ? savedIds.includes(selectedProperty.id) : false}
        onToggleSave={handleToggleSave}
        onClose={handleClosePropertyDetails}
        onShare={(property) => setShareProperty(property)}
        relatedProperties={relatedSelectedProperties}
        onSelectProperty={handleOpenPropertyDetails}
        onNavigatePath={navigateToSeoPath}
      />

      <SharePropertyModal
        property={shareProperty}
        onClose={() => setShareProperty(null)}
      />

      <PostPropertyModal
        isOpen={postModalOpen}
        onClose={() => setPostModalOpen(false)}
        onSwitchToRoommateForm={() => {
          setPostModalOpen(false);
          handleOpenPostRoommate();
        }}
      />

      <RoommateDetailModal
        listing={selectedRoommate}
        onClose={handleCloseRoommateDetails}
      />

      <PostRoommateModal
        isOpen={postRoommateOpen}
        initialFlatOccupancy={postRoommatePreset?.flatOccupancy ?? null}
        initialPreferredGender={postRoommatePreset?.preferredGender ?? null}
        editingListing={editingRoommate}
        existingUserListings={userRoommateCache}
        onSwitchToPropertyForm={() => {
          setPostRoommateOpen(false);
          setEditingRoommate(null);
          setPostRoommatePreset(null);
          setPostModalOpen(true);
        }}
        onClose={() => {
          setPostRoommateOpen(false);
          setEditingRoommate(null);
          setPostRoommatePreset(null);
        }}
        onSuccess={triggerPublicRefresh}
      />

      <MyRoommateDashboardModal
        isOpen={myRoommatesOpen}
        onClose={() => setMyRoommatesOpen(false)}
        onCreateNew={() => {
          setMyRoommatesOpen(false);
          handleOpenPostRoommate();
        }}
        onEditListing={handleEditMyRoommate}
        onUserListingsLoaded={setUserRoommateCache}
      />

      <ContactModal
        isOpen={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
        onOpenPostModal={() => setPostModalOpen(true)}
      />

      <PrivacyNoticeBar />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WithBrokerAppContent />
    </AuthProvider>
  );
}

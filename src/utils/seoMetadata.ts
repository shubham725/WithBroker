import {
  HOMEPAGE_SEO_DESCRIPTION,
  HOMEPAGE_SEO_TITLE,
  INSTAGRAM_URL,
  SITE_NAME,
  WEBSITE_URL,
  WHATSAPP_COMMUNITY_URL,
  WITHBROKER_LOGO_URL,
} from '../data/properties';
import {
  ABOUT_PAGE_META,
  CONTACT_PAGE_META,
  DATA_DELETION_PAGE_META,
  FAQ_PAGE_META,
  OFFICIAL_FAQ_ITEMS,
  PRIVACY_POLICY_PAGE_META,
  TERMS_PAGE_META,
  type SeoLandingMatch,
  buildLocationSeoCopy,
  extractPropertyCodeFromSlug,
  extractRoommateCodeFromSlug,
  findBestSeoAreaForProperty,
  resolveSeoLandingRoute,
} from '../data/seoCatalog';
import type { PropertyListing } from '../types/property';
import type { PublicRoommateListing } from '../types/roommate';
import { formatDepositLabel, formatINR } from './propertyLogic';

const PHOTO_PREFIX = 'fbphoto://';
const VALID_PHOTO_ID_RE = /^[A-Za-z0-9_-]{4,128}$/;

export interface ParsedAppRoute {
  view: 'public' | 'admin' | 'owner-form';
  propertyId: string | null;
  roommateId: string | null;
  seoPage: SeoLandingMatch | null;
  openPostModal: boolean;
  openPostRoommateModal?: boolean;
  openMyRoommatesModal?: boolean;
  scrollToRoommates?: boolean;
  isUnknownRoute: boolean;
  originalPath: string;
}

const KNOWN_OWNER_PATHS = new Set(['/owner-add-property', '/owner-form', '/owner']);
const KNOWN_PUBLIC_PATHS = new Set([
  '',
  '/',
  '/index.html',
  '/flats',
  '/areas',
  '/roommates',
  '/find-roommate',
]);

/**
 * Parses the current browser path, search query, and hash into a typed SPA route,
 * supporting Pune SEO location/category/guide pages, descriptive listing slugs, and 404 flags.
 */
export function parseAppRoute(
  pathname: string,
  search: string,
  hash: string
): ParsedAppRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const lowerPath = cleanPath.toLowerCase();
  const lowerHash = (hash || '').toLowerCase();
  const params = new URLSearchParams(search || '');

  if (lowerHash === '#admin' || lowerPath === '/admin') {
    return {
      view: 'admin',
      propertyId: null,
      roommateId: null,
      seoPage: null,
      openPostModal: false,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  if (
    KNOWN_OWNER_PATHS.has(lowerPath) ||
    lowerHash === '#owner-add-property' ||
    lowerHash === '#owner-form' ||
    lowerHash === '#owner' ||
    params.get('mode') === 'owner'
  ) {
    return {
      view: 'owner-form',
      propertyId: null,
      roommateId: null,
      seoPage: null,
      openPostModal: false,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  if (lowerHash === '#add-property' || lowerPath === '/add-property') {
    return {
      view: 'public',
      propertyId: null,
      roommateId: null,
      seoPage: null,
      openPostModal: true,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  if (lowerHash === '#post-roommate' || lowerPath === '/post-roommate') {
    return {
      view: 'public',
      propertyId: null,
      roommateId: null,
      seoPage: null,
      openPostModal: false,
      openPostRoommateModal: true,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  if (lowerHash === '#my-roommates' || lowerPath === '/my-roommates') {
    return {
      view: 'public',
      propertyId: null,
      roommateId: null,
      seoPage: null,
      openPostModal: false,
      openMyRoommatesModal: true,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  const propertyMatch = /^\/property\/([^/?#]+)$/i.exec(cleanPath);
  if (propertyMatch?.[1]) {
    let decodedSegment = propertyMatch[1];
    try {
      decodedSegment = decodeURIComponent(propertyMatch[1]).trim();
    } catch {
      decodedSegment = propertyMatch[1].trim();
    }
    const extractedId = extractPropertyCodeFromSlug(decodedSegment);
    return {
      view: 'public',
      propertyId: extractedId || null,
      roommateId: null,
      seoPage: null,
      openPostModal: false,
      isUnknownRoute: !extractedId,
      originalPath: cleanPath,
    };
  }

  const roommateMatch = /^\/roommates?\/([^/?#]+)$/i.exec(cleanPath);
  if (roommateMatch?.[1]) {
    let decodedSegment = roommateMatch[1];
    try {
      decodedSegment = decodeURIComponent(roommateMatch[1]).trim();
    } catch {
      decodedSegment = roommateMatch[1].trim();
    }
    const extractedCode = extractRoommateCodeFromSlug(decodedSegment);
    return {
      view: 'public',
      propertyId: null,
      roommateId: extractedCode || null,
      seoPage: null,
      openPostModal: false,
      isUnknownRoute: !extractedCode,
      originalPath: cleanPath,
    };
  }

  // Dedicated SEO Location, Category, Owner & Guide routes
  const seoMatch = resolveSeoLandingRoute(cleanPath);
  if (seoMatch) {
    return {
      view: 'public',
      propertyId: null,
      roommateId: null,
      seoPage: seoMatch,
      openPostModal: false,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  if (
    lowerHash === '#roommates' ||
    lowerPath === '/roommates' ||
    lowerPath === '/find-roommate'
  ) {
    return {
      view: 'public',
      propertyId: null,
      roommateId: params.get('roommate')?.trim() || null,
      seoPage: null,
      openPostModal: false,
      scrollToRoommates: true,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  const queryFlat = params.get('flat')?.trim() || null;
  const queryRoommate = params.get('roommate')?.trim() || null;
  if (KNOWN_PUBLIC_PATHS.has(lowerPath)) {
    return {
      view: 'public',
      propertyId: queryFlat ? extractPropertyCodeFromSlug(queryFlat) : null,
      roommateId: queryRoommate ? extractRoommateCodeFromSlug(queryRoommate) : null,
      seoPage: null,
      openPostModal: false,
      isUnknownRoute: false,
      originalPath: cleanPath,
    };
  }

  return {
    view: 'public',
    propertyId: queryFlat ? extractPropertyCodeFromSlug(queryFlat) : null,
    roommateId: queryRoommate ? extractRoommateCodeFromSlug(queryRoommate) : null,
    seoPage: null,
    openPostModal: false,
    isUnknownRoute: true,
    originalPath: cleanPath,
  };
}

export interface PageMetaPayload {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogImageAlt: string;
  ogUrl: string;
  ogType: string;
  canonicalUrl: string;
  jsonLd: Record<string, unknown>;
}

export function resolveClientAbsoluteImageUrl(firstImage: string | undefined, origin: string): string {
  const cleanOrigin = (origin || WEBSITE_URL).replace(/\/+$/, '');
  const raw = (firstImage || '').trim();
  if (!raw) {
    return `${cleanOrigin}/assets/properties/flat-1/photo-1.jpeg`;
  }
  if (raw.startsWith(PHOTO_PREFIX)) {
    const photoId = raw.slice(PHOTO_PREFIX.length).trim();
    if (VALID_PHOTO_ID_RE.test(photoId)) {
      return `${cleanOrigin}/api/property-image/${encodeURIComponent(photoId)}`;
    }
    return `${cleanOrigin}/assets/properties/flat-1/photo-1.jpeg`;
  }
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  if (raw.startsWith('/')) {
    return `${cleanOrigin}${raw}`;
  }
  return `${cleanOrigin}/${raw}`;
}

function buildBreadcrumbList(items: Array<{ name: string; url: string }>): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function buildFaqPageSchema(
  faqs: Array<{ question: string; answer: string }>
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

function buildClientCoreEntityGraph(cleanOrigin: string): Array<Record<string, unknown>> {
  const logoUrl = `${cleanOrigin}${WITHBROKER_LOGO_URL}`;
  return [
    {
      '@type': 'Organization',
      '@id': `${cleanOrigin}/#organization`,
      name: 'WithBroker',
      alternateName: [SITE_NAME, 'withbrokers.in'],
      slogan: 'RENT • SEARCH • CONNECT',
      description:
        'WithBroker Pune (www.withbrokers.in) is a Pune, Maharashtra property rental and roommate discovery platform helping tenants, students, working professionals, and flat owners connect for 1RK, 1BHK, 2BHK, and 3BHK rental properties and shared flats.',
      url: `${cleanOrigin}/`,
      logo: {
        '@type': 'ImageObject',
        '@id': `${cleanOrigin}/#logo`,
        url: logoUrl,
        contentUrl: logoUrl,
        caption: 'WithBroker Pune Official Logo',
      },
      image: logoUrl,
      telephone: '+91-9834626078',
      contactPoint: [
        {
          '@type': 'ContactPoint',
          telephone: '+91-9834626078',
          contactType: 'customer support',
          areaServed: 'IN',
          availableLanguage: ['English', 'Hindi', 'Marathi'],
        },
      ],
      areaServed: {
        '@type': 'City',
        name: 'Pune',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Pune',
          addressRegion: 'Maharashtra',
          addressCountry: 'IN',
        },
      },
      sameAs: [INSTAGRAM_URL, WHATSAPP_COMMUNITY_URL],
    },
    {
      '@type': 'WebSite',
      '@id': `${cleanOrigin}/#website`,
      name: SITE_NAME,
      alternateName: ['WithBroker', 'withbrokers.in'],
      url: `${cleanOrigin}/`,
      inLanguage: 'en-IN',
      publisher: { '@id': `${cleanOrigin}/#organization` },
      description: HOMEPAGE_SEO_DESCRIPTION,
    },
  ];
}

export function buildClientPageMetadata(
  property: PropertyListing | null,
  view: 'public' | 'admin' | 'owner-form',
  origin: string,
  roommate: PublicRoommateListing | null = null,
  seoPage: SeoLandingMatch | null = null
): PageMetaPayload {
  const cleanOrigin = (origin || WEBSITE_URL).replace(/\/+$/, '');
  const defaultImage = `${cleanOrigin}/assets/properties/flat-1/photo-1.jpeg`;
  const coreEntityGraph = buildClientCoreEntityGraph(cleanOrigin);

  if (property) {
    const rentFormatted = formatINR(property.monthlyRent);
    const depositText = formatDepositLabel(property.securityDeposit);
    const locationDisplay = property.locality.toLowerCase().includes('pune')
      ? property.locality
      : `${property.locality}, Pune`;
    const statusPrefix = property.availabilityLabel === 'Rented Out' ? '[Rented Out] ' : '';
    const title = `${statusPrefix}${property.title} – ${rentFormatted}/month | WithBroker`;
    const snippet = (property.shortDescription || property.fullDescription || '').trim();
    const shortSnippet = snippet.length > 110 ? `${snippet.slice(0, 107).trim()}...` : snippet;
    const description = [
      `Rent: ${rentFormatted}/month`,
      `Deposit: ${depositText}`,
      `Location: ${locationDisplay}`,
      shortSnippet || `${property.furnishing} ${property.propertyType} on WithBroker.`,
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 240);

    const propertyCode = property.propertyCode || property.id;
    const canonicalUrl = `${cleanOrigin}/property/${encodeURIComponent(propertyCode)}`;
    const ogImage = resolveClientAbsoluteImageUrl(property.images[0], cleanOrigin);
    const matchedArea = findBestSeoAreaForProperty(property);
    const crumbItems = [
      { name: 'Home', url: `${cleanOrigin}/` },
      { name: 'Flats for Rent in Pune', url: `${cleanOrigin}/flats-for-rent-in-pune` },
      ...(matchedArea
        ? [
            {
              name: matchedArea.name,
              url: `${cleanOrigin}/flats-for-rent-in-${matchedArea.slug}-pune`,
            },
          ]
        : []),
      { name: property.title, url: canonicalUrl },
    ];

    return {
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogImage,
      ogImageAlt: `${property.propertyType} ${property.furnishing.toLowerCase()} flat for rent in ${locationDisplay}`,
      ogUrl: canonicalUrl,
      ogType: 'website',
      canonicalUrl,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          ...coreEntityGraph,
          {
            '@type': 'Apartment',
            name: property.title,
            description,
            image: ogImage,
            url: canonicalUrl,
            address: {
              '@type': 'PostalAddress',
              streetAddress: property.locality,
              addressLocality: 'Pune',
              addressRegion: 'Maharashtra',
              addressCountry: 'IN',
            },
            offers: {
              '@type': 'Offer',
              price: String(property.monthlyRent),
              priceCurrency: 'INR',
              availability:
                property.availabilityLabel === 'Rented Out'
                  ? 'https://schema.org/OutOfStock'
                  : 'https://schema.org/InStock',
            },
          },
          buildBreadcrumbList(crumbItems),
        ],
      },
    };
  }

  if (roommate) {
    const rentFormatted = formatINR(roommate.rent);
    const genderLabel =
      roommate.preferredGender === 'Any' ? 'Roommate' : `${roommate.preferredGender} Roommate`;
    const count = Math.max(1, roommate.peopleRequired || 1);
    const headline = `${count} ${genderLabel}${count > 1 ? 's' : ''} Required · ${roommate.roomType}`;
    const fullLoc = [roommate.publicBuildingName, roommate.location].filter(Boolean).join(', ');
    const title = `${headline} – ${rentFormatted}/person | WithBroker`;
    const snippet = (roommate.description || '').trim();
    const shortSnippet = snippet.length > 110 ? `${snippet.slice(0, 107).trim()}...` : snippet;
    const description = [
      `Rent: ${rentFormatted}/person`,
      `Deposit: ${formatINR(roommate.deposit)}`,
      `Location: ${fullLoc}`,
      shortSnippet || `${roommate.furnishing} ${roommate.roomType} roommate vacancy on WithBroker.`,
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 240);

    const canonicalUrl = `${cleanOrigin}/roommate/${encodeURIComponent(roommate.listingCode)}`;
    const ogImage = resolveClientAbsoluteImageUrl(roommate.images[0], cleanOrigin);

    return {
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogImage,
      ogImageAlt: `${headline} in ${roommate.location}, Pune`,
      ogUrl: canonicalUrl,
      ogType: 'website',
      canonicalUrl,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          ...coreEntityGraph,
          {
            '@type': 'Accommodation',
            name: headline,
            description,
            image: ogImage,
            url: canonicalUrl,
            address: {
              '@type': 'PostalAddress',
              streetAddress: fullLoc,
              addressLocality: 'Pune',
              addressRegion: 'Maharashtra',
              addressCountry: 'IN',
            },
            offers: {
              '@type': 'Offer',
              price: String(roommate.rent),
              priceCurrency: 'INR',
              availability: 'https://schema.org/InStock',
            },
          },
          buildBreadcrumbList([
            { name: 'Home', url: `${cleanOrigin}/` },
            { name: 'Roommates in Pune', url: `${cleanOrigin}/roommates-in-pune` },
            { name: headline, url: canonicalUrl },
          ]),
        ],
      },
    };
  }

  if (seoPage && view === 'public') {
    const canonicalUrl = `${cleanOrigin}${seoPage.canonicalPath}`;

    if (seoPage.type === 'about') {
      return {
        title: ABOUT_PAGE_META.title,
        description: ABOUT_PAGE_META.description,
        ogTitle: ABOUT_PAGE_META.title,
        ogDescription: ABOUT_PAGE_META.description,
        ogImage: defaultImage,
        ogImageAlt: ABOUT_PAGE_META.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'AboutPage',
              name: ABOUT_PAGE_META.h1,
              description: ABOUT_PAGE_META.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
              mainEntity: { '@id': `${cleanOrigin}/#organization` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: 'About WithBroker Pune', url: canonicalUrl },
            ]),
          ],
        },
      };
    }

    if (seoPage.type === 'contact') {
      return {
        title: CONTACT_PAGE_META.title,
        description: CONTACT_PAGE_META.description,
        ogTitle: CONTACT_PAGE_META.title,
        ogDescription: CONTACT_PAGE_META.description,
        ogImage: defaultImage,
        ogImageAlt: CONTACT_PAGE_META.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'ContactPage',
              name: CONTACT_PAGE_META.h1,
              description: CONTACT_PAGE_META.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
              mainEntity: { '@id': `${cleanOrigin}/#organization` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: 'Contact Us', url: canonicalUrl },
            ]),
          ],
        },
      };
    }

    if (seoPage.type === 'faq') {
      return {
        title: FAQ_PAGE_META.title,
        description: FAQ_PAGE_META.description,
        ogTitle: FAQ_PAGE_META.title,
        ogDescription: FAQ_PAGE_META.description,
        ogImage: defaultImage,
        ogImageAlt: FAQ_PAGE_META.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'WebPage',
              name: FAQ_PAGE_META.h1,
              description: FAQ_PAGE_META.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: 'FAQ', url: canonicalUrl },
            ]),
            buildFaqPageSchema(OFFICIAL_FAQ_ITEMS),
          ],
        },
      };
    }

    if (
      seoPage.type === 'privacy-policy' ||
      seoPage.type === 'terms' ||
      seoPage.type === 'data-deletion'
    ) {
      const legalMeta =
        seoPage.type === 'privacy-policy'
          ? PRIVACY_POLICY_PAGE_META
          : seoPage.type === 'terms'
            ? TERMS_PAGE_META
            : DATA_DELETION_PAGE_META;
      const crumbLabel =
        seoPage.type === 'privacy-policy'
          ? 'Privacy Policy'
          : seoPage.type === 'terms'
            ? 'Terms of Service'
            : 'Data Deletion Instructions';
      return {
        title: legalMeta.title,
        description: legalMeta.description,
        ogTitle: legalMeta.title,
        ogDescription: legalMeta.description,
        ogImage: defaultImage,
        ogImageAlt: legalMeta.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'WebPage',
              name: legalMeta.h1,
              description: legalMeta.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
              publisher: { '@id': `${cleanOrigin}/#organization` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: crumbLabel, url: canonicalUrl },
            ]),
          ],
        },
      };
    }

    if (seoPage.type === 'location') {
      const copy = buildLocationSeoCopy(seoPage.area, seoPage.variant);
      const isRm = seoPage.variant === 'roommates' || seoPage.variant === 'shared-room';
      return {
        title: copy.title,
        description: copy.description,
        ogTitle: copy.title,
        ogDescription: copy.description,
        ogImage: defaultImage,
        ogImageAlt: copy.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'CollectionPage',
              name: copy.h1,
              description: copy.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              {
                name: isRm ? 'Roommates in Pune' : 'Flats for Rent in Pune',
                url: `${cleanOrigin}${isRm ? '/roommates-in-pune' : '/flats-for-rent-in-pune'}`,
              },
              { name: seoPage.area.name, url: canonicalUrl },
            ]),
            ...(seoPage.area.faqs.length > 0 ? [buildFaqPageSchema(seoPage.area.faqs)] : []),
          ],
        },
      };
    }

    if (seoPage.type === 'category') {
      const { category } = seoPage;
      const pageSchemaType =
        category.kind === 'owner' || category.kind === 'post-roommate'
          ? 'WebPage'
          : 'CollectionPage';
      return {
        title: category.title,
        description: category.description,
        ogTitle: category.title,
        ogDescription: category.description,
        ogImage: defaultImage,
        ogImageAlt: category.h1,
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': pageSchemaType,
              name: category.h1,
              description: category.description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: category.h1, url: canonicalUrl },
            ]),
            ...(category.faqs.length > 0 ? [buildFaqPageSchema(category.faqs)] : []),
          ],
        },
      };
    }

    if (seoPage.type === 'guides-index') {
      const title = 'Pune Rental & Roommate Guides | WithBroker';
      const description =
        'Practical tenant, flatmate, and owner guides for renting 1RK, 1BHK & 2BHK flats and finding verified roommates across Pune.';
      return {
        title,
        description,
        ogTitle: title,
        ogDescription: description,
        ogImage: defaultImage,
        ogImageAlt: 'WithBroker Pune Rental and Roommate Guides',
        ogUrl: canonicalUrl,
        ogType: 'website',
        canonicalUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            ...coreEntityGraph,
            {
              '@type': 'CollectionPage',
              name: 'Pune Rental & Roommate Guides',
              description,
              url: canonicalUrl,
              inLanguage: 'en-IN',
              isPartOf: { '@id': `${cleanOrigin}/#website` },
            },
            buildBreadcrumbList([
              { name: 'Home', url: `${cleanOrigin}/` },
              { name: 'Pune Rental Guides', url: canonicalUrl },
            ]),
          ],
        },
      };
    }

    const { guide } = seoPage;
    return {
      title: guide.seoTitle,
      description: guide.description,
      ogTitle: guide.seoTitle,
      ogDescription: guide.description,
      ogImage: defaultImage,
      ogImageAlt: guide.title,
      ogUrl: canonicalUrl,
      ogType: 'article',
      canonicalUrl,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          ...coreEntityGraph,
          {
            '@type': 'Article',
            headline: guide.title,
            description: guide.description,
            dateModified: guide.updatedAt,
            datePublished: guide.updatedAt,
            inLanguage: 'en-IN',
            mainEntityOfPage: canonicalUrl,
            image: defaultImage,
            author: {
              '@type': 'Organization',
              name: 'WithBroker',
              url: `${cleanOrigin}/`,
            },
            publisher: {
              '@type': 'Organization',
              name: 'WithBroker',
              logo: {
                '@type': 'ImageObject',
                url: `${cleanOrigin}/assets/aistudio/withbroker-logo.png`,
              },
            },
          },
          buildBreadcrumbList([
            { name: 'Home', url: `${cleanOrigin}/` },
            { name: 'Pune Rental Guides', url: `${cleanOrigin}/guides` },
            { name: guide.title, url: canonicalUrl },
          ]),
          ...(guide.faqs.length > 0 ? [buildFaqPageSchema(guide.faqs)] : []),
        ],
      },
    };
  }

  if (view === 'owner-form') {
    const title = 'Add Your Rental Property Free in Pune | WithBroker';
    const description =
      'Flat owners in Pune can submit their 1RK, 1BHK, 2BHK, or 3BHK rental property for free on WithBroker — fast submission with no login required.';
    const url = `${cleanOrigin}/owner-add-property`;
    return {
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogImage: defaultImage,
      ogImageAlt: 'List your rental flat free on WithBroker Pune',
      ogUrl: url,
      ogType: 'website',
      canonicalUrl: url,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          ...coreEntityGraph,
          {
            '@type': 'WebPage',
            name: title,
            description,
            url,
            inLanguage: 'en-IN',
            isPartOf: { '@id': `${cleanOrigin}/#website` },
          },
        ],
      },
    };
  }

  const defaultTitle = HOMEPAGE_SEO_TITLE;
  const defaultDesc = HOMEPAGE_SEO_DESCRIPTION;
  const defaultUrl = `${cleanOrigin}/`;

  return {
    title: view === 'admin' ? `Admin Console | ${SITE_NAME}` : defaultTitle,
    description: defaultDesc,
    ogTitle: defaultTitle,
    ogDescription: defaultDesc,
    ogImage: defaultImage,
    ogImageAlt: 'WithBroker Pune — Flats for Rent, Rooms and Roommates in Pune',
    ogUrl: defaultUrl,
    ogType: 'website',
    canonicalUrl: defaultUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        ...coreEntityGraph,
        {
          '@type': 'WebApplication',
          '@id': `${cleanOrigin}/#webapp`,
          name: SITE_NAME,
          applicationCategory: 'LifestyleApplication',
          operatingSystem: 'All',
          url: defaultUrl,
          description: defaultDesc,
          image: defaultImage,
          publisher: { '@id': `${cleanOrigin}/#organization` },
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'INR',
          },
        },
      ],
    },
  };
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(jsonLd: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  let script = document.head.querySelector<HTMLScriptElement>(
    'script#withbroker-dynamic-jsonld, script[type="application/ld+json"]'
  );
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'withbroker-dynamic-jsonld';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(jsonLd);
}

export interface ApplyDocumentMetadataOptions {
  shouldNoIndex?: boolean;
  privateNoFollow?: boolean;
}

/**
 * Synchronizes document.title, robots directive, OpenGraph tags, Twitter Card tags,
 * canonical link, and Schema.org JSON-LD in the browser <head>.
 */
export function applyClientDocumentMetadata(
  property: PropertyListing | null,
  view: 'public' | 'admin' | 'owner-form',
  roommate: PublicRoommateListing | null = null,
  seoPage: SeoLandingMatch | null = null,
  options: ApplyDocumentMetadataOptions = {}
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const canonicalOrigin = WEBSITE_URL.replace(/\/+$/, '');

  const meta = buildClientPageMetadata(property, view, canonicalOrigin, roommate, seoPage);

  document.title = meta.title;
  upsertCanonicalLink(meta.canonicalUrl);
  upsertMetaTag('name', 'description', meta.description);

  const robotsDirective =
    view === 'admin' || options.privateNoFollow
      ? 'noindex, nofollow'
      : options.shouldNoIndex
        ? 'noindex, follow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  upsertMetaTag('name', 'robots', robotsDirective);

  upsertMetaTag('property', 'og:site_name', SITE_NAME);
  upsertMetaTag('property', 'og:locale', 'en_IN');
  upsertMetaTag('property', 'og:type', meta.ogType);
  upsertMetaTag('property', 'og:url', meta.ogUrl);
  upsertMetaTag('property', 'og:title', meta.ogTitle);
  upsertMetaTag('property', 'og:description', meta.ogDescription);
  upsertMetaTag('property', 'og:image', meta.ogImage);
  upsertMetaTag('property', 'og:image:secure_url', meta.ogImage);
  upsertMetaTag('property', 'og:image:alt', meta.ogImageAlt);

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:url', meta.ogUrl);
  upsertMetaTag('name', 'twitter:title', meta.ogTitle);
  upsertMetaTag('name', 'twitter:description', meta.ogDescription);
  upsertMetaTag('name', 'twitter:image', meta.ogImage);
  upsertMetaTag('name', 'twitter:image:alt', meta.ogImageAlt);

  upsertJsonLd(meta.jsonLd);
}

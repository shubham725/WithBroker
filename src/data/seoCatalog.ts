import type { PropertyListing, PropertyType } from '../types/property';
import type { PublicRoommateListing } from '../types/roommate';

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface PuneSeoArea {
  slug: string;
  name: string;
  zone: string;
  nearbySlugs: string[];
  landmarks: string[];
  intro: string;
  commuteNote: string;
  matchKeywords: string[];
  faqs: SeoFaqItem[];
}

export interface SeoCategoryPageConfig {
  path: string;
  slug: string;
  kind: 'flats' | 'roommates' | 'owner' | 'post-roommate';
  h1: string;
  title: string;
  description: string;
  intro: string;
  filterPropertyType?: PropertyType;
  roommateFocus?: 'all' | 'shared' | 'partner';
  faqs: SeoFaqItem[];
  relatedPaths: string[];
}

export interface SeoGuideArticle {
  slug: string;
  path: string;
  title: string;
  seoTitle: string;
  description: string;
  readTime: string;
  updatedAt: string;
  intro: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }>;
  faqs: SeoFaqItem[];
  relatedAreaSlugs: string[];
  relatedCategoryPaths: string[];
}

export type SeoLocationVariant = 'flats' | 'rooms' | 'roommates' | 'shared-room';

export type SeoLandingMatch =
  | {
      type: 'location';
      path: string;
      canonicalPath: string;
      variant: SeoLocationVariant;
      area: PuneSeoArea;
    }
  | {
      type: 'category';
      path: string;
      canonicalPath: string;
      category: SeoCategoryPageConfig;
    }
  | {
      type: 'guide';
      path: string;
      canonicalPath: string;
      guide: SeoGuideArticle;
    }
  | {
      type: 'guides-index';
      path: string;
      canonicalPath: string;
    }
  | {
      type: 'about';
      path: string;
      canonicalPath: '/about';
    }
  | {
      type: 'contact';
      path: string;
      canonicalPath: '/contact';
    }
  | {
      type: 'faq';
      path: string;
      canonicalPath: '/faq';
    }
  | {
      type: 'privacy-policy';
      path: string;
      canonicalPath: '/privacy-policy';
    }
  | {
      type: 'terms';
      path: string;
      canonicalPath: '/terms';
    }
  | {
      type: 'data-deletion';
      path: string;
      canonicalPath: '/data-deletion';
    };

export const STATIC_SEO_LASTMOD = '2026-12-01';

export const CORE_PUNE_TARGET_AREA_SLUGS = [
  'wadgaon-sheri',
  'viman-nagar',
  'kharadi',
  'chandan-nagar',
  'lohegaon',
  'mundhwa',
  'keshav-nagar',
  'kalyani-nagar',
  'koregaon-park',
  'dhanori',
  'hadapsar',
  'kothrud',
  'karve-nagar',
  'hinjewadi',
  'wakad',
] as const;

export const ABOUT_PAGE_META = {
  path: '/about',
  h1: 'About WithBroker Pune',
  title: 'About WithBroker Pune – Property Rental & Roommate Platform',
  description:
    'Learn about WithBroker Pune (www.withbrokers.in), a Pune, Maharashtra property rental and roommate discovery platform for 1RK, 1BHK, 2BHK & 3BHK flats and flatmates.',
  intro:
    'WithBroker Pune (www.withbrokers.in) is a Pune-focused property rental and roommate discovery platform built to help tenants, students, working professionals, and flat owners connect directly with clear, upfront rental details.',
  sections: [
    {
      heading: 'Who We Are',
      paragraphs: [
        'WithBroker operates officially at https://www.withbrokers.in/ and serves renters and property owners across Pune, Maharashtra, India. Our focus is straightforward: make finding 1RK, 1BHK, 2BHK, and 3BHK flats, rental rooms, and compatible roommates in Pune transparent, fast, and practical.',
        'Whether you are relocating for work in East Pune IT corridors, studying near Symbiosis or DY Patil campuses, or listing a vacant apartment as an owner, WithBroker Pune brings live rental properties and Roommate Connect vacancies together in one clean platform.',
      ],
    },
    {
      heading: 'What WithBroker Pune Offers',
      paragraphs: [
        'Every property and roommate submission is reviewed before publishing so renters can evaluate real apartment photos, monthly rent, security deposit, brokerage status, furnishing, and move-in dates upfront.',
      ],
      bullets: [
        '1RK, 1BHK, 2BHK, and 3BHK rental flats across Pune neighborhoods including Wadgaon Sheri, Viman Nagar, Kharadi, Lohegaon, Kalyani Nagar, Koregaon Park, Dhanori, and Hadapsar.',
        'Roommate Connect for pre-occupied and new flats with per-person rent, gender preferences, and privacy-protected coordination.',
        'Free property submission for flat owners and local brokers with no mandatory login required.',
        'Direct WhatsApp helpdesk (+91 9834626078) and an active Pune WhatsApp Rental Community for fast availability checks and visit scheduling.',
      ],
    },
    {
      heading: 'Privacy, Moderation & Official Channels',
      paragraphs: [
        'We respect user privacy. Submitter phone numbers and private contact fields stay protected from public scraping, and rented or filled listings are marked clearly so house hunters do not waste time chasing outdated posts.',
        'Our only official website is https://www.withbrokers.in/ and our official Instagram profile is https://www.instagram.com/with_broker/. WithBroker Pune is an independent Pune rental and roommate platform.',
      ],
    },
  ],
};

export const CONTACT_PAGE_META = {
  path: '/contact',
  h1: 'Contact WithBroker Pune',
  title: 'Contact WithBroker Pune – WhatsApp Helpdesk, Listings & Support',
  description:
    'Contact WithBroker Pune (www.withbrokers.in) on WhatsApp (+91 9834626078), join our Pune rental community, or follow @with_broker on Instagram for flats and roommates.',
  intro:
    'Reach the WithBroker Pune team directly for rental flat availability, visit coordination, free property listing help, or roommate posting support across Pune, Maharashtra.',
};

export const OFFICIAL_FAQ_ITEMS: SeoFaqItem[] = [
  {
    question: 'What is WithBroker Pune and what is its official website?',
    answer:
      'WithBroker Pune is a property rental and roommate discovery platform serving Pune, Maharashtra, India. Our only official website is https://www.withbrokers.in/ and our official Instagram profile is https://www.instagram.com/with_broker/.',
  },
  {
    question: 'How do I find a 1RK, 1BHK, 2BHK, or 3BHK flat for rent in Pune on WithBroker?',
    answer:
      'Visit https://www.withbrokers.in/ and filter available listings by Pune locality, property type (1RK, 1BHK, 2BHK, 3BHK), furnishing status, and monthly rent budget. Open any property page to inspect real photos, deposit, brokerage details, and message our WhatsApp helpdesk (+91 9834626078) to check live availability and schedule a site visit.',
  },
  {
    question: 'Which Pune areas does WithBroker Pune cover?',
    answer:
      'WithBroker Pune covers major residential, IT, and student hubs across Pune, including Wadgaon Sheri, Viman Nagar, Kharadi, Lohegaon, Kalyani Nagar, Koregaon Park, Dhanori, Hadapsar, Chandan Nagar, Keshav Nagar, Mundhwa, Magarpatta, Yerawada, Wakad, Hinjewadi, Baner, Aundh, Kothrud, Pimple Saudagar, and Wanowrie.',
  },
  {
    question: 'Is listing a rental property on WithBroker Pune really free?',
    answer:
      'Yes. Property owners and local brokers in Pune can submit rental flats with up to 8 photos, rent, deposit, and facility details completely free on www.withbrokers.in without needing to create an account. Every submission is reviewed before going live.',
  },
  {
    question: 'How does Roommate Connect work on WithBroker Pune?',
    answer:
      'Roommate Connect helps students and working professionals find male or female flatmates in pre-occupied or new flats across Pune. Listings display per-person monthly rent, deposit, room type, furnishing, and joining date, while personal phone numbers stay hidden from public scraping.',
  },
  {
    question: 'Are brokerage charges clearly mentioned on property listings?',
    answer:
      'Yes. Each property listing clearly displays whether brokerage is No Brokerage or Applicable along with monthly rent and security deposit details, so tenants know move-in costs before scheduling a visit.',
  },
  {
    question: 'How can I update or remove my property or roommate post once it is rented or filled?',
    answer:
      'For roommate posts created with Google sign-in, you can edit details or mark a vacancy as Fulfilled anytime from My Roommate Listings. For property submissions or quick removal requests, message our WhatsApp helpdesk at +91 9834626078 with your listing code (for example, WB-1001).',
  },
  {
    question: 'How do I stay updated on newly added Pune flats and roommate openings?',
    answer:
      'You can join our official WithBroker Pune WhatsApp Rental Community or follow our official Instagram page (@with_broker) at https://www.instagram.com/with_broker/ for regular updates on Pune rental availability.',
  },
];

export const FAQ_PAGE_META = {
  path: '/faq',
  h1: 'Frequently Asked Questions — WithBroker Pune',
  title: 'FAQ – Renting Flats & Finding Roommates in Pune | WithBroker Pune',
  description:
    'Clear answers to common questions about renting 1RK, 1BHK, 2BHK & 3BHK flats, finding roommates, free property listing, and official contact channels on WithBroker Pune.',
  intro:
    'Everything tenants, students, working professionals, flatmates, and property owners need to know about using WithBroker Pune (www.withbrokers.in).',
};

export interface LegalPageSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export const PRIVACY_POLICY_PAGE_META: {
  path: '/privacy-policy';
  h1: string;
  title: string;
  description: string;
  intro: string;
  effectiveLabel: string;
  sections: LegalPageSection[];
} = {
  path: '/privacy-policy',
  h1: 'Privacy Policy — WithBroker Pune',
  title: 'Privacy Policy | WithBroker Pune (www.withbrokers.in)',
  description:
    'Read how WithBroker Pune collects, uses, encrypts, and protects data across property listings, Roommate Connect, Firebase Authentication, CRM enquiries, and Meta Instagram integration.',
  intro:
    'WithBroker Pune (https://www.withbrokers.in/) operates a property rental and roommate discovery platform serving Pune, Maharashtra, India. This Privacy Policy accurately explains what information is collected, how it is stored and protected (including AES-256-GCM encryption for Meta Instagram tokens in Neon PostgreSQL), which third-party services are used, and how you can manage or delete your data.',
  effectiveLabel: 'Updated: December 2026',
  sections: [
    {
      id: 'information-collected',
      heading: '1. Information We Collect and How We Use It',
      paragraphs: [
        'We collect only the information needed to operate property rental discovery, roommate matching, owner submissions, enquiry follow-ups, and authorized platform administration.',
      ],
      bullets: [
        'Property Submissions: Property title, type (1RK/1BHK/2BHK/3BHK), locality, sub-locality, rent, security deposit, brokerage status, furnishing, facilities, photos, and submitter contact details submitted through our listing form so submissions can be reviewed and published.',
        'Roommate Connect Listings: Room type, per-person rent, deposit, preferred gender, joining date, area/building note, description, photos, and contact preferences submitted for roommate discovery. Personal phone numbers are protected from public scraping.',
        'Enquiries and CRM Records: Contact details (such as name and phone number), housing requirements, enquiry messages, site-visit notes, and follow-up history submitted via public enquiry forms or messaging integrations.',
        'First-Party Analytics (Consent-Gated): When visitors allow privacy-safe first-party analytics via our on-site notice bar, WithBroker records basic platform usage events (such as page views and listing interactions) to improve Pune rental discovery. Visitors may opt out at any time using the notice bar.',
        'Administrator Portal Credentials: Access to the WithBroker Admin Dashboard is restricted strictly to authorized administrator accounts verified through Firebase Authentication.',
      ],
    },
    {
      id: 'firebase-auth',
      heading: '2. Firebase Authentication',
      paragraphs: [
        'WithBroker uses Google Firebase Authentication (Google Sign-In) for two specific purposes: allowing Roommate Connect posters to manage their own listings via My Roommate Listings, and authenticating authorized WithBroker administrators for the Admin Dashboard.',
        'Standard browsing of rental flats, location pages, guides, and public FAQs does not require creating an account. Submitting a rental property through the owner form also does not require login.',
        'Administrative access is enforced strictly by verified administrator email checks on both Firestore security rules and protected backend API endpoints.',
      ],
    },
    {
      id: 'listings-crm-data',
      heading: '3. Property Listings and CRM Data Storage',
      paragraphs: [
        'Published property listings, pending property submissions, roommate listings and moderation reports, CRM operational records, and consent-gated analytics events are stored in Google Cloud Firestore.',
      ],
      bullets: [
        'Publicly visible listings display rental details (rent, deposit, locality, furnishing, brokerage status, photos) while hiding private submitter contact numbers from public listing payloads.',
        'Internal CRM collections (including crm_leads, crm_contacts, crm_requirements, crm_public_enquiries, crm_tasks, crm_site_visits, crm_deals, crm_expenses, crm_conversations, crm_messages, crm_audit_logs, and crm_analytics_events) are restricted to authenticated WithBroker administrators via Firestore security rules, except for validated write-only public enquiry and consent-gated analytics event creation.',
      ],
    },
    {
      id: 'instagram-meta-api',
      heading: '4. Instagram and Meta API Integration',
      paragraphs: [
        'WithBroker includes an internal Instagram Marketing module in the Admin Dashboard that connects the official WithBroker Instagram Professional account via Meta Unified Login (Facebook Login for Business, Graph API v22.0).',
        'This integration is strictly limited to authorized WithBroker administrators. Public website visitors and Roommate Connect users are never asked to connect an Instagram or Facebook account.',
        'Automated publishing to Instagram is currently disabled. The integration currently connects only for account verification and read-only status/profile discovery inside the Admin Dashboard.',
      ],
    },
    {
      id: 'oauth-permissions-tokens',
      heading: '5. OAuth Permissions and Access Token Handling',
      paragraphs: [
        'When an authorized administrator links the WithBroker Instagram account using Meta Unified Login, our backend requests and inspects basic account permissions required to verify and identify the connected Instagram Professional account.',
      ],
      bullets: [
        'Permissions Used: instagram_business_basic or instagram_basic for account identity and profile discovery. Publishing permissions (such as instagram_business_content_publish) are not used for automatic posting at this time.',
        'OAuth State Security: Every login attempt generates a cryptographically random, single-use OAuth state value whose SHA-256 hash is stored server-side with a strict 10-minute expiration, bound to an HttpOnly, Secure, SameSite=None browser cookie to prevent CSRF and replay attacks.',
        'No Client Exposure: Meta App Secret, OAuth authorization codes, and Instagram/Meta access tokens are processed exclusively on the server and are never exposed to frontend JavaScript, browser storage, URLs, or application logs.',
      ],
    },
    {
      id: 'encrypted-neon-storage',
      heading: '6. AES-256-GCM Encrypted Token Storage in Neon PostgreSQL',
      paragraphs: [
        'WithBroker stores Meta/Instagram OAuth integration data in a dedicated serverless Neon PostgreSQL database using strict encryption and access controls:',
      ],
      bullets: [
        'Encrypted Connection Store (crm_instagram_connections): Access tokens and connection credentials are encrypted server-side using AES-256-GCM authenticated encryption (with a random initialization vector, authentication tag, and server-only encryption key) before being persisted.',
        'Single-Use OAuth State Table (crm_instagram_oauth_states): Stores only SHA-256 hashes of OAuth state values and browser nonces with timestamps and atomic consumption flags. Records expire after 10 minutes.',
        'Fail-Closed Production Policy: In production, the backend requires persistent Neon PostgreSQL storage and the server encryption key, and does not fall back to in-memory storage.',
        'Only sanitized status metadata (such as connection state, Instagram handle, account type, granted permission names, and timestamps) is returned to the authenticated Admin Dashboard.',
      ],
    },
    {
      id: 'retention-deletion',
      heading: '7. Data Retention and Deletion Practices',
      paragraphs: [
        'WithBroker aims to keep data only as long as operationally needed for active listings, enquiries, platform security, and legal compliance. We do not publish an unverified fixed retention period for property listings, roommate posts, CRM records, or analytics events at this time.',
      ],
      bullets: [
        'Instagram OAuth States: Expire automatically after 10 minutes and are single-use.',
        'Instagram Connection Tokens: Deleted immediately from Neon PostgreSQL (crm_instagram_connections) when an administrator clicks Disconnect Instagram in the Admin Dashboard, accompanied by a DELETE /me/permissions revocation request to Meta.',
        'Roommate Connect Posts: Authenticated posters can edit details or mark listings as Fulfilled at any time from My Roommate Listings.',
        'Manual Deletion Requests: You can request deletion of property submissions, roommate posts, CRM enquiries, or stored personal/integration data through our Data Deletion Instructions page (/data-deletion) or via our WhatsApp helpdesk (+91 9834626078).',
      ],
    },
    {
      id: 'third-party-services',
      heading: '8. Third-Party Services',
      paragraphs: [
        'WithBroker relies on the following third-party providers and optional integrations to run the platform:',
      ],
      bullets: [
        'Google Firebase (Authentication & Cloud Firestore): User/admin sign-in and primary application database for listings, roommate posts, CRM records, and consent-gated analytics.',
        'Meta Platforms (Facebook Login for Business / Instagram Graph API): Admin-only Instagram account connection and permission management.',
        'Neon PostgreSQL: Serverless PostgreSQL storage for hashed OAuth states and AES-256-GCM encrypted Instagram connection tokens.',
        'Vercel: Production hosting, edge routing, and serverless API execution.',
        'WhatsApp: Click-to-chat helpdesk links (+91 9834626078), community group link, and an optional webhook endpoint (/api/webhooks/whatsapp) when configured with Meta WhatsApp Business credentials.',
        'Telegram (Optional): Admin alert notifications and optional webhook endpoint (/api/webhooks/telegram) only when configured via server environment variables.',
        'Google Maps Platform (Optional): Interactive location maps and location picker when a Maps API key is configured.',
      ],
    },
    {
      id: 'user-rights',
      heading: '9. Your Privacy Rights and Choices',
      paragraphs: [
        'Depending on how you interact with WithBroker Pune, you have the following controls and rights:',
      ],
      bullets: [
        'Access and Correction: Request confirmation of personal data associated with your listing or enquiry, or ask us to update inaccurate details.',
        'Analytics Opt-Out: Choose Opt Out in our on-site privacy notice bar to prevent first-party analytics event tracking.',
        'Listing Control: Update or mark your own Roommate Connect listing as Fulfilled anytime using My Roommate Listings.',
        'Instagram Revocation: Administrators can disconnect inside WithBroker Admin Dashboard and/or remove app permissions directly inside Meta/Facebook Business Integrations settings.',
        'Deletion: Submit a deletion request as described at https://www.withbrokers.in/data-deletion.',
      ],
    },
    {
      id: 'contact',
      heading: '10. Contact Information',
      paragraphs: [
        'For privacy questions, corrections, or data deletion requests relating to WithBroker Pune, please contact us through our verified official channels:',
      ],
      bullets: [
        'Platform: WithBroker Pune (https://www.withbrokers.in/)',
        'Service Location: Pune, Maharashtra, India',
        'WhatsApp Helpdesk / Phone: +91 9834626078',
        'Official Instagram: @with_broker (https://www.instagram.com/with_broker/)',
        'Contact Page: https://www.withbrokers.in/contact',
      ],
    },
  ],
};

export const TERMS_PAGE_META: {
  path: '/terms';
  h1: string;
  title: string;
  description: string;
  intro: string;
  effectiveLabel: string;
  sections: LegalPageSection[];
} = {
  path: '/terms',
  h1: 'Terms of Service — WithBroker Pune',
  title: 'Terms of Service | WithBroker Pune (www.withbrokers.in)',
  description:
    'Review the Terms of Service for using WithBroker Pune (www.withbrokers.in), including listing guidelines, Roommate Connect usage, acceptable conduct, and Meta Instagram integration terms.',
  intro:
    'By accessing or using WithBroker Pune (https://www.withbrokers.in/), you agree to these Terms of Service. These terms govern rental property discovery, free property submissions, Roommate Connect, enquiries, and authorized administrative integrations across Pune, Maharashtra, India.',
  effectiveLabel: 'Updated: December 2026',
  sections: [
    {
      id: 'platform-scope',
      heading: '1. Platform Overview and Scope',
      paragraphs: [
        'WithBroker Pune is an independent property rental and roommate discovery platform operating at https://www.withbrokers.in/. The platform helps tenants, students, working professionals, flat owners, and brokers share and browse 1RK, 1BHK, 2BHK, and 3BHK rental listings and roommate vacancies across Pune, Maharashtra, India.',
        'WithBroker Pune does not act as a bank, escrow service, or signatory to lease agreements between tenants, roommates, owners, or brokers.',
      ],
    },
    {
      id: 'accounts-access',
      heading: '2. Accounts and Authorized Access',
      paragraphs: [
        'Browsing public rental listings and submitting a free property listing do not require login. Google Sign-In via Firebase Authentication is used for managing your own Roommate Connect listings and for authorized WithBroker administrator access.',
        'You are responsible for maintaining control of your signed-in Google account. Unauthorized attempts to access the Admin Dashboard, CRM records, or protected API endpoints are strictly prohibited.',
      ],
    },
    {
      id: 'listings-moderation',
      heading: '3. Listings, Accuracy, and Moderation',
      paragraphs: [
        'Property owners, brokers, and roommate posters are responsible for ensuring that all submitted details—including rent, security deposit, brokerage applicability, furnishing, location, availability date, and photos—are truthful, current, and authorized for publication.',
      ],
      bullets: [
        'Submissions may be reviewed and moderated before appearing publicly on WithBroker Pune.',
        'WithBroker reserves the right to edit formatting, decline incomplete or misleading posts, mark listings as Rented Out or Fulfilled, or remove listings reported as inaccurate or fraudulent.',
        'Please notify our WhatsApp helpdesk (+91 9834626078) or update My Roommate Listings promptly once a property or roommate opening is filled.',
      ],
    },
    {
      id: 'acceptable-use',
      heading: '4. Acceptable Use and Prohibited Conduct',
      paragraphs: [
        'When using WithBroker Pune, you agree not to:',
      ],
      bullets: [
        'Post false, deceptive, duplicate, illegal, or unauthorized listings or photographs.',
        'Scrape, harvest, or misuse personal contact details, listing data, or protected API endpoints.',
        'Impersonate WithBroker Pune, property owners, tenants, or any third party.',
        'Interfere with platform security, OAuth flows, rate limits, or database access controls.',
        'Harass, spam, or send unlawful communications to users or our support team.',
      ],
    },
    {
      id: 'meta-instagram-integration',
      heading: '5. Meta and Instagram Integration Terms',
      paragraphs: [
        'The Instagram Marketing integration inside the WithBroker Admin Dashboard uses Meta Unified Login (Facebook Login for Business) and is strictly restricted to authorized WithBroker administrators.',
        'Use of Meta and Instagram APIs is also subject to Meta Platform Terms and Developer Policies. Automated publishing is currently disabled on WithBroker. Administrators may disconnect the linked Instagram account and revoke permissions at any time as outlined in our Data Deletion Instructions (/data-deletion).',
      ],
    },
    {
      id: 'third-party-links',
      heading: '6. Third-Party Services and External Links',
      paragraphs: [
        'WithBroker Pune links to or integrates with third-party platforms including WhatsApp, Instagram, Google Maps, Google Firebase, Neon PostgreSQL, and Vercel. Your interactions on external websites or messaging services are governed by those providers’ own terms and privacy policies.',
      ],
    },
    {
      id: 'disclaimers-liability',
      heading: '7. Verification Disclaimer and Limitation of Liability',
      paragraphs: [
        'While WithBroker Pune reviews submissions to improve listing quality, we do not guarantee the legal title, physical condition, safety, pricing, or conduct of any property, owner, broker, tenant, or roommate.',
        'Users are strongly advised to physically inspect properties, confirm ownership or authorization, review written leave-and-license/rental agreements, and verify identities before making any payment or deposit.',
        'To the extent permitted by applicable law, WithBroker Pune is provided on an “as is” and “as available” basis without warranties of uninterrupted availability, and WithBroker shall not be liable for indirect or consequential losses arising from off-platform rental arrangements or third-party service outages.',
      ],
    },
    {
      id: 'updates-contact',
      heading: '8. Changes to These Terms and Contact',
      paragraphs: [
        'We may update these Terms of Service to reflect platform improvements, legal requirements, or integration updates. Continued use of https://www.withbrokers.in/ after changes are published constitutes acceptance of the updated terms.',
        'For questions regarding these terms or to report a listing issue, contact WithBroker Pune via WhatsApp helpdesk (+91 9834626078) or visit https://www.withbrokers.in/contact.',
      ],
    },
  ],
};

export const DATA_DELETION_PAGE_META: {
  path: '/data-deletion';
  h1: string;
  title: string;
  description: string;
  intro: string;
  effectiveLabel: string;
  sections: LegalPageSection[];
} = {
  path: '/data-deletion',
  h1: 'User Data Deletion Instructions — WithBroker Pune',
  title: 'Data Deletion Instructions | WithBroker Pune (www.withbrokers.in)',
  description:
    'Step-by-step instructions to disconnect Instagram, revoke Meta permissions, remove Roommate Connect posts, and request deletion of personal or integration data on WithBroker Pune.',
  intro:
    'WithBroker Pune (https://www.withbrokers.in/) provides clear controls to disconnect linked Instagram accounts, revoke Meta permissions, manage your roommate listings, and request deletion of any personal, listing, enquiry, or integration data stored by our platform.',
  effectiveLabel: 'Updated: December 2026',
  sections: [
    {
      id: 'disconnect-instagram',
      heading: '1. Disconnect Instagram Inside WithBroker Admin Dashboard',
      paragraphs: [
        'Authorized WithBroker administrators who have linked an Instagram Professional account through Meta Unified Login can disconnect it immediately from inside the CRM:',
      ],
      bullets: [
        'Sign in to https://www.withbrokers.in/admin using your authorized administrator account.',
        'Open the Instagram Marketing section from the left navigation menu.',
        'Click Disconnect Instagram.',
        'Confirming this action immediately deletes the encrypted token record from crm_instagram_connections in our Neon PostgreSQL database and sends a DELETE /me/permissions revocation request to Meta.',
      ],
    },
    {
      id: 'revoke-meta-permissions',
      heading: '2. Revoke Permissions in Meta / Facebook Settings',
      paragraphs: [
        'You can independently revoke WithBroker CRM’s access directly inside your Facebook / Meta account at any time:',
      ],
      bullets: [
        'Log in to the Facebook account used during Meta Unified Login.',
        'Open Settings & Privacy, then choose Settings.',
        'Go to Security and Login → Business Integrations (or search for Business Integrations in Meta Account settings).',
        'Locate WithBroker CRM and select Remove.',
        'Confirm removal to revoke all granted OAuth permissions on Meta’s side. Any temporary single-use OAuth states stored by WithBroker expire automatically after 10 minutes.',
      ],
    },
    {
      id: 'manage-roommate-posts',
      heading: '3. Manage or Close Your Roommate Connect Post',
      paragraphs: [
        'If you created a roommate vacancy using Google Sign-In, you can manage it directly without contacting support:',
      ],
      bullets: [
        'Visit https://www.withbrokers.in/my-roommates (or open My Roommate Listings from the site navigation) and sign in with the same Google account.',
        'Edit listing details or mark your listing as Fulfilled so it is no longer shown as an open vacancy.',
        'To permanently erase the underlying listing record and photos from our database, submit a deletion request as explained in Section 4 below.',
      ],
    },
    {
      id: 'request-data-deletion',
      heading: '4. Request Deletion of Personal, Listing, CRM, or Integration Data',
      paragraphs: [
        'If you would like WithBroker Pune to delete property submission details, Roommate Connect records, CRM enquiry data, or any remaining Meta/Instagram integration data associated with you, submit a request through our verified WhatsApp helpdesk:',
      ],
      bullets: [
        'Contact WithBroker Pune on WhatsApp at +91 9834626078 (also available at https://www.withbrokers.in/contact).',
        'State clearly that you are submitting a Data Deletion Request.',
        'Include enough information for us to locate and verify ownership of the records — such as your listing code (for example, WB-1001 or WB-RM-1001), the phone number or Google account email used for submission, or the linked Instagram username (for admin integration records).',
        'Specify whether you want a single listing, enquiry record, or all associated personal/integration data deleted.',
        'Do NOT send passwords, OTPs, Meta App Secrets, or access tokens in your request message.',
      ],
    },
    {
      id: 'what-happens-next',
      heading: '5. Verification and What Gets Deleted',
      paragraphs: [
        'To protect users from unauthorized removals by third parties, we verify ownership before deleting personal or listing data. Once verified, we remove the requested active records from Cloud Firestore and/or Neon PostgreSQL and confirm completion through the same contact channel.',
      ],
      bullets: [
        'Immediate on Disconnect: Encrypted Instagram access tokens in crm_instagram_connections are deleted right away when Disconnect Instagram is clicked in the Admin Dashboard.',
        'Automatic Expiry: Cryptographic OAuth state hashes in crm_instagram_oauth_states are single-use and expire automatically after 10 minutes.',
        'On Verified Request: Property submissions, roommate posts, uploaded images referenced by removed listings, and associated enquiry/CRM contact fields are deleted once ownership is confirmed.',
        'Analytics Preference: To stop future first-party analytics collection in your browser, select Opt Out on our privacy notice bar or clear site storage in your browser settings.',
      ],
    },
  ],
};

export const PUNE_SEO_AREAS: PuneSeoArea[] = [
  {
    slug: 'wadgaon-sheri',
    name: 'Wadgaon Sheri',
    zone: 'East Pune',
    nearbySlugs: ['viman-nagar', 'kharadi', 'kalyani-nagar', 'chandan-nagar', 'yerawada'],
    landmarks: ['Phoenix Marketcity border', 'Oxygen Park', 'E-Space IT Park', 'Nagar Road'],
    intro:
      'Wadgaon Sheri is one of East Pune’s most practical residential hubs for working professionals and students commuting to Viman Nagar, Kharadi, Kalyani Nagar, and Yerawada. It offers a strong mix of budget 1RK rooms, 1BHK apartments, and spacious 2BHK flats at lower monthly rents than neighbouring prime pockets.',
    commuteNote:
      'Direct road access to Nagar Road, Pune Airport (15 mins), EON IT Park Kharadi (15 mins), and Business Bay / Commerzone Yerawada.',
    matchKeywords: ['wadgaon sheri', 'wadgaonsheri', 'somnath nagar', 'mate nagar', 'ganesh nagar', 'kamal nagar', 'sainath nagar'],
    faqs: [
      {
        question: 'What types of flats are available for rent in Wadgaon Sheri, Pune?',
        answer:
          'Wadgaon Sheri has unfurnished, semi-furnished, and fully furnished 1RK, 1BHK, and 2BHK flats in standalone buildings and residential societies near Post Office, Mate Nagar, Somnath Nagar, and the Phoenix Mall border.',
      },
      {
        question: 'Is Wadgaon Sheri good for IT professionals working in Kharadi or Viman Nagar?',
        answer:
          'Yes. Wadgaon Sheri sits directly between Viman Nagar and Kharadi along Nagar Road, making daily commutes to EON IT Park, World Trade Center, Giga Space, and Weikfield IT Park short and affordable.',
      },
      {
        question: 'Can bachelors and students find rental rooms or roommates in Wadgaon Sheri?',
        answer:
          'Yes. Many owners and pre-occupied 2BHK flats in Wadgaon Sheri welcome working bachelors and students. You can check eligibility and deposit terms upfront on each WithBroker listing.',
      },
    ],
  },
  {
    slug: 'viman-nagar',
    name: 'Viman Nagar',
    zone: 'East Pune',
    nearbySlugs: ['wadgaon-sheri', 'kalyani-nagar', 'lohegaon', 'kharadi', 'yerawada'],
    landmarks: ['Phoenix Marketcity Mall', 'Symbiosis International University', 'Pune Airport', 'Giga Space IT Park'],
    intro:
      'Viman Nagar is a prime East Pune neighbourhood prized by Symbiosis students, aviation staff, and IT professionals. Known for walkable cafés, gated societies, and proximity to Pune Airport and Phoenix Marketcity, it has strong demand for 1BHK, 2BHK, and shared flatmate rooms.',
    commuteNote:
      '5–10 minutes to Pune International Airport, Giga Space, and Kalyani Nagar Metro Station on the Aqua Line.',
    matchKeywords: ['viman nagar', 'vimannagar', 'datta mandir', 'symbiosis', 'phoenix mall'],
    faqs: [
      {
        question: 'Why is Viman Nagar popular for flats and roommates in Pune?',
        answer:
          'Viman Nagar combines proximity to Symbiosis campuses, Pune Airport, and East Pune IT parks with modern residential societies, supermarkets, and safe walkable streets.',
      },
      {
        question: 'Are shared rooms and preoccupied flats available in Viman Nagar?',
        answer:
          'Yes. Both students and working professionals regularly share 2BHK and 3BHK flats in Viman Nagar to split monthly rent and utility bills.',
      },
      {
        question: 'Which nearby areas offer more budget-friendly flats close to Viman Nagar?',
        answer:
          'Renters looking for lower monthly rents near Viman Nagar often consider adjacent Wadgaon Sheri, Lohegaon, and Chandan Nagar, all within a 10–15 minute commute.',
      },
    ],
  },
  {
    slug: 'kharadi',
    name: 'Kharadi',
    zone: 'East Pune',
    nearbySlugs: ['wadgaon-sheri', 'chandan-nagar', 'keshav-nagar', 'viman-nagar', 'mundhwa'],
    landmarks: ['EON IT Park', 'World Trade Center Pune', 'Gera Commerzone', 'Kharadi Bypass'],
    intro:
      'Kharadi is Pune’s fast-growing eastern IT corridor anchored by EON IT Park, World Trade Center, and Gera Commerzone. Families and tech employees look here for modern gated-society 1BHK, 2BHK, and 3BHK flats as well as shared rooms close to office campuses.',
    commuteNote:
      'Walkable or 10-minute commute to EON IT Park and WTC, with connectivity via Nagar Road and Kharadi-Hadapsar Bypass.',
    matchKeywords: ['kharadi', 'eon it park', 'world trade center', 'tulaja bhavani nagar'],
    faqs: [
      {
        question: 'What rental options are common near EON IT Park in Kharadi?',
        answer:
          'Kharadi offers modern high-rise society 1BHK and 2BHK apartments alongside shared rooms in preoccupied flats for software engineers working at EON IT Park and WTC.',
      },
      {
        question: 'Are neighbouring areas like Keshav Nagar and Chandan Nagar close to Kharadi?',
        answer:
          'Yes. Keshav Nagar (via Mundhwa bridge) and Chandan Nagar (along Nagar Road) are right next to Kharadi and provide additional 1RK, 1BHK, and 2BHK rental options.',
      },
      {
        question: 'How can owners list a flat for rent in Kharadi on WithBroker?',
        answer:
          'Property owners and brokers can submit flat details and photos for free through WithBroker’s property submission page; verified listings go live for tenants searching Kharadi rentals.',
      },
    ],
  },
  {
    slug: 'kalyani-nagar',
    name: 'Kalyani Nagar',
    zone: 'East Pune',
    nearbySlugs: ['koregaon-park', 'viman-nagar', 'yerawada', 'wadgaon-sheri', 'mundhwa'],
    landmarks: ['Kalyani Nagar Metro Station', 'Cerebrum IT Park', 'Joggers Park', 'Trump Towers corridor'],
    intro:
      'Kalyani Nagar is an upscale, tree-lined residential and commercial locality between Koregaon Park and Viman Nagar. Served by the Pune Metro Aqua Line, it attracts corporate professionals looking for well-maintained 1BHK, 2BHK, and premium shared apartments.',
    commuteNote:
      'Direct Pune Metro Aqua Line access to Shivajinagar, Deccan, and Ramwadi, plus quick access to Koregaon Park and Yerawada.',
    matchKeywords: ['kalyani nagar', 'kalyaninagar', 'cerebrum', 'joggers park'],
    faqs: [
      {
        question: 'Does Kalyani Nagar have Pune Metro connectivity for daily commuters?',
        answer:
          'Yes. Kalyani Nagar Metro Station on the Aqua Line connects residents directly to Yerawada, Bund Garden, Pune Railway Station, and Civil Court.',
      },
      {
        question: 'What flat types are best for sharing in Kalyani Nagar?',
        answer:
          'Pre-occupied 2BHK and 3BHK apartments are popular among working professionals sharing rent in Kalyani Nagar, while couples and families prefer standalone 1BHK and 2BHK flats.',
      },
      {
        question: 'How do I verify deposit and brokerage terms before visiting a flat?',
        answer:
          'Every approved listing on WithBroker displays monthly rent, security deposit, furnishing status, and brokerage details upfront before you schedule a visit.',
      },
    ],
  },
  {
    slug: 'koregaon-park',
    name: 'Koregaon Park',
    zone: 'Central-East Pune',
    nearbySlugs: ['kalyani-nagar', 'mundhwa', 'yerawada', 'hadapsar', 'magarpatta'],
    landmarks: ['North Main Road', 'Lane 5 to Lane 7', 'Osho Teerth Park', 'Koregaon Park Annexe'],
    intro:
      'Koregaon Park (KP) is one of Pune’s most iconic green neighbourhoods, famous for quiet residential lanes, dining spots, and central connectivity. Renters choose KP and KP Annexe for boutique 1BHK and 2BHK homes and flatshare opportunities close to Kalyani Nagar and Mundhwa.',
    commuteNote:
      '5–15 minutes to Kalyani Nagar, Pune Junction Railway Station, Magarpatta, and Yerawada business parks.',
    matchKeywords: ['koregaon park', 'kp annexe', 'north main road'],
    faqs: [
      {
        question: 'What makes Koregaon Park attractive for renters in Pune?',
        answer:
          'Koregaon Park offers tree-shaded streets, proximity to central Pune and East Pune IT hubs, and a lively neighbourhood lifestyle with cafes and fitness studios.',
      },
      {
        question: 'Are budget shared rooms available near Koregaon Park?',
        answer:
          'Renters seeking lower budgets close to Koregaon Park frequently look at Koregaon Park Annexe, Mundhwa, and Keshav Nagar, or join preoccupied 2BHK flats as roommates.',
      },
      {
        question: 'Can I post a roommate requirement in Koregaon Park on WithBroker?',
        answer:
          'Yes. If you have a vacant room in a preoccupied flat in Koregaon Park or KP Annexe, you can post your roommate vacancy for free on WithBroker.',
      },
    ],
  },
  {
    slug: 'magarpatta',
    name: 'Magarpatta',
    zone: 'East Pune',
    nearbySlugs: ['hadapsar', 'keshav-nagar', 'mundhwa', 'kharadi', 'koregaon-park'],
    landmarks: ['Cybercity Magarpatta', 'Seasons Mall', 'Amanora Park Town', 'Aditi Garden'],
    intro:
      'Magarpatta City and its surrounding Hadapsar-Amanora belt form one of Pune’s largest integrated walk-to-work townships. IT professionals at Cybercity Magarpatta rely on nearby 1BHK, 2BHK, and shared flats for peaceful gated living and zero-hassle office commutes.',
    commuteNote:
      'Walkable access to Cybercity Magarpatta and Seasons Mall; 15–20 minutes to Kharadi, Mundhwa, and Solapur Highway.',
    matchKeywords: ['magarpatta', 'cybercity', 'amanora', 'seasons mall'],
    faqs: [
      {
        question: 'Is Magarpatta suitable for working professionals and families?',
        answer:
          'Yes. Magarpatta offers landscaped societies, schools, hospitals, and malls right next to Cybercity IT towers, making it popular with both families and young professionals.',
      },
      {
        question: 'Which nearby pockets are best for affordable flats near Magarpatta?',
        answer:
          'Hadapsar, Keshav Nagar, and Mundhwa sit right beside Magarpatta and offer 1RK, 1BHK, and 2BHK flats across a wide rent spectrum.',
      },
      {
        question: 'Can I filter furnished and unfurnished flats near Magarpatta?',
        answer:
          'Yes. Use the furnishing, flat type, and rent filters on WithBroker to compare live available apartments before booking a visit.',
      },
    ],
  },
  {
    slug: 'hadapsar',
    name: 'Hadapsar',
    zone: 'East Pune',
    nearbySlugs: ['magarpatta', 'mundhwa', 'keshav-nagar', 'koregaon-park', 'kharadi'],
    landmarks: ['SP Infocity Phursungi', 'Magarpatta Road', 'Hadapsar Gadital', 'Pune-Solapur Highway'],
    intro:
      'Hadapsar is a large, well-connected eastern Pune suburb serving commuters at Magarpatta Cybercity, SP Infocity, and Serum Institute. It offers value-for-money 1RK rooms, 1BHK apartments, and family 2BHK flats with everyday markets and bus connectivity.',
    commuteNote:
      'Quick access to Magarpatta City, SP Infocity, Wanowrie, and Pune-Solapur Highway.',
    matchKeywords: ['hadapsar', 'wanowrie', 'wanawadi', 'phursungi', 'sade satra nali', 'handewadi'],
    faqs: [
      {
        question: 'Are affordable 1RK and 1BHK flats available for rent in Hadapsar?',
        answer:
          'Yes. Hadapsar and neighbouring Wanowrie / Magarpatta Road pockets offer budget-friendly 1RK, 1BHK, and spacious 2BHK apartments suitable for both families and working bachelors.',
      },
      {
        question: 'How far is Hadapsar from Magarpatta IT Park and SP Infocity?',
        answer:
          'Magarpatta Cybercity is adjacent to Hadapsar (5–10 minutes), and SP Infocity is roughly 10–15 minutes away along the Pune-Solapur Highway.',
      },
      {
        question: 'How do I contact an owner or local coordinator for Hadapsar flats?',
        answer:
          'Open any approved Hadapsar listing on WithBroker to inspect photos, rent, and deposit terms, then tap WhatsApp to check current availability and arrange a visit.',
      },
    ],
  },
  {
    slug: 'keshav-nagar',
    name: 'Keshav Nagar',
    zone: 'East Pune',
    nearbySlugs: ['mundhwa', 'kharadi', 'magarpatta', 'hadapsar', 'wadgaon-sheri'],
    landmarks: ['Keshav Nagar Main Road', 'Mundhwa-Kharadi Bridge', 'Near EON IT Park & Magarpatta'],
    intro:
      'Keshav Nagar (Mundhwa) has become a go-to residential zone for IT employees working across both Kharadi and Magarpatta. New high-rise societies and independent buildings provide well-priced 1RK rooms, 1BHK flats, and modern 2BHK apartments.',
    commuteNote:
      'Strategically placed between Kharadi EON IT Park (10–15 mins) and Magarpatta Cybercity / Amanora (10–15 mins).',
    matchKeywords: ['keshav nagar', 'keshavnagar'],
    faqs: [
      {
        question: 'Why do IT professionals choose Keshav Nagar for rental flats?',
        answer:
          'Keshav Nagar sits right between Kharadi and Magarpatta, offering newer apartments and furnished 1RK/1BHK options at competitive monthly rents.',
      },
      {
        question: 'Are furnished 1RK and 1BHK options available in Keshav Nagar, Pune?',
        answer:
          'Yes. Keshav Nagar has both furnished rooms for working bachelors and unfurnished or semi-furnished 1BHK/2BHK society flats for families and flatmates.',
      },
      {
        question: 'Is two-wheeler and car parking available in Keshav Nagar buildings?',
        answer:
          'Most newer societies include covered parking while standalone buildings offer two-wheeler parking. Check each WithBroker listing’s specification table for exact parking availability.',
      },
    ],
  },
  {
    slug: 'mundhwa',
    name: 'Mundhwa',
    zone: 'East Pune',
    nearbySlugs: ['keshav-nagar', 'koregaon-park', 'magarpatta', 'kalyani-nagar', 'kharadi'],
    landmarks: ['Mundhwa Chowk', 'Koregaon Park Annexe', 'Passport Seva Kendra corridor'],
    intro:
      'Mundhwa sits at the strategic junction connecting Koregaon Park, Kalyani Nagar, Magarpatta, and Kharadi. Renters looking for central East Pune access without Koregaon Park rent premiums favour Mundhwa for 1BHK, 2BHK, and shared accommodation.',
    commuteNote:
      '10 minutes to Koregaon Park, Magarpatta Cybercity, and Kharadi IT corridor via Mundhwa Chowk.',
    matchKeywords: ['mundhwa', 'pingale vasti', 'ghorpadi'],
    faqs: [
      {
        question: 'How well connected is Mundhwa to East Pune IT hubs?',
        answer:
          'Mundhwa links directly to Magarpatta City, Kharadi EON IT Park, Koregaon Park, and Kalyani Nagar, making it convenient for professionals commuting across East Pune.',
      },
      {
        question: 'Are roommate and shared flat options available in Mundhwa?',
        answer:
          'Yes. Pre-occupied 2BHK flats near Mundhwa Chowk and Keshav Nagar frequently seek male and female flatmates.',
      },
      {
        question: 'What should tenants check before finalizing a flat in Mundhwa?',
        answer:
          'Verify 24-hour water supply, society maintenance charges, notice period, and exact deposit refund clauses in the registered leave and license agreement.',
      },
    ],
  },
  {
    slug: 'yerawada',
    name: 'Yerawada',
    zone: 'East-Central Pune',
    nearbySlugs: ['kalyani-nagar', 'viman-nagar', 'wadgaon-sheri', 'vishrantwadi', 'koregaon-park'],
    landmarks: ['Commerzone IT Park', 'Business Bay', 'Yerawada Metro Station', 'Shastri Nagar'],
    intro:
      'Yerawada is a major corporate hub home to Commerzone, Business Bay, and Panchshil Tech Park, with direct Pune Metro connectivity. Shastri Nagar and nearby Yerawada pockets offer convenient 1BHK, 2BHK, and flatshare choices close to offices and Pune Airport.',
    commuteNote:
      'Served by Yerawada & Kalyani Nagar Metro stations; immediate access to Airport Road and Nagar Road.',
    matchKeywords: ['yerawada', 'yerwada', 'shastri nagar', 'commerzone', 'business bay'],
    faqs: [
      {
        question: 'Which pockets of Yerawada are popular for rental apartments?',
        answer:
          'Shastri Nagar, Airport Road corridor, and societies close to Commerzone and Business Bay are top choices for working professionals.',
      },
      {
        question: 'Is Yerawada connected to the Pune Metro?',
        answer:
          'Yes. Yerawada has Aqua Line Metro access linking quickly to Pune Railway Station, Civil Court, and Kalyani Nagar.',
      },
      {
        question: 'Can I find nearby alternatives if Yerawada inventory is full?',
        answer:
          'Adjacent Wadgaon Sheri, Vishrantwadi, and Viman Nagar are just 10–15 minutes away and regularly list verified 1RK, 1BHK, and 2BHK flats.',
      },
    ],
  },
  {
    slug: 'baner',
    name: 'Baner',
    zone: 'West Pune',
    nearbySlugs: ['aundh', 'wakad', 'hinjewadi', 'pimple-saudagar', 'kothrud'],
    landmarks: ['Baner High Street', 'Balewadi High Street', 'Mumbai-Pune Bypass (NH-48)'],
    intro:
      'Baner is West Pune’s vibrant residential and dining hub situated along the Mumbai-Pune Bypass corridor. Popular with Hinjewadi and Balewadi tech professionals, Baner offers modern 1BHK, 2BHK, and 3BHK apartments alongside lively flatshare communities.',
    commuteNote:
      'Direct access to Balewadi High Street, Aundh (10 mins), Wakad (10 mins), and Hinjewadi Phase 1 (15–20 mins).',
    matchKeywords: ['baner', 'balewadi', 'pashan', 'sus road'],
    faqs: [
      {
        question: 'Is Baner a good area to live if you work in Hinjewadi IT Park?',
        answer:
          'Yes. Baner offers direct highway access to Hinjewadi while providing established cafes, gyms, hospitals, and residential societies closer to central West Pune.',
      },
      {
        question: 'What flat types are most popular in Baner?',
        answer:
          'Semi-furnished and furnished 2BHK flats (often shared by flatmates) and 1BHK apartments near Baner Road and Balewadi are in highest demand.',
      },
      {
        question: 'How do I list my vacant flat or room in Baner on WithBroker?',
        answer:
          'Owners and flatmates can submit rental flats or roommate vacancies for free on WithBroker without mandatory login.',
      },
    ],
  },
  {
    slug: 'hinjewadi',
    name: 'Hinjewadi',
    zone: 'West Pune / PCMC',
    nearbySlugs: ['wakad', 'baner', 'pimple-saudagar', 'aundh', 'kothrud'],
    landmarks: ['Rajiv Gandhi Infotech Park (Phase 1, 2 & 3)', 'Maan', 'Mhalunge'],
    intro:
      'Hinjewadi houses Rajiv Gandhi Infotech Park across Phases 1, 2, and 3, making it Pune’s largest IT employment zone. Tech professionals, interns, and newcomers search Hinjewadi for walk-to-office 1BHK/2BHK apartments, studio rooms, and preoccupied flatmate vacancies.',
    commuteNote:
      'Located right at Hinjewadi Phase 1–3 campuses with quick access to Wakad, Bhumkar Chowk, and Mumbai-Pune Expressway.',
    matchKeywords: ['hinjewadi', 'hinjawadi', 'rajiv gandhi infotech', 'marunji', 'maan'],
    faqs: [
      {
        question: 'Should I rent in Hinjewadi or nearby Wakad?',
        answer:
          'Living inside Hinjewadi Phase 1–3 minimizes office travel time, while Wakad and Tathawade offer slightly wider shopping, transit, and budget flatmate options 10–15 minutes away.',
      },
      {
        question: 'Are preoccupied flats and single rooms available in Hinjewadi?',
        answer:
          'Yes. Thousands of IT employees share 2BHK and 3BHK apartments in Hinjewadi societies, creating regular male and female roommate openings.',
      },
      {
        question: 'Can I compare deposit and furnishing details before visiting?',
        answer:
          'Yes. WithBroker lists rent, security deposit, furnishing status, and brokerage terms transparently on every approved listing.',
      },
    ],
  },
  {
    slug: 'wakad',
    name: 'Wakad',
    zone: 'West Pune / PCMC',
    nearbySlugs: ['hinjewadi', 'pimple-saudagar', 'baner', 'aundh', 'kothrud'],
    landmarks: ['Bhumkar Chowk', 'Phoenix Mall of the Millennium', 'Tathawade', 'Mumbai-Pune Highway'],
    intro:
      'Wakad and neighbouring Tathawade sit right along the Mumbai-Pune Highway next to Bhumkar Chowk and Hinjewadi IT Park. With modern gated societies, colleges, and Phoenix Mall of the Millennium, Wakad is a top spot for 1BHK/2BHK rentals and female/male roommate vacancies.',
    commuteNote:
      '5–15 minutes to Hinjewadi Phase 1, Bhumkar Chowk, Pimple Saudagar, and Baner via NH-48.',
    matchKeywords: ['wakad', 'tathawade', 'bhumkar chowk', 'dange chowk', 'punawale'],
    faqs: [
      {
        question: 'Are female and male roommate vacancies available in Wakad and Tathawade?',
        answer:
          'Yes. Societies near Bhumkar Chowk, Tathawade, and Wakad main road frequently offer single-occupancy rooms in furnished 2BHK and 3BHK preoccupied flats.',
      },
      {
        question: 'How close is Wakad to Hinjewadi IT Park and Mumbai-Pune Highway?',
        answer:
          'Wakad borders the Mumbai-Pune Highway (NH-48) and sits just across the highway from Hinjewadi Phase 1, making daily commutes fast.',
      },
      {
        question: 'Are zero-brokerage roommate listings available in Wakad?',
        answer:
          'Yes. Many preoccupied flatmates post zero-brokerage rooms directly on WithBroker Roommate Connect with upfront rent and deposit terms.',
      },
    ],
  },
  {
    slug: 'kothrud',
    name: 'Kothrud',
    zone: 'West-Central Pune',
    nearbySlugs: ['karve-nagar', 'aundh', 'baner', 'wakad', 'hinjewadi'],
    landmarks: ['Vanaz & Anand Nagar Metro Stations', 'MIT-WPU', 'Karve Road', 'Paud Road'],
    intro:
      'Kothrud is one of Pune’s most established, family-friendly and student-friendly neighbourhoods, connected by the Pune Metro Aqua Line. Students at MIT-WPU and Cummins, along with families, search Kothrud for peaceful 1RK, 1BHK, and 2BHK flats and shared student rooms.',
    commuteNote:
      'Direct Pune Metro Aqua Line access via Vanaz, Anand Nagar, and Ideal Colony stations to Deccan, Shivajinagar, and East Pune.',
    matchKeywords: ['kothrud', 'paud road', 'vanaz', 'bavdhan', 'warje'],
    faqs: [
      {
        question: 'Is Kothrud a good area for students and families renting in Pune?',
        answer:
          'Yes. Kothrud offers safe residential lanes, proximity to MIT-WPU and Karve Road colleges, reliable civic amenities, and direct Pune Metro access.',
      },
      {
        question: 'Are single rooms and shared flats available near MIT Kothrud?',
        answer:
          'Yes. Students regularly share 1BHK and 2BHK flats in Kothrud and Karve Nagar. Browse WithBroker’s flats and roommate listings for current availability.',
      },
      {
        question: 'Does Kothrud connect easily to Hinjewadi or East Pune?',
        answer:
          'Yes. Kothrud connects to Hinjewadi/Baner via Chandani Chowk bypass and to East Pune (Kalyani Nagar/Ramwadi) directly via the Pune Metro Aqua Line.',
      },
    ],
  },
  {
    slug: 'aundh',
    name: 'Aundh',
    zone: 'North-West Pune',
    nearbySlugs: ['baner', 'pimple-saudagar', 'wakad', 'kothrud', 'hinjewadi'],
    landmarks: ['Westend Mall', 'Savitribai Phule Pune University', 'ITI Road', 'Bremen Chowk'],
    intro:
      'Aundh is an affluent, green West Pune neighbourhood near Pune University and Baner. Known for quiet societies, parks, and ITI Road conveniences, Aundh is favoured by families, researchers, and working professionals seeking well-kept 1BHK and 2BHK flats.',
    commuteNote:
      'Easy access to Pune University Circle, Baner, Pimple Saudagar, Shivajinagar, and Hinjewadi.',
    matchKeywords: ['aundh', 'iti road', 'westend', 'sangvi', 'bopodi'],
    faqs: [
      {
        question: 'What kind of rental properties are available in Aundh, Pune?',
        answer:
          'Aundh offers spacious 1BHK, 2BHK, and 3BHK apartments in established cooperative societies and newer residential buildings near ITI Road and DP Road.',
      },
      {
        question: 'Is Aundh convenient for Pune University students and West Pune commuters?',
        answer:
          'Yes. Savitribai Phule Pune University is right next to Aundh, and Baner / Pimple Saudagar are within a 10-minute drive.',
      },
      {
        question: 'Can I look for roommates in Aundh and nearby Baner together?',
        answer:
          'Yes. Use WithBroker’s Roommate Connect filters to compare active flatshare vacancies across Aundh, Baner, and Wakad.',
      },
    ],
  },
  {
    slug: 'pimple-saudagar',
    name: 'Pimple Saudagar',
    zone: 'PCMC / West Pune',
    nearbySlugs: ['wakad', 'aundh', 'baner', 'hinjewadi', 'kothrud'],
    landmarks: ['Kokne Chowk', 'Kunal Icon Road', 'Spot 18 Mall', 'Nashik Phata'],
    intro:
      'Pimple Saudagar is one of PCMC’s cleanest, best-planned residential neighbourhoods with wide roads, parks, and modern societies. Families and IT professionals commuting to Hinjewadi, Aundh, and Baner look here for well-maintained 1BHK and 2BHK apartments.',
    commuteNote:
      '10–15 minutes to Wakad, Aundh, and Hinjewadi Phase 1 via Kunal Icon Road and Wakad-Bhosari BRTS.',
    matchKeywords: ['pimple saudagar', 'pimplesaudagar', 'rahatani', 'pimple gurav', 'kokne chowk'],
    faqs: [
      {
        question: 'Why is Pimple Saudagar popular among families and IT employees?',
        answer:
          'Pimple Saudagar features organized gated societies, linear parks, schools, and fast commutes to Hinjewadi, Wakad, and Aundh.',
      },
      {
        question: 'What flat sizes are easiest to find in Pimple Saudagar?',
        answer:
          '1BHK and 2BHK flats in gated residential societies make up the bulk of rental options, with both semi-furnished and unfurnished layouts.',
      },
      {
        question: 'Are owners in Pimple Saudagar able to post properties for free?',
        answer:
          'Yes. Flat owners can post rental properties in Pimple Saudagar on WithBroker for free and connect with prospective tenants on WhatsApp.',
      },
    ],
  },
  {
    slug: 'vishrantwadi',
    name: 'Vishrantwadi',
    zone: 'North-East Pune',
    nearbySlugs: ['dhanori', 'lohegaon', 'yerawada', 'viman-nagar', 'wadgaon-sheri'],
    landmarks: ['Vishrantwadi Chowk', 'Alandi Road', 'Tingre Nagar', 'Airport Road'],
    intro:
      'Vishrantwadi sits along Alandi Road and Airport Road in North-East Pune, offering affordable housing close to Yerawada IT parks, Pune Airport, and Viman Nagar. It is popular for budget 1RK, 1BHK, and 2BHK flats in Tingre Nagar and Dhanori-border societies.',
    commuteNote:
      '10 minutes to Commerzone Yerawada, Business Bay, and Pune Airport.',
    matchKeywords: ['vishrantwadi', 'tingre nagar', 'kalas', 'alandi road'],
    faqs: [
      {
        question: 'Is Vishrantwadi affordable compared to Viman Nagar and Kalyani Nagar?',
        answer:
          'Yes. Vishrantwadi and nearby Tingre Nagar typically offer lower monthly rents while keeping commutes to Yerawada and Viman Nagar under 15 minutes.',
      },
      {
        question: 'What types of rental rooms are common in Vishrantwadi?',
        answer:
          'You can find 1RK rooms, 1BHK flats, and family 2BHK apartments across standalone buildings and residential societies along Airport Road and Alandi Road.',
      },
      {
        question: 'Which nearby areas should I explore alongside Vishrantwadi?',
        answer:
          'Dhanori, Lohegaon, Yerawada, and Wadgaon Sheri are all adjacent and offer similar commuter access.',
      },
    ],
  },
  {
    slug: 'dhanori',
    name: 'Dhanori',
    zone: 'North-East Pune',
    nearbySlugs: ['vishrantwadi', 'lohegaon', 'viman-nagar', 'yerawada', 'wadgaon-sheri'],
    landmarks: ['Porwal Road', 'Dhanori-Lohegaon Road', 'Near Pune Airport & Commerzone'],
    intro:
      'Dhanori is a rapidly developing North-East Pune residential zone appreciated for newer apartment societies and sensible rents near Viman Nagar, Pune Airport, and Yerawada. Young families and professionals look along Porwal Road and Dhanori main road for spacious 1BHK and 2BHK flats.',
    commuteNote:
      '10–15 minutes to Pune Airport, Viman Nagar, and Commerzone IT Park Yerawada.',
    matchKeywords: ['dhanori', 'porwal road', 'gokul nagar'],
    faqs: [
      {
        question: 'Why are renters moving to Dhanori in East Pune?',
        answer:
          'Dhanori offers modern gated societies with amenities at more budget-friendly rents than central Viman Nagar or Kalyani Nagar.',
      },
      {
        question: 'Is Dhanori convenient for people working in Viman Nagar or Kharadi?',
        answer:
          'Yes. Dhanori connects quickly to Viman Nagar and Airport Road, and reaches Kharadi via Lohegaon-Wagholi or Nagar Road.',
      },
      {
        question: 'Are 1BHK and 2BHK flats available for bachelors in Dhanori?',
        answer:
          'Many newer societies in Dhanori welcome working professionals and students; eligibility is listed clearly on every WithBroker flat page.',
      },
    ],
  },
  {
    slug: 'lohegaon',
    name: 'Lohegaon',
    zone: 'North-East Pune',
    nearbySlugs: ['viman-nagar', 'dhanori', 'vishrantwadi', 'wadgaon-sheri', 'chandan-nagar'],
    landmarks: ['DY Patil Knowledge City', 'Pune Airport Perimeter', 'Nimbalkar Nagar'],
    intro:
      'Lohegaon borders Viman Nagar and Pune Airport, making it a popular residential hub for DY Patil University students, aviation crew, and East Pune professionals. It offers affordable 1RK, 1BHK, and 2BHK flats in modern societies and independent buildings.',
    commuteNote:
      '5–10 minutes to Pune Airport, Viman Nagar, and DY Patil campuses; 15–20 minutes to Kharadi.',
    matchKeywords: ['lohegaon', 'lohgaon', 'dy patil', 'nimbalkar nagar'],
    faqs: [
      {
        question: 'Is Lohegaon a good option for students studying near Viman Nagar or DY Patil?',
        answer:
          'Yes. Lohegaon offers affordable 1RK rooms, 1BHK flats, and shared 2BHK accommodations right next to DY Patil campuses and Viman Nagar.',
      },
      {
        question: 'How far is Lohegaon from Pune Airport and Viman Nagar?',
        answer:
          'Lohegaon directly borders Pune Airport and Viman Nagar, making travel to Phoenix Mall and Symbiosis quick.',
      },
      {
        question: 'Can I list a room or flat in Lohegaon on WithBroker?',
        answer:
          'Yes. Flat owners, brokers, and flatmates can post Lohegaon rentals or roommate openings free on WithBroker.',
      },
    ],
  },
  {
    slug: 'chandan-nagar',
    name: 'Chandan Nagar',
    zone: 'East Pune',
    nearbySlugs: ['kharadi', 'wadgaon-sheri', 'viman-nagar', 'keshav-nagar', 'lohegaon'],
    landmarks: ['Nagar Road', 'Kharadi Bypass', 'Near EON IT Park & Phoenix Marketcity'],
    intro:
      'Chandan Nagar lies directly on Nagar Road between Wadgaon Sheri and Kharadi, offering some of the best commuter value in East Pune. Working professionals at EON IT Park, WTC, and Viman Nagar favour Chandan Nagar for accessible 1RK, 1BHK, and 2BHK rentals.',
    commuteNote:
      '5–10 minutes to Kharadi Bypass, EON IT Park, and Phoenix Marketcity Viman Nagar.',
    matchKeywords: ['chandan nagar', 'chandannagar', 'kharadi bypass'],
    faqs: [
      {
        question: 'Why do Kharadi IT employees rent flats in Chandan Nagar?',
        answer:
          'Chandan Nagar sits right along Nagar Road next to Kharadi Bypass, giving commuters a 5–10 minute ride to EON IT Park and WTC at practical monthly rents.',
      },
      {
        question: 'What flat types are available in Chandan Nagar?',
        answer:
          'Chandan Nagar has standalone 1RK and 1BHK apartments as well as 2BHK family and bachelor flats close to markets and public transport.',
      },
      {
        question: 'Which nearby localities can I also browse?',
        answer:
          'Adjacent Wadgaon Sheri, Kharadi, Viman Nagar, and Keshav Nagar are minutes away and regularly have live rental flats on WithBroker.',
      },
    ],
  },
  {
    slug: 'karve-nagar',
    name: 'Karve Nagar',
    zone: 'West-Central Pune',
    nearbySlugs: ['kothrud', 'aundh', 'baner', 'hinjewadi', 'wakad'],
    landmarks: ['Cummins College of Engineering', 'Karve Road corridor', 'Hingne Home Colony', 'Near Kothrud & Warje'],
    intro:
      'Karve Nagar is a well-established West-Central Pune residential locality popular with students, young professionals, and families. Situated near Kothrud, Warje, and Karve Road, it offers everyday civic conveniences alongside 1RK rooms, 1BHK apartments, 2BHK flats, and shared flatmate options.',
    commuteNote:
      'Connected via Karve Road, Paud Road, and the Mumbai-Pune Bypass (NH-48), with nearby Pune Metro Aqua Line access through Kothrud stations.',
    matchKeywords: ['karve nagar', 'karvenagar', 'hingne home colony', 'cummins college'],
    faqs: [
      {
        question: 'What types of rental properties are commonly searched in Karve Nagar, Pune?',
        answer:
          'Students and working professionals regularly look for 1RK rooms, 1BHK flats, 2BHK apartments, and shared roommate accommodations in Karve Nagar. Browse active WithBroker listings for current availability, rent, and deposit terms.',
      },
      {
        question: 'Which nearby Pune localities can I check alongside Karve Nagar?',
        answer:
          'Adjacent Kothrud (along with Aundh, Baner, Hinjewadi, and Wakad along the western corridor) offers additional verified flats and roommate openings on WithBroker.',
      },
      {
        question: 'How can owners list a vacant flat in Karve Nagar on WithBroker?',
        answer:
          'Property owners can submit 1RK, 1BHK, 2BHK, or 3BHK flats in Karve Nagar free of charge on WithBroker. Listings are reviewed before appearing publicly.',
      },
    ],
  },
];

export const PUNE_SEO_AREA_MAP = new Map<string, PuneSeoArea>(
  PUNE_SEO_AREAS.map((area) => [area.slug, area])
);

export const SEO_CATEGORY_PAGES: SeoCategoryPageConfig[] = [
  {
    path: '/flats-for-rent-in-pune',
    slug: 'flats-for-rent-in-pune',
    kind: 'flats',
    h1: 'Flats for Rent in Pune',
    title: 'Flats for Rent in Pune – Verified 1RK, 1BHK & 2BHK | WithBroker',
    description:
      'Explore verified flats for rent in Pune across Wadgaon Sheri, Viman Nagar, Kharadi, Keshav Nagar, Wanowrie and more. Compare rent, deposit & connect on WhatsApp.',
    intro:
      'Browse verified 1RK, 1BHK, 2BHK, and 3BHK flats for rent across Pune. Every listing on WithBroker displays clear monthly rent, security deposit, furnishing status, and real property photographs before you schedule a visit.',
    faqs: [
      {
        question: 'How do I find verified flats for rent in Pune on WithBroker?',
        answer:
          'Filter live Pune rental listings by locality, flat type (1RK, 1BHK, 2BHK, 3BHK), furnishing status, and monthly rent budget, then message directly on WhatsApp to confirm availability and book a visit.',
      },
      {
        question: 'Are both owner and broker rental listings available on WithBroker?',
        answer:
          'Yes. Each listing clearly indicates whether it is posted by an owner or broker along with upfront deposit and brokerage terms so there are no surprises.',
      },
      {
        question: 'Which Pune localities currently have rental flats listed?',
        answer:
          'WithBroker covers Pune-wide areas including Wadgaon Sheri, Viman Nagar, Kharadi, Keshav Nagar, Wanowrie, Wakad, Tathawade, and expands automatically as owners add new flats.',
      },
    ],
    relatedPaths: [
      '/1bhk-flats-for-rent-in-pune',
      '/2bhk-flats-for-rent-in-pune',
      '/rooms-for-rent-in-pune',
      '/roommates-in-pune',
      '/list-your-property-in-pune',
    ],
  },
  {
    path: '/1bhk-flats-for-rent-in-pune',
    slug: '1bhk-flats-for-rent-in-pune',
    kind: 'flats',
    filterPropertyType: '1BHK',
    h1: '1BHK Flats for Rent in Pune',
    title: '1BHK Flats for Rent in Pune – Furnished & Unfurnished | WithBroker',
    description:
      'Search verified 1BHK flats for rent in Pune with real photos, upfront monthly rent, deposit details, and instant WhatsApp inquiry on WithBroker.',
    intro:
      '1BHK flats are Pune’s most versatile rental choice for working professionals, couples, and small families. Compare unfurnished, semi-furnished, and fully furnished 1BHK apartments across key Pune areas with transparent deposit and move-in dates.',
    faqs: [
      {
        question: 'What is the typical deposit for a 1BHK flat in Pune?',
        answer:
          'Security deposits for 1BHK flats in Pune commonly range from 1 to 3 months of rent depending on furnishing and society rules. Exact deposit figures are shown on each WithBroker listing.',
      },
      {
        question: 'Are bachelors allowed in 1BHK flats in Pune?',
        answer:
          'Many 1BHK listings across Wadgaon Sheri, Viman Nagar, Kharadi, and Wakad welcome working bachelors and students. Check the Suitable For field on each listing.',
      },
    ],
    relatedPaths: [
      '/flats-for-rent-in-pune',
      '/2bhk-flats-for-rent-in-pune',
      '/rooms-for-rent-in-pune',
      '/guides/1bhk-vs-2bhk-which-is-better-for-sharing',
    ],
  },
  {
    path: '/2bhk-flats-for-rent-in-pune',
    slug: '2bhk-flats-for-rent-in-pune',
    kind: 'flats',
    filterPropertyType: '2BHK',
    h1: '2BHK Flats for Rent in Pune',
    title: '2BHK Flats for Rent in Pune – Family & Flatshare Homes | WithBroker',
    description:
      'Discover spacious 2BHK flats for rent in Pune for families and working professionals. View real apartment photos, monthly rent, deposit, and contact directly on WithBroker.',
    intro:
      'Looking for a spacious 2BHK flat in Pune for your family or to share with flatmates? Explore verified 2BHK apartments with balconies, modular kitchens, parking details, and clear rental terms.',
    faqs: [
      {
        question: 'Is renting a 2BHK flat with a roommate cheaper than a 1BHK in Pune?',
        answer:
          'Often yes. Splitting a 2BHK apartment between two or three working professionals lowers per-person rent and utilities while giving everyone a private bedroom or larger living space.',
      },
      {
        question: 'Do 2BHK listings on WithBroker include real apartment photos?',
        answer:
          'Yes. Approved listings include verified interior photos along with floor, bathroom, furnishing, and deposit details.',
      },
    ],
    relatedPaths: [
      '/flats-for-rent-in-pune',
      '/1bhk-flats-for-rent-in-pune',
      '/roommates-in-pune',
      '/guides/1bhk-vs-2bhk-which-is-better-for-sharing',
    ],
  },
  {
    path: '/rooms-for-rent-in-pune',
    slug: 'rooms-for-rent-in-pune',
    kind: 'flats',
    filterPropertyType: '1RK',
    h1: 'Rooms & 1RK for Rent in Pune',
    title: 'Rooms & 1RK for Rent in Pune – Affordable Single Rooms | WithBroker',
    description:
      'Find affordable 1RK rooms and single-occupancy flats for rent in Pune for students and bachelors. Compare verified room photos, rent, and deposit on WithBroker.',
    intro:
      'Explore budget-friendly 1RK studio rooms and single rooms for rent across Pune. Ideal for students, interns, and working bachelors looking for independent spaces near IT parks and colleges without stretching their monthly budget.',
    faqs: [
      {
        question: 'What is the difference between a 1RK room and a shared room in a 2BHK?',
        answer:
          'A 1RK gives you complete privacy with your own room, kitchen space, and bathroom, whereas a shared room in a preoccupied 2BHK splits common spaces like hall, kitchen, WiFi, and fridge with flatmates.',
      },
      {
        question: 'Are furnished 1RK rooms available in Pune?',
        answer:
          'Yes. Furnished 1RK options with bed, wardrobe, refrigerator, and western bathroom are regularly listed in areas like Keshav Nagar, Wadgaon Sheri, and Wakad.',
      },
    ],
    relatedPaths: [
      '/flats-for-rent-in-pune',
      '/1bhk-flats-for-rent-in-pune',
      '/shared-rooms-in-pune',
      '/roommates-in-pune',
    ],
  },
  {
    path: '/roommates-in-pune',
    slug: 'roommates-in-pune',
    kind: 'roommates',
    roommateFocus: 'all',
    h1: 'Roommates & Flatmates in Pune',
    title: 'Roommates in Pune – Find Verified Flatmates & Shared Rooms | WithBroker',
    description:
      'Find verified male and female roommates in Pune for preoccupied and new flats. Filter by area, rent per person, gender preference & move-in date on WithBroker.',
    intro:
      'Connect with genuine male and female roommates in Pune for preoccupied 2BHK/3BHK flats and new shared rentals. Review per-person monthly rent, deposit, furnishing, and joining date upfront while protecting personal phone privacy.',
    faqs: [
      {
        question: 'How does WithBroker protect privacy on roommate listings?',
        answer:
          'Personal phone numbers and exact building names are never exposed publicly unless the poster opts in. Inquiries route safely through WithBroker coordination using the unique Listing ID.',
      },
      {
        question: 'Can I filter for female-only or male-only roommate vacancies in Pune?',
        answer:
          'Yes. Use the Roommate Connect filters below to narrow vacancies by preferred gender, locality, monthly budget, and Pre-Occupied vs New Flat.',
      },
    ],
    relatedPaths: [
      '/shared-rooms-in-pune',
      '/room-partner-in-pune',
      '/shared-accommodation-in-pune',
      '/post-roommate-requirement-pune',
      '/guides/how-to-find-a-roommate-in-pune',
    ],
  },
  {
    path: '/shared-rooms-in-pune',
    slug: 'shared-rooms-in-pune',
    kind: 'roommates',
    roommateFocus: 'shared',
    h1: 'Shared Rooms in Pune',
    title: 'Shared Rooms in Pune – Pre-Occupied Flats & Single Occupancy | WithBroker',
    description:
      'Browse shared rooms and single-occupancy bedrooms in pre-occupied 2BHK & 3BHK flats across Pune. Transparent per-person rent, deposit, and zero-hassle connect.',
    intro:
      'Moving into a shared room or single-occupancy bedroom inside a pre-occupied Pune flat saves setup time and upfront furniture costs. Browse verified vacancies with WiFi, fridge, kitchen access, and transparent per-person rent.',
    faqs: [
      {
        question: 'Are brokerage-free shared rooms available in Pune?',
        answer:
          'Yes. Many flatmates looking for a replacement roommate in a pre-occupied flat post zero-brokerage vacancies directly on WithBroker.',
      },
      {
        question: 'What costs are usually shared in a pre-occupied flat?',
        answer:
          'Rent and security deposit are listed per person, while electricity, WiFi, drinking water, maid, or cook expenses are typically split equally among flatmates.',
      },
    ],
    relatedPaths: [
      '/roommates-in-pune',
      '/room-partner-in-pune',
      '/rooms-for-rent-in-pune',
      '/post-roommate-requirement-pune',
    ],
  },
  {
    path: '/shared-accommodation-in-pune',
    slug: 'shared-accommodation-in-pune',
    kind: 'roommates',
    roommateFocus: 'shared',
    h1: 'Shared Accommodation in Pune',
    title: 'Shared Accommodation in Pune – Verified Flatshares & Rooms | WithBroker',
    description:
      'Explore verified shared accommodation in Pune for students and working professionals. Compare furnished flatshares, preoccupied rooms & flatmate openings on WithBroker.',
    intro:
      'Find comfortable shared accommodation across East and West Pune without paying heavy hostel markups. Compare furnished flatshares, preoccupied 2BHK rooms, and transparent monthly budgets on WithBroker.',
    faqs: [
      {
        question: 'Is shared flat accommodation better than a PG in Pune?',
        answer:
          'Shared flats typically offer more space, fewer curfew restrictions, full kitchen access, and transparent utility splits compared to standard PGs.',
      },
      {
        question: 'How quickly do roommate vacancies expire on WithBroker?',
        answer:
          'Every roommate listing has an active expiry window and moderation review so outdated or filled rooms are removed automatically.',
      },
    ],
    relatedPaths: [
      '/roommates-in-pune',
      '/shared-rooms-in-pune',
      '/room-partner-in-pune',
      '/flats-for-rent-in-pune',
    ],
  },
  {
    path: '/room-partner-in-pune',
    slug: 'room-partner-in-pune',
    kind: 'roommates',
    roommateFocus: 'partner',
    h1: 'Find a Room Partner in Pune',
    title: 'Room Partner in Pune – Male & Female Flatmate Vacancies | WithBroker',
    description:
      'Looking for a compatible room partner in Pune? Browse verified male and female roommate posts or list your vacant room free on WithBroker.',
    intro:
      'Whether you need a room partner for an already-occupied flat or want to team up on a new 1BHK/2BHK rental in Pune, WithBroker helps you compare lifestyle preferences, rent splits, and move-in dates upfront.',
    faqs: [
      {
        question: 'Can I post a room partner requirement without creating an account?',
        answer:
          'Yes. You can submit your roommate requirement directly on WithBroker with zero listing charges; signing in is optional if you want to edit or renew your listing later.',
      },
      {
        question: 'What details help attract the right room partner quickly?',
        answer:
          'Include clear room photos, per-person rent, security deposit, preferred gender, furnishing amenities (WiFi, fridge, bed), and exact move-in date.',
      },
    ],
    relatedPaths: [
      '/roommates-in-pune',
      '/shared-rooms-in-pune',
      '/post-roommate-requirement-pune',
      '/guides/how-to-find-a-roommate-in-pune',
    ],
  },
  {
    path: '/list-your-property-in-pune',
    slug: 'list-your-property-in-pune',
    kind: 'owner',
    h1: 'List Your Flat for Rent in Pune FREE',
    title: 'List Your Flat for Rent in Pune FREE | WithBroker',
    description:
      'Have a flat, apartment or room available for rent in Pune? List your property free on WithBroker and connect directly with verified tenants across Pune.',
    intro:
      'Have a 1RK, 1BHK, 2BHK, or 3BHK flat available for rent in Pune? List your property on WithBroker for free and reach working professionals, families, and students actively searching for verified rental accommodation across Pune.',
    faqs: [
      {
        question: 'Is basic property listing really free for flat owners and brokers in Pune?',
        answer:
          'Yes. Submitting a standard rental flat listing with photos, rent, deposit, and facility details on WithBroker is completely free with no mandatory login required.',
      },
      {
        question: 'How long does it take for my submitted flat to go live?',
        answer:
          'Every submission enters our review queue to prevent duplicate or spam posts. Once approved by the admin team, your property receives its own shareable page and enters public Pune search results automatically.',
      },
      {
        question: 'Is my personal phone number shown publicly on the website?',
        answer:
          'No. Owner and broker contact details stay private in our submission records while public pages display sanitized rental details and verified inquiry channels.',
      },
    ],
    relatedPaths: [
      '/flats-for-rent-in-pune',
      '/post-roommate-requirement-pune',
      '/guides/how-property-owners-can-find-tenants-in-pune',
      '/guides/how-to-list-your-rental-property-on-withbroker',
    ],
  },
  {
    path: '/post-roommate-requirement-pune',
    slug: 'post-roommate-requirement-pune',
    kind: 'post-roommate',
    h1: 'Post Your Roommate Requirement in Pune FREE',
    title: 'Post Roommate Requirement in Pune FREE | WithBroker',
    description:
      'Have a vacant room in your Pune flat? Post your male or female roommate requirement for free on WithBroker with privacy-protected WhatsApp connect.',
    intro:
      'Have an empty bedroom or sharing slot in your preoccupied 2BHK/3BHK flat in Pune? Post your roommate requirement for free on WithBroker and share a clean direct link across WhatsApp groups and social channels.',
    faqs: [
      {
        question: 'Is posting a roommate vacancy free on WithBroker?',
        answer:
          'Yes. Posting a roommate or flatmate requirement is completely free and takes under two minutes.',
      },
      {
        question: 'Can I mark my roommate post as fulfilled once I find a flatmate?',
        answer:
          'Yes. Sign in with Google when posting to edit details, renew expiry, or mark your vacancy as Fulfilled anytime from My Roommate Listings.',
      },
    ],
    relatedPaths: [
      '/roommates-in-pune',
      '/shared-rooms-in-pune',
      '/list-your-property-in-pune',
      '/guides/how-to-find-a-roommate-in-pune',
    ],
  },
];

export const SEO_CATEGORY_MAP = new Map<string, SeoCategoryPageConfig>(
  SEO_CATEGORY_PAGES.map((item) => [item.path, item])
);

export const SEO_GUIDES: SeoGuideArticle[] = [
  {
    slug: 'how-to-find-a-flat-for-rent-in-pune',
    path: '/guides/how-to-find-a-flat-for-rent-in-pune',
    title: 'How to Find a Flat for Rent in Pune',
    seoTitle: 'How to Find a Flat for Rent in Pune (2026 Step-by-Step Guide) | WithBroker',
    description:
      'A practical step-by-step guide to finding a verified 1RK, 1BHK, or 2BHK flat for rent in Pune — budgeting, shortlisting areas, inspecting flats, and avoiding scams.',
    readTime: '5 min read',
    updatedAt: '2026-11-30',
    intro:
      'Finding the right rental apartment in Pune comes down to matching your daily commute, monthly budget, and society rules before you start visiting flats. Follow this practical process to shortlist verified homes faster.',
    sections: [
      {
        heading: '1. Anchor Your Search Around Your Workplace or College',
        paragraphs: [
          'Pune traffic during peak office hours makes location the single biggest factor in daily comfort. East Pune commuters working in EON IT Park, WTC, or Giga Space usually save 45–60 minutes a day by choosing Wadgaon Sheri, Viman Nagar, Kharadi, Chandan Nagar, or Keshav Nagar.',
          'For Rajiv Gandhi Infotech Park in West Pune, Hinjewadi, Wakad, Tathawade, Baner, and Pimple Saudagar offer the shortest commutes. If you travel across central Pune, look near Aqua Line Metro stations like Kalyani Nagar, Yerawada, or Kothrud.',
        ],
      },
      {
        heading: '2. Budget Beyond Monthly Rent',
        paragraphs: [
          'Before locking a flat, calculate the full first-month move-in outlay: security deposit (typically 1–3 months of rent), monthly society maintenance, registered leave-and-license agreement fees, and applicable brokerage if a broker is involved.',
        ],
        bullets: [
          'Confirm whether society maintenance is included in the rent or billed separately.',
          'Ask clearly about zero-brokerage vs one-month brokerage terms upfront.',
          'Check utility setup: MSEDCL electricity meter readings, piped gas (MNGL), and WiFi readiness.',
        ],
      },
      {
        heading: '3. Shortlist Verified Photos & Visit in Daylight',
        paragraphs: [
          'Always visit shortlisted flats during daytime hours to evaluate natural ventilation, mobile network reception, water pressure, and neighbourhood noise. Never pay an advance token before physically inspecting the flat and verifying ownership or authorization.',
        ],
      },
      {
        heading: '4. Complete Police Verification & Registered Rent Agreement',
        paragraphs: [
          'In Maharashtra, online registered Leave and License agreements (e-Registration) and tenant police verification protect both tenants and flat owners. Confirm lock-in period, notice period (usually 1 month), and painting/deduction clauses in writing before transferring your deposit.',
        ],
      },
    ],
    faqs: [
      {
        question: 'How early should I start looking for a rental flat in Pune?',
        answer:
          'Start shortlisting 15–20 days before your target move-in date. Ready-to-move flats in high-demand areas like Viman Nagar, Wadgaon Sheri, and Wakad often get rented within a week.',
      },
      {
        question: 'Should I pay a visit fee to view rental flats in Pune?',
        answer:
          'No. Legitimate property owners and reputable local coordinators do not require upfront "gate pass" or online visit-card payments before showing a flat.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'viman-nagar', 'kharadi', 'wakad', 'keshav-nagar'],
    relatedCategoryPaths: ['/flats-for-rent-in-pune', '/1bhk-flats-for-rent-in-pune', '/2bhk-flats-for-rent-in-pune'],
  },
  {
    slug: 'best-areas-to-rent-a-flat-in-pune',
    path: '/guides/best-areas-to-rent-a-flat-in-pune',
    title: 'Best Areas to Rent a Flat in Pune',
    seoTitle: 'Best Areas to Rent a Flat in Pune for Professionals, Families & Students | WithBroker',
    description:
      'Compare the best residential areas to rent a flat in Pune across East Pune, West Pune, and PCMC based on IT park commute, lifestyle, and rent value.',
    readTime: '6 min read',
    updatedAt: '2026-11-30',
    intro:
      'Every Pune neighbourhood has its own balance of rent value, metro connectivity, and society amenities. Here is how Pune’s top rental zones compare for working professionals, families, and students.',
    sections: [
      {
        heading: 'East Pune IT & Airport Corridor',
        paragraphs: [
          'Wadgaon Sheri and Chandan Nagar deliver strong budget value right next to Phoenix Marketcity and Kharadi. Viman Nagar and Kalyani Nagar command slightly higher rents in exchange for modern gated societies, cafés, and airport/metro access.',
          'Kharadi, Keshav Nagar, Mundhwa, Magarpatta, and Hadapsar serve thousands of IT employees at EON IT Park, WTC, and Cybercity Magarpatta with abundant 1BHK and 2BHK inventory.',
        ],
      },
      {
        heading: 'West Pune & PCMC Tech Belt',
        paragraphs: [
          'Hinjewadi, Wakad (including Tathawade near Bhumkar Chowk), and Pimple Saudagar are top choices for Rajiv Gandhi Infotech Park employees. Baner and Aundh add upscale dining, gyms, and easy bypass connectivity.',
        ],
      },
      {
        heading: 'Student & Metro-Connected Zones',
        paragraphs: [
          'Kothrud (near MIT-WPU and Vanaz/Anand Nagar Metro), Viman Nagar (Symbiosis), and Lohegaon (DY Patil Knowledge City) remain top picks for students seeking 1RK rooms and shared 2BHK flats.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Which Pune areas offer the best budget-friendly flats near IT parks?',
        answer:
          'Wadgaon Sheri, Keshav Nagar, Chandan Nagar, Dhanori, and Hadapsar in East Pune — and Wakad/Tathawade in West Pune — provide practical rents close to major IT corridors.',
      },
      {
        question: 'Which areas in Pune have direct Pune Metro access?',
        answer:
          'Kalyani Nagar, Yerawada, Kothrud (Vanaz & Anand Nagar), and nearby Ramwadi/Bund Garden stations sit directly along the Pune Metro Aqua Line.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'viman-nagar', 'kharadi', 'kalyani-nagar', 'magarpatta', 'wakad', 'baner', 'kothrud'],
    relatedCategoryPaths: ['/flats-for-rent-in-pune', '/roommates-in-pune'],
  },
  {
    slug: 'how-to-find-a-roommate-in-pune',
    path: '/guides/how-to-find-a-roommate-in-pune',
    title: 'How to Find a Roommate in Pune',
    seoTitle: 'How to Find a Roommate in Pune Safely & Fast | WithBroker',
    description:
      'Learn how to find a compatible male or female roommate in Pune for preoccupied or new flats — budgeting, lifestyle checks, privacy tips, and rent split rules.',
    readTime: '4 min read',
    updatedAt: '2026-11-30',
    intro:
      'Sharing a 2BHK or 3BHK flat in Pune cuts monthly housing expenses significantly, provided you align on routines, bills, and house expectations before moving in.',
    sections: [
      {
        heading: '1. Decide Between a Pre-Occupied Flat and a New Flat',
        paragraphs: [
          'Joining a pre-occupied flat is the fastest option because WiFi, refrigerator, gas connection, and maid/cook arrangements are usually already running. Starting a new flat works well if you already have a friend and want to pick the society and furniture together.',
        ],
      },
      {
        heading: '2. Align on Practical Lifestyle Expectations Early',
        paragraphs: [
          'A quick 10-minute conversation prevents 90% of flatmate friction later. Discuss work shifts (WFH vs office), visitor rules, food preferences, smoking/drinking boundaries, and cleaning schedules openly before transferring deposit money.',
        ],
      },
      {
        heading: '3. Verify Deposit Replacement & Owner Consent',
        paragraphs: [
          'When replacing an outgoing flatmate in a pre-occupied flat, confirm that the flat owner knows about the change and get your name added to the society record and rent agreement addendum.',
        ],
      },
    ],
    faqs: [
      {
        question: 'How can I find a female roommate in Pune safely?',
        answer:
          'Use verified roommate platforms like WithBroker Roommate Connect that hide personal phone numbers by default, inspect the flat in person with a friend, and meet existing flatmates before paying any deposit.',
      },
      {
        question: 'How are electricity and WiFi bills split in shared Pune flats?',
        answer:
          'In most shared flats, electricity, WiFi, drinking water, and maid/cook costs are split equally among all occupants each month.',
      },
    ],
    relatedAreaSlugs: ['wakad', 'viman-nagar', 'kharadi', 'wadgaon-sheri', 'hinjewadi'],
    relatedCategoryPaths: ['/roommates-in-pune', '/shared-rooms-in-pune', '/post-roommate-requirement-pune'],
  },
  {
    slug: 'things-to-check-before-renting-a-flat',
    path: '/guides/things-to-check-before-renting-a-flat',
    title: 'Things to Check Before Renting a Flat in Pune',
    seoTitle: '12 Things to Check Before Renting a Flat in Pune (Inspection Checklist) | WithBroker',
    description:
      'Use this practical Pune flat inspection checklist before signing a rent agreement: water supply, society rules, deposit terms, appliances, parking, and electricity meters.',
    readTime: '5 min read',
    updatedAt: '2026-11-30',
    intro:
      'A 15-minute structured inspection before paying your token can save months of frustration. Check these essential physical and paperwork items on every Pune flat visit.',
    sections: [
      {
        heading: 'Water Supply, Plumbing & Electrical Checks',
        paragraphs: [
          'Pune summers make water reliability critical. Ask whether the building has PMC/PCMC corporation water, borewell backup, or tanker dependency, and confirm whether tanker costs are charged extra.',
        ],
        bullets: [
          'Turn on taps, shower, flush, and geyser to verify water pressure and heating.',
          'Check wall corners and ceilings for dampness or monsoon seepage marks.',
          'Test all fans, lights, AC sockets, and mobile/broadband coverage inside bedrooms.',
        ],
      },
      {
        heading: 'Society Rules, Parking & Move-In Charges',
        paragraphs: [
          'Ask the society office or owner about bachelor/guest rules, dedicated two-wheeler or four-wheeler parking allocation, and one-time society shifting/move-in charges (if applicable).',
        ],
      },
      {
        heading: 'Agreement & Deposit Clarity',
        paragraphs: [
          'Document existing furniture and appliances with timestamped photos on move-in day, record the opening electricity meter reading, and make sure the exact security deposit refund timeline is written into the registered agreement.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Who pays for the registered rent agreement in Pune?',
        answer:
          'In Pune, leave-and-license registration and stamp duty fees are commonly split 50-50 between tenant and landlord, though exact terms should be confirmed upfront.',
      },
      {
        question: 'Can a society charge move-in fees from tenants?',
        answer:
          'Some gated societies charge a nominal refundable or administrative shifting fee for elevator usage; always clarify who bears this cost before finalizing.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'kharadi', 'keshav-nagar', 'baner'],
    relatedCategoryPaths: ['/flats-for-rent-in-pune', '/1bhk-flats-for-rent-in-pune', '/2bhk-flats-for-rent-in-pune'],
  },
  {
    slug: '1bhk-vs-2bhk-which-is-better-for-sharing',
    path: '/guides/1bhk-vs-2bhk-which-is-better-for-sharing',
    title: '1BHK vs 2BHK: Which Is Better for Sharing in Pune?',
    seoTitle: '1BHK vs 2BHK: Which Is Better for Sharing in Pune? | WithBroker',
    description:
      'Compare renting a 1BHK vs sharing a 2BHK flat in Pune across monthly cost per person, privacy, deposit, utilities, and work-from-home comfort.',
    readTime: '4 min read',
    updatedAt: '2026-11-30',
    intro:
      'Deciding whether to rent an independent 1BHK or split a 2BHK with a flatmate is one of the most common questions for Pune newcomers. Here is a clear cost and lifestyle comparison.',
    sections: [
      {
        heading: 'Monthly Cost & Utility Split',
        paragraphs: [
          'In most East and West Pune areas, a 2BHK costs roughly 35%–55% more than a 1BHK in the same neighbourhood — not double. Splitting a 2BHK between two working professionals usually brings per-person rent below a standalone 1BHK while also halving WiFi, cook, and maid bills.',
        ],
      },
      {
        heading: 'Privacy & Work-From-Home Space',
        paragraphs: [
          'A 2BHK shared by two people gives each person a private bedroom (often with an attached washroom in the master bedroom) plus a common living room and kitchen. A standalone 1BHK is ideal if you prefer complete solo privacy or are moving with a spouse/partner.',
        ],
      },
      {
        heading: 'Which Should You Pick?',
        paragraphs: [
          'Pick a shared 2BHK if you want a better gated society, private bedroom, and lower monthly spend. Pick an independent 1RK or 1BHK if you have irregular work hours, prefer living alone, or want zero flatmate coordination.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Is a single-occupancy bedroom in a 2BHK affordable in Pune?',
        answer:
          'Yes. Single-occupancy rooms in shared 2BHK flats across areas like Wakad, Wadgaon Sheri, and Kharadi often cost significantly less per person than renting a solo 1BHK in a comparable society.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'wakad', 'viman-nagar', 'kharadi'],
    relatedCategoryPaths: ['/1bhk-flats-for-rent-in-pune', '/2bhk-flats-for-rent-in-pune', '/roommates-in-pune'],
  },
  {
    slug: 'how-property-owners-can-find-tenants-in-pune',
    path: '/guides/how-property-owners-can-find-tenants-in-pune',
    title: 'How Property Owners Can Find Tenants in Pune',
    seoTitle: 'How Property Owners Can Find Verified Tenants in Pune Faster | WithBroker',
    description:
      'Practical tips for Pune flat owners to attract genuine working professionals and families quickly: clear pricing, daylight photos, upfront rules, and free listing on WithBroker.',
    readTime: '4 min read',
    updatedAt: '2026-11-30',
    intro:
      'Empty rental months cost flat owners far more than small preparation improvements. Presenting clear photos and transparent rental terms helps Pune owners close genuine tenants much faster.',
    sections: [
      {
        heading: '1. Shoot Clean Daylight Photos of Every Room',
        paragraphs: [
          'Listings with bright, landscape photographs of the living room, bedrooms, kitchen counter, bathroom, and balcony receive dramatically more genuine inquiries than text-only posts.',
        ],
      },
      {
        heading: '2. State Rent, Deposit & Tenant Eligibility Upfront',
        paragraphs: [
          'Clearly mention monthly rent, security deposit, furnishing items, parking, and whether families or working bachelors are allowed. Upfront clarity eliminates mismatched calls and saves visit time.',
        ],
      },
      {
        heading: '3. Publish on Local Pune Discovery Platforms',
        paragraphs: [
          'Listing your flat on WithBroker puts it in front of active Pune tenants searching by locality and budget — and automatically generates a clean shareable property link for WhatsApp societies and groups.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does WithBroker charge flat owners to post a rental listing?',
        answer:
          'No. Basic property listing on WithBroker is free for Pune owners and brokers, with admin review to keep the catalog accurate.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'viman-nagar', 'kharadi', 'hadapsar', 'wakad'],
    relatedCategoryPaths: ['/list-your-property-in-pune', '/flats-for-rent-in-pune'],
  },
  {
    slug: 'how-to-list-your-rental-property-on-withbroker',
    path: '/guides/how-to-list-your-rental-property-on-withbroker',
    title: 'How to List Your Rental Property on WithBroker',
    seoTitle: 'How to List Your Rental Property Free on WithBroker Pune | WithBroker',
    description:
      'Step-by-step walkthrough for flat owners, brokers, and flatmates to submit a rental property or roommate vacancy for free on withbrokers.in.',
    readTime: '3 min read',
    updatedAt: '2026-11-30',
    intro:
      'Publishing your Pune rental flat or roommate vacancy on WithBroker takes less than two minutes and requires no mandatory account setup.',
    sections: [
      {
        heading: 'Step 1: Open the Free Submission Form',
        paragraphs: [
          'Click "Add Your Property Free" in the top bar or visit the Owner Property Listing page. Select whether you are posting as a Flat Owner or Broker.',
        ],
      },
      {
        heading: 'Step 2: Enter Flat Details & Upload Real Photos',
        paragraphs: [
          'Choose the property type (1RK, 1BHK, 2BHK, or 3BHK), enter the Pune locality, monthly rent, security deposit, furnishing status, and upload up to 8 clear apartment photos.',
        ],
      },
      {
        heading: 'Step 3: Quick Verification & Shareable Listing Link',
        paragraphs: [
          'Once submitted, our team reviews your listing to ensure quality and privacy. Approved listings receive a dedicated withbrokers.in property link with preview photos ready to share on WhatsApp.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can I also post a single room in a preoccupied flat?',
        answer:
          'Yes. Use the Post Roommate Vacancy option if you are looking for a male or female flatmate to share an occupied or new apartment.',
      },
    ],
    relatedAreaSlugs: ['wadgaon-sheri', 'viman-nagar', 'kharadi', 'keshav-nagar'],
    relatedCategoryPaths: ['/list-your-property-in-pune', '/post-roommate-requirement-pune'],
  },
];

export const SEO_GUIDE_MAP = new Map<string, SeoGuideArticle>(
  SEO_GUIDES.map((guide) => [guide.path, guide])
);

/**
 * Extracts a canonical WithBroker property code from either a direct code
 * (`/property/WB-1001`) or a descriptive SEO slug (`/property/1bhk-flat-for-rent-wadgaon-sheri-pune-WB-1001`).
 */
export function extractPropertyCodeFromSlug(rawSegment: string): string {
  const trimmed = String(rawSegment || '').trim();
  if (!trimmed) return '';

  const wbCodeMatch = /(WB-\d{4,8})$/i.exec(trimmed);
  if (wbCodeMatch?.[1]) {
    return wbCodeMatch[1].toUpperCase();
  }

  const legacyMatch = /(wb-flat-\d+)$/i.exec(trimmed);
  if (legacyMatch?.[1]) {
    return legacyMatch[1].toLowerCase();
  }

  return trimmed;
}

/**
 * Extracts a canonical WithBroker roommate code from either `/roommate/WB-RM-1001`
 * or a descriptive slug like `/roommate/female-roommate-wakad-pune-WB-RM-1001`.
 */
export function extractRoommateCodeFromSlug(rawSegment: string): string {
  const trimmed = String(rawSegment || '').trim();
  if (!trimmed) return '';

  const rmCodeMatch = /(WB-RM-\d{4,8})$/i.exec(trimmed);
  if (rmCodeMatch?.[1]) {
    return rmCodeMatch[1].toUpperCase();
  }

  return trimmed;
}

/**
 * Resolves any SEO landing URL (location pages, category pages, or Pune rental guides).
 */
export function resolveSeoLandingRoute(pathname: string): SeoLandingMatch | null {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

  if (clean === '/about' || clean === '/about-us') {
    return {
      type: 'about',
      path: clean,
      canonicalPath: '/about',
    };
  }

  if (clean === '/contact' || clean === '/contact-us') {
    return {
      type: 'contact',
      path: clean,
      canonicalPath: '/contact',
    };
  }

  if (clean === '/faq' || clean === '/faqs') {
    return {
      type: 'faq',
      path: clean,
      canonicalPath: '/faq',
    };
  }

  if (clean === '/privacy-policy' || clean === '/privacy') {
    return {
      type: 'privacy-policy',
      path: clean,
      canonicalPath: '/privacy-policy',
    };
  }

  if (clean === '/terms' || clean === '/terms-of-service') {
    return {
      type: 'terms',
      path: clean,
      canonicalPath: '/terms',
    };
  }

  if (clean === '/data-deletion' || clean === '/user-data-deletion') {
    return {
      type: 'data-deletion',
      path: clean,
      canonicalPath: '/data-deletion',
    };
  }

  if (clean === '/guides') {
    return {
      type: 'guides-index',
      path: '/guides',
      canonicalPath: '/guides',
    };
  }

  const directCategory = SEO_CATEGORY_MAP.get(clean);
  if (directCategory) {
    return {
      type: 'category',
      path: clean,
      canonicalPath: directCategory.path,
      category: directCategory,
    };
  }

  const directGuide = SEO_GUIDE_MAP.get(clean);
  if (directGuide) {
    return {
      type: 'guide',
      path: clean,
      canonicalPath: directGuide.path,
      guide: directGuide,
    };
  }

  const patterns: Array<{ regex: RegExp; variant: SeoLocationVariant; prefix: string }> = [
    { regex: /^\/flats-for-rent-in-([a-z0-9-]+)-pune$/, variant: 'flats', prefix: '/flats-for-rent-in-' },
    { regex: /^\/rooms-for-rent-in-([a-z0-9-]+)-pune$/, variant: 'rooms', prefix: '/rooms-for-rent-in-' },
    { regex: /^\/roommates-in-([a-z0-9-]+)-pune$/, variant: 'roommates', prefix: '/roommates-in-' },
    { regex: /^\/shared-room-in-([a-z0-9-]+)-pune$/, variant: 'shared-room', prefix: '/shared-room-in-' },
  ];

  for (const { regex, variant, prefix } of patterns) {
    const match = regex.exec(clean);
    if (match?.[1]) {
      const area = PUNE_SEO_AREA_MAP.get(match[1]);
      if (area) {
        const canonicalPath = `${prefix}${area.slug}-pune`;
        return {
          type: 'location',
          path: clean,
          canonicalPath,
          variant,
          area,
        };
      }
    }
  }

  return null;
}

/**
 * Checks whether a property listing belongs to a given Pune SEO area using real database fields.
 */
export function propertyMatchesSeoArea(property: PropertyListing, area: PuneSeoArea): boolean {
  const haystack = [
    property.localitySlug,
    property.locality,
    property.subLocality,
    property.publicAreaNote,
    property.title,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if ((property.localitySlug || '').toLowerCase() === area.slug) {
    return true;
  }
  return area.matchKeywords.some((kw) => haystack.includes(kw.toLowerCase()));
}

/**
 * Checks whether a public roommate listing belongs to a given Pune SEO area.
 */
export function roommateMatchesSeoArea(
  roommate: PublicRoommateListing,
  area: PuneSeoArea
): boolean {
  const haystack = [
    roommate.localitySlug,
    roommate.location,
    roommate.publicBuildingName,
    roommate.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if ((roommate.localitySlug || '').toLowerCase() === area.slug) {
    return true;
  }
  return area.matchKeywords.some((kw) => haystack.includes(kw.toLowerCase()));
}

/**
 * Generates descriptive, unique per-photo alt text for property images (Phase 13 Image SEO).
 */
export function buildSeoPropertyAltText(
  property: Pick<PropertyListing, 'propertyType' | 'furnishing' | 'locality' | 'title'>,
  photoIndex = 0
): string {
  const furnishingPart = property.furnishing ? `${property.furnishing.toLowerCase()} ` : '';
  const loc = property.locality.toLowerCase().includes('pune')
    ? property.locality
    : `${property.locality}, Pune`;
  const suffix = photoIndex > 0 ? ` — Photo ${photoIndex + 1}` : '';
  return `${property.propertyType} ${furnishingPart}flat for rent in ${loc}${suffix}`.trim();
}

/**
 * Finds the best matching Pune SEO area slug for an existing property (for breadcrumbs & internal links).
 */
export function findBestSeoAreaForProperty(property: PropertyListing): PuneSeoArea | null {
  for (const area of PUNE_SEO_AREAS) {
    if (propertyMatchesSeoArea(property, area)) {
      return area;
    }
  }
  return null;
}

/**
 * Computes SEO metadata (title, description, H1) for any Pune location page variant.
 */
export function buildLocationSeoCopy(area: PuneSeoArea, variant: SeoLocationVariant) {
  if (variant === 'rooms') {
    return {
      h1: `Rooms for Rent in ${area.name}, Pune`,
      title: `Rooms for Rent in ${area.name}, Pune – 1RK & Single Rooms | WithBroker Pune`,
      description: `Find affordable rooms and 1RK flats for rent in ${area.name}, Pune. Compare real photos, monthly rent, security deposit and connect on WhatsApp with WithBroker Pune.`,
    };
  }
  if (variant === 'roommates') {
    return {
      h1: `Roommates & Flatmates in ${area.name}, Pune`,
      title: `Roommates in ${area.name}, Pune – Flatmates & Shared Flats | WithBroker Pune`,
      description: `Looking for a male or female roommate in ${area.name}, Pune? Browse pre-occupied and new flatmate vacancies with per-person rent and privacy-safe connect on WithBroker Pune.`,
    };
  }
  if (variant === 'shared-room') {
    return {
      h1: `Shared Rooms in ${area.name}, Pune`,
      title: `Shared Room in ${area.name}, Pune – Pre-Occupied Flats | WithBroker Pune`,
      description: `Explore shared rooms and single-occupancy flatshare vacancies in ${area.name}, Pune. Check monthly rent per person, deposit, and joining dates on WithBroker Pune.`,
    };
  }
  return {
    h1: `Flats for Rent in ${area.name}, Pune`,
    title: `Flats for Rent in ${area.name}, Pune – 1RK, 1BHK & 2BHK | WithBroker Pune`,
    description: `Browse 1RK, 1BHK, 2BHK & 3BHK flats for rent in ${area.name}, Pune. Check monthly rent, deposit, furnishing, real photos and connect on WhatsApp via WithBroker Pune.`,
  };
}

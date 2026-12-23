# Analytics & Consent Setup Guide (`WB-SEO-007`)

**GTM Container:** `GTM-KFV72PMK`  
**Primary files:** `index.html`, `src/utils/analyticsPolicy.ts`, `src/lib/analyticsTracker.ts`, `src/components/PrivacyNoticeBar.tsx`, `src/components/PropertyCard.tsx`, `src/components/PropertyDetails.tsx`, `src/components/RoommateDetailModal.tsx`, `src/components/PostPropertyModal.tsx`, `src/components/PostRoommateModal.tsx`, `src/App.tsx`

## Consent Mode v2 & Strict Opt-In Policy

- `index.html` initializes Google Consent Mode v2 **before** loading `GTM-KFV72PMK`, setting default storage states to `'denied'`.
- `shouldSendAnalyticsForConsent()` treats `'unset'` and `'opted_out'` as **NOT granted** (strict opt-in). Only `'accepted'` permits sending analytics events or pushing custom events to `window.dataLayer`.
- `ad_storage`, `ad_user_data`, and `ad_personalization` remain `'denied'`; only `analytics_storage` toggles based on the user's explicit choice via `updateGtagConsent()`.
- `PrivacyNoticeBar.tsx` invokes `syncConsentModeOnLoad()` on mount.
- **Consent withdrawal:** Calling `setAnalyticsConsent('opted_out')` updates gtag consent to `'denied'` and clears `wb_anon_sid`, `wb_session_utm`, and the in-memory dedup Map.
- **Admin protection:** `isAdminAnalyticsPath()` suppresses public tracking on admin/CRM paths.
- **Deduplication:** Bounded Map (`ANALYTICS_DEDUP_MAX_KEYS = 50`, `ANALYTICS_DEDUP_WINDOW_MS = 800`).
- **PII scrubbing:** `scrubPiiText()`, `sanitizeAnalyticsExtras()`, and `sanitizeDataLayerPayload()` strip emails, phone numbers, and unsafe free-text before emission.

## Dual-Layer Event Mapping (Firestore vs. GTM `dataLayer`)

`firestore.rules:1082–1090` strictly validates `crm_analytics_events` writes against the fixed allowlist below:
```text
page_view, session_start, property_view, property_search,
location_search, filter_applied, property_shared, property_saved,
whatsapp_click, telegram_click, phone_call_click,
enquiry_form_started, enquiry_form_submitted,
property_submission_started, property_submission_completed,
roommate_listing_view, roommate_requirement_submitted,
signup_completed, login_completed, site_visit_requested, consent_updated
```

To stay 100% compliant with existing security rules without modifying `firestore.rules`, WithBroker emits rules-valid `eventName` values to Firestore and descriptive semantic event names to `window.dataLayer` (only when consent is `'accepted'`):

| User Action | Source Component(s) | Firestore `eventName` | GTM `dataLayer` `event` | Notes |
|---|---|---|---|---|
| Property WhatsApp click (card or detail) | `PropertyCard.tsx`, `PropertyDetails.tsx` | `whatsapp_click` | `property_whatsapp_click` | Also preserves `trackInstagramWhatsAppClick` on detail view. |
| Roommate WhatsApp click (helpdesk / direct) | `RoommateDetailModal.tsx` | `whatsapp_click` | `roommate_whatsapp_click` | Preserves original `wa.me` link navigation. |
| Roommate phone call click (`tel:`) | `RoommateDetailModal.tsx` | `phone_call_click` | `roommate_call_click` | Both `tel:` links tracked cleanly. |
| Property / roommate share or copy link | `PropertyCard.tsx`, `PropertyDetails.tsx`, `RoommateDetailModal.tsx` | `property_shared` | `property_share` | Includes safe channel metadata. |
| Owner form opened | `PostPropertyModal.tsx` | `property_submission_started` | `owner_form_start` | Fired once per modal/form open via `trackedStartRef` (avoids noisy input listeners). |
| Owner form submitted successfully | `PostPropertyModal.tsx` | `property_submission_completed` | `owner_form_submit_success` | Fired strictly inside success block after `submitPublicProperty` resolves. |
| Roommate form submitted successfully | `PostRoommateModal.tsx` | `roommate_requirement_submitted` | `roommate_form_submit_success` | Fired strictly inside success block after `submitRoommateListing` resolves. |
| Roommate listing viewed | `src/App.tsx` | `roommate_listing_view` | `roommate_view` | Public listings only. |
| Locality filter selected | `src/App.tsx` | `filter_applied` / `location_search` | `locality_selected` | Fires when `filters.location !== 'all'`. |
| Other filters applied | `src/App.tsx` | `filter_applied` | `filter_applied` | Non-PII filter metadata only. |

## Manual Steps Required in Google Tag Manager (`GTM-KFV72PMK`)

Code-side `dataLayer` pushes are ready, **but GTM UI tags are NOT automatically configured by this repo**. After deploying:
1. Open Google Tag Manager container `GTM-KFV72PMK`.
2. Create **Custom Event** triggers matching: `property_whatsapp_click`, `roommate_whatsapp_click`, `roommate_call_click`, `property_share`, `owner_form_start`, `owner_form_submit_success`, `roommate_form_submit_success`, `roommate_view`, `locality_selected`, `filter_applied`.
3. Map those triggers to GA4 Event tags using your existing GA4 Measurement ID.
4. Set Consent Checks on each GA4 tag to require `analytics_storage`.
5. Test with GTM Preview Mode (before accepting cookies → zero GA4 hits; after accepting → expected events; after opting out → hits stop immediately and local tracking keys clear).
6. Mark `owner_form_submit_success`, `roommate_form_submit_success`, `property_whatsapp_click`, `roommate_whatsapp_click`, and `roommate_call_click` as Key Events in GA4.

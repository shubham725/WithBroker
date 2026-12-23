# Post-Deployment Verification Runbook

Run these checks immediately **after** deploying Task 02 to `https://www.withbrokers.in/`.

## 1. Core HTTP & SSR Checks (`curl`)

```bash
# Homepage returns 200 with live SSR HTML inside #root and short CDN cache header
curl -sS -D - "https://www.withbrokers.in/" -o /tmp/home.html | head -n 25
grep -i "Active Rental Flats in Pune\|Popular Pune Localities" /tmp/home.html

# Karve Nagar locality hub returns 200 with dedicated canonical URL
curl -sS -D - "https://www.withbrokers.in/flats-for-rent-in-karve-nagar-pune" -o /tmp/karve.html | head -n 25
grep -i 'rel="canonical".*karve-nagar' /tmp/karve.html

# Live property detail (replace WB-XXXX with a current active code)
curl -sS -D - "https://www.withbrokers.in/property/WB-XXXX" -o /tmp/prop.html | head -n 25
grep -i 'RealEstateListing\|Property Highlights\|rel="canonical"' /tmp/prop.html
! grep -i 'og:image:width' /tmp/prop.html

# Live roommate detail (replace WB-RM-XXXX with a current active code)
curl -sS -D - "https://www.withbrokers.in/roommate/WB-RM-XXXX" -o /tmp/rm.html | head -n 25
grep -i 'rel="canonical".*roommate/' /tmp/rm.html

# Missing property returns HTTP 404 (not soft 200)
curl -sS -o /dev/null -w "Missing property status: %{http_code}\n" \
  "https://www.withbrokers.in/property/WB-99999999"

# Sitemap returns 200 XML with X-Sitemap-Cache: live and NO fake future/today stamps on unknown items
curl -sS -D - "https://www.withbrokers.in/sitemap.xml" -o /tmp/sitemap.xml | head -n 25
grep -i "x-sitemap-cache\|cache-control" /tmp/sitemap.xml
head -n 40 /tmp/sitemap.xml

# Robots.txt blocks /api/instagram/ and allows /api/property-image/
curl -sS "https://www.withbrokers.in/robots.txt"
```

## 2. Consent & Analytics Network Verification (Browser DevTools)

1. Open `https://www.withbrokers.in/` in a fresh Incognito window with DevTools → **Network** & **Application → Local Storage** open.
2. **Before accepting consent:** Confirm no `crm_analytics_events` write and no GA4 collect requests fire. Confirm `dataLayer` contains default Consent Mode v2 `'denied'` entry before GTM loaded.
3. **Click Accept:** Confirm `wb_anon_sid` is created and `analytics_storage` updates to `'granted'`. Click a WhatsApp CTA or open `/owner-add-property` and verify `window.dataLayer` contains `property_whatsapp_click` / `owner_form_start`.
4. **Opt out / withdraw consent:** Confirm `wb_anon_sid` and `wb_session_utm` are cleared and subsequent clicks emit no analytics writes or `dataLayer` events.
5. **Admin path check:** Visit `/admin` and verify zero public analytics events fire.

## 3. Existing Module Smoke Check

- [ ] Property search, filters, and detail view render with purple branding (`#6B1CD4`).
- [ ] Roommate listings and contact/WhatsApp/call CTAs open normally.
- [ ] Owner property submission modal opens and validates cleanly (do not pollute prod DB unless using a test cleanup plan).
- [ ] Admin login, CRM views, and Instagram Marketing tab load without console errors.
- [ ] No new `5xx` errors or unexpected `property_ssr_503` logs in Vercel Runtime Logs during the first 30 minutes.

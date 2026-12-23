# Automatic SEO Metadata Engine Report (`WB-SEO-006`)

**Primary files:** `src/utils/seoText.ts`, `src/lib/propertyOg.ts`, `src/utils/seoMetadata.ts`

## Design Goals

- Zero paid AI APIs or runtime LLM dependencies.
- Pure, Node-safe shared functions used identically by both SSR (`src/lib/propertyOg.ts`) and client hydration (`src/utils/seoMetadata.ts`) to prevent head-tag mismatch.
- Natural titles targeting **50–65 characters** with a single `| WithBroker` brand suffix.
- Natural meta descriptions targeting **140–160 characters**, truncated cleanly at word boundaries.

## Sanitization Rules (`src/utils/seoText.ts`)

| Artifact Removed / Normalized | Function / Rule | Notes |
|---|---|---|
| Google Plus Codes (e.g. `HV3F+9M4`) | `PLUS_CODE_GLOBAL_RE` | Stripped from titles, descriptions, and localities. |
| GPS coordinates (e.g. `18.5523, 73.9345`) | `GPS_COORD_GLOBAL_RE` | Stripped cleanly. |
| Numbered survey / plot / gat / CTS / hissa references | `SURVEY_NUMBER_RE` | Fixed during Task 02 verification to require explicit digits (`\d[\d/A-Za-z-]*`) and dot/`no.` after `s`/`sr`, ensuring ordinary locality words like **Wadgaon Sheri**, **Somnath Nagar**, and **Symbiosis** are preserved verbatim. |
| Slash plot chains (`31/2/3/31`) | `SLASH_PLOT_CHAIN_RE` | Stripped cleanly. |
| Pune pincodes (`41xxxx`) | `PINCODE_RE` | Stripped from editorial meta titles/localities. |
| Internal listing IDs (`WB-1009`, `WB-RM-1001`) | `INTERNAL_CODE_RE` | Stripped from public SEO titles/descriptions. |
| Duplicate `Pune`, `Maharashtra`, `India`, repeated segments | `sanitizeSeoLocationText()` | Case-insensitive deduplication. |
| Duplicate `\| WithBroker` / `\| WithBroker Pune` | `buildSeoTitleWithBrand()` | Ensures exactly one brand suffix. |
| Malformed short locality codes (`"2b"`, `"1a"`, `"b2"`, `< 3` letters) | `isMalformedLocalityLabel()` + `isRawCoordinateOrCode()` | Rejected in metadata extraction and UI area cards (`ExploreAreasSection.tsx` falls back to `'Pune Nearby Areas'`). |

## Example Verified Outputs

From automated tests against baseline fixtures:
- **Property (`WB-1001`, 1BHK Wadgaon Sheri ₹21,000):**
  - Title: `1BHK Flat for Rent in Wadgaon Sheri, Pune – ₹21,000 | WithBroker` (64 chars)
  - Schema: `RealEstateListing` wrapping `mainEntity: Apartment` with `PostalAddress` and `Offer` (`INR`, `InStock`/`OutOfStock`), matching on both SSR and client.
- **Roommate (`WB-RM-1001`, Female 2BHK Tathawade ₹6,000):**
  - Title: `Female Roommate in Tathawade (2BHK) – ₹6,000 | WithBroker` (57 chars)
  - Description: `1 Female Roommate needed for Furnished 2BHK in Tathawade, Pune at ₹6,000/person. Deposit ₹10,000. Urgent requirement for 1 Female flatmate in a spacious…`

## Image Metadata & Alt Text

- Removed inaccurate hardcoded `og:image:width` and `og:image:height` meta tags on property and roommate SSR pages so crawlers read real image dimensions.
- Upgraded `PostRoommateModal.tsx` preview/thumbnail `alt` text from generic `"Room photo"` / `"Selected room"` to descriptive numbered text incorporating room type and location.

## Verification

Covered by `src/utils/seoTask02.test.ts` (including regression test for `Wadgaon Sheri, Somnath Nagar, Near Symbiosis, S.No. 14/2, Pune` → `Wadgaon Sheri, Somnath Nagar, Near Symbiosis, Pune`), `src/utils/seo.test.ts`, and `src/utils/propertyLogic.test.ts`.

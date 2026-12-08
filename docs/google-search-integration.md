# Native Google Search and Analytics integration

The admin console uses a dedicated Google Cloud service account for read-only reporting. This is separate from the Google OpenID Connect provider used for admin sign-in.

## APIs and scopes

Enable these APIs in the Google Cloud project:

- Search Console API
- Google Analytics Data API
- Google Analytics Admin API

The service account JWT requests only:

- `https://www.googleapis.com/auth/webmasters.readonly`
- `https://www.googleapis.com/auth/analytics.readonly`

Grant the service account access to the Search Console properties and GA4 properties it should report on. The integration does not request Google Search Console's broader `webmasters` write scope or Analytics edit scope.

Configure the service account email and PKCS#8 private key in **Admin → Keys → Google search and analytics**. The Search Console and GA4 property fields are defaults; when the values are not pinned in Worker environment variables, the SEO dashboard can discover accessible properties and save an encrypted active-property selection. Worker environment variables remain authoritative.

## Search Console

The SEO dashboard provides:

- Accessible property discovery and active-property selection.
- Search Analytics reports covering 90 days: clicks, impressions, CTR, average position, daily trend, top queries, top pages, countries and devices.
- URL Inspection for a supplied HTTPS URL within the selected property. The response is for Google's indexed version, not a live URL test.
- Read-only sitemap inventory: submitted path, last submitted/downloaded times, pending state, indexed/submitted counts, warnings and errors.
- Sitemap coverage sampling from the site's current root sitemap. The manual action inspects up to 10 URLs; the SiteClock job inspects up to 25 URLs per day. Previously inspected URLs become eligible for reinspection after seven days. Results are sealed in KV and are scoped to the active Search Console property and service-account credentials.

Search Console performance data is delayed; the reporting window intentionally ends three days before the current date. API responses may omit rows and are not a complete URL inventory.

### Sitemap writes are intentionally disabled

Sitemap listing supports the read-only scope. Google sitemap submission and deletion require the broader `webmasters` scope. This integration does not silently request that permission. If write controls are added later, they must be a separate, explicit opt-in with confirmation for each submit or delete action.

## Google Analytics 4

The Analytics Admin API discovers accessible GA4 properties using the existing `analytics.readonly` scope. The admin can select an active property, and the Data API supplies 90-day daily active users, sessions and page views. The configured GA4 property ID remains optional.

## Indexing and GEO boundaries

- URL Inspection reports the state Google currently knows; it does not submit a crawl or guarantee indexing.
- Google's Indexing API is officially limited to pages with `JobPosting` or `BroadcastEvent` embedded in a `VideoObject`. It is not used as a generic instant-indexing workaround for ordinary creator-site pages.
- Regular pages use clean canonical URLs, sitemap discovery, internal links and Search Console inspection.
- The dashboard's geographic view is measured Search Console performance by country and device. It does not claim to measure AI Overviews, AI Mode, or third-party generative-engine citations.

## Storage and operations

- Service-account private keys remain sealed in the existing `ADMIN_GRANTS` KV namespace.
- Google access tokens are short-lived and are not persisted.
- Report, property, sitemap and coverage snapshots are sealed before storage.
- URL Inspection responses are cached for 30 minutes; coverage entries are rechecked every seven days.
- The existing SiteClock runs the daily reporting and coverage jobs. No additional Worker, Cron Trigger, database or dependency is introduced.
- Clearing the Google credentials also clears the fixed report, property, sitemap and coverage snapshots/selections.


## Generative AI Search report imports and API-derived search segments

The dedicated Generative AI performance report has no dedicated Search Analytics API endpoint, so its AI Overviews and AI Mode table data is imported from Search Console CSV exports. The SEO admin page can import CSV table exports from Search Console's **Generative AI performance report (Search)**. Google documents the report as covering AI Overviews and AI Mode, with clicks, impressions and CTR, grouped by Pages, Countries, Dates or Devices. Dates use Pacific Time. The report may not appear for properties without enough generative-AI impressions. Its export action downloads chart and table data; import the table export for one selected dimension at a time and enter the report's start and end dates and the Web text-based or Web multimodal filter used for the export. Imported date ranges are never combined across those two search-type filters. The importer accepts the selected dimension plus Clicks, Impressions and CTR columns, handles quoted CSV fields and the documented tilde/dash zero values, and rejects page URLs outside the active HTTPS Search Console property.

Imported data is explicitly **manual CSV data**, not an API response. The raw CSV is parsed in the existing admin request flow; normalized rows and import metadata are sealed with the existing ADMIN_GRANT_KEY and stored in the existing ADMIN_GRANTS KV namespace. The original CSV is not retained. Each property and dimension keeps up to six date ranges; importing the same dimension, search-type filter and date range replaces that dataset. Imports are limited to 1 MB and 1,000 distinct rows. No new Worker, database, cron service, OAuth scope or package is added.

The Search Analytics API report now separately queries:

- **webMultimodal** using the API's type field. This is API-derived Search traffic from Google Lens, Circle to Search and image-based Search uploads, grouped by date, page, country and device. It is not the dedicated AI Overviews / AI Mode report.
- **brandedClassification** as a Search Analytics dimension, grouped by classification and date. Google documents BRANDED and NON_BRANDED values, data availability from February 21, 2026, and eligibility limits for top-level properties with sufficient query and impression volume. An empty response is not evidence that a property is broken. Do not combine this dimension with a query filter in the same request.

The existing daily google-reporting SiteClock job refreshes these API-derived segments alongside the existing Search Console and GA4 snapshot; the CSV imports remain manual. These API-derived segments are labeled separately from manually imported Generative AI Search report data. Search Analytics API rows remain subject to Google's top-row and aggregation limitations; page-table totals may differ from property-level chart totals.

Official references:

- [Generative AI performance report (Search)](https://support.google.com/webmasters/answer/16984139)
- [Search Analytics API: query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
- [New filtering and reporting capabilities in the Search Analytics API](https://developers.google.com/search/blog/2026/11/search-analytics-api-update)

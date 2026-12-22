# Threat model: kraft-admin-dashboard
<!-- threat-model-format: 1 -->

## System
React 19 + Vite + Tailwind v4 single-page agency admin portal (`src/App.jsx`, `src/components/**`) communicating with `kraft-backend` (`VITE_API_URL`, build-time config) via `fetch` with Bearer JWTs.
Deployed as a static/SPA site on Vercel (`vercel.json`) with client-side RBAC gating (`src/utils/permissions.js`), offline mutation queueing (`localStorage` `kraft_sync_queue`), HTML email preview (`iframe srcDoc`), and Excel (`.xlsx`) export (`xlsx`).
Directories `src/__tests__/` and `src/test/` do not ship in production bundles.

## Principals
- P1 Unauthenticated browser user: anyone loading login, invite, reset, or verification URLs, or using a shared workstation after sign-out. Controls: URL path/query/hash params (`invite_token`, `reset_token`, `verify_email_token`, `email_change_token`), login inputs, residual browser storage. Trusted for: nothing.
- P2 Authenticated agency staff (`sales`, `owner`, `operations`, `admin`): signed-in users whose JWT (`kraft_token`) and profile (`kraft_user`) live in `localStorage`, including a subsequent P2 user on a shared workstation. Controls: UI forms, editable navigation/settings links, package markdown, uploaded image files, browser storage. Trusted for: actions permitted by backend RBAC (client UI checks are convenience only; assumed).
- P3 External customer/lead submitter (indirect): unauthenticated customers submitting enquiries, bookings, or testimonials via `kraft-customer-site` that render in the admin UI, HTML email previews, clipboard HTML, and `.xlsx` exports. Controls: untrusted text fields (names, emails, phones, destinations, notes). Trusted for: nothing.
- P4 Backend API (`kraft-backend`) & Google Identity Services: external origins consumed by the SPA. Controls: JSON API responses (which carry P3-originated untrusted strings—do not treat `fetch` JSON fields as safe HTML/URLs) and Google GSI credential callbacks. Trusted for: HTTPS origin responses (assumed).

## Assets
- A1 Admin/staff JWT (`kraft_token`), refresh/session metadata, and auth URL tokens (`invite_token`, `reset_token`, `verify_email_token`, `email_change_token`).
- A2 Customer PII, bookings, and supplier financials rendered in UI, `localStorage` (`kraft_sync_queue`, `kraft_preview_enquiries`), and exported `.xlsx` spreadsheets.
- A3 Agency administrator actions (user management, approval sign-offs, pricing/settings/navigation edits) against `kraft-backend`.

## Wanted
- W1 XSS or HTML/script injection from P3 customer strings, P2 markdown/links, `iframe srcDoc` email previews (missing `sandbox` or combining `allow-scripts` with `allow-same-origin` lets scripts escape and read `localStorage`), clipboard HTML, `javascript:`/`data:` URLs in editable navigation/settings links, or uploaded SVG images introduced by P2 (assumed). Where: S2, S4, S5. Why: steals `kraft_token` from `localStorage` or executes privileged admin API calls.
- W2 Spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixes) in exported enquiries/reports and vulnerable `xlsx` npm package versions (prototype pollution / ReDoS) in `package-lock.json` (assumed). Where: S3. Why: formula execution in Excel or parser exploits against staff browsers.
- W3 Auth token leakage via browser history or `Referer` headers (`invite_token`, `reset_token`, `verify_email_token`, `email_change_token` in query strings), CSRF/state-mismatch on Google GSI callbacks, or stale offline-queue (`kraft_sync_queue`) replay (assumed). Where: S1, S4, S5. Why: leaks one-time auth tokens or replays unauthorized mutations.
- W4 Residual `localStorage` data (`kraft_token`, `kraft_user`, `kraft_sync_queue`, `kraft_preview_enquiries`) or stale client privilege state exposed to a second P2 user or an unauthenticated P1 user on a shared workstation across logouts/account switches (assumed). Where: S1, S4. Why: leaks cached agency PII or active session state on shared browsers.

## Not wanted
<!-- Empty for initial draft. Owner review candidate: client-side RBAC gating bypass in `src/utils/permissions.js` alone, once `kraft-backend` server-side authorization is confirmed on all endpoints. -->

## Validation
- V1 Every finding must trace an untrusted input, dependency sink, or token/storage boundary in shipping `src/` code (excluding `src/__tests__/` and `src/test/` fixtures) to a concrete DOM sink, `iframe`, `localStorage` exposure, `fetch` call, or `xlsx` export, naming the exploiting principal and impact.
- V2 Static review of `src/`, `index.html`, and `vercel.json` is paired with `package.json` / `package-lock.json` OSV dependency checks (`xlsx`, `react-markdown`, etc.); `npm test` runs only in an offline sandbox.

## Surfaces
### S1 Authentication, login, invite/reset URL handling, and session state
- paths: `src/App.jsx`, `src/components/LoginPage.jsx`, `src/components/AccountSettingsModal.jsx`, `src/components/TeamPage.jsx`, `src/utils/permissions.js`
- reached by: P1, P2
- input: URL query params (`invite_token`, `reset_token`, `verify_email_token`, `email_change_token`), login/OTP/password forms, Google GSI tokens, `localStorage` (`kraft_token`, `kraft_user`)
- invariants:
  - I1 Protected admin views require authenticated user state in `App.jsx` and role checks via `roleHas`/`useCan`. Enforced: `src/App.jsx`, `src/utils/permissions.js` `roleHas`/`useCan`.
  - I2 `clearAuthQueryParams` strips auth token query parameters using `window.history.replaceState` after processing login or email-change confirmation. Enforced: `src/components/LoginPage.jsx` `clearAuthQueryParams`.
- sinks: `localStorage.getItem`/`setItem`, `fetch` with `Authorization: Bearer`, `targetEl.innerHTML = ''` (`LoginPage.jsx` line 272)

### S2 Customer-data rendering, markdown, email previews (iframe srcDoc), and clipboard HTML
- paths: `src/components/EnquiriesPage.jsx`, `src/components/EnquiryDetailModal.jsx`, `src/components/EmailPreviewModal.jsx`, `src/components/BookingsPage.jsx`, `src/components/ClientsPage.jsx`, `src/components/CorporateLeadsPage.jsx`, `src/components/TestimonialsPage.jsx`, `src/components/PackageBrochureModal.jsx`, `src/utils/commsPipeline.js`, `src/utils/markdownUtils.jsx`, `src/utils/markdownHelpers.jsx`
- reached by: P2, P3 (via P4 JSON payloads)
- input: P3-originated customer fields, booking notes, testimonials, P2 package markdown
- invariants:
  - I3 Markdown content renders through `react-markdown` (`SmartMarkdown`/`SmartMarkdownInline`) rather than raw `dangerouslySetInnerHTML`. Enforced: `src/utils/markdownUtils.jsx` `SmartMarkdown`.
  - I4 WhatsApp links strip non-digits from phone numbers via `getCleanPhoneForWhatsApp`. Enforced: `src/utils/commsPipeline.js` `getCleanPhoneForWhatsApp`.
- sinks: `<iframe srcDoc={htmlContent}>` (`EmailPreviewModal.jsx`), `navigator.clipboard.write` (`text/html` Blob), `mailto:` / Gmail URLs, `window.open` / `href`

### S3 Reporting & Excel (.xlsx) exports
- paths: `src/components/ReportsPage.jsx`, `src/components/EnquiriesPage.jsx`
- reached by: P2, P3 (via P4 JSON payloads)
- input: enquiry names, emails, subjects, notes, booking client fields
- invariants:
  - I5 Excel exports require authenticated dashboard access to `ReportsPage` / `EnquiriesPage` via `App.jsx` gating (`I1`), though cell values from P3/P4 pass straight to `XLSX.utils.json_to_sheet`. Enforced: `src/App.jsx`.
- sinks: `XLSX.utils.json_to_sheet`, `XLSX.writeFile`

### S4 Offline sync queue, localStorage caching, CMS editors, and asset uploads
- paths: `src/utils/syncManager.js`, `src/components/PackagesPage.jsx`, `src/components/CorporatePackagesPage.jsx`, `src/components/GroupDeparturesPage.jsx`, `src/components/NavigationPage.jsx`, `src/components/SettingsPage.jsx`, `src/components/ApprovalsPage.jsx`, `src/components/SpecialityCategoriesAdmin.jsx`, `src/components/NotificationCenter.jsx`, `src/utils/imageCompressor.js`, `src/utils/image.js`, `src/utils/validation.js`
- reached by: P1 (shared browser storage), P2
- input: queued mutations (`kraft_sync_queue`), cached previews (`kraft_preview_enquiries`), editable navigation/settings URLs, uploaded image files
- invariants:
  - I6 Offline sync queue drops 4xx failed requests and caps 5xx retries (`maxRetries = 3`) before discarding. Enforced: `src/utils/syncManager.js` `processSyncQueue`.
- sinks: `localStorage` persistence across sessions, `fetch` replay with current `kraft_token`, `/api/upload` FormData, `href`/`src` attributes

### S5 Hosting, security headers, and build configuration
- paths: `vercel.json`, `public/.htaccess`, `public/_redirects`, `vite.config.js`, `index.html`
- reached by: P1, P2
- input: HTTP requests, static/SPA route paths, build-time `VITE_API_URL`
- invariants:
  - I7 SPA rewrites exclude `/_vercel/` and `/api/` paths and serve `/index.html`. Enforced: `vercel.json` `rewrites`.
- sinks: HTTP response headers (deployment boundary for CSP, `Referrer-Policy`, `X-Content-Type-Options`), client-side routing

## Global invariants
- G1 Admin API requests attach `Authorization: Bearer` from `localStorage.getItem('kraft_token')` when present; authoritative RBAC enforcement resides on `kraft-backend` (assumed).

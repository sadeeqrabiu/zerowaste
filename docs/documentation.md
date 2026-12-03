# Zero Waste Exchange: Website Documentation

Last audited: 2026-12-03

This is the full product, architecture, setup, database, deployment, and
debugging guide for Zero Waste Exchange. Keep it synchronized with the code
and database scripts. Never put passwords, tokens, private keys, or live
account details in this document.

## 1. Product and runtime overview

Zero Waste Exchange connects food providers with verified community receivers.
Public visitors can browse open listings and impact information. Providers
create listings; receivers claim quantities and present pickup QR codes;
providers confirm collection; administrators verify accounts and review
platform activity.

### Complete website feature inventory

| Area | Implemented functionality |
|---|---|
| **Global shell** | Responsive desktop/mobile navigation with role-specific hubs; sign-in/sign-out; provider/client profile dialog; offline-demo status with retry; skip-to-main-content link; footer links; shared Assist launcher. |
| **Home** | Project overview, four-step workflow, live impact counters, featured open listings and links to the Marketplace and Impact Dashboard. |
| **Marketplace** | Shows available, non-expired listings with positive stock; searches food names, descriptions, providers and addresses; filters by provider business type, category and free/discounted type; sorts by deadline or optional device distance; listing cards expose quantity, price, provider, collection location/deadline and food-safety information, with map/directions and claim actions. |
| **Registration and sign-in** | Email/password sign-in; provider and client registration with subtype, contact/location details and password; optional geocoded coordinates; individual client registration; pending verification; separate admin access. Offline demo sign-in is distinct from live Oracle authentication. |
| **Provider Hub** | Create/edit/cancel owned listings; quantity and unit, category, price type, description, allergens, pickup location/deadline and optimized food-photo upload; view listing stock and claims; confirm collection by camera QR scan or manual pickup code. |
| **Client Hub** | Claim history, reservation status, pickup QR/code, claimed quantity, provider/address and Mauritius-local timestamps; in-app Near You listings ordered by distance when coordinates exist; optional device-location update. These alerts are not external push notifications. |
| **Self-service profile** | Provider/client business or organization details, contact person, phone and location; optimized profile-photo upload; password change requiring current password. Sign-in email is read-only. |
| **Admin Portal** | Summary metrics for accounts/listings/claims/diverted weight plus pending verification and open pickups; Transactions is the default/first tab and Accounts follows; review transaction activity; account search/type filters, profile editing, verification approval/rejection, deactivation/reactivation and deletion. It is not a payment processor or Oracle Boards app. |
| **Impact Dashboard** | Confirmed collected weight, estimated meals/CO₂e, category and time breakdowns, recovery/response/pickup metrics, locality/category activity, factor coverage and heuristic at-risk estimates. Only collected claims are completed impact; estimates identify their assumptions. |
| **Accessibility Assistant** | Alt+A toggle and Escape close; text and supported voice input; speech synthesis/read-aloud and page-specific summaries; text-size, high-contrast, dyslexia-friendly and reduced-motion controls; optional automatic speech; common account/claim guidance; public listing and aggregate impact answers. |
| **Location and media** | Optional browser location for distance; server-proxied Nominatim search/reverse geocoding; map/directions links; Oracle BLOB image uploads and same-origin media delivery. |

There is no real payment collection/settlement integration. The Admin
Transactions workspace is an operational view of recorded listing/claim
activity. Live user writes require the corresponding ORDS handler and database
patch; offline fixture changes remain local.

```text
Browser (Next.js / React)
  ├─ Home, Marketplace, Impact, Login, Provider, Client and Admin pages
  ├─ ZweContext: live/demo state, session and UI actions
  ├─ zweApi: response parsing, mapping and endpoint calls
  └─ Same-origin Next.js routes (/api/*)
       ├─ /api/zwe/* ───────────────> Oracle ORDS module zwe/v1
       ├─ /api/auth/* ──────────────> Oracle ORDS auth routes
       ├─ /api/admin/* ────────────> Oracle admin handlers
       ├─ /api/profile/photo ──────> Oracle BLOB/media handlers
       ├─ /api/oracle-media/* ────> Oracle BLOB/media handlers
       ├─ /api/geocode ───────────> OpenStreetMap Nominatim
       └─ /api/assistant/chat ────> OCI Agent Runtime + public Oracle reads

Oracle Database
  ├─ ZWE_* tables, business procedures and aggregate views
  ├─ ORDS handlers and signed demo-token validation
  └─ ZWE_DEMO_MEDIA BLOBs for seeded and uploaded photos
```

Oracle is the source of truth when the API is reachable. If live food/impact
loading fails after retries, the UI enters offline demo mode; actions taken in
that mode update local demo state and are not written to Oracle.

The Next.js Admin portal is an in-app dashboard, not an Oracle Boards product.
It presents account review, transactions, platform totals, pending verification
and open-pickup counts.

## 2. Source tree and file responsibilities

### Application routes

| Route/file | Responsibility |
|---|---|
| `src/app/layout.tsx` | Root metadata, fonts, viewport, `ZweProvider`, and `AppShell`. |
| `src/app/page.tsx` | Homepage, hero, live impact counters, featured listings, and claim modal. |
| `src/app/marketplace/page.tsx` | Public listing search/filter/sort, geolocation distance, listing cards, claims. |
| `src/app/impact/page.tsx` | Summary impact, category/month views, derived indicators, graphical at-risk estimates, and impact-factor cards. |
| `src/app/login/page.tsx` | Provider/client sign-in and registration UI; admin sign-in entry. |
| `src/app/provider/page.tsx` | Provider listings, listing form/edit UI, QR/camera pickup confirmation. |
| `src/app/client/page.tsx` | Receiver claims/QR passes and nearby listing alerts. |
| `src/app/admin/page.tsx` | Admin overview, transaction-first workspace, account verification/edit/deactivation/reactivation, and transaction feed. |
| `src/app/admin/admin.module.css` | Admin-specific layout and visual styling. |
| `src/app/globals.css` | Global design tokens, resets, responsive layout, page/component styles, accessibility modes. |

### Shared components

| File | Responsibility |
|---|---|
| `src/components/AppShell.tsx` | Responsive navigation, role links, account pill/profile dialog, logout, Assist launcher. |
| `src/components/AccountProfileDialog.tsx` | Self-service provider/client details and optimized profile-photo upload. |
| `src/components/FoodCard.tsx` | Listing image/details, remaining stock, deadline countdown, map and directions, claim action. |
| `src/components/ClaimModal.tsx` | Quantity validation, claim submission, result/QR pass, pickup details. |
| `src/components/ImpactStats.tsx` | Reusable headline impact metrics. |
| `src/components/CountUp.tsx` | Animated numeric display. |
| `src/components/QrCodeBox.tsx` | QR and pickup-code rendering. |
| `src/components/QrScanner.tsx` | Camera selection, QR scanning, and QR-image upload fallback. |
| `src/components/LocationPicker.tsx` | Search/reverse-geocode selection, device location, address plus coordinates. |
| `src/components/AccessibilityChatbot.tsx` | Assist UI, voice input/read-aloud, accessibility controls, listing/impact answers. |

### State, API and domain files

| File | Responsibility |
|---|---|
| `src/context/ZweContext.tsx` | Central state/actions; Oracle loading and offline fallback; session hydration; login, profile, listing, claim, and pickup actions. |
| `src/types/zwe.ts` | Shared TypeScript domain and session types. |
| `src/lib/zweApi.ts` | ORDS endpoint client, pagination, data mapping, error normalization, claim/profile/impact API methods. |
| `src/lib/ords-server.ts` | Server-side ORDS base URL resolution and JSON request/response helpers. |
| `src/lib/geo.ts` | Great-circle distance, Mauritius time formatting, pickup code helper, category labels, offline impact assumptions. |
| `src/lib/profile-photo.ts` | Browser image validation, resize/re-encode to JPEG, 900 KB upload limit, preview URL. |
| `src/lib/oracle-media.ts` | Allowlisted Oracle media keys and same-origin media URL validation. |
| `src/lib/oci-agent.ts` | Lazy OCI Generative AI Agent Runtime client configured from server environment/OCI config. |

### Next.js API routes

| Route | Method(s) | Responsibility |
|---|---|---|
| `src/app/api/zwe/[...path]/route.ts` | GET/POST/PUT/DELETE | Validates path segments, forwards request/body/headers to the shared ORDS base, restores trailing slashes for root `food/` and `claims/`, returns upstream status/body. |
| `src/app/api/auth/login/route.ts` | POST | Calls ORDS `auth/login`, validates response, sets the `zwe_ords_token` HttpOnly cookie for eight hours, returns non-admin token data to the app session. |
| `src/app/api/auth/register/route.ts` | POST | Validates provider/client registration data before forwarding to ORDS. |
| `src/app/api/auth/logout/route.ts` | POST | Clears the HttpOnly ORDS cookie. |
| `src/app/api/admin/accounts/route.ts` | GET/POST | Reads cookie-backed admin session, validates account action/profile data, forwards list/update/verify/reject/deactivate/reactivate/delete operations. |
| `src/app/api/admin/overview/route.ts` | GET | Reads admin overview metrics and validates the ORDS response shape. |
| `src/app/api/admin/transactions/route.ts` | GET | Reads the admin listing/claim transaction feed. |
| `src/app/api/profile/photo/route.ts` | POST | Validates optimized JPEG payload and forwards it with the signed-in cookie token. |
| `src/app/api/profile/password/route.ts` | POST | Validates current/new password fields and forwards them with the signed-in cookie token; values are not logged or persisted. |
| `src/app/api/oracle-media/[imageKey]/route.ts` | GET | Validates an allowlisted media key, streams a supported image MIME type from Oracle. |
| `src/app/api/geocode/route.ts` | GET | Rate-limited/cached Nominatim search and reverse-geocode proxy for Mauritius places. |
| `src/app/api/assistant/chat/route.ts` | POST | Validates chat input, blocks private-data requests, answers public listing/aggregate-impact questions from Oracle, otherwise calls OCI Agent Runtime. |

### Configuration and static files

- `package.json` / `package-lock.json`: Next.js 15, React 19, OCI Agent SDK,
  QR scanner and QR generation dependencies; commands are `dev`, `build`,
  `start`, and `lint`.
- `next.config.mjs`: strict React mode, `.next-dev` in development, unoptimized
  image handling.
- `tsconfig.json`: TypeScript configuration and `@/` source alias.
- `.env.example`: safe configuration template for local development and
  Vercel. Never commit `.env`, private keys, or real credentials.
- `database/patches/`: versioned SQL Workshop patches. Preserve filenames and
  apply only the documented sequence.
- `database/seeds/`: local SQL demo data and credential reference; ignored by
  Git so seed scripts and demo passwords are not published. Fictional offline
  presentation fixtures remain in app source by design.
- `public/logo.jpg`, `public/icon.svg`, `public/manifest.json`: brand/PWA assets.
- `public/demo-images/`: local image fallbacks for offline/demo rendering. Live
  media URLs use `/api/oracle-media/<key>` and Oracle BLOBs.

## 3. User-facing behavior and state flow

### Live/offline state

1. `ZweProvider` loads public food and impact concurrently with `zweApi`.
2. It retries initial loads at 0, 2 and 5 seconds.
3. Successful responses populate live food/providers/impact and set `apiStatus`
   to `live`.
4. If loading fails, `apiStatus` becomes `offline`; the UI uses seeded local
   demo state and keeps retrying every 30 seconds.
5. Local demo sessions use seeded state only while offline. API sessions do
   not fall back to demo writes: claims, listing changes, and pickup
   confirmations fail with an explicit unavailable message if Oracle-backed
   public data has not loaded.

Session and accessibility settings are hydrated from browser `localStorage`.
Live food/impact are refetched rather than persisted. Receiver claims are
refreshed from Oracle for API sessions; a session's in-memory claims are kept
if that endpoint is unavailable.

### Sign-in and registration

```text
Login page
  -> zweApi.login
  -> POST /api/auth/login
  -> postOrdsJson("auth/login")
  -> ORDS auth/login -> ZWE_DEMO_LOGIN -> ZWE_ISSUE_TOKEN
  -> Next validates role/token, writes HttpOnly cookie
  -> browser app receives ApiLogin and stores an API SessionUser
```

The current demo token format is `normalized-email|expiry|sha256-signature`.
The default lifetime is 480 minutes. The database issues and verifies the
signature using `ZWE_DEMO_SECRET`; `ZWE_RESOLVE_AUTH_ACCOUNT` then maps the
email subject to an active row in `ZWE_USER_ACCOUNTS`. Admin APIs normally
obtain the token from the HttpOnly cookie; client/provider API calls also carry
the token in their app session and relevant JSON request bodies.

Registration is server-validated in the Next route and stored by ORDS
`auth/register`; new provider/client accounts are pending verification.
Verification and active-account checks are enforced separately from password
authentication.

**Security limitation:** this is a hackathon/demo authentication mechanism,
not production identity. The demo hash scheme is not a JWT or password KDF.
Additionally, the current client app persists `SessionUser` (including its API
token) in localStorage. Do not deploy with real credentials or sensitive
production accounts until authentication/session storage is replaced.

### Listing, claim and pickup

```text
Provider form -> createListing -> zweApi.createListing -> ORDS
Client card -> ClaimModal -> claimFood -> zweApi.claim -> ORDS POST claims/
Provider scan/code -> confirmPickup -> zweApi.confirmPickup -> ORDS
```

- The marketplace and Client Hub nearby view exclude non-open, empty, and
  expired listings. The marketplace also supports search/category/source/
  free-vs-discounted filters and deadline/distance sort.
- Device location is optional. Coordinates are used for distance and maps;
  people see human-readable address names.
- Claims require a client/receiver role, a positive quantity not greater than
  remaining stock, and an active verified receiver/provider/listing.
- Kilogram claims use 0.001 kg precision to match Oracle's `NUMBER(10,3)`
  quantity fields; item-count claims must be whole numbers.
- `ZWE_CLAIM_FOOD` locks the food row, rechecks status/deadline/stock, inserts
  the reservation, decrements remaining quantity, updates listing status, and
  creates the relevant records in one transaction.
- A successful reservation returns claim ID and pickup code; UI renders a QR
  pass. Provider confirmation changes the claim to collected and writes the
  collection timestamp. Only collected claims count toward confirmed impact.
- Cancellation/expiry logic restores reserved quantity where applicable.

### Claim persistence and token defects; V15 fix

Claim creation is a database write: `ZWE_CLAIM_FOOD` inserts a RESERVED row,
updates the listing's remaining quantity/status, creates payment/notification
records, and the ORDS claim handler commits. The successful modal therefore
shows a real reservation when the API session is live.

The disappearing claim after logout was a separate read/reload failure. The
base `GET receiver/me/claims` handler authenticates with
`ZWE_ORDS_AUTH_SUBJECT()`, which depends on an ORDS request header. This
deployment has already shown that PL/SQL handlers do not reliably receive
those headers. The frontend suppressed that endpoint error and kept claim rows
only in session memory; logout cleared that memory. After signing in again,
the failed history request returned an empty UI state that looked like no
claims existed.

The app also sends `{ token, food_id, quantity_kg }` from `zweApi.claim`; the
same-origin proxy forwards the JSON body. A safe invalid-token probe showed:

- `profile/me/read`, which calls the body-token helper directly, reported a
  malformed token (proof the test request's token reached that handler).
- `claims/`, which parsed `:body_text` into `L_JSON` and then called
  `ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text)` again, reported “no token”.

The claim failure was caused by reading the ORDS request-body bind twice. V14
fixed claim creation and profile updates by parsing the body once and passing
the token directly to `ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN`.

V15 retains those fixes and adds a POST handler at `receiver/me/claims` that
resolves the receiver from the token in the JSON body. `zweApi.myClaims` now
uses that body-token POST, and the Client Hub shows loading/errors with a retry
instead of silently displaying an empty history. The old GET handler remains
available. V15 re-registers the latest claim, insight, profile and climate
handlers without resetting data. It has not been run against Oracle; upload
and run the new V15 filename rather than rerunning V10-V14.

### Provider dashboard and pickup codes; V16 patch

The database creates pickup codes as two concatenated GUIDs (64 hexadecimal
characters), not the eight-character format previously described in the
Provider Hub. Existing reservations keep their original code, so the UI must
accept the full value displayed on the Client QR pass.

The live public food feed is not a provider inventory: it omits closed,
expired, fully claimed, and cancelled listings. V16 adds
`POST provider/me/dashboard`, which authenticates the JSON-body token and
returns the signed-in provider's listings and claims, including reserved and
collected claims. The Provider Hub uses that response for its inventory and
pickup totals. V16 also re-registers `POST pickup/confirm` to authenticate
from the JSON-body token; this avoids depending on request headers that this
ORDS deployment does not expose to PL/SQL. Run the new
`patch_ords_provider_hub_v16.sql` after the body-token helper is installed.

The marketplace's absence is not necessarily a data-loss symptom. Oracle's
`ZWE_MARKETPLACE_V` includes only listings with positive remaining quantity,
an open status, a future deadline, and an active verified provider. Claiming
the entire remainder marks the listing FULLY_CLAIMED, so hiding it from the
marketplace is expected; a partially claimed listing with stock left should
remain visible.

### Live workflow fixes; V17 patch

V17 is a new, non-destructive SQL Workshop upload after V15 and the V6 Oracle
media-table setup. It includes the V16 provider-dashboard and pickup handlers,
so V16 need not be run separately. It adds body-token
`PUT provider/me/listings/:id` and `POST provider/me/listings/:id/cancel`
handlers. Both resolve the provider from the signed token, require an active
verified provider, and restrict changes to that provider's active listings.
The provider form's combined
description includes any existing safety-note text; edits store that display
text as the description. Existing listing photos remain unchanged unless a
new or cleared image value is explicitly sent.
V17 also re-registers the body-token provider dashboard and pickup-confirm
handlers, and the receiver `POST receiver/me/claims` history route.

The public food feed includes `provider_business_type`; `providersFromFood`
uses it to support accurate live source filters. The locality insight endpoint
uses the second address segment when an address starts with a generic
“Collection point”/“Pickup point” prefix. Its claim values represent recorded
reservations and completed pickups, not unmet need.

V17 updates existing active factor rows only when their provenance is still a
placeholder. The CO2e number is a global screening average linked to the FAO
2013 report, not a local/category-specific lifecycle result; the meals factor
is an internal 400 g/meal planning assumption. Confirm `insights/factors`,
`insights/localities`, the food feed's provider type, and provider-owned
listing operations after applying the SQL. This patch has not been run against
Oracle, so frontend/build validation does not establish database success.

The Next.js API proxy and sign-in route must resolve the same ORDS base URL.
`getOrdsApiBaseUrl()` in `src/lib/ords-server.ts` is the single resolver for
`ZWE_API_BASE`, its legacy alias `ZWE_ORDS_API_BASE_URL`, and the default
endpoint. If sign-in and protected calls target different databases, token
signature validation fails even immediately after sign-in.

### Profile/media flow

Profile edits use `profile/me/read` and `profile/me/update`; the database
resolves the account ID from the signed token, not a browser-supplied ID.
Profile images are resized in the browser to JPEG (maximum 900 KB), sent to a
same-origin server route, and stored as Oracle BLOBs in the media table.
Food photos may also be uploaded as optimized JPEGs. `oracle-media.ts`
allowlists known seeded/uploaded keys; the media route checks the upstream
MIME type before streaming it.

If profile uploads return “Oracle could not update the profile photo,” V8.1's
handler may be failing while resolving the body token and parsing the same
ORDS body again. V18 re-registers `POST profile/photo`, parses the JSON once,
resolves the signed token from that object, and returns a database error code
for unexpected failures. Apply the new
`patch_ords_profile_photo_fix_v18.sql` after the V5 body-token helper and V6
media table. V18 has not been run against Oracle; use any returned ORA code to
diagnose remaining schema/grant/runtime problems without exposing SQL details.

The Admin Hub also stores its auth token in an HttpOnly cookie and forwards it
in the JSON body to admin write handlers. V6's account-profile and
account-delete handlers parsed `:body_text`, then attempted to read it again
through the body-token helper, which can fail with “A valid Oracle admin
session is required.” V19 re-registers those handlers and resolves the token
from the parsed JSON object. The Admin account editor no longer offers the
existing-photo dropdown; it keeps the current photo unless a new upload is
selected. Apply `patch_ords_admin_auth_fix_v19.sql` after V6/V7. It has not
been run against Oracle.

The Admin Hub edits provider business names and client organisation names,
contact details, location and profile photo; login email and passwords remain
read-only. A rejected/expired Oracle admin token now clears the client session
and requires a fresh admin sign-in.

Providers and Clients can change their own password from the account profile.
The same-origin `/api/profile/password` route reads the HttpOnly session cookie
and forwards the current/new password to `profile/me/password`; the SQL handler
verifies the current hash, rejects inactive accounts and updates only the
matching provider/receiver credential. Password values are not persisted in
browser storage or written to application logs. Apply
`patch_ords_profile_password_v20.sql` after the V5 token helper, V6 credential
schema and V15 profile handlers. The database patch has not been run against
Oracle.

### Impact calculations

- Confirmed kg, meals, CO2e and collection counts come from Oracle aggregate
  views/endpoints and collected claim rows.
- Derived insights include food recovery rate, median time to first claim,
  pickup reliability excluding pending claims, estimated at-risk quantity,
  observed offered-vs-claimed activity by locality/category, and sourced
  meal/emissions factors.
- The Impact page displays graphical summary cards for food rescued, estimated
  meals, CO2e, factor coverage, and category-specific impact assumptions.
  At-risk estimates are shown as category cards and remain explicitly
  heuristic.
- CO2e/meals are estimates from configured category factors, not measurements.
  The UI discloses factor coverage; timeline rows lacking a matching factor
  are not treated as covered estimates. V17 replaces placeholder factors with
  an approximate FAO global food-wastage screening average (about 2.54 kg
  CO2e/kg) and a separate Zero Waste Exchange planning assumption of 400 g per
  meal. Neither is a Mauritius- or food-category-specific lifecycle assessment.
- Offline mode uses constants in `src/lib/geo.ts` only as demo assumptions;
  never confuse those with live Oracle data.

### Location and accessibility assistant

- `LocationPicker` calls `/api/geocode`; the server serializes Nominatim
  requests (about one per second) and caches results for five minutes.
- The UI stores a place label and numeric coordinates. Coordinates support
  distance sorting, map previews and directions; labels are the human-facing
  address.
- Assist handles accessibility preferences locally, public listing/impact
  answers from Oracle, and other general responses through the OCI Agent.
  The API blocks requests for passwords, user accounts and individual claim
  identities. Speech recognition/synthesis depend on browser support.
- Public listing and impact answers query public ORDS endpoints from the app
  server; other informational prompts are sent to OCI Agent Runtime through
  `createSession`/`chat`. The app stores the OCI session ID in an HTTP-only
  cookie. Agent `requiredActions` are not executed; requests for function
  actions currently receive HTTP 501. Add explicit allowlisted action handlers
  before configuring function-calling tools in OCI.

## 4. Oracle schema and business logic

The original base schema is currently `../schema_pl_ords.sql` relative to the
repository root, outside this Git repository. It contains a hardcoded
demo-only token-signing secret, so it is intentionally not copied into the
public repository. Do not deploy that file unchanged. A sanitized, reviewed
base-schema release is required for a clean database bootstrap from GitHub.
The source targets Oracle 23ai features such as `CREATE TABLE/INDEX IF NOT
EXISTS`; do not assume compatibility with Oracle 19c without adapting DDL.

### Principal tables

| Table | Role |
|---|---|
| `ZWE_PROVIDERS` | Provider organization/contact/location/verification/account status. |
| `ZWE_RECEIVERS` | Receiver organization/contact/location/verification/account status. |
| `ZWE_USER_ACCOUNTS` | Auth subject/email-to-role/profile mapping and active flag. |
| `ZWE_DEMO_CREDENTIALS` | Demo password hashes and account/profile mapping. |
| `ZWE_FOOD_ITEMS` | Listings, provider, category, stock, price, location, deadline, status, image key. |
| `ZWE_CLAIMS` | Receiver reservations/collection status, amount, pickup code and timestamps. |
| `ZWE_PAYMENTS` | Demo payment state associated with claims. |
| `ZWE_IMPACT_FACTORS` | Category meals/kg and CO2e/kg factors with source/provenance. |
| `ZWE_DEMO_MEDIA` | Seeded/uploaded image bytes (BLOBs) and media keys/content types. |
| `ZWE_NOTIFICATIONS`, `ZWE_NOTIFICATION_PREFERENCES` | Account notifications and receiver preferences. |
| `ZWE_RECEIVER_PROVIDER_FOLLOWS` | Receiver follows and provider alert relationships. |
| `ZWE_ACHIEVEMENTS`, `ZWE_USER_ACHIEVEMENTS`, `ZWE_STREAKS` | Achievement definitions, earned records and activity streaks. |
| `ZWE_ACCOUNT_TOMBSTONES` | Deleted-account identity/history markers used by v6 deletion behavior. |

The base file defines `ZWE_CLAIM_FOOD`, `ZWE_CONFIRM_PICKUP`,
`ZWE_CANCEL_CLAIM`, listing procedures, verification/deactivation,
notifications, achievement/streak refreshers, and the marketplace/impact/admin
views. Use those stored routines rather than duplicating business rules in
browser code.

### ORDS/API endpoint families

Exact registrations vary with the installed patch set. The current frontend
uses these families:

| Endpoint family | Purpose |
|---|---|
| `auth/login`, `auth/register` | Demo sign-in/token issuance and account registration. |
| `food/`, `food/:id` | Public open-food feed/detail. |
| `claims/` | Receiver claim creation (body-token auth). |
| `claims/:id`, `receiver/me/claims` | Claim cancellation; receiver history supports legacy GET plus body-token POST. |
| `provider/me/listings` | Authenticated provider listing creation. |
| `provider/me/listings/:id` | Provider-owned active listing edit (V17). |
| `provider/me/listings/:id/cancel` | Provider-owned active listing cancellation (V17). |
| `provider/me/dashboard` | Body-token provider inventory and claims feed (V16/V17). |
| `pickup/confirm` | Provider pickup confirmation using body-token auth (V16/V17). |
| `impact/summary`, `impact/categories`, `impact/monthly` | Confirmed impact metrics. |
| `insights/summary`, `categories`, `localities`, `at-risk`, `factors` | Derived impact insights and provenance. |
| `insights/climate/timeline` | Legacy daily/cumulative CO2e feed; the current Impact UI does not request it. |
| `profile/me/read`, `profile/me/update`, `profile/photo` | Self-service account data and profile-photo upload. |
| `media/:image_key` | Public retrieval of stored image bytes through allowlisted keys. |
| `admin/*` | Admin account/overview/transactions/verification/profile/deletion operations. |

### SQL patch inventory and deployment warnings

`database/patches/` contains historical versions as well as current patches.
Do not run every SQL file in filename order. Keep the original filenames when
uploading them to SQL Workshop.

| Script group | Purpose/status |
|---|---|
| `database/patches/patch_ords_auth_registration.sql`, `patch_ords_auth_registration_v2.sql` | Earlier registration/login revisions; v2 supersedes the first. |
| `database/patches/patch_ords_admin_accounts.sql`, `patch_ords_admin_overview_fix.sql`, `patch_ords_admin_handlers_plsql_v2.sql` | Admin account, overview, and handler generations. |
| `database/patches/patch_ords_admin_header_bind_v4.sql`, `patch_ords_admin_auth_diagnostic_v3.sql`, `patch_ords_admin_body_auth_v5.sql` | Historical admin authentication fixes; V5 adds body-token helpers used by later patches. |
| `database/patches/patch_ords_demo_showcase.sql`, `patch_ords_demo_showcase_v1.sql` | Earlier showcase revisions; historical. |
| `database/patches/patch_ords_admin_profile_upload_v7.sql` | Admin profile-photo upload support. |
| `database/patches/patch_ords_profile_photo_v8_1.sql`, `patch_ords_derived_insights_v9.sql`, `patch_ords_auth_header_compat.sql` | Earlier profile, insights, and auth revisions; later consolidated handlers supersede them. |
| `database/patches/patch_ords_self_profile_and_climate_v10.sql` … `v15.sql` | Successive consolidated claim, profile, insight, and climate handlers. V15 includes body-token receiver claim-history reload. |
| `database/patches/patch_ords_provider_hub_v16.sql` | Provider-owned listing/claim dashboard and body-token pickup confirmation. |
| `database/patches/patch_ords_live_workflows_and_insights_v17.sql` | V16 workflows plus listing edit/cancel, locality grouping, and impact-factor provenance updates. |
| `database/patches/patch_ords_profile_photo_fix_v18.sql` | Re-registers profile-photo upload with single-parse body-token authentication and explicit ORA error codes. |
| `database/patches/patch_ords_admin_auth_fix_v19.sql` | Fixes admin profile/delete handlers that read the request body twice. |
| `database/patches/patch_ords_profile_password_v20.sql` | Adds self-service password change for active provider/client accounts. |
| `database/patches/patch_ords_account_reactivation_v21.sql` | Adds admin reactivation for inactive provider/client accounts; requires V5 helpers and V6 account schema. Installation has not been confirmed on the live database. |
| `database/seeds/patch_ords_demo_showcase_v6.sql` | Local-only combined showcase reset/setup. It contains demo account data and is ignored by Git; destructive outside an isolated demo schema. |
| `database/seeds/seed_fictional_demo.sql`, `seed_fictional_demo_images.sql`, `seed_fictional_demo_images_v6_01.sql` … `_08.sql`, `data.sql`, `add_food_images.sql` | Local-only demo account/listing/image seed data. When using the APEX uploader, run the image chunks numerically and follow the setup order in the README. |

Everything under `database/seeds/` is deliberately Git-ignored. The demo
credential reference is stored there locally and is not published. The
fictional `example.invalid` offline fixtures remain in the frontend so the
one-day presentation experience is unchanged; they are not real accounts.

The v6 showcase reset deletes non-admin providers/receivers and related demo
activity before reseeding. It is destructive. Account deletion after v6 is a
soft-history behavior: remove login/personal details, cancel open listings and
reservations, restore reserved quantity, retain transaction history and label
the deleted account. Do not confuse that with the v6 reset.

## 5. Environment, setup and validation

### Configuration

- `ZWE_API_BASE`: ORDS API base ending in `/zwe/v1`.
- `ZWE_ORDS_API_BASE_URL`: legacy alias; sign-in and all app API requests must
  resolve to the same value.
- `OCI_REGION`, `OCI_GENAI_AGENT_ENDPOINT_ID`: OCI Agent Runtime location and
  endpoint.
- `OCI_CONFIG_FILE`, `OCI_PROFILE`: optional server-side OCI config/profile
  overrides; the default profile is `DEFAULT` in `~/.oci/config`.
- `OCI_TENANCY_OCID`, `OCI_USER_OCID`, `OCI_FINGERPRINT`, `OCI_PRIVATE_KEY`:
  server-only OCI API-key credentials for Vercel or other hosts. Set all four
  together. `OCI_PRIVATE_KEY_PASSPHRASE` is optional.

The app uses the local OCI config profile when no environment credentials are
provided. Do not expose OCI config/key contents in logs, docs, browser bundles,
or any `NEXT_PUBLIC_*` variable. `.env` and `.env.local` are ignored; commit
only the placeholder-based `.env.example`.

### Local development and build

From the repository root:

```bash
if [ ! -f .env.local ]; then cp .env.example .env.local; fi
npm ci
npm run dev
npm run build
```

Open `http://localhost:3000`. HTTPS or localhost is required for browser camera
and geolocation APIs. The production build was verified during this audit;
Oracle SQL cannot be validated by the frontend build.

Run the built app locally with `npm start` after `npm run build`.

### GitHub push workflow

The checked-out branch is `main`, `origin` is configured, and the branch was
aligned with `origin/main` at the last status check. The worktree itself has
uncommitted changes. Review them before staging; `.env*` secrets and
`database/seeds/` must remain ignored.

```bash
git status --short --branch
git fetch origin
git rev-list --left-right --count HEAD...origin/main
git diff --check
git status --short --ignored
git add -A
git diff --cached --check
git diff --cached --stat
git diff --cached
git status --short
git commit -m "Update Zero Waste Exchange website and documentation"
git fetch origin
git rev-list --left-right --count HEAD...origin/main
git rebase origin/main
git push origin main
```

The divergence counts are local-only commits followed by remote-only commits.
If the remote has advanced, rebase before pushing. Resolve any conflict markers,
stage resolved files with `git add <file>`, and continue with
`git rebase --continue`; then recheck branch status before the push. If a push
is rejected because the remote moved after the fetch, fetch/rebase again.
Concurrent changes can still introduce conflicts after any check; this sequence
only reconciles changes already present on `origin/main`. With GitHub connected
to Vercel, pushing may trigger a deployment; configure production secrets in
Vercel, never in the repository.

### Vercel deployment

1. Import the GitHub repository into Vercel and leave the framework preset as
   **Next.js**. The project root is the repository root.
2. Add the values from `.env.example` in Vercel Project Settings →
   Environment Variables. `ZWE_API_BASE`, `OCI_REGION`, and the Agent endpoint
   ID are configuration, not signing credentials.
3. For OCI Agent Runtime auth, either provide all four OCI API-key values
   (`OCI_TENANCY_OCID`, `OCI_USER_OCID`, `OCI_FINGERPRINT`, and
   `OCI_PRIVATE_KEY`) as server-side environment variables, or deploy a
   securely provisioned OCI config file and set `OCI_CONFIG_FILE` and
   `OCI_PROFILE`. Vercel normally uses the environment-key option. Set the
   optional passphrase only when the private key is encrypted.
4. Keep every OCI credential server-side. Never prefix these variables with
   `NEXT_PUBLIC_` and never upload `.env`/`.env.local` to GitHub.
5. Redeploy after changing environment variables. Test `/`, `/marketplace`,
   `/api/zwe/food`, sign-in, and an informational Assist prompt. Oracle
   account registration, login, and role actions also require the ORDS
   database handlers to be installed; deploying the frontend does not install
   SQL patches.

### Safe debugging sequence

1. Check `/api/zwe/food` and `/api/zwe/impact/summary` to determine whether the
   app is using live Oracle data or offline fallback.
2. Check the browser request URL/status and Next server log. Never log the
   token, password, or full credential-bearing request body.
3. For login errors, compare sign-in and proxy ORDS base resolution; they must
   be the same.
4. For claim/profile/history auth, use the exact V15 response message to distinguish
   absent body token, malformed token, signature mismatch, expired token, or
   missing active `ZWE_USER_ACCOUNTS` mapping.
5. In SQL Workshop, inspect account-link status privately:

   ```sql
   SELECT ACCOUNT_ROLE, PROVIDER_ID, RECEIVER_ID, IS_ACTIVE
   FROM ZWE_USER_ACCOUNTS
   WHERE LOWER(AUTH_SUBJECT) = LOWER('<signed-in email>');
   ```

6. Only after authentication succeeds, check receiver/provider verification
   and account state, listing state/deadline, and remaining quantity.
7. Do not create a real claim merely to diagnose auth. Use invalid-token tests
   for a no-write handler check.
8. For Vercel-only Assist failures, confirm all required OCI key variables are
   configured together, the Agent endpoint OCID and region match, and the OCI
   identity has permission to chat with the endpoint. Read server logs without
   printing environment values or request credentials.

## 6. Error-to-layer map

| Symptom | Likely layer/check |
|---|---|
| `502 Could not reach Oracle` | Next server/network/ORDS URL; inspect safe proxy logs and endpoint reachability. |
| ORDS `555` with `ORDS-25001` | PL/SQL handler runtime/response failure; inspect ORDS SQL Workshop diagnostics. |
| `Oracle did not receive a sign-in token` | Body-token helper got no `token`; inspect JSON body binding and avoid consuming/re-reading `:body_text`. |
| `Oracle received a malformed sign-in token` | Token field arrived but does not have the expected email/expiry/signature format. |
| `Oracle rejected the token signature` | Login and API may target different DBs/secrets, or token was corrupted/stale. |
| `Your sign-in session expired` | Demo token exceeded eight-hour lifetime. |
| `This sign-in is not linked...` | Missing/inactive `ZWE_USER_ACCOUNTS` row (`-20001`), not an expired token. |
| Receiver verification/active message | Token resolved, but receiver business state is not eligible. |
| Quantity/listing conflict | Refresh marketplace; database rechecks stock, deadline and listing status while locking the row. |
| Profile/read 404 | Auth resolved but no active provider/receiver profile row matched. |

## 7. Known limitations and production hardening

- Demo authentication uses a SHA-256 token/password scheme; use OCI IAM/OAuth
  and a modern password KDF/session design before production.
- The browser app currently persists API session token data in localStorage;
  move browser sessions to a server-managed HttpOnly session before production.
- The V6 demo seed reset is destructive and must only be run against the
  isolated demo schema. SQL demo seed scripts and demo password references are
  intentionally excluded from GitHub; offline presentation fixtures remain
  in frontend source.
- Impact factors are estimates; preserve source names/URLs/years and disclose
  missing-factor coverage.
- Nominatim is subject to usage policy/rate limits. Keep attribution and use a
  production-compliant provider if traffic grows.
- Camera, geolocation, speech recognition and speech synthesis depend on
  browser permissions/support.
- Validate all ORDS patches on the target Oracle version/schema owner. Static
  TypeScript builds do not compile ORDS source strings or PL/SQL.
- When a database patch changes after upload, create a new filename/version
  for APEX SQL Workshop. Do not ask the operator to rerun an existing script.
- OCI database/ORDS and Agent Runtime are used; OCI Object Storage, an APEX
  low-code application, Oracle Database Vector Search, and a deployed OCI
  frontend are not evidenced by this repository. Vercel is the intended
  frontend host, not a confirmed deployment until the project is imported and
  its environment is configured.

# Zero Waste Exchange — Project & Oracle Cloud Overview

## Project summary

Zero Waste Exchange connects food providers with verified community
organizations in Mauritius. Providers publish surplus listings; clients browse
and reserve suitable quantities; providers confirm collection with a pickup
code or QR pass. The Impact Dashboard reports confirmed collections and
clearly labeled planning estimates.

The public website is a Next.js/React application. Oracle Autonomous Database
and ORDS provide the application data and business logic. OCI Generative AI
Agent Runtime powers general informational responses in the accessibility
assistant. Vercel is the planned frontend hosting platform.

## System architecture

```text
Browser
  └─ Next.js / React pages and accessibility assistant
       ├─ Next.js server API routes
       │    ├─ Oracle REST Data Services (ORDS)
       │    │    └─ Oracle Autonomous Database
       │    ├─ OCI Generative AI Agent Runtime
       │    └─ OpenStreetMap Nominatim geocoding
       └─ Planned deployment: Vercel (Node.js server functions)
```

Oracle is the source of truth when the ORDS API is available. The app's local
demo fallback is for presentation and development; offline actions are not
written to Oracle.

## Oracle and OCI services used

| Service/tool | How this project uses it |
|---|---|
| **Oracle Autonomous Database** | Relational application database for provider/client accounts, food listings, claims, payment-demo records, impact factors and media BLOBs. PL/SQL procedures enforce key transactional rules such as stock checks, reservations and pickup confirmation. |
| **Oracle REST Data Services (ORDS)** | Exposes database-backed JSON endpoints consumed by the Next.js server and client API layer. The app uses ORDS for authentication, listings, claims, account administration, profile media and impact data. |
| **Oracle APEX SQL Workshop** | Used by the project team to run and validate schema/PLSQL/ORDS SQL scripts against the database. SQL Workshop is the database development workflow; it is not the website's user interface. |
| **APEX_JSON** | PL/SQL package used by ORDS handlers to construct JSON responses. Its use does not mean the user-facing application was built with APEX App Builder. |
| **OCI Generative AI Agent Runtime** | The server-side accessibility assistant creates Agent sessions and sends general informational prompts through the OCI SDK. Public food-availability and impact questions are answered from ORDS data by the app. Common accessibility controls and workflow guidance are handled locally. The app does not execute Agent `requiredActions`. |
| **Vercel** | Intended host for the Next.js website and Node.js API routes. The repository is configured for server-side OCI key authentication through environment variables, but a completed Vercel deployment is not evidenced here. |

Images are stored as Oracle Database BLOBs and streamed through a same-origin
Next.js route. The project does not currently use OCI Object Storage. It also
does not implement Oracle Database vector search, embeddings or in-database
generative AI features; its GenAI integration is the separate OCI Agent
Runtime service.

The Admin portal's **Transactions** and **Accounts** workspace is part of the
website. It includes overview totals, pending verification and open-pickup
counts. No separate Oracle Boards or OCI DevOps Boards integration is
configured in this repository.

## Application and business logic

### Website functionality by page

| Page / feature | User-facing functionality |
|---|---|
| **Shared app shell** | Responsive desktop and mobile navigation; role-specific hub links; sign-in/sign-out; provider/client profile editor; offline-demo status and retry; skip-to-content accessibility link; footer navigation; persistent Accessibility Assistant launcher. |
| **Home (`/`)** | Project introduction and four-step exchange overview; live impact counters; featured open listings; marketplace and impact links. |
| **Marketplace (`/marketplace`)** | Open, unexpired listings with remaining stock; search by food, provider or area; filter by provider business type, food category and free/discounted listing type; sort by pickup deadline or optional device distance; listing cards show quantity, price, provider, location, deadline, food-safety details and map/directions links. A claim action opens the quantity and reservation dialog. |
| **Login and registration (`/login`)** | Email/password sign-in; Provider or Client registration with role-specific organization/business type, contact, address, optional coordinates and password; individuals may register as clients. New accounts await verification. Admin sign-in is separate from public registration. Offline demo accounts are available only in demo mode. |
| **Provider Hub (`/provider`)** | Verified providers create, edit and cancel their own food listings; set category, description, quantity/unit, free or discounted pricing, allergens, collection address/coordinates and deadline; upload optimized listing photos; review listing stock and reservations; scan pickup QR codes with the camera or enter a pickup code manually; confirm reserved pickups as collected. |
| **Client Hub (`/client`)** | Clients view their saved claims, reservation status, pickup QR/code, provider, quantity, address and Mauritius-local deadline/collection time. A separate Near You tab lists open food ordered by distance when coordinates are available. Location access is optional; the Marketplace remains available without it. |
| **Account profile** | Providers and clients can update their business/organization name, contact person, phone and location, upload an optimized profile photo, and change their password after providing the current password. Sign-in email is read-only. |
| **Admin Portal (`/admin`)** | Overview statistics include account and listing activity, diverted kilograms, pending verification and open pickups. Transactions are the first/default workspace, followed by Accounts. Admins can inspect listing/claim transactions, filter and review provider/client accounts, edit account profile details, approve or reject verification, deactivate/reactivate accounts, and delete accounts. |
| **Impact Dashboard (`/impact`)** | Confirmed collection totals, estimated meals and CO₂e, food-by-category and time views, recovery/response/pickup indicators, locality/category activity, factor coverage and estimated at-risk listings. Estimates disclose their source/assumptions; only QR-confirmed collected claims count as completed impact. |
| **Accessibility Assistant** | Opens/closes with **Alt+A** and closes with Escape; text chat and supported browser voice input; read-aloud/speech synthesis; page-specific summaries; text-size, high-contrast, dyslexia-friendly and reduced-motion preferences; automatic speech preference; live public listing/impact answers and common account/claim workflow guidance. |
| **Location and maps** | Optional browser geolocation supports distance sorting. Address search/reverse geocoding is proxied through the server to OpenStreetMap Nominatim; coordinates support distance calculations and map/directions links. |

Nearby listings are in-app information, not push notifications. The app does
not process or settle real payments; admin transaction views concern the
exchange's recorded listing/claim activity. The website is responsive and
includes a web manifest, but camera, location and speech features depend on
browser support and user permission.

### Core business flow

1. A provider or client registers and waits for administrator verification.
2. An active, verified provider publishes an available listing with its stock,
   collection window and safety/location details.
3. An active, verified client reserves a valid quantity. The database checks
   remaining stock and listing eligibility transactionally, creates the
   reservation and returns a pickup code for the QR pass.
4. The provider scans the QR or enters its code to confirm collection.
5. Confirmed collections feed the impact dashboard. Reservations that are
   pending, expired or otherwise not collected are not counted as completed
   impact.

Live operations depend on the matching ORDS routes and SQL patches being
installed. Offline presentation data is not synchronized to Oracle.

The Next.js API routes validate requests and protect server credentials. The
database/PLSQL layer performs authoritative role, stock, status and ownership
checks. See [`documentation.md`](./documentation.md) for route
catalogs, the data flow, schema notes, patch history and debugging procedures.

## Database scripts and demo data

- Versioned SQL Workshop patches are organized in
  [`database/patches/`](../database/patches/).
- Local demo SQL seeds and the demo credential reference are in
  `database/seeds/`; this directory is Git-ignored. Fictional offline
  presentation fixtures remain in app source so the one-day demo experience
  stays unchanged; they contain no real account credentials.
- The original base schema is outside this Git repository and contains a
  hardcoded demo-only token-signing secret. It is intentionally not included.
  A reviewed, sanitized schema release is needed before a clean database
  bootstrap can be performed from GitHub.
- Do not run reset/seed scripts against production or any schema containing
  accounts or data that must be preserved.

## Deployment configuration

For local development, copy `.env.example` to `.env.local`. For Vercel, import
the GitHub repository as a Next.js project and set the variables in Vercel
Project Settings. The OCI Agent integration accepts either the local OCI
config profile or the server-only `OCI_TENANCY_OCID`, `OCI_USER_OCID`,
`OCI_FINGERPRINT` and `OCI_PRIVATE_KEY` variables, plus an optional private-key
passphrase. Never prefix credentials with `NEXT_PUBLIC_` or commit an `.env`
file.

Deploying the frontend does not install ORDS handlers or apply SQL patches.
Vercel must be able to reach the configured ORDS endpoint, and the OCI identity
must have permission to chat with the configured Agent endpoint.

## Launch and build commands

Run these commands from the repository root. The guarded copy preserves an
existing `.env.local`; fill in required values locally without committing
secrets.

```bash
if [ ! -f .env.local ]; then cp .env.example .env.local; fi
npm ci
npm run dev
```

Open <http://localhost:3000>. For a production-mode local run:

```bash
npm run build
npm start
```

The local OCI Agent integration also needs a server-side OCI config profile or
the OCI environment credentials described above. HTTPS or `localhost` is
required by browser camera and location APIs.

## GitHub publish commands

The repository is already configured with `origin` and the current branch is
`main`. Review the worktree before staging, because this workspace contains
changes from multiple requested features. Ignored `.env` files and
`database/seeds/` should remain local.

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

Before committing, inspect the staged status and diff to ensure only intended
files are included. `git rev-list` reports local-only commits first and
remote-only commits second. If a rebase reports conflicts, resolve the marked
files, stage each resolution with `git add <file>`, then run
`git rebase --continue`; verify the status and divergence again before pushing.
If the remote advances between the final fetch and push, fetch/rebase again.
No workflow can guarantee that another contributor will not push concurrently,
but rebasing on the latest `origin/main` before pushing avoids pushing over
known remote changes.

When the GitHub repository is connected to Vercel, a successful push can
trigger its configured deployment. Set production environment variables in
Vercel; do not put credentials in GitHub.

## Scope and limitations

- APEX is used for SQL Workshop operations and APEX_JSON responses; no APEX
  App Builder pages are included in this repository.
- Oracle Autonomous Database is used as the relational data store; no
  vector-search or database-native AI feature is currently implemented.
- The current demo authentication/token design is not production identity
  management. Replace it with a strong identity/session system before
  processing real accounts.
- Browser sessions currently retain API session data in local storage. Use
  server-managed sessions before production.
- OCI Agent requested function actions are not executed. The agent must not be
  configured with unrestricted SQL or private account/claim data.
- The live V21 account-reactivation endpoint and other recent database patches
  require installation and verification in the target Oracle schema.

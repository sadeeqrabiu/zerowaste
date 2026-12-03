# Zero Waste Exchange

**Don't Waste Food. Redistribute It. Make Every Meal Count.**

Zero Waste Exchange connects businesses with surplus food to verified
community organizations in Mauritius. Providers list food, clients reserve
quantities and collect them using a pickup code or QR pass, and the Impact
Dashboard reports confirmed collections.

## Website

- **Home** (`/`): project introduction, featured food and impact summary.
- **Marketplace** (`/marketplace`): public listings, filters, search and
  optional distance sorting.
- **Impact** (`/impact`): collected-food totals and clearly labeled estimates.
- **Login** (`/login`): provider/client registration and sign-in; admin sign-in.
- **Provider Hub** (`/provider`): listings, reservations and pickup confirmation.
- **Client Hub** (`/client`): claims, QR pickup passes and nearby alerts.
- **Admin Portal** (`/admin`): account review and management, transactions and
  platform statistics.
- **Accessibility Assistant**: local accessibility controls and guidance,
  live public food/impact answers, and OCI Generative AI Agent Runtime replies.

## Technology

- **Frontend:** Next.js 15, React 19 and TypeScript.
- **Database and business logic:** Oracle Autonomous Database, PL/SQL and ORDS.
- **Oracle tooling:** APEX SQL Workshop for database scripts; APEX_JSON in
  ORDS handlers. The website itself is not an APEX App Builder application.
- **AI assistant:** OCI Generative AI Agent Runtime through the server-side OCI
  SDK.
- **Deployment target:** Vercel for the Next.js app and Node.js API routes.

See [`docs/project.md`](./docs/project.md) for the Oracle/OCI project overview and
[`docs/documentation.md`](./docs/documentation.md) for full architecture,
workflows, database patch history, deployment and debugging guidance.

## Run locally

Use Node.js 18 or newer.

```bash
if [ ! -f .env.local ]; then cp .env.example .env.local; fi
npm ci
npm run dev
```

Open <http://localhost:3000>. For OCI Agent answers locally, configure an OCI
`DEFAULT` profile in `~/.oci/config`, or use the server-only OCI credential
environment variables documented in `.env.example`.

Run a production build with:

```bash
npm run build
npm start
```

## Deploy to Vercel

1. Import this GitHub repository into Vercel and use the **Next.js** preset.
2. Set the values from `.env.example` in Project Settings → Environment
   Variables. Never upload `.env` or `.env.local` to GitHub.
3. Configure OCI signing credentials only as server-side environment
   variables. Do not use a `NEXT_PUBLIC_` prefix.
4. Deploy, then check the public pages, `/api/zwe/food`, sign-in and the
   accessibility assistant.

Vercel hosting the frontend does not install ORDS handlers or apply SQL
patches. The configured Oracle endpoints and OCI Agent permissions must be
available separately.

## Database scripts

SQL Workshop patches are organized in [`database/patches/`](./database/patches/).
Do not run every patch in filename order; follow the prerequisites and
superseding-version notes in the full documentation. The local demo seeds and
demo credential reference are under `database/seeds/` and are intentionally
Git-ignored. Fictional offline presentation fixtures remain in the app source
so the demo experience is unchanged; they contain no real account credentials.

The original base schema is outside this repository and contains a hardcoded
demo-only token-signing secret. It is not included or suitable for production
use; a reviewed, sanitized schema release is needed for a clean database
bootstrap from GitHub.

## Security and project status

This is a hackathon prototype. Its current demo authentication, browser
session storage and data-seeding workflow are not production-ready. Do not use
real account credentials or production data until the security limitations in
the full documentation are addressed.

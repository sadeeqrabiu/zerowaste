# Zero Waste Exchange — Frontend Prototype

**Don't Waste Food. Redistribute It. Make Every Meal Count.**

Responsive React + Next.js + CSS frontend for the **Zero Waste Exchange** hackathon project (Island Innovation Challenge — Middlesex University Mauritius).

## Features
- **Public Marketplace & Home**: Browse open listings without logging in, filter by category and Free/Discounted, and sort by distance using **Use my location**.
- **Role-Based Demo Portals**:
  - **Provider Hub** (`/provider`): Post new surplus food listings, view active claims, and confirm pickups by 8-character code or QR scan.
  - **Client Hub** (`/client`): Distance-sorted **Near You** alerts, partial-claim modal, and scannable **QR pickup passes**.
  - **Admin Portal** (`/admin`): Platform overview and account verification (`VERIFIED` / `REJECTED`).
- **Live Impact Dashboard** (`/impact`): Counters (kg diverted, meals provided, CO2e avoided, confirmed collections), monthly & category charts, Mauritius hubs, and methodology footer.
- **Responsive & iOS/Android Adaptable**: Mobile bottom navigation bar, safe-area inset support, touch-friendly controls, and PWA manifest.
- **Accessibility Chatbot (for People with Disabilities)**: Floating **Assist** button (`Alt + A`) with voice input, read-aloud (Text-to-Speech), High Contrast mode, Large Text (`118%` / `134%`), Dyslexia spacing, and Reduced Motion.

## How to Run Locally
1. Make sure **Node.js** (v18+) is installed.
2. Unzip this folder and open a terminal inside it.
3. Run:
   ```bash
   npm install
   npm run dev
   ```
4. Open **http://localhost:3000** in your browser.

## Demo Accounts (1-click on `/login`)
- **Providers**: `hotel@demo.example`, `bakery@demo.example`
- **Clients**: `kitchen@demo.example`, `shelter@demo.example`
- **Admin**: `admin@zerowaste.mu`

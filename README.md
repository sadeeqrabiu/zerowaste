# Zero Waste Exchange

**Don't Waste Food. Redistribute It. Make Every Meal Count.**

A web app that connects businesses with surplus food to the organisations
that can use it, so good food gets eaten instead of thrown away.

Built for the Middlesex University **Island Innovation Challenge** hackathon.

## The Problem

Hotels, restaurants, bakeries and supermarkets often end up with edible food
they can't sell. Meanwhile, NGOs, shelters and community kitchens struggle to
source enough food. ZeroWaste Exchange links the two.

## How It Works

1. **Donors** (hotels, restaurants, bakeries, supermarkets) post surplus food.
2. **Receivers** (NGOs, shelters, community kitchens) browse and claim it.
3. **Pickup** is confirmed with a QR code.
4. An **impact dashboard** tracks confirmed pickups only: kg of food saved,
   meals provided and CO2e avoided.

## Features

- **Public Marketplace & Home**: Browse open listings without logging in, filter by category and Free/Discounted, and sort by distance using **Use my location**.
- **Role-Based Demo Portals**:
  - **Provider Hub** (`/provider`): Post new surplus food listings, view active claims, and confirm pickups by 8-character code or QR scan.
  - **Client Hub** (`/client`): Distance-sorted **Near You** alerts, partial-claim modal, and scannable **QR pickup passes**.
  - **Admin Portal** (`/admin`): Platform overview and account verification (`VERIFIED` / `REJECTED`).
- **Live Impact Dashboard** (`/impact`): Counters (kg diverted, meals provided, CO2e avoided, confirmed collections), monthly and category charts, Mauritius hubs, and methodology footer.
- **Responsive & iOS/Android Adaptable**: Mobile bottom navigation bar, safe-area inset support, touch-friendly controls, and PWA manifest.
- **Accessibility Chatbot**: Floating **Assist** button (`Alt + A`) with voice input, read-aloud (Text-to-Speech), High Contrast mode, Large Text (`118%` / `134%`), Dyslexia spacing, and Reduced Motion.

## Tech Stack

- **Frontend**: React, Next.js, CSS
- **Backend**: Oracle APEX, Oracle Autonomous Database, Oracle Cloud Infrastructure (OCI)

## Team

- Backend, database and OCI: Tooshar, Aman
- Frontend and UX: Shaha, Eiliyah, Shania

## How to Run the Frontend Locally

1. Make sure **Node.js** (v18+) is installed.
2. Clone this repository and open a terminal inside it.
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

## Status

Hackathon project, pitch day 4 December 2026.
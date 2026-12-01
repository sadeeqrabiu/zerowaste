import type { Metadata, Viewport } from "next";
// Self-hosted variable fonts: no network needed at build time or on pitch day.
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { ZweProvider } from "@/context/ZweContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Zero Waste Exchange — Redistribute Surplus Food in Mauritius",
  description:
    "Don't Waste Food. Redistribute It. Make Every Meal Count. Connect hotels, restaurants, bakeries, and supermarkets with NGOs, shelters, and community kitchens using QR-verified pickups.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ZeroWaste",
  },
  formatDetection: {
    telephone: true,
  },
  icons: {
    icon: "/logo.jpg",
    apple: "/logo.jpg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#232B30",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ZweProvider>
          <AppShell>{children}</AppShell>
        </ZweProvider>
      </body>
    </html>
  );
}

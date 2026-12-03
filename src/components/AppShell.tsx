"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Store,
  BarChart3,
  QrCode,
  ShieldCheck,
  LogIn,
  LogOut,
  Home,
  PackagePlus,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { AccessibilityChatbot } from "@/components/AccessibilityChatbot";
import { AccountProfileDialog } from "@/components/AccountProfileDialog";

const ROLE_LABEL: Record<string, string> = {
  PROVIDER: "Provider",
  CLIENT: "Client",
  ADMIN: "Admin",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function Brand({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <Link href="/" className="brand-link" aria-label="Zero Waste Exchange home">
      <span className="brand-badge">
        <img src="/logo.jpg" alt="" className="brand-logo-img" />
      </span>
      <span className="brand-text">
        <span>Zero Waste Exchange</span>
        {subtitle && <small>Mauritius</small>}
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, logout, apiStatus, refreshLiveData } = useZwe();
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);

  const roleLink =
    session?.role === "PROVIDER"
      ? { href: "/provider", label: "Provider", icon: PackagePlus }
      : session?.role === "CLIENT"
      ? { href: "/client", label: "My Claims", icon: QrCode }
      : session?.role === "ADMIN"
      ? { href: "/admin", label: "Admin", icon: ShieldCheck }
      : { href: "/login", label: "Sign In", icon: LogIn };

  const desktopLinks = [
    { href: "/", label: "Home" },
    { href: "/marketplace", label: "Marketplace" },
    { href: "/impact", label: "Impact" },
    ...(session?.role === "PROVIDER" ? [{ href: "/provider", label: "Provider Hub" }] : []),
    ...(session?.role === "CLIENT" ? [{ href: "/client", label: "Client Hub" }] : []),
    ...(session?.role === "ADMIN" ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  const mobileTabs = [
    { href: "/", label: "Home", icon: Home },
    { href: "/marketplace", label: "Market", icon: Store },
    { href: "/impact", label: "Impact", icon: BarChart3 },
    roleLink,
  ];

  const isActive = (href: string) => pathname === href;
  const isHomePage = pathname === "/";

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Brand />

          <nav className="desktop-nav" aria-label="Primary navigation">
            {desktopLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${isActive(item.href) ? "active" : ""}`}
                aria-current={isActive(item.href) ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="header-actions">
            {session ? (
              <>
                {session.role === "PROVIDER" || session.role === "CLIENT" ? (
                  <button
                    type="button"
                    onClick={() => setAccountDialogOpen(true)}
                    className="user-pill"
                    title="Edit your account"
                    aria-label={`Edit ${ROLE_LABEL[session.role]} account for ${session.name}`}
                    aria-haspopup="dialog"
                  >
                    <span className="user-avatar" aria-hidden="true">
                      {session.profile_image_url ? (
                        <img src={session.profile_image_url} alt="" className="user-avatar-image" />
                      ) : (
                        initials(session.name)
                      )}
                    </span>
                    <span className="user-pill-text">
                      <small>{ROLE_LABEL[session.role] ?? session.role}</small>
                      <span className="user-pill-name">{session.name}</span>
                    </span>
                  </button>
                ) : (
                  <Link
                    href={roleLink.href}
                    className="user-pill"
                    title={`Signed in as ${session.name} (${session.role})`}
                  >
                    <span className="user-avatar" aria-hidden="true">
                      {session.profile_image_url ? (
                        <img src={session.profile_image_url} alt="" className="user-avatar-image" />
                      ) : (
                        initials(session.name)
                      )}
                    </span>
                    <span className="user-pill-text">
                      <small>{ROLE_LABEL[session.role] ?? session.role}</small>
                      <span className="user-pill-name">{session.name}</span>
                    </span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={logout}
                  className="btn btn-ghost-dark btn-sm"
                  aria-label="Log out"
                  title="Log out"
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <Link href="/login" className="btn btn-lime btn-sm">
                <LogIn size={16} aria-hidden="true" />
                <span>Sign in</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="main-content" tabIndex={-1}>
        <div className="container">
          {apiStatus === "offline" && (
            <div
              className="alert alert-warning"
              role="status"
              style={{ marginBottom: 18, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}
            >
              <span style={{ flex: "1 1 260px" }}>
                <strong>Showing demo data.</strong> The Zero Waste Exchange database isn&apos;t
                answering, so nothing here is live. The app keeps retrying in the background.
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => refreshLiveData()}>
                Retry now
              </button>
            </div>
          )}
          {children}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-inner">
            <div className="footer-brand">
              <Brand subtitle={false} />
              <p className="footer-tagline" style={{ margin: 0 }}>
                Don&apos;t waste food. Redistribute it. Make every meal count.
              </p>
              <p style={{ margin: 0 }}>
                Connecting surplus from hotels, bakeries, restaurants and supermarkets
                with verified NGOs, shelters and community kitchens across the island.
              </p>
            </div>

            <nav className="footer-col" aria-label="Explore">
              <h3>Explore</h3>
              <ul>
                <li><Link href="/marketplace">Surplus marketplace</Link></li>
                <li><Link href="/impact">Impact dashboard</Link></li>
              </ul>
            </nav>

            <nav className="footer-col" aria-label="Get involved">
              <h3>Get involved</h3>
              <ul>
                <li><Link href="/provider">Provider Hub</Link></li>
                <li><Link href="/client">Client Hub</Link></li>
              </ul>
            </nav>

          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Zero Waste Exchange</span>
            {!isHomePage && <span>Impact counts only QR-confirmed pickups.</span>}
          </div>
        </div>
      </footer>

      <AccountProfileDialog
        open={accountDialogOpen}
        onClose={() => setAccountDialogOpen(false)}
      />

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`mobile-tab ${isActive(tab.href) ? "active" : ""}`}
              aria-current={isActive(tab.href) ? "page" : undefined}
            >
              <span className="mobile-tab-icon">
                <Icon size={20} aria-hidden="true" strokeWidth={isActive(tab.href) ? 2.4 : 2} />
              </span>
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <AccessibilityChatbot />
    </div>
  );
}

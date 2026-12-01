"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Leaf,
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, logout } = useZwe();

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
    ...(session?.role === "PROVIDER"
      ? [{ href: "/provider", label: "Provider Hub" }]
      : []),
    ...(session?.role === "CLIENT"
      ? [{ href: "/client", label: "Client Hub" }]
      : []),
    ...(session?.role === "ADMIN"
      ? [{ href: "/admin", label: "Admin" }]
      : []),
  ];

  const RoleIcon = roleLink.icon;

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header" role="banner">
        <div className="container header-inner">
          <Link href="/" className="brand-link" aria-label="Zero Waste Exchange Home">
            <span className="brand-badge">
              <img
                src="/logo.jpg"
                alt="Zero Waste Exchange logo"
                className="brand-logo-img"
              />
            </span>
            <span>Zero Waste Exchange</span>
          </Link>

          <nav className="desktop-nav" aria-label="Primary navigation">
            {desktopLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${pathname === item.href ? "active" : ""}`}
                aria-current={pathname === item.href ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="header-actions">
            {session ? (
              <>
                <Link
                  href={roleLink.href}
                  className="user-pill"
                  title={`Logged in as ${session.name} (${session.role})`}
                >
                  <span className="role-dot" aria-hidden="true" />
                  <span
                    style={{
                      maxWidth: 130,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {session.name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="btn btn-ghost-dark btn-sm"
                  aria-label="Log out"
                >
                  <LogOut size={16} aria-hidden="true" />
                  <span className="sr-only">Log out</span>
                </button>
              </>
            ) : (
              <Link href="/login" className="btn btn-lime btn-sm">
                <LogIn size={16} aria-hidden="true" />
                <span>Login</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="main-content" tabIndex={-1}>
        <div className="container">{children}</div>
      </main>

      <footer className="site-footer" role="contentinfo">
        <div className="container footer-inner">
          <div>
            <strong style={{ color: "#FFFFFF" }}>Zero Waste Exchange</strong> — Don&apos;t
            Waste Food. Redistribute It. Make Every Meal Count.
            <div style={{ marginTop: 4, opacity: 0.85 }}>
              Island Innovation Challenge · Middlesex University Mauritius · Technology,
              Sustainability &amp; Island Impact
            </div>
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <Link href="/marketplace" style={{ color: "#B5E26B" }}>
              Marketplace
            </Link>
            <Link href="/impact" style={{ color: "#B5E26B" }}>
              Impact Dashboard
            </Link>
            <Link href="/login" style={{ color: "#B5E26B" }}>
              Switch Role
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (iOS & Android native-style navigation) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <Link
          href="/"
          className={`mobile-tab ${pathname === "/" ? "active" : ""}`}
          aria-current={pathname === "/" ? "page" : undefined}
        >
          <Home size={20} aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link
          href="/marketplace"
          className={`mobile-tab ${pathname === "/marketplace" ? "active" : ""}`}
          aria-current={pathname === "/marketplace" ? "page" : undefined}
        >
          <Store size={20} aria-hidden="true" />
          <span>Market</span>
        </Link>
        <Link
          href="/impact"
          className={`mobile-tab ${pathname === "/impact" ? "active" : ""}`}
          aria-current={pathname === "/impact" ? "page" : undefined}
        >
          <BarChart3 size={20} aria-hidden="true" />
          <span>Impact</span>
        </Link>
        <Link
          href={roleLink.href}
          className={`mobile-tab ${pathname === roleLink.href ? "active" : ""}`}
          aria-current={pathname === roleLink.href ? "page" : undefined}
        >
          <RoleIcon size={20} aria-hidden="true" />
          <span>{roleLink.label}</span>
        </Link>
      </nav>

      {/* Inclusive Accessibility Chatbot for People with Disabilities */}
      <AccessibilityChatbot />
    </div>
  );
}

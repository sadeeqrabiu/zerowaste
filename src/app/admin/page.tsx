"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck, Check, X, RotateCcw } from "lucide-react";
import { useZwe } from "@/context/ZweContext";

export default function AdminPage() {
  const {
    session,
    loginAsDemo,
    demoMode,
    providers,
    clients,
    foodItems,
    claims,
    impact,
    setVerificationStatus,
    resetDemoData,
  } = useZwe();

  if (!session || session.role !== "ADMIN") {
    return (
      <div className="panel" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h1 className="section-title">Admin Verification Portal</h1>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          This area requires an <strong>ADMIN</strong> account (IS_ADMIN).
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {demoMode && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => loginAsDemo("admin@zerowaste.mu")}
            >
              Demo Login: Platform Admin
            </button>
          )}
          <Link href="/login" className="btn btn-secondary">
            Go to Full Login Page
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <header className="page-hero page-hero--dark rise">
        <div>
          <span className="page-kicker">
            <ShieldCheck size={14} aria-hidden="true" /> Admin portal
          </span>
          <h1 className="section-title">Overview &amp; account verification</h1>
          <p className="section-subtitle">
            Approve or reject pending providers and clients. Only VERIFIED accounts can list or claim food.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost-dark"
          onClick={() => {
            if (window.confirm("Reset all demo listings, claims, and accounts to initial seed data?")) {
              resetDemoData();
            }
          }}
        >
          <RotateCcw size={15} aria-hidden="true" />
          Reset demo data
        </button>
      </header>

      {/* Platform Totals (Page 31) */}
      <div className="stats-grid" style={{ marginBottom: 24 }}>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{providers.length + clients.length}</span>
          <span className="zwe-stat-label">Total accounts</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{foodItems.length}</span>
          <span className="zwe-stat-label">Food listings</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{claims.length}</span>
          <span className="zwe-stat-label">Total claims</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{impact.kgDiverted} kg</span>
          <span className="zwe-stat-label">Confirmed kg diverted</span>
        </div>
      </div>

      {/* Providers Verification Table (Page 30) */}
      <section className="panel" style={{ marginBottom: 20 }} aria-labelledby="prov-table-heading">
        <h2 id="prov-table-heading" className="section-title" style={{ fontSize: "1.1rem", marginBottom: 12 }}>
          Providers (Hotels, Restaurants, Bakeries, Supermarkets)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Type</th>
                <th>Email</th>
                <th>Address</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => (
                <tr key={p.provider_id}>
                  <td>
                    <strong>{p.business_name}</strong>
                  </td>
                  <td>{p.business_type}</td>
                  <td>{p.email}</td>
                  <td>{p.address}</td>
                  <td>
                    <span
                      className={`zwe-chip ${
                        p.verification_status === "VERIFIED"
                          ? "zwe-chip--verified"
                          : p.verification_status === "PENDING"
                          ? "zwe-chip--pending"
                          : "zwe-chip--rejected"
                      }`}
                    >
                      {p.verification_status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={p.verification_status === "VERIFIED"}
                        onClick={() => setVerificationStatus("PROVIDER", p.provider_id, "VERIFIED")}
                      >
                        <Check size={14} aria-hidden="true" />
                        Verify
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={p.verification_status === "REJECTED"}
                        onClick={() => setVerificationStatus("PROVIDER", p.provider_id, "REJECTED")}
                      >
                        <X size={14} aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clients Verification Table */}
      <section className="panel" aria-labelledby="client-table-heading">
        <h2 id="client-table-heading" className="section-title" style={{ fontSize: "1.1rem", marginBottom: 12 }}>
          Clients (NGOs, Charities, Shelters, Community Kitchens)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Type</th>
                <th>Email</th>
                <th>Area</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.client_id}>
                  <td>
                    <strong>{c.org_name}</strong>
                  </td>
                  <td>{c.client_type}</td>
                  <td>{c.email}</td>
                  <td>{c.address}</td>
                  <td>
                    <span
                      className={`zwe-chip ${
                        c.verification_status === "VERIFIED"
                          ? "zwe-chip--verified"
                          : c.verification_status === "PENDING"
                          ? "zwe-chip--pending"
                          : "zwe-chip--rejected"
                      }`}
                    >
                      {c.verification_status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={c.verification_status === "VERIFIED"}
                        onClick={() => setVerificationStatus("CLIENT", c.client_id, "VERIFIED")}
                      >
                        <Check size={14} aria-hidden="true" />
                        Verify
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={c.verification_status === "REJECTED"}
                        onClick={() => setVerificationStatus("CLIENT", c.client_id, "REJECTED")}
                      >
                        <X size={14} aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

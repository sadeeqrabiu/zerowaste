"use client";

import React, { useMemo } from "react";
import { MapPin } from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { CATEGORY_LABELS, IMPACT_ASSUMPTIONS } from "@/lib/geo";

export default function ImpactPage() {
  const { claims, foodItems, providers, impact } = useZwe();

  const collectedClaims = useMemo(
    () => claims.filter((c) => c.status === "COLLECTED"),
    [claims]
  );

  // Monthly kg diverted (same query as Page 3 Impact > Chart "Monthly kg")
  const monthlyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of collectedClaims) {
      const month = (c.collected_at || c.claimed_at).slice(0, 7);
      map.set(month, Math.round(((map.get(month) || 0) + c.qty_kg) * 10) / 10);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, kg]) => ({ month, kg }));
  }, [collectedClaims]);

  // Category breakdown (same query as Page 3 Impact > Chart "By category")
  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of collectedClaims) {
      const food = foodItems.find((f) => f.food_id === c.food_id);
      const cat = food?.category || "OTHER";
      map.set(cat, Math.round(((map.get(cat) || 0) + c.qty_kg) * 10) / 10);
    }
    return Array.from(map.entries())
      .map(([cat, kg]) => ({
        cat,
        label: CATEGORY_LABELS[cat] || cat,
        kg,
      }))
      .sort((a, b) => b.kg - a.kg);
  }, [collectedClaims, foodItems]);

  const maxMonthly = Math.max(1, ...monthlyData.map((d) => d.kg));
  const maxCategory = Math.max(1, ...categoryData.map((d) => d.kg));

  const co2eByCategory = useMemo(
    () =>
      categoryData.map((row) => ({
        ...row,
        co2e: Math.round(row.kg * IMPACT_ASSUMPTIONS.co2e_kg_per_kg * 10) / 10,
      })),
    [categoryData]
  );

  const maxCo2e = Math.max(1, ...co2eByCategory.map((d) => d.co2e));

  const verifiedProviders = providers.filter((p) => p.verification_status === "VERIFIED");

  return (
    <>
      <div className="section-header">
        <div>
          <h1 className="section-title">Island Impact Dashboard</h1>
          <p className="section-subtitle">
            Real-time sustainability metrics computed strictly from QR-confirmed{" "}
            <strong>COLLECTED</strong> pickups.
          </p>
        </div>
      </div>

      {/* KPI Counters */}
      <div className="stats-grid">
        <div className="zwe-stat">
          <span className="zwe-stat-value">{impact.kgDiverted} kg</span>
          <span className="zwe-stat-label">Kilograms diverted</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{impact.mealsProvided}</span>
          <span className="zwe-stat-label">Meals provided*</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{impact.co2eAvoided} kg</span>
          <span className="zwe-stat-label">CO2e avoided*</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">{impact.collections}</span>
          <span className="zwe-stat-label">Confirmed collections</span>
        </div>
      </div>

      {/* Charts */}
      <div className="section two-col">
        <section className="panel" aria-labelledby="monthly-chart-title">
          <h2 id="monthly-chart-title" className="section-title" style={{ fontSize: "1.1rem", marginBottom: 14 }}>
            Monthly Kilograms Diverted
          </h2>
          {monthlyData.length === 0 ? (
            <p style={{ color: "var(--zwe-charcoal-500)" }}>No confirmed pickups yet.</p>
          ) : (
            <div className="bar-chart">
              {monthlyData.map((row) => (
                <div key={row.month} className="bar-row">
                  <div className="bar-row-head">
                    <span>{row.month}</span>
                    <strong>{row.kg} kg</strong>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill"
                      style={{ width: `${Math.max(8, (row.kg / maxMonthly) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="category-chart-title">
          <h2 id="category-chart-title" className="section-title" style={{ fontSize: "1.1rem", marginBottom: 14 }}>
            Diverted Food by Category
          </h2>
          {categoryData.length === 0 ? (
            <p style={{ color: "var(--zwe-charcoal-500)" }}>No confirmed pickups yet.</p>
          ) : (
            <div className="bar-chart">
              {categoryData.map((row) => (
                <div key={row.cat} className="bar-row">
                  <div className="bar-row-head">
                    <span>{row.label}</span>
                    <strong>{row.kg} kg</strong>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill"
                      style={{ width: `${Math.max(8, (row.kg / maxCategory) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Vertical Bar Chart: Amount of CO2e Avoided by Not Wasting Food */}
      <section className="section panel" aria-labelledby="co2-chart-title">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 16 }}>
          <div>
            <h2 id="co2-chart-title" className="section-title" style={{ fontSize: "1.15rem" }}>
              Amount of CO₂e Avoided by Not Wasting Food
            </h2>
            <p className="section-subtitle">
              Estimated greenhouse gas emissions prevented (kg CO₂e) per food category from confirmed pickups.
            </p>
          </div>
          <span className="zwe-chip zwe-chip--free">
            Total: {impact.co2eAvoided} kg CO₂e avoided
          </span>
        </div>

        {co2eByCategory.length === 0 ? (
          <p style={{ color: "var(--zwe-charcoal-500)" }}>No confirmed pickups yet.</p>
        ) : (
          <div
            role="img"
            aria-label={`Bar chart of CO2e avoided by category: ${co2eByCategory
              .map((r) => `${r.label} ${r.co2e} kg CO2e`)
              .join(", ")}`}
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-around",
              gap: 12,
              height: 230,
              padding: "20px 10px 8px",
              borderBottom: "2px solid var(--zwe-charcoal-100)",
              overflowX: "auto",
            }}
          >
            {co2eByCategory.map((row) => {
              const heightPct = Math.max(12, Math.round((row.co2e / maxCo2e) * 100));
              return (
                <div
                  key={row.cat}
                  style={{
                    flex: "1 1 70px",
                    maxWidth: 110,
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      color: "var(--zwe-green-700)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {row.co2e} kg
                  </span>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: 58,
                      height: `${heightPct}%`,
                      background:
                        "linear-gradient(180deg, var(--zwe-green-500) 0%, var(--zwe-green-700) 100%)",
                      borderRadius: "8px 8px 0 0",
                      transition: "height 0.35s ease",
                      boxShadow: "0 2px 8px rgba(30, 123, 75, 0.2)",
                    }}
                    title={`${row.label}: ${row.co2e} kg CO2e avoided (${row.kg} kg food)`}
                  />
                  <span
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      color: "var(--zwe-charcoal-700)",
                      textAlign: "center",
                      lineHeight: 1.2,
                    }}
                  >
                    {row.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Mauritius Island Active Redistribution Hubs */}
      <section className="section panel" aria-labelledby="map-heading">
        <h2 id="map-heading" className="section-title" style={{ fontSize: "1.1rem", marginBottom: 8 }}>
          Active Redistribution Hubs Across Mauritius
        </h2>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          Verified providers participating in distance-aware surplus redistribution.
        </p>

        <div className="card-grid">
          {verifiedProviders.map((p) => {
            const openCount = foodItems.filter(
              (f) => f.provider_id === p.provider_id && f.status === "AVAILABLE" && f.qty_left_kg > 0
            ).length;
            return (
              <div
                key={p.provider_id}
                style={{
                  padding: 14,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--zwe-surface)",
                  border: "1px solid var(--zwe-charcoal-100)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ color: "var(--zwe-charcoal-900)" }}>{p.business_name}</strong>
                  <span className="zwe-chip zwe-chip--free">{p.business_type}</span>
                </div>
                <div className="meta-row" style={{ fontSize: "0.84rem", color: "var(--zwe-charcoal-500)" }}>
                  <MapPin size={14} aria-hidden="true" />
                  <span>{p.address}</span>
                </div>
                <div style={{ fontSize: "0.82rem", color: "var(--zwe-charcoal-500)" }}>
                  GPS: {p.latitude.toFixed(4)}, {p.longitude.toFixed(4)} ·{" "}
                  <strong>{openCount}</strong> open listing{openCount === 1 ? "" : "s"}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

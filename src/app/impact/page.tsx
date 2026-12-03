"use client";

import React, { useMemo } from "react";
import { MapPin, Building2, Info, Layers, Leaf, Navigation } from "lucide-react";
import { ImpactStats } from "@/components/ImpactStats";
import { CountUp } from "@/components/CountUp";
import { useZwe } from "@/context/ZweContext";
import { CATEGORY_LABELS, IMPACT_ASSUMPTIONS } from "@/lib/geo";

export default function ImpactPage() {
  const { claims, foodItems, providers, impact, impactBreakdown, apiStatus } = useZwe();
  const isLive = apiStatus === "live" && !!impactBreakdown;

  const collectedClaims = useMemo(
    () => claims.filter((c) => c.status === "COLLECTED"),
    [claims]
  );

  // Category breakdown (same query as Page 3 Impact > Chart "By category")
  const categoryData = useMemo(() => {
    if (impactBreakdown) {
      return impactBreakdown.categories
        .map((c) => ({ cat: c.cat, label: CATEGORY_LABELS[c.cat] || c.cat, kg: c.kg, co2e: c.co2e }))
        .sort((a, b) => b.kg - a.kg);
    }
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
  }, [collectedClaims, foodItems, impactBreakdown]);

  const maxCategory = Math.max(1, ...categoryData.map((d) => d.kg));

  const co2eByCategory = useMemo(
    () =>
      categoryData.map((row) => ({
        ...row,
        // The API computes CO2e per category; demo mode uses the flat factor
        co2e:
          "co2e" in row && typeof row.co2e === "number"
            ? row.co2e
            : Math.round(row.kg * IMPACT_ASSUMPTIONS.co2e_kg_per_kg * 10) / 10,
      })),
    [categoryData]
  );

  const maxCo2e = Math.max(1, ...co2eByCategory.map((d) => d.co2e));

  // Live mode: only providers that actually have listings in Oracle
  const liveProviderIds = new Set(foodItems.map((f) => f.provider_id));
  const verifiedProviders = providers.filter(
    (p) =>
      p.verification_status === "VERIFIED" &&
      (apiStatus !== "live" || liveProviderIds.has(p.provider_id))
  );

  return (
    <>
      <header className="page-hero page-hero--dark rise">
        <div>
          <span className="page-kicker">
            <Leaf size={14} aria-hidden="true" /> Island impact dashboard
          </span>
          <h1 className="section-title">
            <CountUp value={impact.kgDiverted} /> kg of food kept out of landfill
          </h1>
          <p className="section-subtitle">
            Live sustainability metrics computed strictly from QR-confirmed{" "}
            <strong style={{ color: "var(--zwe-lime)" }}>COLLECTED</strong> pickups.
          </p>
        </div>
        <span className="zwe-chip zwe-chip--lime" style={{ fontSize: "0.78rem", padding: "6px 12px" }}>
          <span className="live-dot" aria-hidden="true" style={{ background: "var(--zwe-charcoal-900)" }} />
          Live
        </span>
      </header>

      <ImpactStats
        impact={impact}
        labels={{ kg: "Kilograms diverted", collections: "Confirmed collections" }}
      />

      {/* Diverted food by category (full-width) */}
      <section className="section panel" aria-labelledby="category-chart-title">
        <div className="panel-head">
          <div>
            <span className="section-eyebrow">
              <Layers size={13} aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 5 }} />
              Mix
            </span>
            <h2 id="category-chart-title" className="panel-title">
              Diverted food by category
            </h2>
          </div>
        </div>
        {categoryData.length === 0 ? (
          <p style={{ color: "var(--zwe-charcoal-500)" }}>No confirmed pickups yet.</p>
        ) : (
          <div className="bar-chart">
            {categoryData.map((row, i) => (
              <div key={row.cat} className="bar-row">
                <div className="bar-row-head">
                  <span>{row.label}</span>
                  <strong>{row.kg} kg</strong>
                </div>
                <div className="bar-track" aria-hidden="true">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.max(8, (row.kg / maxCategory) * 100)}%`,
                      animationDelay: `${i * 90}ms`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* CO2e avoided per category */}
      <section className="section panel" aria-labelledby="co2-chart-title">
        <div className="panel-head">
          <div>
            <span className="section-eyebrow">Climate</span>
            <h2 id="co2-chart-title" className="panel-title">
              CO₂e avoided by not wasting food
            </h2>
            <p className="section-subtitle">
              Estimated greenhouse gas emissions prevented per food category, from confirmed
              pickups.
            </p>
          </div>
          <span className="zwe-chip zwe-chip--free" style={{ fontSize: "0.76rem", padding: "6px 12px" }}>
            Total {impact.co2eAvoided} kg CO₂e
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
          >
            <div className="vchart">
              {co2eByCategory.map((row, i) => (
                <div key={row.cat} className="vchart-col">
                  <span className="vchart-value">{row.co2e} kg</span>
                  <div
                    className="vchart-bar"
                    style={{
                      height: `${Math.max(10, Math.round((row.co2e / maxCo2e) * 82))}%`,
                      animationDelay: `${i * 110}ms`,
                    }}
                    title={`${row.label}: ${row.co2e} kg CO2e avoided (${row.kg} kg food)`}
                  />
                </div>
              ))}
            </div>
            <div className="vchart-labels" aria-hidden="true">
              {co2eByCategory.map((row) => (
                <span key={row.cat}>{row.label}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Hubs */}
      <section className="section" aria-labelledby="map-heading">
        <div className="section-header">
          <div>
            <span className="section-eyebrow">Network</span>
            <h2 id="map-heading" className="section-title">
              Active redistribution hubs
            </h2>
            <p className="section-subtitle">
              Verified providers taking part in distance-aware surplus redistribution.
            </p>
          </div>
        </div>

        <div className="card-grid">
          {verifiedProviders.map((p) => {
            const openCount = foodItems.filter(
              (f) => f.provider_id === p.provider_id && f.status === "AVAILABLE" && f.qty_left_kg > 0
            ).length;
            return (
              <div key={p.provider_id} className="hub-card">
                <div className="hub-card-top">
                  <span className="hub-mark" aria-hidden="true">
                    <Building2 size={20} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{p.business_name}</strong>
                    <div className="hub-meta">
                      <MapPin size={13} aria-hidden="true" />
                      <span>{p.address}</span>
                    </div>
                  </div>
                  {p.business_type !== "OTHER" && (
                    <span className="zwe-chip zwe-chip--free">{p.business_type}</span>
                  )}
                </div>
                <div className="hub-foot">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Navigation size={12} aria-hidden="true" />
                    {p.latitude.toFixed(4)}, {p.longitude.toFixed(4)}
                  </span>
                  <span>
                    <strong style={{ color: openCount ? "var(--zwe-green-700)" : undefined }}>
                      {openCount}
                    </strong>{" "}
                    open
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <p className="method-note">
          <Info size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            <strong>Methodology.</strong>{" "}
            {isLive ? (
              <>
                *Meals and CO₂e are calculated in the Oracle database with a separate factor for
                each food category. Only QR-confirmed collections are counted.
              </>
            ) : (
              <>
                *Meals assume {IMPACT_ASSUMPTIONS.kg_per_meal} kg of food per meal; CO₂e assumes{" "}
                {IMPACT_ASSUMPTIONS.co2e_kg_per_kg} kg CO₂e avoided per kg of food diverted from
                landfill. Both are placeholder factors from the Hackathon Plan v1.0 and only
                QR-confirmed collections are counted.
              </>
            )}
          </span>
        </p>
      </section>
    </>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock3,
  ExternalLink,
  Info,
  Layers,
  Leaf,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Utensils,
} from "lucide-react";
import { ImpactStats } from "@/components/ImpactStats";
import { CountUp } from "@/components/CountUp";
import { useZwe } from "@/context/ZweContext";
import { CATEGORY_LABELS, IMPACT_ASSUMPTIONS } from "@/lib/geo";
import { DerivedInsights, zweApi } from "@/lib/zweApi";

const FAO_WASTAGE_FACTOR_URL = "https://www.fao.org/3/i3347e/i3347e.pdf";

function percentage(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function responseTime(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${(minutes / 60).toFixed(1)} hr`;
}

function kg(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1)} kg`;
}

export default function ImpactPage() {
  const { claims, foodItems, impact, impactBreakdown, apiStatus } = useZwe();
  const isLive = apiStatus === "live" && !!impactBreakdown;
  const [insights, setInsights] = useState<DerivedInsights | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    if (apiStatus !== "live") return;
    setInsightLoading(true);
    setInsightError(null);
    try {
      setInsights(await zweApi.derivedInsights());
    } catch (error) {
      console.error("Could not load derived Oracle insights:", error);
      setInsightError(
        error instanceof Error ? error.message : "Could not load derived insights."
      );
      setInsights(null);
    } finally {
      setInsightLoading(false);
    }
  }, [apiStatus]);

  useEffect(() => {
    if (apiStatus === "live") {
      void loadInsights();
    } else {
      setInsights(null);
      setInsightError(null);
    }
  }, [apiStatus, loadInsights]);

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
    () => categoryData.map((row) => {
      const factorEstimate = "co2e" in row ? row.co2e : null;
      return {
        ...row,
        co2e:
          typeof factorEstimate === "number"
            ? factorEstimate
            : apiStatus === "live"
              ? null
              : Math.round(row.kg * IMPACT_ASSUMPTIONS.co2e_kg_per_kg * 10) / 10,
      };
    }),
    [apiStatus, categoryData]
  );

  const co2eChartData = co2eByCategory.filter(
    (row): row is typeof row & { co2e: number } => row.co2e !== null
  );
  const maxCo2e = Math.max(1, ...co2eChartData.map((d) => d.co2e));
  const estimatedAtRiskCount =
    insights?.atRisk.filter((row) => row.estimatedUnclaimedKg !== null).length ?? 0;
  const estimatedAtRiskKg =
    estimatedAtRiskCount > 0
      ? insights?.atRisk.reduce(
          (total, row) => total + (row.estimatedUnclaimedKg ?? 0),
          0
        ) ?? null
      : null;
  const riskByCategory = useMemo(() => {
    const groups = new Map<string, { estimatedKg: number; listings: number }>();
    for (const listing of insights?.atRisk ?? []) {
      if (listing.estimatedUnclaimedKg === null) continue;
      const current = groups.get(listing.category) ?? { estimatedKg: 0, listings: 0 };
      current.estimatedKg += listing.estimatedUnclaimedKg;
      current.listings += 1;
      groups.set(listing.category, current);
    }
    return [...groups.entries()]
      .map(([category, values]) => ({ category, ...values }))
      .sort((left, right) => right.estimatedKg - left.estimatedKg);
  }, [insights]);
  const maxRiskKg = Math.max(1, ...riskByCategory.map((row) => row.estimatedKg));
  const hasPlaceholderFactor = insights?.factors.some(
    (factor) =>
      factor.sourceName.toLowerCase().includes("placeholder") ||
      factor.sourceUrl?.includes("example.org/replace-me")
  ) ?? false;
  const usesGlobalScreeningFactor =
    (insights?.factors.length ?? 0) > 0 &&
    insights!.factors.every(
      (factor) =>
        factor.sourceUrl?.trim().replace(/\/+$/, "") === FAO_WASTAGE_FACTOR_URL &&
        factor.co2eKgPerKg === 2.54 &&
        factor.mealsPerKg === 2.5
    );
  const factorGroups = useMemo(() => {
    const groups = new Map<
      string,
      { factor: DerivedInsights["factors"][number]; categories: string[] }
    >();
    for (const factor of insights?.factors ?? []) {
      const key = JSON.stringify([
        factor.mealsPerKg,
        factor.co2eKgPerKg,
        factor.sourceName,
        factor.sourceUrl,
        factor.sourcePublicationYear,
      ]);
      const group = groups.get(key);
      if (group) {
        group.categories.push(factor.category);
      } else {
        groups.set(key, { factor, categories: [factor.category] });
      }
    }
    return [...groups.values()];
  }, [insights?.factors]);
  const hasSharedFactors = factorGroups.some((group) => group.categories.length > 1);
  const factorCoverageTotal =
    (insights?.summary.factorCoveredCollections ?? 0) +
    (insights?.summary.factorMissingCollections ?? 0);
  const factorCoveragePct =
    factorCoverageTotal === 0
      ? 0
      : ((insights?.summary.factorCoveredCollections ?? 0) / factorCoverageTotal) * 100;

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
            {isLive ? (
              <>
                Oracle impact totals count only QR-confirmed pickups marked{" "}
                <strong style={{ color: "var(--zwe-lime)" }}>COLLECTED</strong>.
              </>
            ) : apiStatus === "loading" ? (
              "Connecting to Oracle for current impact totals."
            ) : (
              "Showing demo impact totals; Oracle is not currently connected."
            )}
          </p>
        </div>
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
            {impact.collections === 0
              ? "No confirmed collections"
              : impact.co2eAvoided === null
                ? "Estimate unavailable"
                : `Total ${impact.co2eAvoided} kg CO₂e`}
          </span>
        </div>

        {co2eChartData.length === 0 ? (
          <p style={{ color: "var(--zwe-charcoal-500)" }}>
            {categoryData.length === 0
              ? "No confirmed pickups yet."
              : "An estimate is unavailable because a matching emissions factor is not configured for these collections."}
          </p>
        ) : (
          <div
            role="img"
            aria-label={`Bar chart of CO2e avoided by category: ${co2eChartData
              .map((r) => `${r.label} ${r.co2e} kg CO2e`)
              .join(", ")}`}
          >
            <div className="vchart">
              {co2eChartData.map((row, i) => (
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
              {co2eChartData.map((row) => (
                <span key={row.cat}>{row.label}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {apiStatus === "live" && (
        <section className="section" aria-labelledby="derived-insights-title">
          <div className="section-header derived-insights-header">
            <div>
              <span className="section-eyebrow">Derived from Oracle records</span>
              <h2 id="derived-insights-title" className="section-title">
                What the activity tells us
              </h2>
              <p className="section-subtitle">
                Performance measures use recorded listings, claims, pickups, and configured impact factors.
              </p>
            </div>
            <button
              className="derived-refresh"
              type="button"
              onClick={() => void loadInsights()}
              disabled={insightLoading}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {insightLoading ? "Refreshing…" : "Refresh insights"}
            </button>
          </div>

          {insightError && (
            <p className="derived-insights-error" role="alert">
              Could not load the derived insights. Install the v9 and v10 ORDS patches and retry. Details: {insightError}
            </p>
          )}

          {insightLoading && !insights ? (
            <p className="panel derived-insights-state" role="status">Loading derived insights…</p>
          ) : insights ? (
            <>
              <div className="derived-kpi-grid">
                <article className="derived-kpi">
                  <span><Layers size={17} aria-hidden="true" /> Food recovery rate</span>
                  <strong>{percentage(insights.summary.recoveryRatePct)}</strong>
                  <small>{kg(insights.summary.collectedKg)} collected of {kg(insights.summary.listedKg)} listed</small>
                </article>
                <article className="derived-kpi">
                  <span><Clock3 size={17} aria-hidden="true" /> Rescue response</span>
                  <strong>{responseTime(insights.summary.medianResponseMinutes)}</strong>
                  <small>Median time from listing to first claim</small>
                </article>
                <article className="derived-kpi">
                  <span><ShieldCheck size={17} aria-hidden="true" /> Pickup reliability</span>
                  <strong>{percentage(insights.summary.pickupReliabilityPct)}</strong>
                  <small>Collected ÷ collected and expired claims</small>
                </article>
                <article className="derived-kpi derived-kpi--risk">
                  <span><AlertTriangle size={17} aria-hidden="true" /> At-risk estimate</span>
                  <strong>
                    {insights.atRisk.length === 0
                      ? "0 listings"
                      : estimatedAtRiskKg === null
                        ? "Insufficient history"
                        : kg(estimatedAtRiskKg)}
                  </strong>
                  <small>
                    {insights.atRisk.length === 0
                      ? "No verified active listings"
                      : `${estimatedAtRiskCount} of ${insights.atRisk.length} top active listings have enough history`}
                  </small>
                </article>
              </div>

              <section className="panel derived-panel" aria-labelledby="category-performance-title">
                <div className="panel-head">
                  <div>
                    <span className="section-eyebrow">By food category</span>
                    <h3 id="category-performance-title" className="panel-title">Recovery and pickup performance</h3>
                  </div>
                </div>
                {insights.categories.length === 0 ? (
                  <p className="derived-insights-state">No category activity is available yet.</p>
                ) : (
                  <div className="derived-table-wrap">
                    <table className="derived-table">
                      <thead><tr>
                        <th scope="col">Category</th><th scope="col">Listings</th>
                        <th scope="col">Recovery</th><th scope="col">Median response</th>
                        <th scope="col">Pickup reliability</th>
                      </tr></thead>
                      <tbody>
                        {insights.categories.map((row) => (
                          <tr key={row.category}>
                            <th scope="row">{CATEGORY_LABELS[row.category] || row.category}</th>
                            <td>{row.listingCount}</td>
                            <td>{percentage(row.recoveryRatePct)}</td>
                            <td>{responseTime(row.medianResponseMinutes)}</td>
                            <td>{percentage(row.pickupReliabilityPct)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="panel derived-panel" aria-labelledby="food-risk-title">
                <div className="panel-head">
                  <div>
                    <span className="section-eyebrow">Estimated unclaimed quantity</span>
                    <h3 id="food-risk-title" className="panel-title">At-risk signals by food category</h3>
                    <p className="section-subtitle">
                      Aggregated from active listings and historical pickup patterns; not a listing-by-listing task queue.
                    </p>
                  </div>
                </div>
                {insights.atRisk.length === 0 ? (
                  <p className="derived-insights-state">No verified active listings are currently at risk.</p>
                ) : riskByCategory.length === 0 ? (
                  <p className="derived-insights-state">
                    There is not enough closed-listing history to estimate unclaimed quantities yet.
                  </p>
                ) : (
                  <div className="risk-card-grid">
                    {riskByCategory.map((row) => (
                      <article className="risk-card" key={row.category}>
                        <div className="risk-card-header">
                          <span className="risk-card-icon" aria-hidden="true">
                            <AlertTriangle size={18} />
                          </span>
                          <div>
                            <h4>{CATEGORY_LABELS[row.category] || row.category}</h4>
                            <small>{row.listings} active {row.listings === 1 ? "listing" : "listings"}</small>
                          </div>
                          <span className={`risk-card-status ${row.estimatedKg > 0 ? "risk-card-status--watch" : "risk-card-status--clear"}`}>
                            {row.estimatedKg > 0 ? "Monitor" : "No quantity flagged"}
                          </span>
                        </div>
                        <div className="risk-card-reading">
                          <strong>{kg(row.estimatedKg)}</strong>
                          <span>estimated unclaimed</span>
                        </div>
                        <div
                          className="risk-card-track"
                          role="img"
                          aria-label={`${kg(row.estimatedKg)} estimated unclaimed for ${CATEGORY_LABELS[row.category] || row.category}`}
                        >
                          <span
                            className={row.estimatedKg > 0 ? "risk-card-fill--watch" : "risk-card-fill--clear"}
                            style={{ width: `${(row.estimatedKg / maxRiskKg) * 100}%` }}
                          />
                        </div>
                        <p>
                          {row.estimatedKg > 0
                            ? `${((row.estimatedKg / maxRiskKg) * 100).toFixed(0)}% of the highest category estimate`
                            : "No unclaimed quantity estimated from the available history."}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
                <p className="derived-note">
                  <Info size={15} aria-hidden="true" />
                  Risk estimates are heuristics based on past closed listings and current time remaining—not guarantees.
                </p>
              </section>

              <section className="panel derived-panel" aria-labelledby="locality-insights-title">
                <div className="panel-head">
                  <div>
                    <span className="section-eyebrow">Last 90 days</span>
                    <h3 id="locality-insights-title" className="panel-title">Observed supply and claim activity</h3>
                  </div>
                </div>
                {insights.localities.length === 0 ? (
                  <p className="derived-insights-state">No listing activity is available for this period.</p>
                ) : (
                  <div className="derived-table-wrap">
                    <table className="derived-table">
                      <thead><tr>
                        <th scope="col">Pickup locality</th><th scope="col">Category</th>
                        <th scope="col">Listings</th><th scope="col">Offered</th>
                        <th scope="col">Observed claims</th><th scope="col">Observed rate</th>
                      </tr></thead>
                      <tbody>
                        {insights.localities.map((row) => (
                          <tr key={`${row.locality}-${row.category}`}>
                            <th scope="row">{row.locality}</th>
                            <td>{CATEGORY_LABELS[row.category] || row.category}</td>
                            <td>{row.listingCount}</td>
                            <td>{kg(row.offeredKg)}</td>
                            <td>{kg(row.observedClaimKg)}</td>
                            <td>{percentage(row.observedClaimRatePct)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="derived-note">
                  <Info size={15} aria-hidden="true" />
                  Claim activity includes current reservations and collected claims. It measures recorded activity, not unmet community need or unrecorded demand.
                </p>
              </section>

              <section className="panel derived-panel" aria-labelledby="factor-sources-title">
                <div className="panel-head">
                  <div>
                    <span className="section-eyebrow">Screening estimates</span>
                    <h3 id="factor-sources-title" className="panel-title">Impact factors and sources</h3>
                  </div>
                </div>
                <div className="factor-outcome-grid">
                  <article className="factor-outcome-card factor-outcome-card--food">
                    <span className="factor-outcome-icon" aria-hidden="true"><Sprout size={20} /></span>
                    <div>
                      <span>Food rescued</span>
                      <strong>{kg(insights.summary.collectedKg)}</strong>
                    </div>
                    <small>Confirmed collections</small>
                  </article>
                  <article className="factor-outcome-card factor-outcome-card--meals">
                    <span className="factor-outcome-icon" aria-hidden="true"><Utensils size={20} /></span>
                    <div>
                      <span>Estimated meals</span>
                      <strong>
                        {insights.summary.estimatedMeals === null
                          ? "—"
                          : insights.summary.estimatedMeals.toLocaleString()}
                      </strong>
                    </div>
                    <small>Planning estimate</small>
                  </article>
                  <article className="factor-outcome-card factor-outcome-card--co2">
                    <span className="factor-outcome-icon" aria-hidden="true"><Leaf size={20} /></span>
                    <div>
                      <span>CO₂e avoided</span>
                      <strong>{kg(insights.summary.co2eAvoidedKg)}</strong>
                    </div>
                    <small>Estimated emissions</small>
                  </article>
                </div>
                <div className="factor-coverage">
                  <div className="factor-coverage-heading">
                    <strong>Factor coverage</strong>
                    <span>
                      {insights.summary.factorCoveredCollections} of{" "}
                      {insights.summary.factorCoveredCollections + insights.summary.factorMissingCollections} collections
                    </span>
                  </div>
                  <div
                    className="factor-coverage-track"
                    role="img"
                    aria-label={`${insights.summary.factorCoveredCollections} collections with complete factor coverage`}
                  >
                    <span
                      style={{ width: `${factorCoveragePct}%` }}
                    />
                  </div>
                  <small>
                    {insights.summary.factorMissingCollections === 0
                      ? "All confirmed collections have matching impact factors."
                      : `${insights.summary.factorMissingCollections} collections lack complete factor coverage.`}
                  </small>
                </div>
                {hasSharedFactors && (
                  <p className="derived-note">
                    <Info size={15} aria-hidden="true" />
                    Categories with matching values and sources are grouped below. These are shared screening estimates, not category-specific lifecycle assessments.
                  </p>
                )}
                {factorGroups.length > 0 && (
                  <div className="factor-card-grid">
                    {factorGroups.map(({ factor, categories }) => (
                      <article
                        className="factor-card"
                        key={`${factor.sourceName}-${factor.sourcePublicationYear ?? "unknown"}-${categories.join("-")}`}
                      >
                        <div className="factor-card-heading">
                          <span className="factor-category-mark" aria-hidden="true">
                            <Leaf size={17} />
                          </span>
                          <div>
                            <h4>
                              {categories.length > 1
                                ? "Shared screening factors"
                                : CATEGORY_LABELS[categories[0]] || categories[0]}
                            </h4>
                            {categories.length > 1 && (
                              <small>
                                {categories
                                  .map((category) => CATEGORY_LABELS[category] || category)
                                  .join(" · ")}
                              </small>
                            )}
                            <small>
                              {factor.sourcePublicationYear
                                ? `Source year · ${factor.sourcePublicationYear}`
                                : "Screening factor"}
                            </small>
                          </div>
                        </div>
                        <div className="factor-card-values">
                          <div>
                            <strong>{factor.mealsPerKg ?? "—"}</strong>
                            <span>meals / kg</span>
                          </div>
                          <div>
                            <strong>{factor.co2eKgPerKg ?? "—"}</strong>
                            <span>kg CO₂e / kg</span>
                          </div>
                        </div>
                        {factor.sourceUrl ? (
                          <a
                            className="factor-source-link"
                            href={factor.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span>{factor.sourceName}</span>
                            <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="factor-source-link">{factor.sourceName}</span>
                        )}
                      </article>
                    ))}
                  </div>
                )}
                <details className="factor-methodology">
                  <summary>How are these estimates calculated?</summary>
                  <p>
                    {hasPlaceholderFactor
                      ? "Some active factor records still have placeholder provenance. Do not present those category estimates as sourced; run V17 to update placeholder rows."
                      : usesGlobalScreeningFactor
                        ? "CO₂e uses an approximate global food-wastage average from the linked FAO 2013 report (about 2.54 kg CO₂e per kg); it is not a Mauritius- or food-category-specific lifecycle assessment. Meals use Zero Waste Exchange's planning assumption of 400 g per meal (2.5 meals/kg). Both are estimates, not measured outcomes."
                        : insights.factors.length === 0
                          ? "No impact-factor sources are currently returned for collected food. Any impact figures should be treated as estimates only."
                          : "Estimates use the category factors and sources listed above. They are modelled values, not measured outcomes; the meals-per-kg assumption is separate from the emissions source."}
                  </p>
                </details>
              </section>
            </>
          ) : !insightError ? (
            <p className="panel derived-insights-state">No derived insight data is available.</p>
          ) : null}
        </section>
      )}

    </>
  );
}

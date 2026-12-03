"use client";

import React, { useEffect, useMemo, useState } from "react";
import { LocateFixed, Search, SlidersHorizontal, SearchX, Store } from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { BusinessType, FoodCategory, FoodItem, ListingType } from "@/types/zwe";
import { CATEGORY_LABELS, zweDistanceKm } from "@/lib/geo";
import { FoodCard } from "@/components/FoodCard";
import { ClaimModal } from "@/components/ClaimModal";

const BUSINESS_TYPE_TABS: { value: BusinessType | "ALL"; label: string }[] = [
  { value: "ALL", label: "All Sources" },
  { value: "HOTEL", label: "Hotels" },
  { value: "SUPERMARKET", label: "Supermarkets" },
  { value: "BAKERY", label: "Bakeries" },
  { value: "RESTAURANT", label: "Restaurants" },
  { value: "CAFE", label: "Cafes" },
  { value: "OTHER", label: "Other" },
];

export default function MarketplacePage() {
  const { foodItems, getProviderById, session } = useZwe();

  const [search, setSearch] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType | "ALL">("ALL");
  const [category, setCategory] = useState<FoodCategory | "ALL">("ALL");
  const [listingType, setListingType] = useState<ListingType | "ALL">("ALL");
  const [sortBy, setSortBy] = useState<"deadline" | "distance">("deadline");
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number } | null>(
    session?.latitude != null && session.longitude != null
      ? { lat: session.latitude, lon: session.longitude }
      : null
  );
  const [locNotice, setLocNotice] = useState<string>("");
  const [locNoticeType, setLocNoticeType] = useState<"success" | "error">("success");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);

  useEffect(() => {
    setUserCoords(
      session?.latitude != null && session.longitude != null
        ? { lat: session.latitude, lon: session.longitude }
        : null
    );
  }, [session?.email, session?.latitude, session?.longitude]);

  const handleUseLocation = () => {
    setLocNotice("");
    setLocNoticeType("success");
    if (typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
          setSortBy("distance");
          setLocNotice("Location detected — listings sorted by nearest distance.");
        },
        (error) => {
          setLocNoticeType("error");
          setLocNotice(
            error.code === error.PERMISSION_DENIED
              ? "Location access is blocked. Allow location access in your browser settings, or browse without distance sorting."
              : "Your device location could not be determined. Try again or browse without distance sorting."
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } else {
      setLocNoticeType("error");
      setLocNotice("This browser does not support device location. Browse listings by pickup deadline instead.");
    }
  };

  const openListings = useMemo(() => {
    const now = Date.now();
    const list = foodItems
      .filter((f) => {
        if (f.status !== "AVAILABLE" || f.qty_left_kg <= 0) return false;
        if (new Date(f.pickup_deadline).getTime() <= now) return false;
        if (category !== "ALL" && f.category !== category) return false;
        if (listingType !== "ALL" && f.listing_type !== listingType) return false;
        if (businessType !== "ALL") {
          const prov = getProviderById(f.provider_id);
          if (prov?.business_type !== businessType) return false;
        }
        if (search.trim()) {
          const prov = getProviderById(f.provider_id);
          const hay = `${f.food_name} ${f.description} ${f.pickup_address} ${
            prov?.business_name || ""
          }`.toLowerCase();
          if (!hay.includes(search.trim().toLowerCase())) return false;
        }
        return true;
      })
      .map((item) => {
        const provider = getProviderById(item.provider_id);
        const latitude = item.latitude ?? provider?.latitude ?? null;
        const longitude = item.longitude ?? provider?.longitude ?? null;
        const distanceKm =
          userCoords && latitude !== null && longitude !== null
            ? zweDistanceKm(
                userCoords.lat,
                userCoords.lon,
                latitude,
                longitude
              )
            : null;
        return { item, provider, distanceKm };
      });

    list.sort((a, b) => {
      if (sortBy === "distance" && a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      return (
        new Date(a.item.pickup_deadline).getTime() -
        new Date(b.item.pickup_deadline).getTime()
      );
    });

    return list;
  }, [foodItems, businessType, category, listingType, search, sortBy, userCoords, getProviderById]);

  // Open listings per source, so each chip can show how many it would reveal.
  const sourceCounts = useMemo(() => {
    const now = Date.now();
    const counts: Record<string, number> = { ALL: 0 };
    for (const f of foodItems) {
      if (f.status !== "AVAILABLE" || f.qty_left_kg <= 0) continue;
      if (new Date(f.pickup_deadline).getTime() <= now) continue;
      const t = getProviderById(f.provider_id)?.business_type || "OTHER";
      counts[t] = (counts[t] || 0) + 1;
      counts.ALL += 1;
    }
    return counts;
  }, [foodItems, getProviderById]);

  const filtersActive =
    search.trim() !== "" || businessType !== "ALL" || category !== "ALL" || listingType !== "ALL";

  const clearFilters = () => {
    setSearch("");
    setBusinessType("ALL");
    setCategory("ALL");
    setListingType("ALL");
  };

  return (
    <>
      <header className="page-hero rise">
        <div>
          <span className="page-kicker">
            <Store size={14} aria-hidden="true" /> Public marketplace
          </span>
          <h1 className="section-title">Surplus food, ready for pickup</h1>
          <p className="section-subtitle">
            Open listings from verified providers across Mauritius. Filter by source,
            category or price, or sort by what&apos;s closest to you.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleUseLocation}>
          <LocateFixed size={18} aria-hidden="true" />
          <span>{userCoords ? "Location on" : "Use my location"}</span>
        </button>
      </header>

      {locNotice && (
        <div
          className={`alert ${locNoticeType === "success" ? "alert-success" : "alert-error"}`}
          role="status"
          style={{ marginBottom: 14 }}
        >
          <LocateFixed size={18} aria-hidden="true" />
          {locNotice}
        </div>
      )}

      {/* Source chips */}
      <div className="chip-scroller" role="group" aria-label="Filter by business source" style={{ marginBottom: 12 }}>
        {BUSINESS_TYPE_TABS.filter((t) => t.value === "ALL" || sourceCounts[t.value]).map((t) => (
          <button
            key={t.value}
            type="button"
            className="filter-chip"
            aria-pressed={businessType === t.value}
            onClick={() => setBusinessType(t.value)}
          >
            {t.label}
            <span className="filter-chip-count">{sourceCounts[t.value] ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="filter-bar" role="search" aria-label="Filter surplus food listings">
        <div className="input-with-icon" style={{ flex: "1 1 260px" }}>
          <label htmlFor="market-search" className="sr-only">
            Search food or location
          </label>
          <Search size={18} aria-hidden="true" />
          <input
            id="market-search"
            type="search"
            className="form-control"
            placeholder="Search food, hotel, bakery, area…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ flex: "0 1 190px" }}>
          <label htmlFor="market-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="market-category"
            className="form-control"
            value={category}
            onChange={(e) => setCategory(e.target.value as FoodCategory | "ALL")}
          >
            <option value="ALL">All categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: "0 1 210px" }}>
          <label htmlFor="market-type" className="sr-only">
            Filter by listing type
          </label>
          <select
            id="market-type"
            className="form-control"
            value={listingType}
            onChange={(e) => setListingType(e.target.value as ListingType | "ALL")}
          >
            <option value="ALL">Free &amp; discounted</option>
            <option value="FREE">Free only</option>
            <option value="DISCOUNTED">Discounted only</option>
          </select>
        </div>

        <div style={{ flex: "0 1 200px" }}>
          <label htmlFor="market-sort" className="sr-only">
            Sort listings
          </label>
          <select
            id="market-sort"
            className="form-control"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "deadline" | "distance")}
          >
            <option value="deadline">Soonest deadline</option>
            <option value="distance" disabled={!userCoords}>
              Nearest first{userCoords ? "" : " (needs location)"}
            </option>
          </select>
        </div>
      </div>

      {/* Results summary */}
      <div
        aria-live="polite"
        style={{
          margin: "18px 0 14px",
          fontSize: "0.9rem",
          color: "var(--zwe-charcoal-500)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>
            <strong style={{ color: "var(--zwe-charcoal-900)" }}>{openListings.length}</strong> open listing
            {openListings.length === 1 ? "" : "s"}
            {sortBy === "distance" && userCoords ? ", nearest first" : ", soonest deadline first"}
          </span>
        </span>
        {filtersActive && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      {openListings.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state-icon">
            <SearchX size={28} aria-hidden="true" />
          </span>
          <h3>Nothing matches those filters</h3>
          <p>Try a different category or source. New surplus is posted throughout the day.</p>
          <button type="button" className="btn btn-primary" onClick={clearFilters}>
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="card-grid">
          {openListings.map(({ item, provider, distanceKm }) => (
            <FoodCard
              key={item.food_id}
              item={item}
              provider={provider}
              distanceKm={distanceKm}
              onClaim={setSelectedFood}
            />
          ))}
        </div>
      )}

      <ClaimModal item={selectedFood} onClose={() => setSelectedFood(null)} />
    </>
  );
}

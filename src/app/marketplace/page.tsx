"use client";

import React, { useMemo, useState } from "react";
import { LocateFixed, Search, Filter } from "lucide-react";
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
    session?.latitude && session?.longitude
      ? { lat: session.latitude, lon: session.longitude }
      : null
  );
  const [locNotice, setLocNotice] = useState<string>("");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);

  const handleUseLocation = () => {
    setLocNotice("");
    if (typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
          setSortBy("distance");
          setLocNotice("Location detected — listings sorted by nearest distance.");
        },
        () => {
          // Graceful fallback to Port Louis, Mauritius for demo environments
          setUserCoords({ lat: -20.1609, lon: 57.5012 });
          setSortBy("distance");
          setLocNotice(
            "GPS permission unavailable — using Port Louis, Mauritius as reference point."
          );
        },
        { timeout: 6000 }
      );
    } else {
      setUserCoords({ lat: -20.1609, lon: 57.5012 });
      setSortBy("distance");
      setLocNotice("Using Port Louis, Mauritius as reference point.");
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
        const distanceKm =
          userCoords && provider
            ? zweDistanceKm(
                userCoords.lat,
                userCoords.lon,
                provider.latitude,
                provider.longitude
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

  return (
    <>
      <div className="section-header">
        <div>
          <h1 className="section-title">Surplus Food Marketplace</h1>
          <p className="section-subtitle">
            Public open listings across Mauritius. Filter by category, price, or distance.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleUseLocation}
        >
          <LocateFixed size={18} aria-hidden="true" />
          <span>Use my location</span>
        </button>
      </div>

      {locNotice && (
        <div className="alert alert-success" style={{ marginBottom: 14 }}>
          {locNotice}
        </div>
      )}

      {/* Filter Bar */}
      <div className="filter-bar" role="search" aria-label="Filter surplus food listings">
        <div style={{ flex: "1 1 220px", position: "relative" }}>
          <label htmlFor="market-search" className="sr-only">
            Search food or location
          </label>
          <Search
            size={17}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--zwe-charcoal-500)",
            }}
          />
          <input
            id="market-search"
            type="search"
            className="form-control"
            style={{ paddingLeft: 38 }}
            placeholder="Search food, hotel, bakery, area…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ flex: "0 1 180px" }}>
          <label htmlFor="market-source" className="sr-only">
            Filter by business source
          </label>
          <select
            id="market-source"
            className="form-control"
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value as BusinessType | "ALL")}
          >
            {BUSINESS_TYPE_TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: "0 1 180px" }}>
          <label htmlFor="market-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="market-category"
            className="form-control"
            value={category}
            onChange={(e) => setCategory(e.target.value as FoodCategory | "ALL")}
          >
            <option value="ALL">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: "0 1 160px" }}>
          <label htmlFor="market-type" className="sr-only">
            Filter by listing type
          </label>
          <select
            id="market-type"
            className="form-control"
            value={listingType}
            onChange={(e) => setListingType(e.target.value as ListingType | "ALL")}
          >
            <option value="ALL">Free &amp; Discounted</option>
            <option value="FREE">Free Only</option>
            <option value="DISCOUNTED">Discounted Only</option>
          </select>
        </div>

        <div style={{ flex: "0 1 170px" }}>
          <label htmlFor="market-sort" className="sr-only">
            Sort listings
          </label>
          <select
            id="market-sort"
            className="form-control"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "deadline" | "distance")}
          >
            <option value="deadline">Sort: Soonest Deadline</option>
            <option value="distance" disabled={!userCoords}>
              Sort: Nearest Distance
            </option>
          </select>
        </div>
      </div>

      {/* Results Count */}
      <div
        style={{
          margin: "16px 0 12px",
          fontSize: "0.88rem",
          color: "var(--zwe-charcoal-500)",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Filter size={15} aria-hidden="true" />
        <span>
          Showing <strong>{openListings.length}</strong> open surplus listing
          {openListings.length === 1 ? "" : "s"}
        </span>
      </div>

      {openListings.length === 0 ? (
        <div className="panel" style={{ textAlign: "center", padding: 36 }}>
          <p style={{ margin: "0 0 12px", fontWeight: 700 }}>
            No open listings match your filters.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearch("");
              setBusinessType("ALL");
              setCategory("ALL");
              setListingType("ALL");
            }}
          >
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

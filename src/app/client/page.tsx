"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MapPin, QrCode, BellRing, LocateFixed } from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { FoodItem } from "@/types/zwe";
import { formatMauritiusTime, zweDistanceKm } from "@/lib/geo";
import { FoodCard } from "@/components/FoodCard";
import { ClaimModal } from "@/components/ClaimModal";
import { QrCodeBox } from "@/components/QrCodeBox";

export default function ClientPage() {
  const {
    session,
    loginAsDemo,
    demoMode,
    foodItems,
    claims,
    claimsLoading,
    claimsError,
    refreshMyClaims,
    getProviderById,
    getFoodById,
  } = useZwe();
  const [tab, setTab] = useState<"claims" | "nearby">("claims");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number } | null>(
    session?.latitude != null && session.longitude != null
      ? { lat: session.latitude, lon: session.longitude }
      : null
  );
  const [locationError, setLocationError] = useState("");

  useEffect(() => {
    setUserCoords(
      session?.latitude != null && session.longitude != null
        ? { lat: session.latitude, lon: session.longitude }
        : null
    );
  }, [session?.email, session?.latitude, session?.longitude]);

  const myClaims = useMemo(() => {
    if (!session?.client_id) return [];
    return claims.filter((c) => c.client_id === session.client_id);
  }, [claims, session]);

  const nearbyListings = useMemo(() => {
    const now = Date.now();
    return foodItems
      .filter(
        (f) =>
          f.status === "AVAILABLE" &&
          f.qty_left_kg > 0 &&
          new Date(f.pickup_deadline).getTime() > now
      )
      .map((item) => {
        const provider = getProviderById(item.provider_id);
        const latitude = item.latitude ?? provider?.latitude ?? null;
        const longitude = item.longitude ?? provider?.longitude ?? null;
        const distanceKm =
          userCoords && latitude !== null && longitude !== null
            ? zweDistanceKm(userCoords.lat, userCoords.lon, latitude, longitude)
            : null;
        return { item, provider, distanceKm };
      })
      .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }, [foodItems, userCoords, getProviderById]);

  const handleUseLocation = () => {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("This browser does not support device location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserCoords({ lat: position.coords.latitude, lon: position.coords.longitude });
      },
      (error) => {
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? "Location access is blocked. Allow it in your browser settings to sort by distance."
            : "Your device location could not be determined. Try again or browse by pickup deadline."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  if (!session || session.role !== "CLIENT") {
    return (
      <div className="panel" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h1 className="section-title">Client Portal (NGOs, Shelters, Community Kitchens)</h1>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          This area requires a verified <strong>CLIENT</strong> account (IS_CLIENT).
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {demoMode && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => loginAsDemo("lantern.table@example.invalid")}
            >
              Demo Login: Lantern Table Community Kitchen (Port Louis)
            </button>
          )}
          {demoMode && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loginAsDemo("northstar.shelter@example.invalid")}
            >
              Demo Login: Northstar Family Shelter (Curepipe)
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
          <span className="page-kicker">Client hub</span>
          <h1 className="section-title">{session.name}</h1>
          <p className="section-subtitle">
            View nearby surplus alerts sorted by distance and manage your QR pickup passes.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={handleUseLocation}>
            <LocateFixed size={17} aria-hidden="true" />
            {userCoords ? "Update my location" : "Use my location"}
          </button>
          <Link href="/marketplace" className="btn btn-lime btn-lg">
            Browse marketplace
          </Link>
        </div>
      </header>

      {locationError && (
        <div className="alert alert-error" role="status" style={{ marginBottom: 14 }}>
          {locationError}
        </div>
      )}
      <div className="tabs" role="tablist" aria-label="Client sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "claims"}
          className={`tab-btn ${tab === "claims" ? "active" : ""}`}
          onClick={() => setTab("claims")}
        >
          <QrCode size={17} aria-hidden="true" />
          My Claims &amp; QR Codes ({myClaims.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "nearby"}
          className={`tab-btn ${tab === "nearby" ? "active" : ""}`}
          onClick={() => setTab("nearby")}
        >
          <BellRing size={17} aria-hidden="true" />
          Near You Alerts ({nearbyListings.length})
        </button>
      </div>

      {/* TAB 1: My Claims & QR Passes (Page 22) */}
      {tab === "claims" && (
        <div className="section">
          {claimsError && (
            <div className="alert alert-error" role="status" style={{ marginBottom: 14 }}>
              <span>{claimsError}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void refreshMyClaims()}
                disabled={claimsLoading}
              >
                {claimsLoading ? "Refreshing…" : "Retry"}
              </button>
            </div>
          )}
          {claimsLoading && myClaims.length === 0 ? (
            <div className="panel" role="status" style={{ textAlign: "center", padding: 32 }}>
              Loading your saved claims…
            </div>
          ) : myClaims.length === 0 ? (
            <div className="panel" style={{ textAlign: "center", padding: 32 }}>
              <p style={{ margin: "0 0 12px" }}>
                {claimsError
                  ? "Your saved claims could not be confirmed."
                  : "You have not claimed any surplus food yet."}
              </p>
              {!claimsError && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setTab("nearby")}
                >
                  Browse Near You Listings
                </button>
              )}
            </div>
          ) : (
            <div className="card-grid">
              {myClaims.map((claim) => {
                const food = getFoodById(claim.food_id);
                const provider = food ? getProviderById(food.provider_id) : undefined;
                // API claims carry their own snapshot, so fully-claimed listings still render
                const foodName = food?.food_name || claim.food_name || `Food #${claim.food_id}`;
                const providerName = provider?.business_name || claim.provider_name;
                const pickupAddress = food?.pickup_address || claim.pickup_address;
                const pickupDeadline = food?.pickup_deadline || claim.pickup_deadline;
                return (
                  <article key={claim.claim_id} className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <h2 style={{ margin: 0, fontSize: "1.05rem", color: "var(--zwe-charcoal-900)" }}>
                          {foodName}
                        </h2>
                        <div style={{ fontSize: "0.84rem", color: "var(--zwe-charcoal-500)", marginTop: 2 }}>
                          {providerName && <>{providerName} ·{" "}</>}
                          <strong>
                            {claim.qty_kg} {food?.unit === "item" ? "items" : "kg"}
                          </strong>
                        </div>
                      </div>
                      <span
                        className={`zwe-chip ${
                          claim.status === "COLLECTED"
                            ? "zwe-chip--done"
                            : claim.status === "RESERVED"
                            ? "zwe-chip--reserved"
                            : "zwe-chip--expired"
                        }`}
                      >
                        {claim.status}
                      </span>
                    </div>

                    {claim.status === "RESERVED" ? (
                      <QrCodeBox code={claim.pickup_code} size={185} />
                    ) : (
                      <div className="alert alert-success">
                        Collected on {formatMauritiusTime(claim.collected_at || claim.claimed_at)} (MUT)
                        {claim.pickup_code && (
                          <>
                            {" "}(Code: <code>{claim.pickup_code}</code>)
                          </>
                        )}
                      </div>
                    )}

                    {(pickupAddress || pickupDeadline) && (
                      <div style={{ fontSize: "0.84rem", color: "var(--zwe-charcoal-500)" }}>
                        {pickupAddress && (
                          <div className="meta-row">
                            <MapPin size={14} aria-hidden="true" />
                            <span>{pickupAddress}</span>
                          </div>
                        )}
                        {pickupDeadline && (
                          <div style={{ marginTop: 4 }}>
                            Deadline: {formatMauritiusTime(pickupDeadline)} (MUT)
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Near You List (Page 21 — Zero-setup notification layer) */}
      {tab === "nearby" && (
        <div className="section">
          <div className="alert alert-success" style={{ marginBottom: 16 }}>
            <BellRing size={18} aria-hidden="true" />
            <span>
              In-app <strong>Near You</strong> alerts: open listings ordered by distance from{" "}
              <strong>{session.name}</strong>.
            </span>
          </div>
          <div className="card-grid">
            {nearbyListings.map(({ item, provider, distanceKm }) => (
              <FoodCard
                key={item.food_id}
                item={item}
                provider={provider}
                distanceKm={distanceKm}
                onClaim={setSelectedFood}
              />
            ))}
          </div>
        </div>
      )}

      <ClaimModal item={selectedFood} onClose={() => setSelectedFood(null)} />
    </>
  );
}

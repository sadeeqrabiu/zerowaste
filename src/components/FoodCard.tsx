"use client";

import React, { useEffect, useState } from "react";
import {
  MapPin,
  Info,
  Utensils,
  Croissant,
  Apple,
  Package,
  Milk,
  ArrowRight,
  Navigation,
  Flame,
} from "lucide-react";
import { FoodItem, Provider } from "@/types/zwe";

interface FoodCardProps {
  item: FoodItem;
  provider?: Provider;
  distanceKm?: number | null;
  onClaim?: (item: FoodItem) => void;
  actionSlot?: React.ReactNode;
}

const CATEGORY_ICON: Record<string, typeof Utensils> = {
  COOKED_MEALS: Utensils,
  BAKERY: Croissant,
  FRUIT_VEG: Apple,
  DAIRY: Milk,
};

const CARD_CATEGORY_LABELS: Record<string, string> = {
  COOKED_MEALS: "Cooked meals",
  BAKERY: "Bakery",
  FRUIT_VEG: "Fruit & veg",
  PACKAGED: "Packaged",
  DAIRY: "Dairy",
  OTHER: "Other",
};

const SOON_THRESHOLD_MS = 3 * 3600 * 1000;
const MIN_WINDOW_MS = 6 * 3600 * 1000;

interface CountdownState {
  prefix: string;
  clock: string;
  soon: boolean;
  past: boolean;
  progressPct: number;
}

/** Live countdown ("2h 32m 16s") + urgency state and remaining progress bar percentage. */
function getCountdown(deadlineIso: string, createdIso: string, nowMs: number): CountdownState {
  const deadlineMs = new Date(deadlineIso).getTime();
  const createdMs = new Date(createdIso).getTime();
  const ms = deadlineMs - nowMs;

  if (Number.isNaN(deadlineMs) || ms <= 0) {
    return { prefix: "Pickup closed", clock: "", soon: false, past: true, progressPct: 0 };
  }

  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  let clock: string;
  if (days > 0) {
    clock = `${days}d ${hours}h ${pad(mins)}m`;
  } else if (hours > 0) {
    clock = `${hours}h ${pad(mins)}m ${pad(secs)}s`;
  } else {
    clock = `${mins}m ${pad(secs)}s`;
  }

  const soon = ms < SOON_THRESHOLD_MS;
  const totalWindowMs = Math.max(
    Number.isNaN(createdMs) ? MIN_WINDOW_MS : deadlineMs - createdMs,
    MIN_WINDOW_MS
  );
  const progressPct = Math.min(100, Math.max(6, Math.round((ms / totalWindowMs) * 100)));

  return {
    prefix: soon ? "Closing soon" : "Ends in",
    clock,
    soon,
    past: false,
    progressPct,
  };
}

function formatMauritiusClock(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Indian/Mauritius",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formatMauritiusDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Indian/Mauritius",
      day: "2-digit",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formatStatusLabel(status: FoodItem["status"]): string {
  const formatted = status.replace("_", " ").toLowerCase();
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function FoodCard({ item, provider, distanceKm, onClaim, actionSlot }: FoodCardProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [mapVisible, setMapVisible] = useState(false);
  const [directionsUrl, setDirectionsUrl] = useState("");
  const [locationMessage, setLocationMessage] = useState("");

  const isItemUnit = item.unit === "item";
  const priceUnitLabel = isItemUnit ? "each" : "kg";
  const qtyUnitSuffix = isItemUnit ? "" : " kg";

  const countdown = getCountdown(item.pickup_deadline, item.created_at, nowMs);
  const isAvailable =
    item.status === "AVAILABLE" && item.qty_left_kg > 0 && !countdown.past;

  useEffect(() => {
    if (item.status !== "AVAILABLE" || countdown.past) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [item.status, item.pickup_deadline, countdown.past]);

  const Icon = CATEGORY_ICON[item.category] ?? Package;
  const categoryLabel = CARD_CATEGORY_LABELS[item.category] || item.category;

  const isLowStock =
    isAvailable &&
    (item.qty_left_kg <= 8 ||
      (item.qty_total_kg > 0 && item.qty_left_kg / item.qty_total_kg <= 0.3));

  const pickupClock = formatMauritiusClock(item.pickup_deadline);
  const pickupDate = formatMauritiusDate(item.pickup_deadline);
  const latitude = item.latitude ?? provider?.latitude ?? null;
  const longitude = item.longitude ?? provider?.longitude ?? null;
  const mapUrl =
    latitude !== null && longitude !== null
      ? `https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({
          bbox: `${longitude - 0.008},${latitude - 0.008},${longitude + 0.008},${latitude + 0.008}`,
          layer: "mapnik",
          marker: `${latitude},${longitude}`,
        }).toString()}`
      : "";

  const findDirections = () => {
    setLocationMessage("");
    if (latitude === null || longitude === null) {
      setLocationMessage("A map location has not been added for this pickup.");
      return;
    }
    if (!navigator.geolocation) {
      setLocationMessage("This browser does not support device location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const origin = `${coords.latitude},${coords.longitude}`;
        const destination = `${latitude},${longitude}`;
        setDirectionsUrl(
          `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(`${origin};${destination}`)}`
        );
        setLocationMessage("Your route is ready.");
      },
      (error) => {
        setLocationMessage(
          error.code === error.PERMISSION_DENIED
            ? "Location access is blocked. Allow it in your browser settings to build a route."
            : "Your device location could not be determined. Try again."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const priceBlock = (
    <div className="card-price-block">
      {item.listing_type === "FREE" ? (
        <>
          <span className="card-free-badge">Free</span>
          <span className="card-free-sub">Community surplus</span>
        </>
      ) : (
        <div className="card-price">
          <strong className="card-price-amount">Rs {item.price_per_kg_rs}</strong>
          <span className="card-price-unit">/ {priceUnitLabel}</span>
        </div>
      )}
    </div>
  );

  return (
    <article className="card" aria-label={item.food_name}>
      <div className="card-media" data-cat={item.category}>
        {item.image_url ? (
          <img src={item.image_url} alt={item.food_name} />
        ) : (
          <div className="card-illustration" aria-hidden="true">
            <Icon size={52} strokeWidth={1.5} />
            <span className="card-illustration-label">{categoryLabel}</span>
          </div>
        )}

        <div className="card-media-badges">
          <span className="card-cat-pill">
            <Icon size={13} strokeWidth={2.1} aria-hidden="true" />
            <span>{categoryLabel}</span>
          </span>

          {item.status !== "AVAILABLE" || item.qty_left_kg <= 0 ? (
            <span className="card-stock-pill card-stock-pill--muted">
              {item.status !== "AVAILABLE" ? formatStatusLabel(item.status) : "Fully claimed"}
            </span>
          ) : (
            <span
              className={`card-stock-pill ${isLowStock ? "card-stock-pill--low" : ""}`}
              aria-label={`${item.qty_left_kg}${qtyUnitSuffix} left of ${item.qty_total_kg}${qtyUnitSuffix}`}
            >
              {isLowStock && <Flame size={13} strokeWidth={2.2} aria-hidden="true" />}
              <span>
                {isLowStock ? "Only " : ""}
                {item.qty_left_kg}
                {qtyUnitSuffix} left
              </span>
            </span>
          )}
        </div>

        {typeof distanceKm === "number" && (
          <span className="card-distance-pill">
            <Navigation size={11} aria-hidden="true" />
            <span>{distanceKm} km</span>
          </span>
        )}
      </div>

      {/* Urgency & countdown strip */}
      <div
        className={`card-timer-strip ${
          !isAvailable ? "is-closed" : countdown.soon ? "is-soon" : "is-active"
        }`}
        suppressHydrationWarning
      >
        <div className="card-timer-track" aria-hidden="true">
          <div
            className="card-timer-fill"
            style={{ width: isAvailable ? `${countdown.progressPct}%` : "0%" }}
            suppressHydrationWarning
          />
        </div>
        <div className="card-timer-row">
          <span className="card-timer-left" suppressHydrationWarning>
            <span className="card-timer-dot" aria-hidden="true" />
            {isAvailable ? (
              <>
                <strong className="card-timer-prefix" suppressHydrationWarning>
                  {countdown.prefix}
                </strong>
                <span className="card-timer-sep" aria-hidden="true">·</span>
                <span className="card-timer-clock tabular" suppressHydrationWarning>
                  {countdown.clock}
                </span>
              </>
            ) : (
              <strong className="card-timer-prefix" suppressHydrationWarning>
                {item.status !== "AVAILABLE"
                  ? formatStatusLabel(item.status)
                  : "Pickup closed"}
              </strong>
            )}
          </span>
          {pickupClock && (
            <span className="card-timer-by tabular" suppressHydrationWarning>
              By {pickupClock}
            </span>
          )}
        </div>
      </div>

      <div className="card-body">
        <div className="card-meta-top">
          <span className="card-provider-name">
            {provider?.business_name || "Verified provider"}
          </span>
          {pickupDate && (
            <span className="card-date" suppressHydrationWarning>
              {pickupDate}
            </span>
          )}
        </div>

        <h3 className="card-title">{item.food_name}</h3>

        <p className="card-desc">{item.description}</p>

        <div className="card-details">
          <div className="card-location">
            <MapPin size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>{item.pickup_address}</span>
          </div>
          {mapUrl && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost-dark btn-sm"
                aria-expanded={mapVisible}
                onClick={() => setMapVisible((visible) => !visible)}
              >
                <MapPin size={14} aria-hidden="true" />
                {mapVisible ? "Hide map" : "View map"}
              </button>
              <button
                type="button"
                className="btn btn-ghost-dark btn-sm"
                onClick={findDirections}
              >
                <Navigation size={14} aria-hidden="true" />
                Get directions
              </button>
              {directionsUrl && (
                <a
                  className="btn btn-ghost-dark btn-sm"
                  href={directionsUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open route
                </a>
              )}
              {locationMessage && (
                <span role="status" style={{ flexBasis: "100%", fontSize: "0.78rem" }}>
                  {locationMessage}
                </span>
              )}
              {mapVisible && (
                <div style={{ flexBasis: "100%" }}>
                  <iframe
                    title={`OpenStreetMap pickup location for ${item.food_name}`}
                    src={mapUrl}
                    loading="lazy"
                    style={{
                      display: "block",
                      width: "100%",
                      height: 170,
                      border: "1px solid var(--zwe-charcoal-100)",
                      borderRadius: 9,
                    }}
                  />
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: "0.76rem" }}
                  >
                    © OpenStreetMap contributors
                  </a>
                </div>
              )}
            </div>
          )}

          {item.allergens && item.allergens !== "None" && (
            <div className="card-allergens">
              <Info size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>
                <strong>Allergens:</strong> {item.allergens}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className={`card-footer ${actionSlot ? "card-footer--stacked" : ""}`}>
        {actionSlot ? (
          <>
            <div className="card-footer-price-row">{priceBlock}</div>
            <div className="card-footer-slot">{actionSlot}</div>
          </>
        ) : (
          <>
            {priceBlock}
            {onClaim && (
              <button
                type="button"
                className="btn btn-primary card-claim-btn"
                disabled={!isAvailable}
                onClick={() => onClaim(item)}
              >
                {isAvailable ? (
                  <>
                    Claim food
                    <ArrowRight size={16} aria-hidden="true" className="btn-arrow" />
                  </>
                ) : (
                  formatStatusLabel(item.status)
                )}
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
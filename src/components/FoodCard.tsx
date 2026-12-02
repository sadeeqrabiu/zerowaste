"use client";

import React from "react";
import {
  Clock,
  MapPin,
  AlertTriangle,
  Utensils,
  Croissant,
  Apple,
  Package,
  Milk,
  Store,
  ArrowRight,
  Navigation,
} from "lucide-react";
import { FoodItem, Provider } from "@/types/zwe";
import { CATEGORY_LABELS, formatMauritiusTime } from "@/lib/geo";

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

/** "Ends in 2h 15m" style countdown; `soon` is true under 3 hours. */
function timeLeft(deadlineIso: string): { label: string; soon: boolean; past: boolean } {
  const ms = new Date(deadlineIso).getTime() - Date.now();
  if (ms <= 0) return { label: "Pickup closed", soon: false, past: true };
  const mins = Math.round(ms / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const label =
    h >= 24 ? `Ends in ${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `Ends in ${h}h ${m}m` : `Ends in ${m}m`;
  return { label, soon: ms < 3 * 3600 * 1000, past: false };
}

export function FoodCard({ item, provider, distanceKm, onClaim, actionSlot }: FoodCardProps) {
  const unitPlural = item.unit === "item" ? "items" : "kg";
  const unit = item.unit === "item" ? "item" : "kg";
  const isAvailable =
    item.status === "AVAILABLE" &&
    item.qty_left_kg > 0 &&
    new Date(item.pickup_deadline) > new Date();

  const Icon = CATEGORY_ICON[item.category] ?? Package;
  const remainingPct =
    item.qty_total_kg > 0 ? Math.max(4, Math.round((item.qty_left_kg / item.qty_total_kg) * 100)) : 0;
  const countdown = timeLeft(item.pickup_deadline);

  return (
    <article className="card" aria-label={item.food_name}>
      <div className="card-media" data-cat={item.category}>
        {item.image_url ? (
          <img src={item.image_url} alt={item.food_name} />
        ) : (
          <div className="card-illustration" aria-hidden="true">
            <Icon size={52} strokeWidth={1.5} />
            <span className="card-illustration-label">
              {CATEGORY_LABELS[item.category] || item.category}
            </span>
          </div>
        )}

        <div className="card-media-badges">
          <span className={`zwe-chip ${item.listing_type === "FREE" ? "zwe-chip--free" : "zwe-chip--disc"}`}>
            {item.listing_type === "FREE" ? "Free" : `Rs ${item.price_per_kg_rs} / ${unit}`}
          </span>
          {typeof distanceKm === "number" && (
            <span className="zwe-chip zwe-chip--neutral">
              <Navigation size={11} aria-hidden="true" />
              {distanceKm} km
            </span>
          )}
        </div>

        {item.status === "AVAILABLE" && !countdown.past && (
          <span className={`card-urgency ${countdown.soon ? "is-soon" : ""}`} suppressHydrationWarning>
            <Clock size={13} aria-hidden="true" />
            <span suppressHydrationWarning>{countdown.label}</span>
          </span>
        )}
      </div>

      <div className="card-body">
        <div className="card-provider">
          <span className="card-provider-mark" aria-hidden="true">
            <Store size={13} />
          </span>
          <span>{provider?.business_name || "Verified provider"}</span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <h3 className="card-title">{item.food_name}</h3>
          {item.status !== "AVAILABLE" && (
            <span
              className={`zwe-chip ${item.status === "FULLY_CLAIMED" ? "zwe-chip--reserved" : "zwe-chip--expired"}`}
            >
              {item.status.replace("_", " ")}
            </span>
          )}
        </div>

        <p className="card-desc">{item.description}</p>

        <div className="qty-meter">
          <div className="qty-meter-head">
            <span>
              <strong>{item.qty_left_kg}</strong> {unitPlural} left
            </span>
            <span>of {item.qty_total_kg} {unitPlural}</span>
          </div>
          <div
            className="qty-meter-track"
            role="meter"
            aria-label="Quantity remaining"
            aria-valuemin={0}
            aria-valuemax={item.qty_total_kg}
            aria-valuenow={item.qty_left_kg}
          >
            <div className="qty-meter-fill" style={{ width: `${remainingPct}%` }} />
          </div>
        </div>

        <div className="card-meta">
          <div className="meta-row">
            <MapPin size={15} aria-hidden="true" />
            <span>{item.pickup_address}</span>
          </div>
          <div className="meta-row">
            <Clock size={15} aria-hidden="true" />
            <span suppressHydrationWarning>
              Pickup by {formatMauritiusTime(item.pickup_deadline)} (MUT)
            </span>
          </div>
          {item.allergens && item.allergens !== "None" && (
            <div className="meta-row meta-row--warn">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>Contains {item.allergens}</span>
            </div>
          )}
        </div>

        {(actionSlot || onClaim) && (
          <div className="card-footer">
            {actionSlot ? (
              actionSlot
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!isAvailable}
                onClick={() => onClaim?.(item)}
              >
                {isAvailable ? (
                  <>
                    Claim this food
                    <ArrowRight size={16} aria-hidden="true" className="btn-arrow" />
                  </>
                ) : (
                  item.status.replace("_", " ")
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

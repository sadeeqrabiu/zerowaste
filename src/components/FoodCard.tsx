"use client";

import React from "react";
import {
  Clock,
  MapPin,
  Scale,
  AlertTriangle,
  Utensils,
  Croissant,
  Apple,
  Package,
  Milk,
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

function CategoryIllustration({ category }: { category: FoodItem["category"] }) {
  const props = { size: 46, strokeWidth: 1.6, color: "#1E7B4B", "aria-hidden": true as const };
  switch (category) {
    case "COOKED_MEALS":
      return <Utensils {...props} />;
    case "BAKERY":
      return <Croissant {...props} />;
    case "FRUIT_VEG":
      return <Apple {...props} />;
    case "DAIRY":
      return <Milk {...props} />;
    default:
      return <Package {...props} />;
  }
}

export function FoodCard({
  item,
  provider,
  distanceKm,
  onClaim,
  actionSlot,
}: FoodCardProps) {
  const unit = item.unit === "item" ? "item" : "kg";
  const unitPlural = unit === "item" ? "items" : "kg";
  const isAvailable =
    item.status === "AVAILABLE" &&
    item.qty_left_kg > 0 &&
    new Date(item.pickup_deadline) > new Date();

  return (
    <article className="card" aria-label={item.food_name}>
      <div className="card-media">
        {item.image_url ? (
          <img src={item.image_url} alt={item.food_name} />
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <CategoryIllustration category={item.category} />
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "var(--zwe-green-700)",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              {CATEGORY_LABELS[item.category] || item.category}
            </span>
          </div>
        )}

        <div className="card-media-badges">
          <span
            className={`zwe-chip ${
              item.listing_type === "FREE" ? "zwe-chip--free" : "zwe-chip--disc"
            }`}
          >
            {item.listing_type === "FREE"
              ? "FREE"
              : `DISCOUNTED · Rs ${item.price_per_kg_rs}/${unit}`}
          </span>

          {typeof distanceKm === "number" && (
            <span className="zwe-chip zwe-chip--neutral">{distanceKm} km away</span>
          )}
        </div>
      </div>

      <div className="card-body">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <h3 className="card-title">{item.food_name}</h3>
          {item.status !== "AVAILABLE" && (
            <span
              className={`zwe-chip ${
                item.status === "FULLY_CLAIMED"
                  ? "zwe-chip--reserved"
                  : "zwe-chip--expired"
              }`}
            >
              {item.status.replace("_", " ")}
            </span>
          )}
        </div>

        <p
          style={{
            margin: 0,
            fontSize: "0.86rem",
            color: "var(--zwe-charcoal-500)",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {item.description}
        </p>

        <div className="card-meta">
          <div className="meta-row">
            <MapPin size={15} aria-hidden="true" />
            <span>
              <strong>{provider?.business_name || "Verified Provider"}</strong> ·{" "}
              {item.pickup_address}
            </span>
          </div>
          <div className="meta-row">
            <Scale size={15} aria-hidden="true" />
            <span>
              <strong>
                {item.qty_left_kg} {unitPlural} left
              </strong>{" "}
              of {item.qty_total_kg} {unitPlural}
            </span>
          </div>
          <div className="meta-row">
            <Clock size={15} aria-hidden="true" />
            <span>Pickup by {formatMauritiusTime(item.pickup_deadline)} (MUT)</span>
          </div>
          {item.allergens && item.allergens !== "None" && (
            <div className="meta-row" style={{ color: "var(--zwe-amber-text)" }}>
              <AlertTriangle size={15} aria-hidden="true" />
              <span>Allergens: {item.allergens}</span>
            </div>
          )}
        </div>

        <div className="card-footer">
          {actionSlot ? (
            actionSlot
          ) : onClaim ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!isAvailable}
              onClick={() => onClaim(item)}
            >
              {isAvailable ? "Claim food" : item.status.replace("_", " ")}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

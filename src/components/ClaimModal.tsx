"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X, CheckCircle2, LogIn } from "lucide-react";
import { Claim, FoodItem } from "@/types/zwe";
import { useZwe } from "@/context/ZweContext";
import { formatMauritiusTime } from "@/lib/geo";
import { QrCodeBox } from "@/components/QrCodeBox";

interface ClaimModalProps {
  item: FoodItem | null;
  onClose: () => void;
}

export function ClaimModal({ item, onClose }: ClaimModalProps) {
  const { session, loginAsDemo, demoMode, claimFood, getProviderById } = useZwe();
  const [qty, setQty] = useState<string>(item ? String(Math.min(10, item.qty_left_kg)) : "5");
  const [error, setError] = useState<string>("");
  const [createdClaim, setCreatedClaim] = useState<Claim | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setQty(item ? String(Math.min(10, item.qty_left_kg)) : "5");
    setError("");
    setCreatedClaim(null);
    setSubmitting(false);
  }, [item?.food_id, item?.qty_left_kg]);

  if (!item) return null;

  const provider = getProviderById(item.provider_id);
  const latitude = item.latitude ?? provider?.latitude ?? null;
  const longitude = item.longitude ?? provider?.longitude ?? null;
  const mapPreview =
    latitude !== null && longitude !== null ? (
      <div>
        <iframe
          title={`OpenStreetMap pickup location for ${item.food_name}`}
          src={`https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({
            bbox: `${longitude - 0.008},${latitude - 0.008},${longitude + 0.008},${latitude + 0.008}`,
            layer: "mapnik",
            marker: `${latitude},${longitude}`,
          }).toString()}`}
          loading="lazy"
          style={{
            display: "block",
            width: "100%",
            height: 190,
            border: "1px solid var(--zwe-charcoal-100)",
            borderRadius: 10,
          }}
        />
        <a
          href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: "0.8rem" }}
        >
          View pickup location · © OpenStreetMap contributors
        </a>
      </div>
    ) : null;
  const unit = item.unit === "item" ? "item" : "kg";
  const unitPlural = unit === "item" ? "items" : "kg";
  const stepVal = unit === "item" ? 1 : 0.001;
  const halfQuantity =
    unit === "item"
      ? Math.max(1, Math.floor(item.qty_left_kg / 2))
      : Math.min(
          item.qty_left_kg,
          Math.max(0.001, Math.round((item.qty_left_kg / 2) * 1000) / 1000)
        );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const parsed = parseFloat(qty);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError(`Enter a valid quantity in ${unitPlural}.`);
      return;
    }
    if (unit === "item" && !Number.isInteger(parsed)) {
      setError("Enter a whole number of items.");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    const res = await claimFood(item.food_id, parsed);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || "Could not claim this listing.");
      return;
    }
    if (res.claim) {
      setCreatedClaim(res.claim);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="claim-modal-title" className="modal-title">
            {createdClaim ? "Claim Confirmed — Your QR Pass" : "Claim Surplus Food"}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
            disabled={submitting}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {createdClaim ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="alert alert-success">
              <CheckCircle2 size={20} aria-hidden="true" />
              <div>
                Reserved <strong>{createdClaim.qty_kg} {unitPlural}</strong> of{" "}
                <strong>{item.food_name}</strong>. Show this QR code or pickup code to{" "}
                <strong>{provider?.business_name}</strong>.
              </div>
            </div>

            <QrCodeBox code={createdClaim.pickup_code} />

            <div style={{ fontSize: "0.86rem", color: "var(--zwe-charcoal-500)" }}>
              <div>
                <strong>Pickup address:</strong> {item.pickup_address}
              </div>
              {mapPreview}
              <div>
                <strong>Pickup deadline:</strong> {formatMauritiusTime(item.pickup_deadline)} (MUT)
              </div>
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <Link href="/client" className="btn btn-primary btn-block" onClick={onClose}>
                View My Claims
              </Link>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : !session || session.role !== "CLIENT" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="alert alert-warning">
              <LogIn size={20} aria-hidden="true" />
              <div>
                You can browse listings publicly, but you must be signed in as a{" "}
                <strong>verified Client (NGO, Shelter, or Community Kitchen)</strong> to
                claim food and receive a QR pickup code.
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              {demoMode ? "Quick demo login as a verified Client to continue claiming" : "Sign in with a verified Client account to claim"}{" "}
              <strong>{item.food_name}</strong>{demoMode ? ":" : "."}
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {demoMode && (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => loginAsDemo("lantern.table@example.invalid")}
                >
                  Continue as Lantern Table Community Kitchen (Port Louis)
                </button>
              )}
              {demoMode && (
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() => loginAsDemo("northstar.shelter@example.invalid")}
                >
                  Continue as Northstar Family Shelter (Curepipe)
                </button>
              )}
              <Link href="/login" className="btn btn-secondary btn-block" onClick={onClose}>
                {demoMode ? "Go to Full Login / Sign-up Page" : "Sign in or register"}
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            <div
              style={{
                background: "var(--zwe-surface)",
                padding: 14,
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--zwe-charcoal-100)",
              }}
            >
              <div style={{ fontWeight: 700, color: "var(--zwe-charcoal-900)" }}>
                {item.food_name}
              </div>
              <div style={{ fontSize: "0.86rem", color: "var(--zwe-charcoal-500)", marginTop: 4 }}>
                {provider?.business_name} · {item.qty_left_kg} {unitPlural} available ·{" "}
                {item.listing_type === "FREE"
                  ? "FREE"
                  : `Rs ${item.price_per_kg_rs}/${unit}`}
              </div>
              {mapPreview}
            </div>

            <div className="form-group">
              <label htmlFor="claim-qty" className="form-label">
                {unit === "item" ? "Items" : "Kilograms"} to claim (partial claims allowed — max {item.qty_left_kg} {unitPlural})
              </label>
              <input
                id="claim-qty"
                type="number"
                step={stepVal}
                min={stepVal}
                max={item.qty_left_kg}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="form-control"
                required
              />
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQty(String(halfQuantity))}
                >
                  Half ({halfQuantity} {unitPlural})
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQty(String(item.qty_left_kg))}
                >
                  All ({item.qty_left_kg} {unitPlural})
                </button>
              </div>
            </div>

            {item.listing_type === "DISCOUNTED" && !isNaN(parseFloat(qty)) && (
              <div style={{ fontSize: "0.88rem", color: "var(--zwe-charcoal-700)" }}>
                Estimated total at pickup:{" "}
                <strong>
                  Rs {(Math.round(parseFloat(qty) * item.price_per_kg_rs * 100) / 100).toFixed(2)}
                </strong>{" "}
                (paid on collection)
              </div>
            )}

            {error && <div className="alert alert-error">{error}</div>}

            <div style={{ display: "flex", gap: 10 }}>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? "Reserving…" : <>Confirm Claim &amp; Generate QR</>}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

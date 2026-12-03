"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  PackagePlus,
  QrCode,
  CheckCircle2,
  ClipboardList,
  Camera,
  XCircle,
  Pencil,
  X,
} from "lucide-react";
import { useZwe } from "@/context/ZweContext";
import { FoodCategory, FoodItem, ListingType, QuantityUnit } from "@/types/zwe";
import { CATEGORY_LABELS, formatMauritiusTime } from "@/lib/geo";
import { FoodCard } from "@/components/FoodCard";
import { QrScanner } from "@/components/QrScanner";
import { LocationPicker } from "@/components/LocationPicker";
import { prepareProfilePhoto, PreparedProfilePhoto } from "@/lib/profile-photo";

export default function ProviderPage() {
  const {
    session,
    loginAsDemo,
    demoMode,
    foodItems,
    claims,
    providerListings,
    providerClaims,
    providerDashboardLoading,
    providerDashboardError,
    refreshMyProviderDashboard,
    createListing,
    updateListing,
    cancelListing,
    confirmPickup,
    getClientById,
    getProviderById,
  } = useZwe();

  const [tab, setTab] = useState<"listings" | "new" | "scan">("listings");

  // New Listing form state
  const [foodName, setFoodName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FoodCategory>("COOKED_MEALS");
  const [qtyKg, setQtyKg] = useState("15");
  const [unit, setUnit] = useState<QuantityUnit>("kg");
  const [listingType, setListingType] = useState<ListingType>("FREE");
  const [priceRs, setPriceRs] = useState("0");
  const [allergens, setAllergens] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupLatitude, setPickupLatitude] = useState<number | null>(null);
  const [pickupLongitude, setPickupLongitude] = useState<number | null>(null);
  const [pickupLocationEdited, setPickupLocationEdited] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [deadlineHours, setDeadlineHours] = useState("4");
  const [imageUrl, setImageUrl] = useState<string>("");
  const [foodPhoto, setFoodPhoto] = useState<PreparedProfilePhoto | null>(null);
  const [formMsg, setFormMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Scan / Confirm pickup state
  const [pickupCode, setPickupCode] = useState("");
  const [scanMsg, setScanMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Edit Listing modal state
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCat, setEditCat] = useState<FoodCategory>("COOKED_MEALS");
  const [editUnit, setEditUnit] = useState<QuantityUnit>("kg");
  const [editType, setEditType] = useState<ListingType>("FREE");
  const [editPrice, setEditPrice] = useState("0");
  const [editAllergens, setEditAllergens] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editLatitude, setEditLatitude] = useState<number | null>(null);
  const [editLongitude, setEditLongitude] = useState<number | null>(null);
  const [editImageUrl, setEditImageUrl] = useState("");
  const [editPhoto, setEditPhoto] = useState<PreparedProfilePhoto | null>(null);
  const [editError, setEditError] = useState("");

  const openEditModal = (item: FoodItem) => {
    if (editPhoto) URL.revokeObjectURL(editPhoto.previewUrl);
    setEditPhoto(null);
    setEditingItem(item);
    setEditName(item.food_name);
    setEditDesc(item.description);
    setEditCat(item.category);
    setEditUnit(item.unit || "kg");
    setEditType(item.listing_type);
    setEditPrice(String(item.price_per_kg_rs));
    setEditAllergens(item.allergens || "");
    setEditAddress(item.pickup_address);
    setEditLatitude(item.latitude ?? null);
    setEditLongitude(item.longitude ?? null);
    setEditImageUrl(item.image_url || "");
    setEditError("");
  };

  const handleEditPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareProfilePhoto(file);
      if (editPhoto) URL.revokeObjectURL(editPhoto.previewUrl);
      setEditPhoto(prepared);
      setEditImageUrl(prepared.previewUrl);
      setEditError("");
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Could not prepare this photo.");
    } finally {
      input.value = "";
    }
  };

  const closeEditModal = () => {
    if (editPhoto) URL.revokeObjectURL(editPhoto.previewUrl);
    setEditPhoto(null);
    setEditingItem(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setEditError("");
    const res = await updateListing(editingItem.food_id, {
      food_name: editName.trim(),
      description: editDesc.trim(),
      category: editCat,
      unit: editUnit,
      listing_type: editType,
      price_per_kg_rs: editType === "FREE" ? 0 : parseFloat(editPrice),
      allergens: editAllergens.trim() || "None specified",
      pickup_address: editAddress.trim(),
      latitude: editLatitude,
      longitude: editLongitude,
      image_url: editPhoto ? undefined : editImageUrl,
      image_base64: editPhoto?.base64,
    });
    if (!res.ok) {
      setEditError(res.error || "Could not update listing.");
      return;
    }
    setFormMsg({ type: "success", text: `Updated listing "${editName.trim()}".` });
    closeEditModal();
  };

  const provider = session?.provider_id ? getProviderById(session.provider_id) : undefined;
  const isLiveProvider = session?.source === "api";

  const myListings = useMemo(() => {
    if (!session?.provider_id) return [];
    const source = isLiveProvider ? providerListings : foodItems;
    return source.filter((f) => f.provider_id === session.provider_id);
  }, [foodItems, isLiveProvider, providerListings, session]);

  const myClaims = useMemo(() => {
    const myFoodIds = new Set(myListings.map((f) => f.food_id));
    const source = isLiveProvider ? providerClaims : claims;
    return source.filter((c) => myFoodIds.has(c.food_id));
  }, [claims, isLiveProvider, myListings, providerClaims]);

  const waitingClaims = myClaims.filter((c) => c.status === "RESERVED");
  const collectedKg =
    Math.round(
      myClaims
        .filter((c) => c.status === "COLLECTED")
        .reduce((sum, c) => sum + c.qty_kg, 0) * 10
    ) / 10;

  if (!session || session.role !== "PROVIDER") {
    return (
      <div className="panel" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h1 className="section-title">Provider Portal (Hotels, Restaurants, Bakeries)</h1>
        <p className="section-subtitle" style={{ marginBottom: 16 }}>
          Sign in with an approved provider account to access the Provider Hub.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {demoMode && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => loginAsDemo("ember.orchard@example.invalid")}
            >
              Demo Login: Ember &amp; Orchard Kitchen (Moka)
            </button>
          )}
          {demoMode && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loginAsDemo("tideglass.bakehouse@example.invalid")}
            >
              Demo Login: Tideglass Bakehouse (Curepipe)
            </button>
          )}
          <Link href="/login" className="btn btn-secondary">
            Go to Full Login Page
          </Link>
        </div>
      </div>
    );
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const prepared = await prepareProfilePhoto(file);
      setFoodPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return prepared;
      });
      setImageUrl(prepared.previewUrl);
    } catch (error) {
      setFormMsg({
        type: "error",
        text: error instanceof Error ? error.message : "Could not prepare this photo.",
      });
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    if (publishing) return;

    const deadline = new Date(
      Date.now() + Math.max(1, Number(deadlineHours)) * 3600 * 1000
    ).toISOString();

    setPublishing(true);
    try {
      const res = await createListing({
        food_name: foodName,
        description: description || "Fresh surplus food ready for collection.",
        category,
        qty_total_kg: parseFloat(qtyKg),
        unit,
        listing_type: listingType,
        price_per_kg_rs: listingType === "FREE" ? 0 : parseFloat(priceRs),
        allergens,
        pickup_address: pickupAddress.trim() || provider?.address || "Mauritius",
        latitude: pickupLocationEdited ? pickupLatitude : provider?.latitude ?? null,
        longitude: pickupLocationEdited ? pickupLongitude : provider?.longitude ?? null,
        pickup_deadline: deadline,
        image_url: foodPhoto
          ? demoMode
            ? `data:image/jpeg;base64,${foodPhoto.base64}`
            : undefined
          : imageUrl || undefined,
        image_base64: demoMode ? undefined : foodPhoto?.base64,
      });

      if (!res.ok) {
        setFormMsg({ type: "error", text: res.error || "Failed to publish listing." });
        return;
      }

      setFormMsg({
        type: "success",
        text: `Listing "${foodName.trim()}" is now available on the public marketplace.`,
      });
      setFoodName("");
      setDescription("");
      setAllergens("");
      setPickupAddress("");
      setPickupLatitude(null);
      setPickupLongitude(null);
      setPickupLocationEdited(false);
      setImageUrl("");
      if (foodPhoto) URL.revokeObjectURL(foodPhoto.previewUrl);
      setFoodPhoto(null);
      setTab("listings");
    } finally {
      setPublishing(false);
    }
  };

  const verifyCode = async (code: string) => {
    setScanMsg(null);
    const res = await confirmPickup(code);
    if (!res.ok) {
      setScanMsg({ type: "error", text: res.error || "Invalid code." });
      return;
    }
    setScanMsg({
      type: "success",
      text: res.claim
        ? `Pickup confirmed! ${res.claim.qty_kg} kg marked as COLLECTED and added to the Impact Dashboard.`
        : "Pickup confirmed! The claim is marked as COLLECTED and added to the Impact Dashboard.",
    });
    setPickupCode("");
  };

  const handleConfirmPickup = (e: React.FormEvent) => {
    e.preventDefault();
    verifyCode(pickupCode);
  };

  const openPickupScanner = () => {
    if (tab !== "scan") {
      setPickupCode("");
      setScanMsg(null);
    }
    setTab("scan");
  };

  const handlePickupQrScan = (code: string) => {
    setPickupCode(code);
    setScanMsg({
      type: "success",
      text: "QR code scanned. Review the pickup code, then confirm the pickup.",
    });
  };

  return (
    <>
      <header className="page-hero page-hero--dark rise">
        <div>
          <span className="page-kicker">Provider hub</span>
          <h1 className="section-title">{session.name}</h1>
          <p className="section-subtitle">
            Post surplus food, manage active listings, and confirm QR pickups.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-lime btn-lg"
          onClick={() => setTab("new")}
        >
          <PackagePlus size={18} aria-hidden="true" />
          <span>New listing</span>
        </button>
      </header>

      {isLiveProvider && providerDashboardError && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          <span>{providerDashboardError}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void refreshMyProviderDashboard()}
          >
            Retry
          </button>
        </div>
      )}

      {/* Own Totals */}
      <div
        className="stats-grid"
        style={{
          marginBottom: 20,
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        }}
      >
        <div className="zwe-stat">
          <span className="zwe-stat-value">
            {isLiveProvider && providerDashboardLoading
              ? "…"
              : isLiveProvider && providerDashboardError
                ? "—"
                : myListings.length}
          </span>
          <span className="zwe-stat-label">Total listings</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">
            {isLiveProvider && providerDashboardLoading
              ? "…"
              : isLiveProvider && providerDashboardError
                ? "—"
                : waitingClaims.length}
          </span>
          <span className="zwe-stat-label">Waiting for pickup</span>
        </div>
        <div className="zwe-stat">
          <span className="zwe-stat-value">
            {isLiveProvider && providerDashboardLoading
              ? "…"
              : isLiveProvider && providerDashboardError
                ? "—"
                : myClaims.filter((c) => c.status === "COLLECTED").length}
          </span>
          <span className="zwe-stat-label">Completed pickups</span>
        </div>
      </div>

      {formMsg && (
        <div
          className={`alert ${formMsg.type === "success" ? "alert-success" : "alert-error"}`}
          style={{ marginBottom: 16 }}
        >
          {formMsg.text}
        </div>
      )}

      {/* Tabs */}
      <div className="tabs" role="tablist" aria-label="Provider sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "listings"}
          className={`tab-btn ${tab === "listings" ? "active" : ""}`}
          onClick={() => setTab("listings")}
        >
          <ClipboardList size={17} aria-hidden="true" />
          My Listings &amp; Claims ({waitingClaims.length} pending)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "new"}
          className={`tab-btn ${tab === "new" ? "active" : ""}`}
          onClick={() => setTab("new")}
        >
          <PackagePlus size={17} aria-hidden="true" />
          New Listing
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "scan"}
          className={`tab-btn ${tab === "scan" ? "active" : ""}`}
          onClick={openPickupScanner}
        >
          <QrCode size={17} aria-hidden="true" />
          Scan / Confirm Pickup
        </button>
      </div>

      {/* TAB 1: My Listings & Waiting Claims */}
      {tab === "listings" && (
        <div className="section">
          {isLiveProvider && providerDashboardLoading && (
            <p className="panel" role="status">Loading your Oracle listings and claims…</p>
          )}
          {waitingClaims.length > 0 && (
            <div className="panel" style={{ marginBottom: 20 }}>
              <h2 className="section-title" style={{ fontSize: "1.05rem", marginBottom: 12 }}>
                Claims Waiting for Pickup
              </h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Food Item</th>
                      <th>Client</th>
                      <th>Qty</th>
                      <th>Pickup Code</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waitingClaims.map((c) => {
                      const food = myListings.find((f) => f.food_id === c.food_id);
                      const client = getClientById(c.client_id);
                      return (
                        <tr key={c.claim_id}>
                          <td>
                            <strong>{food?.food_name}</strong>
                          </td>
                          <td>{c.client_name || client?.org_name || "Verified Client"}</td>
                          <td>
                            {c.qty_kg} {food?.unit === "item" ? "items" : "kg"}
                          </td>
                          <td>
                            <code style={{ overflowWrap: "anywhere" }}>{c.pickup_code}</code>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={openPickupScanner}
                            >
                              Open scanner
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card-grid">
            {myListings.map((item) => (
              <FoodCard
                key={item.food_id}
                item={item}
                provider={provider}
                actionSlot={
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                    <span
                      className={`zwe-chip ${
                        item.status === "AVAILABLE"
                          ? "zwe-chip--available"
                          : item.status === "FULLY_CLAIMED"
                          ? "zwe-chip--reserved"
                          : "zwe-chip--expired"
                      }`}
                    >
                      {item.status.replace("_", " ")}
                    </span>
                    {item.status === "AVAILABLE" && (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openEditModal(item)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={async () => {
                            const res = await cancelListing(item.food_id);
                            setFormMsg(
                              res.ok
                                ? { type: "success", text: `"${item.food_name}" was cancelled.` }
                                : { type: "error", text: res.error || "Could not cancel listing." }
                            );
                          }}
                        >
                          <XCircle size={15} aria-hidden="true" />
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                }
              />
            ))}
          </div>
          {!providerDashboardLoading && !providerDashboardError && myListings.length === 0 && (
            <p className="panel">No listings have been recorded for this provider account yet.</p>
          )}
        </div>
      )}

      {/* TAB 2: New Listing Form (Page 11) */}
      {tab === "new" && (
        <form className="section panel" onSubmit={handleCreateListing}>
          <h2 className="section-title" style={{ fontSize: "1.15rem", marginBottom: 14 }}>
            Post Surplus Food Listing
          </h2>

          <div className="form-grid form-grid-2">
            <div className="form-group">
              <label htmlFor="f-name" className="form-label">
                Food Name *
              </label>
              <input
                id="f-name"
                type="text"
                className="form-control"
                placeholder="e.g. Buffet surplus: mixed hot dishes"
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="f-cat" className="form-label">
                Category *
              </label>
              <select
                id="f-cat"
                className="form-control"
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="f-unit" className="form-label">
                Quantity Unit *
              </label>
              <select
                id="f-unit"
                className="form-control"
                value={unit}
                onChange={(e) => setUnit(e.target.value as QuantityUnit)}
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="item">Per Item (items)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="f-qty" className="form-label">
                Quantity ({unit === "item" ? "items" : "kg"}) *
              </label>
              <input
                id="f-qty"
                type="number"
                step={unit === "item" ? "1" : "0.5"}
                min={unit === "item" ? "1" : "0.5"}
                className="form-control"
                value={qtyKg}
                onChange={(e) => setQtyKg(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="f-type" className="form-label">
                Listing Type *
              </label>
              <select
                id="f-type"
                className="form-control"
                value={listingType}
                onChange={(e) => {
                  const v = e.target.value as ListingType;
                  setListingType(v);
                  if (v === "FREE") setPriceRs("0");
                }}
              >
                <option value="FREE">FREE (Rs 0/{unit})</option>
                <option value="DISCOUNTED">DISCOUNTED (Rs/{unit})</option>
              </select>
            </div>

            {listingType === "DISCOUNTED" && (
              <div className="form-group">
                <label htmlFor="f-price" className="form-label">
                  Price per {unit} (MUR / Rs) *
                </label>
                <input
                  id="f-price"
                  type="number"
                  min="1"
                  className="form-control"
                  value={priceRs}
                  onChange={(e) => setPriceRs(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="f-deadline" className="form-label">
                Pickup Deadline (hours from now, Mauritius UTC+4) *
              </label>
              <select
                id="f-deadline"
                className="form-control"
                value={deadlineHours}
                onChange={(e) => setDeadlineHours(e.target.value)}
              >
                <option value="2">In 2 hours</option>
                <option value="3">In 3 hours</option>
                <option value="4">In 4 hours</option>
                <option value="6">In 6 hours</option>
                <option value="8">In 8 hours</option>
              </select>
            </div>

            <LocationPicker
              address={pickupAddress || provider?.address || ""}
              latitude={pickupLatitude ?? provider?.latitude ?? null}
              longitude={pickupLongitude ?? provider?.longitude ?? null}
              onAddressChange={setPickupAddress}
              onLocationChange={(latitude, longitude) => {
                setPickupLocationEdited(true);
                setPickupLatitude(latitude);
                setPickupLongitude(longitude);
              }}
              required
            />

            <div className="form-group">
              <label htmlFor="f-allergens" className="form-label">
                Allergens / Safety Info
              </label>
              <input
                id="f-allergens"
                type="text"
                className="form-control"
                placeholder="e.g. Gluten, dairy, nuts (or None)"
                value={allergens}
                onChange={(e) => setAllergens(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="f-desc" className="form-label">
                Description
              </label>
              <textarea
                id="f-desc"
                className="form-control"
                placeholder="Describe the dishes, packaging, and any handling notes…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="f-photo" className="form-label">
                Food Photo (optional — supports iOS &amp; Android camera upload)
              </label>
              <input
                id="f-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="form-control"
                onChange={(event) => void handlePhotoUpload(event)}
              />
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Preview of uploaded surplus food"
                  style={{
                    marginTop: 8,
                    maxHeight: 160,
                    borderRadius: 8,
                    objectFit: "cover",
                  }}
                />
              )}
              {foodPhoto && (
                <p className="form-hint">
                  {foodPhoto.fileName} · optimized and will be stored in Oracle.
                </p>
              )}
            </div>
          </div>

          <div style={{ marginTop: 18, display: "flex", gap: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={publishing}>
              {publishing ? "Publishing…" : "Publish listing"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Scan / Confirm Pickup (Page 12) */}
      {tab === "scan" && (
        <div className="section two-col">
          <div className="panel">
            <h2 className="section-title" style={{ fontSize: "1.1rem", marginBottom: 8 }}>
              Confirm Pickup by Code or QR
            </h2>
            <p className="section-subtitle" style={{ marginBottom: 16 }}>
              Scan a client&apos;s QR code or enter their pickup code. Review the code before
              confirming; only your own listings can be confirmed.
            </p>

            {scanMsg && (
              <div
                className={`alert ${
                  scanMsg.type === "success" ? "alert-success" : "alert-error"
                }`}
                style={{ marginBottom: 14 }}
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{scanMsg.text}</span>
              </div>
            )}

            <form
              onSubmit={handleConfirmPickup}
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <div className="form-group">
                <label htmlFor="pickup-code-input" className="form-label">
                  Pickup Code
                </label>
                <input
                  id="pickup-code-input"
                  type="text"
                  className="form-control"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "1.2rem",
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                  }}
                  maxLength={64}
                  placeholder="Scan or enter pickup code"
                  value={pickupCode}
                  onChange={(e) => setPickupCode(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block">
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>Confirm Pickup (Set COLLECTED)</span>
              </button>
            </form>
          </div>

          <div className="panel">
            <h2 className="section-title" style={{ fontSize: "1.1rem", marginBottom: 8 }}>
              <Camera size={18} style={{ verticalAlign: "middle", marginRight: 6 }} aria-hidden="true" />
              Live Camera QR Scanner
            </h2>
            <p className="section-subtitle" style={{ marginBottom: 14 }}>
              Point your phone or laptop camera at the client&apos;s QR code (or upload a QR
              screenshot). Scanning fills the code field; review it and confirm the pickup manually.
            </p>

            <QrScanner
              onScan={handlePickupQrScan}
            />

            {waitingClaims.length > 0 && (
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--zwe-charcoal-100)" }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--zwe-charcoal-500)", marginBottom: 8 }}>
                  QUICK FILL (TAP TO USE CODE)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {waitingClaims.map((c) => {
                    const food = myListings.find((f) => f.food_id === c.food_id);
                    return (
                      <button
                        key={c.claim_id}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ justifyContent: "space-between" }}
                        onClick={() => {
                          setScanMsg(null);
                          setPickupCode(c.pickup_code);
                        }}
                      >
                        <span>
                          Fill: <strong>{c.pickup_code}</strong> ({c.qty_kg} kg)
                        </span>
                        <span style={{ fontSize: "0.78rem", color: "var(--zwe-charcoal-500)" }}>
                          {food?.food_name.slice(0, 22)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Listing Modal */}
      {editingItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-listing-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
        >
          <div className="modal-sheet">
            <div className="modal-header">
              <h2 id="edit-listing-title" className="modal-title">
                Edit Listing
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={closeEditModal}
                aria-label="Close edit modal"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <div className="form-group">
                <label htmlFor="edit-name" className="form-label">
                  Food Name *
                </label>
                <input
                  id="edit-name"
                  type="text"
                  className="form-control"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="edit-desc" className="form-label">
                  Description *
                </label>
                <textarea
                  id="edit-desc"
                  className="form-control"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid form-grid-2">
                <div className="form-group">
                  <label htmlFor="edit-cat" className="form-label">
                    Category
                  </label>
                  <select
                    id="edit-cat"
                    className="form-control"
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value as FoodCategory)}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="edit-unit" className="form-label">
                    Quantity Unit
                  </label>
                  <select
                    id="edit-unit"
                    className="form-control"
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value as QuantityUnit)}
                  >
                    <option value="kg">Kilograms (kg)</option>
                    <option value="item" disabled={isLiveProvider}>Per Item (items)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="edit-type" className="form-label">
                    Listing Type
                  </label>
                  <select
                    id="edit-type"
                    className="form-control"
                    value={editType}
                    onChange={(e) => {
                      const v = e.target.value as ListingType;
                      setEditType(v);
                      if (v === "FREE") setEditPrice("0");
                    }}
                  >
                    <option value="FREE">FREE</option>
                    <option value="DISCOUNTED">DISCOUNTED</option>
                  </select>
                </div>
              </div>

              {editType === "DISCOUNTED" && (
                <div className="form-group">
                  <label htmlFor="edit-price" className="form-label">
                    Price per {editUnit} (Rs) *
                  </label>
                  <input
                    id="edit-price"
                    type="number"
                    min="1"
                    className="form-control"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    required
                  />
                </div>
              )}

              <LocationPicker
                address={editAddress}
                latitude={editLatitude}
                longitude={editLongitude}
                onAddressChange={setEditAddress}
                onLocationChange={(latitude, longitude) => {
                  setEditLatitude(latitude);
                  setEditLongitude(longitude);
                }}
              />

              <div className="form-group">
                <label htmlFor="edit-allergens" className="form-label">
                  Allergens / Safety Info
                </label>
                <input
                  id="edit-allergens"
                  type="text"
                  className="form-control"
                  value={editAllergens}
                  onChange={(e) => setEditAllergens(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="edit-photo" className="form-label">
                  Food Photo (upload or take a new photo)
                </label>
                <input
                  id="edit-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="form-control"
                  onChange={handleEditPhotoUpload}
                />
                {editImageUrl && (
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    <img
                      src={editImageUrl}
                      alt="Updated food listing preview"
                      style={{
                        maxHeight: 150,
                        borderRadius: 8,
                        objectFit: "cover",
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ alignSelf: "flex-start" }}
                      onClick={() => {
                        if (editPhoto) URL.revokeObjectURL(editPhoto.previewUrl);
                        setEditPhoto(null);
                        setEditImageUrl("");
                      }}
                    >
                      Remove Photo
                    </button>
                  </div>
                )}
              </div>

              {editError && <div className="alert alert-error">{editError}</div>}

              <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                <button type="submit" className="btn btn-primary btn-block">
                  Save Changes
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeEditModal}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

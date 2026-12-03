"use client";

import React, { useId, useState } from "react";
import { LocateFixed, MapPin, Search } from "lucide-react";

interface Place {
  label: string;
  latitude: number;
  longitude: number;
}

interface LocationPickerProps {
  address: string;
  latitude: number | string | null;
  longitude: number | string | null;
  onAddressChange: (address: string) => void;
  onLocationChange: (latitude: number | null, longitude: number | null) => void;
  required?: boolean;
  label?: string;
}

function coordinates(value: number | string | null): number | null {
  if (value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function LocationPicker({
  address,
  latitude,
  longitude,
  onAddressChange,
  onLocationChange,
  required = false,
  label = "Pickup location",
}: LocationPickerProps) {
  const id = useId();
  const [places, setPlaces] = useState<Place[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const lat = coordinates(latitude);
  const lon = coordinates(longitude);
  const hasCoordinates = lat !== null && lon !== null;

  const searchPlaces = async () => {
    const query = address.trim();
    if (query.length < 3) {
      setMessage("Enter at least 3 characters to search.");
      return;
    }
    setBusy(true);
    setMessage("");
    setPlaces([]);
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`, {
      });
      const result: unknown = await response.json();
      if (!response.ok || !isPlaceResponse(result)) {
        setMessage(
          isMessageResponse(result)
            ? result.message
            : "Could not search for that location."
        );
        return;
      }
      setPlaces(result.places);
      if (result.places.length === 0) setMessage("No matching places found in Mauritius.");
    } catch {
      setMessage("Could not reach OpenStreetMap. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const useDeviceLocation = () => {
    setMessage("");
    if (!navigator.geolocation) {
      setMessage("This device does not support location access.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords: deviceCoords }) => {
        try {
          const response = await fetch(
            `/api/geocode?lat=${deviceCoords.latitude}&lon=${deviceCoords.longitude}`,
          );
          const result: unknown = await response.json();
          if (!response.ok || !isPlaceResponse(result) || !result.places[0]) {
            setMessage(
              isMessageResponse(result)
                ? result.message
                : "Could not determine a place name for your location."
            );
            return;
          }
          const place = result.places[0];
          onAddressChange(place.label);
          onLocationChange(place.latitude, place.longitude);
          setPlaces([]);
          setMessage("Current location selected.");
        } catch {
          setMessage("Could not look up your location with OpenStreetMap.");
        } finally {
          setBusy(false);
        }
      },
      (error) => {
        setBusy(false);
        setMessage(
          error.code === error.PERMISSION_DENIED
            ? "Location access is blocked. Allow location access in your browser settings."
            : "Your device location could not be determined. Search for a nearby place instead."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const mapUrl = hasCoordinates
    ? `https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({
        bbox: `${lon - 0.008},${lat - 0.008},${lon + 0.008},${lat + 0.008}`,
        layer: "mapnik",
        marker: `${lat},${lon}`,
      }).toString()}`
    : "";

  return (
    <div className="form-group" style={{ gridColumn: "1 / -1" }}>
      <label htmlFor={`location-${id}`} className="form-label">
        {label}
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input
          id={`location-${id}`}
          className="form-control"
          style={{ flex: "1 1 240px" }}
          value={address}
          onChange={(event) => {
            const nextAddress = event.target.value;
            onAddressChange(nextAddress);
            if (nextAddress !== address) onLocationChange(null, null);
            setPlaces([]);
            setMessage("");
          }}
          placeholder="Search a street, town, or landmark in Mauritius"
          maxLength={500}
          required={required}
        />
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void searchPlaces()}
          disabled={busy}
          aria-label="Search OpenStreetMap"
        >
          <Search size={16} aria-hidden="true" />
          {busy ? "Searching…" : "Find place"}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={useDeviceLocation}
          disabled={busy}
        >
          <LocateFixed size={16} aria-hidden="true" />
          Use device location
        </button>
      </div>
      <p className="form-hint" style={{ margin: "5px 0 0" }}>
        Choose a place name. Coordinates are saved automatically for distance and maps.
      </p>

      {places.length > 0 && (
        <ul
          aria-label="Matching locations"
          style={{
            listStyle: "none",
            padding: 0,
            margin: "8px 0 0",
            border: "1px solid var(--zwe-charcoal-100)",
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          {places.map((place) => (
            <li key={`${place.latitude}:${place.longitude}`}>
              <button
                type="button"
                className="btn btn-ghost-dark"
                style={{
                  width: "100%",
                  justifyContent: "flex-start",
                  borderRadius: 0,
                  textAlign: "left",
                }}
                onClick={() => {
                  onAddressChange(place.label);
                  onLocationChange(place.latitude, place.longitude);
                  setPlaces([]);
                  setMessage("Location selected.");
                }}
              >
                <MapPin size={16} aria-hidden="true" />
                <span>{place.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p role="status" style={{ margin: "7px 0 0", fontSize: "0.85rem" }}>
          {message}
        </p>
      )}
      {mapUrl && (
        <div style={{ marginTop: 10 }}>
          <iframe
            title={`OpenStreetMap preview for ${address || "selected location"}`}
            src={mapUrl}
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
            href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-block", marginTop: 5, fontSize: "0.8rem" }}
          >
            View on OpenStreetMap · © OpenStreetMap contributors
          </a>
        </div>
      )}
    </div>
  );
}

function isPlaceResponse(value: unknown): value is { places: Place[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "places" in value &&
    Array.isArray(value.places) &&
    value.places.every(
      (place) =>
        typeof place === "object" &&
        place !== null &&
        "label" in place &&
        typeof place.label === "string" &&
        "latitude" in place &&
        typeof place.latitude === "number" &&
        "longitude" in place &&
        typeof place.longitude === "number"
    )
  );
}

function isMessageResponse(value: unknown): value is { message: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string"
  );
}

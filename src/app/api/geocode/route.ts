import { NextRequest, NextResponse } from "next/server";

interface NominatimResult {
  display_name?: string;
  lat?: string;
  lon?: string;
}

interface CachedResult {
  expiresAt: number;
  places: { label: string; latitude: number; longitude: number }[];
}

const RESPONSE_CACHE = new Map<string, CachedResult>();
let requestQueue: Promise<void> = Promise.resolve();
let lastUpstreamRequestAt = 0;

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const latitudeParam = request.nextUrl.searchParams.get("lat");
  const longitudeParam = request.nextUrl.searchParams.get("lon");
  const latitude = Number(latitudeParam);
  const longitude = Number(longitudeParam);
  const isReverse = request.nextUrl.searchParams.has("lat") || request.nextUrl.searchParams.has("lon");

  if (isReverse) {
    if (
      latitudeParam === null ||
      longitudeParam === null ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return NextResponse.json({ message: "Valid device coordinates are required." }, { status: 400 });
    }
  } else if (query.length < 3 || query.length > 200) {
    return NextResponse.json({ message: "Enter at least 3 characters to search for a place." }, { status: 400 });
  }

  const url = new URL(
    isReverse
      ? "https://nominatim.openstreetmap.org/reverse"
      : "https://nominatim.openstreetmap.org/search"
  );
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("accept-language", "en");
  if (isReverse) {
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
  } else {
    url.searchParams.set("q", `${query}, Mauritius`);
    url.searchParams.set("countrycodes", "mu");
    url.searchParams.set("limit", "5");
    url.searchParams.set("addressdetails", "1");
  }

  const cacheKey = url.toString();
  const cached = RESPONSE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(
      { places: cached.places },
      { headers: { "Cache-Control": "public, max-age=300" } }
    );
  }

  try {
    const fetchTask = requestQueue.then(async () => {
      const delay = Math.max(0, 1100 - (Date.now() - lastUpstreamRequestAt));
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      lastUpstreamRequestAt = Date.now();
      return fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "ZeroWasteExchange/1.0",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    });
    requestQueue = fetchTask.then(() => undefined, () => undefined);
    const response = await fetchTask;
    if (!response.ok) {
      return NextResponse.json(
        { message: "OpenStreetMap location search is temporarily unavailable." },
        { status: 502 }
      );
    }

    const data: unknown = await response.json();
    const rows = Array.isArray(data) ? data : [data];
    const places = rows.flatMap((row): { label: string; latitude: number; longitude: number }[] => {
      if (typeof row !== "object" || row === null) return [];
      const place = row as NominatimResult;
      const lat = Number(place.lat);
      const lon = Number(place.lon);
      if (
        typeof place.display_name !== "string" ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon)
      ) {
        return [];
      }
      return [{ label: place.display_name, latitude: lat, longitude: lon }];
    });

    if (isReverse && places.length === 0) {
      return NextResponse.json(
        { message: "OpenStreetMap could not find a place name for this location." },
        { status: 404 }
      );
    }
    if (RESPONSE_CACHE.size >= 100) {
      const oldest = RESPONSE_CACHE.keys().next().value;
      if (oldest) RESPONSE_CACHE.delete(oldest);
    }
    RESPONSE_CACHE.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, places });
    return NextResponse.json(
      { places },
      { headers: { "Cache-Control": "public, max-age=300" } }
    );
  } catch (error) {
    console.error("OpenStreetMap geocoding request failed:", error);
    return NextResponse.json(
      { message: "Could not reach OpenStreetMap location search." },
      { status: 502 }
    );
  }
}

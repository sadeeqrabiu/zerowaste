/**
 * Great-circle distance in km — exact equivalent of SQL `zwe_distance_km`
 */
export function zweDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const r = Math.PI / 180;
  const val = Math.min(
    1,
    Math.max(
      -1,
      Math.sin(lat1 * r) * Math.sin(lat2 * r) +
        Math.cos(lat1 * r) *
          Math.cos(lat2 * r) *
          Math.cos((lon2 - lon1) * r)
    )
  );
  return Math.round(6371 * Math.acos(val) * 10) / 10;
}

/**
 * Format ISO timestamp in Mauritius time (UTC+4)
 */
export function formatMauritiusTime(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Indian/Mauritius",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

export function generatePickupCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const CATEGORY_LABELS: Record<string, string> = {
  COOKED_MEALS: "Cooked Meals",
  BAKERY: "Bakery",
  FRUIT_VEG: "Fruit & Veg",
  PACKAGED: "Packaged",
  DAIRY: "Dairy",
  OTHER: "Other",
};

export const IMPACT_ASSUMPTIONS = {
  kg_per_meal: 0.5, // Placeholder per Hackathon Plan v1.0 (Section 5)
  co2e_kg_per_kg: 2.5, // Placeholder per Hackathon Plan v1.0 (Section 5)
};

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

const mauritiusDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Indian/Mauritius",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const wallClockDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const oracleMonths: Record<string, number> = {
  JAN: 0,
  FEB: 1,
  MAR: 2,
  APR: 3,
  MAY: 4,
  JUN: 5,
  JUL: 6,
  AUG: 7,
  SEP: 8,
  OCT: 9,
  NOV: 10,
  DEC: 11,
};

function parseOracleWallTime(value: string): Date | null {
  const match = value.match(
    /^(\d{1,2})-([A-Z]{3})-(\d{2}|\d{4})\s+(\d{1,2})[.:](\d{2})[.:](\d{2})(?:\.\d+)?\s*(AM|PM)$/i
  );
  if (!match) return null;

  const [, dayText, monthText, yearText, hourText, minuteText, secondText, meridiem] = match;
  const month = oracleMonths[monthText.toUpperCase()];
  if (month === undefined) return null;

  const shortYear = Number(yearText);
  const year =
    yearText.length === 2 ? (shortYear < 50 ? 2000 + shortYear : 1900 + shortYear) : shortYear;
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (hour < 1 || hour > 12 || minute > 59 || second > 59) return null;

  const hour24 = (hour % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);
  const wallTime = new Date(Date.UTC(year, month, day, hour24, minute, second));
  if (
    wallTime.getUTCFullYear() !== year ||
    wallTime.getUTCMonth() !== month ||
    wallTime.getUTCDate() !== day
  ) {
    return null;
  }
  return wallTime;
}

/**
 * Format timestamps consistently as day, month, year and 24-hour Mauritius time.
 * Oracle timestamps without a timezone are treated as Mauritius wall time.
 */
export function formatMauritiusTime(value: string): string {
  const oracleWallTime = parseOracleWallTime(value);
  if (oracleWallTime) return wallClockDateTimeFormatter.format(oracleWallTime);

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return value;
  return mauritiusDateTimeFormatter.format(timestamp);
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

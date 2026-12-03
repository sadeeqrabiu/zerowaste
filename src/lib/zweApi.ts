/**
 * Typed client for the Oracle ORDS module `zwe/v1`, reached through the
 * Next.js proxy at `/api/zwe`. Every response is mapped into the frontend
 * types in `@/types/zwe`, so pages never see raw ORDS column names.
 */
import type {
  Claim,
  ClaimStatus,
  BusinessType,
  FoodCategory,
  FoodItem,
  FoodStatus,
  ListingType,
  Provider,
  UserRole,
} from "@/types/zwe";

const PROXY = "/api/zwe";

/* ------------------------------------------------------------------ */
/* Raw ORDS shapes (ORDS lower-cases column names)                     */
/* ------------------------------------------------------------------ */

interface OrdsCollection<T> {
  items: T[];
  hasMore: boolean;
  limit: number;
  offset: number;
  count: number;
}

export interface ApiFood {
  food_id: number;
  food_name: string;
  food_category: string;
  description: string | null;
  food_image_url: string | null;
  provider_id: number;
  provider_name: string | null;
  provider_business_type?: string | null;
  total_quantity_kg: number;
  remaining_quantity_kg: number;
  listing_type: string;
  price_per_kg: number | null;
  currency_code: string | null;
  allergens: string | null;
  food_safety_notes: string | null;
  best_before_date: string | null;
  collection_address: string | null;
  latitude: number | null;
  longitude: number | null;
  collection_deadline: string;
  listing_status: string;
  created_at: string;
}

interface ApiImpactSummary {
  total_kg: number;
  estimated_meals: number | null;
  co2e_avoided_kg: number | null;
  confirmed_collections: number;
}

interface ApiImpactCategory {
  food_category: string;
  food_redistributed_kg: number;
  estimated_meals: number | null;
  co2e_avoided_kg: number | null;
  confirmed_collections: number;
}

interface ApiImpactMonth {
  month_key: string;
  kg_redistributed: number;
  confirmed_collections: number;
}

interface ApiReceiverClaim {
  claim_id: number;
  food_id: number;
  food_name: string | null;
  food_image_url: string | null;
  provider_name: string | null;
  collection_address: string | null;
  quantity_claimed_kg: number;
  unit_price: number | null;
  total_price: number | null;
  currency_code: string | null;
  claim_status: string;
  claimed_at: string;
  collection_deadline: string | null;
  collected_at: string | null;
  pickup_code: string | null;
  payment_status: string | null;
}

interface ApiProviderClaim extends ApiReceiverClaim {
  receiver_id: number;
  receiver_name: string | null;
}

interface ApiProviderDashboard {
  listings: ApiFood[];
  claims: ApiProviderClaim[];
}

interface UpdateProviderListingInput {
  food_name: string;
  food_category: string;
  description: string;
  listing_type: ListingType;
  price_per_kg: number;
  allergens: string;
  collection_address: string;
  latitude: number | null;
  longitude: number | null;
  food_image_url?: string | null;
  food_image_base64?: string;
  food_image_content_type?: "image/jpeg";
}

interface ApiLoginResponse {
  success: boolean;
  role?: string;
  name?: string | null;
  displayName?: string | null;
  profileImageUrl?: string | null;
  email?: string | null;
  providerId?: number | null;
  receiverId?: number | null;
  verificationStatus?: string | null;
  accountStatus?: string | null;
  token?: string;
  message?: string;
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export class ZweApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "ZweApiError";
  }
}

/**
 * ORDS turns RAISE_APPLICATION_ERROR into a generic 555 with no detail, so
 * callers pass a friendly fallback for that case.
 */
async function request<T>(
  path: string,
  init: RequestInit & { token?: string; fallbackError?: string } = {}
): Promise<T> {
  const { token, fallbackError, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${PROXY}/${path}`, {
      ...rest,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch {
    throw new ZweApiError("You appear to be offline.", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && "message" in data && res.status !== 555
        ? String((data as { message: unknown }).message)
        : null) ??
      fallbackError ??
      `Request failed (${res.status}).`;
    throw new ZweApiError(msg, res.status);
  }
  return data as T;
}

/** Follows ORDS pagination (`hasMore`) and returns every item. */
async function getAll<T>(path: string, token?: string): Promise<T[]> {
  const items: T[] = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await request<OrdsCollection<T>>(
      offset ? `${path}${sep}offset=${offset}` : path,
      { token }
    );
    items.push(...(res.items ?? []));
    if (!res.hasMore) break;
    offset += res.limit || res.items.length || 50;
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Mapping into frontend types                                         */
/* ------------------------------------------------------------------ */

const CATEGORY_MAP: Record<string, FoodCategory> = {
  COOKED_MEALS: "COOKED_MEALS",
  BAKERY: "BAKERY",
  FRUITS_VEGETABLES: "FRUIT_VEG",
  FRUIT_VEG: "FRUIT_VEG",
  PACKAGED: "PACKAGED",
  PACKAGED_FOOD: "PACKAGED",
  DAIRY: "DAIRY",
  OTHER: "OTHER",
};

export const toCategory = (raw: string | null | undefined): FoodCategory =>
  CATEGORY_MAP[(raw ?? "").toUpperCase()] ?? "OTHER";

const STATUS_MAP: Record<string, FoodStatus> = {
  AVAILABLE: "AVAILABLE",
  PARTIALLY_CLAIMED: "AVAILABLE",
  FULLY_CLAIMED: "FULLY_CLAIMED",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELLED",
};

const CLAIM_STATUS: Record<string, ClaimStatus> = {
  RESERVED: "RESERVED",
  COLLECTED: "COLLECTED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function toBusinessType(raw: string | null | undefined): BusinessType {
  switch ((raw ?? "").toUpperCase()) {
    case "HOTEL":
      return "HOTEL";
    case "RESTAURANT":
      return "RESTAURANT";
    case "BAKERY":
      return "BAKERY";
    case "SUPERMARKET":
      return "SUPERMARKET";
    case "CAFE":
      return "CAFE";
    default:
      return "OTHER";
  }
}

export function mapFood(f: ApiFood): FoodItem {
  const listingType: ListingType = f.listing_type === "FREE" ? "FREE" : "DISCOUNTED";
  return {
    food_id: f.food_id,
    provider_id: f.provider_id,
    food_name: f.food_name,
    description: [f.description, f.food_safety_notes].filter(Boolean).join(" "),
    category: toCategory(f.food_category),
    qty_total_kg: f.total_quantity_kg,
    qty_left_kg: f.remaining_quantity_kg,
    unit: "kg",
    listing_type: listingType,
    price_per_kg_rs: listingType === "FREE" ? 0 : f.price_per_kg ?? 0,
    allergens:
      !f.allergens || /^none( declared)?$/i.test(f.allergens.trim()) ? "None" : f.allergens,
    best_before: f.best_before_date ?? undefined,
    pickup_address: f.collection_address ?? "",
    latitude: f.latitude,
    longitude: f.longitude,
    pickup_deadline: f.collection_deadline,
    image_url: f.food_image_url ?? undefined,
    status: STATUS_MAP[f.listing_status] ?? "AVAILABLE",
    created_at: f.created_at,
  };
}

/** The public food feed also carries provider type, so source filters remain accurate in live mode. */
export function providersFromFood(rows: ApiFood[]): Provider[] {
  const seen = new Map<number, Provider>();
  for (const f of rows) {
    if (seen.has(f.provider_id)) continue;
    seen.set(f.provider_id, {
      provider_id: f.provider_id,
      business_name: f.provider_name ?? `Provider #${f.provider_id}`,
      business_type: toBusinessType(f.provider_business_type),
      email: "",
      address: f.collection_address ?? "",
      latitude: f.latitude,
      longitude: f.longitude,
      verification_status: "VERIFIED",
      created_at: f.created_at,
    });
  }
  return Array.from(seen.values());
}

function mapReceiverClaim(c: ApiReceiverClaim, clientId: number): Claim {
  return {
    claim_id: c.claim_id,
    food_id: c.food_id,
    client_id: clientId,
    qty_kg: c.quantity_claimed_kg,
    pickup_code: c.pickup_code ?? "",
    status: CLAIM_STATUS[c.claim_status] ?? "RESERVED",
    claimed_at: c.claimed_at,
    collected_at: c.collected_at ?? undefined,
    food_name: c.food_name ?? undefined,
    provider_name: c.provider_name ?? undefined,
    pickup_address: c.collection_address ?? undefined,
    pickup_deadline: c.collection_deadline ?? undefined,
    total_price: c.total_price ?? undefined,
    payment_status: c.payment_status ?? undefined,
  };
}

function mapProviderClaim(c: ApiProviderClaim): Claim {
  return {
    ...mapReceiverClaim(c, c.receiver_id),
    client_name: c.receiver_name ?? undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Public types returned to the app                                    */
/* ------------------------------------------------------------------ */

export interface LiveImpact {
  kgDiverted: number;
  mealsProvided: number | null;
  co2eAvoided: number | null;
  collections: number;
}

export interface ImpactBreakdown {
  categories: {
    cat: FoodCategory;
    kg: number;
    meals: number | null;
    co2e: number | null;
    collections: number;
  }[];
  monthly: { month: string; kg: number; collections: number }[];
}

export interface DerivedInsights {
  summary: {
    listedKg: number;
    collectedKg: number;
    recoveryRatePct: number | null;
    medianResponseMinutes: number | null;
    pickupReliabilityPct: number | null;
    estimatedMeals: number | null;
    co2eAvoidedKg: number | null;
    factorCoveredCollections: number;
    factorMissingCollections: number;
  };
  categories: {
    category: FoodCategory;
    listingCount: number;
    listedKg: number;
    collectedKg: number;
    recoveryRatePct: number | null;
    medianResponseMinutes: number | null;
    pickupReliabilityPct: number | null;
    estimatedMeals: number | null;
    co2eAvoidedKg: number | null;
  }[];
  localities: {
    locality: string;
    category: FoodCategory;
    listingCount: number;
    offeredKg: number;
    observedClaimKg: number;
    unclaimedOrPendingKg: number;
    observedClaimRatePct: number | null;
  }[];
  atRisk: {
    foodId: number;
    foodName: string;
    category: FoodCategory;
    providerName: string;
    pickupAddress: string;
    remainingKg: number;
    hoursLeft: number;
    deadline: string;
    historyScope: "CATEGORY" | "NETWORK";
    historyListingCount: number;
    medianResponseMinutes: number | null;
    estimatedUnclaimedKg: number | null;
  }[];
  factors: {
    category: FoodCategory;
    mealsPerKg: number | null;
    co2eKgPerKg: number | null;
    sourceName: string;
    sourceUrl: string | null;
    sourcePublicationYear: number | null;
  }[];
}

export interface OwnProfile {
  role: "PROVIDER" | "CLIENT";
  name: string;
  contactName: string;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  profileImageUrl: string | null;
}

export type OwnProfileInput = Omit<OwnProfile, "role" | "profileImageUrl">;

interface ApiDerivedSummary {
  listed_kg: number;
  collected_kg: number;
  recovery_rate_pct: number | null;
  median_response_minutes: number | null;
  pickup_reliability_pct: number | null;
  estimated_meals: number | null;
  co2e_avoided_kg: number | null;
  factor_covered_collections: number;
  factor_missing_collections: number;
}

interface ApiDerivedCategory {
  food_category: string;
  listing_count: number;
  listed_kg: number;
  collected_kg: number;
  recovery_rate_pct: number | null;
  median_response_minutes: number | null;
  pickup_reliability_pct: number | null;
  estimated_meals: number | null;
  co2e_avoided_kg: number | null;
}

interface ApiDerivedLocality {
  pickup_locality: string;
  food_category: string;
  listing_count: number;
  offered_kg: number;
  observed_claim_kg: number;
  unclaimed_or_pending_kg: number;
  observed_claim_rate_pct: number | null;
}

interface ApiDerivedRisk {
  food_id: number;
  food_name: string;
  food_category: string;
  provider_name: string;
  collection_address: string;
  remaining_quantity_kg: number;
  hours_left: number;
  collection_deadline: string;
  history_scope: "CATEGORY" | "NETWORK";
  history_listing_count: number;
  median_response_minutes: number | null;
  estimated_unclaimed_kg: number | null;
}

interface ApiImpactFactor {
  food_category: string;
  meals_per_kg: number | null;
  co2e_kg_per_kg: number | null;
  source_name: string;
  source_url: string | null;
  source_publication_year: number | null;
}

interface ApiOwnProfile {
  role: "PROVIDER" | "CLIENT";
  name: string;
  contact_name: string | null;
  phone: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  profile_image_url: string | null;
}

export interface ApiLogin {
  role: UserRole;
  name?: string;
  profileImageUrl?: string;
  providerId?: number;
  clientId?: number;
  verificationStatus?: string;
  accountStatus?: string;
  token?: string;
}

export interface RegisterPayload {
  accountType: "PROVIDER" | "CLIENT";
  name: string;
  email: string;
  password: string;
  subType: string;
  phone?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface CreateListingPayload {
  food_name: string;
  category: FoodCategory;
  description: string;
  image_url?: string;
  image_base64?: string;
  quantity_kg: number;
  listing_type: ListingType;
  price_per_kg: number;
  allergens: string;
  pickup_address: string;
  latitude: number | null;
  longitude: number | null;
  pickup_deadline: string;
}

function toMauritiusWallTime(isoDate: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Indian/Mauritius",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(isoDate));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}`;
}

/** Backend role names differ from the frontend's (RECEIVER = CLIENT). */
function toRole(raw: string | null | undefined): UserRole {
  const r = (raw ?? "").toUpperCase();
  if (r === "RECEIVER" || r === "CLIENT") return "CLIENT";
  if (r === "PROVIDER") return "PROVIDER";
  if (r === "ADMIN" || r === "ADMINISTRATOR") return "ADMIN";
  return "PUBLIC";
}

/* ------------------------------------------------------------------ */
/* Endpoints                                                           */
/* ------------------------------------------------------------------ */

export const zweApi = {
  /** GET food/ (ZWE_MARKETPLACE_V) */
  async listFood(): Promise<{ food: FoodItem[]; providers: Provider[] }> {
    const rows = await getAll<ApiFood>("food");
    return { food: rows.map(mapFood), providers: providersFromFood(rows) };
  },

  /** GET food/:id */
  async getFood(id: number): Promise<FoodItem> {
    return mapFood(await request<ApiFood>(`food/${id}`));
  },

  async createListing(
    token: string,
    input: CreateListingPayload
  ): Promise<{ food_id: number }> {
    const categories: Record<FoodCategory, string> = {
      COOKED_MEALS: "COOKED_MEALS",
      BAKERY: "BAKERY",
      FRUIT_VEG: "FRUITS_VEGETABLES",
      PACKAGED: "PACKAGED_FOOD",
      DAIRY: "DAIRY",
      OTHER: "OTHER",
    };
    return request<{ food_id: number }>("provider/me/listings", {
      method: "POST",
      token,
      body: JSON.stringify({
        food_name: input.food_name,
        food_category: categories[input.category],
        description: input.description,
        food_image_url: input.image_url ?? null,
        token,
        ...(input.image_base64
          ? {
              food_image_base64: input.image_base64,
              food_image_content_type: "image/jpeg",
            }
          : {}),
        quantity_kg: input.quantity_kg,
        listing_type: input.listing_type,
        price_per_kg: input.price_per_kg,
        allergens: input.allergens,
        food_safety_notes: null,
        best_before_date: null,
        collection_address: input.pickup_address,
        latitude: input.latitude,
        longitude: input.longitude,
        collection_deadline: toMauritiusWallTime(input.pickup_deadline),
      }),
    });
  },

  async updateProviderListing(
    token: string,
    foodId: number,
    input: UpdateProviderListingInput
  ): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`provider/me/listings/${foodId}`, {
      method: "PUT",
      token,
      body: JSON.stringify({ ...input, token }),
      fallbackError: "Oracle could not update this listing.",
    });
  },

  async cancelProviderListing(token: string, foodId: number): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`provider/me/listings/${foodId}/cancel`, {
      method: "POST",
      token,
      body: JSON.stringify({ token }),
      fallbackError: "Oracle could not cancel this listing.",
    });
  },

  /** GET impact/summary + impact/categories + impact/monthly */
  async impact(): Promise<{ summary: LiveImpact; breakdown: ImpactBreakdown }> {
    const [s, cats, months] = await Promise.all([
      request<ApiImpactSummary>("impact/summary"),
      getAll<ApiImpactCategory>("impact/categories"),
      getAll<ApiImpactMonth>("impact/monthly"),
    ]);
    return {
      summary: {
        kgDiverted: round1(s.total_kg ?? 0),
        mealsProvided:
          s.estimated_meals == null ? null : Math.round(s.estimated_meals),
        co2eAvoided:
          s.co2e_avoided_kg == null ? null : round1(s.co2e_avoided_kg),
        collections: s.confirmed_collections ?? 0,
      },
      breakdown: {
        categories: cats.map((c) => ({
          cat: toCategory(c.food_category),
          kg: round1(c.food_redistributed_kg ?? 0),
          meals: c.estimated_meals == null ? null : Math.round(c.estimated_meals),
          co2e:
            c.co2e_avoided_kg == null ? null : round1(c.co2e_avoided_kg),
          collections: c.confirmed_collections ?? 0,
        })),
        monthly: months
          .map((m) => ({
            month: m.month_key,
            kg: round1(m.kg_redistributed ?? 0),
            collections: m.confirmed_collections ?? 0,
          }))
          .sort((a, b) => a.month.localeCompare(b.month)),
      },
    };
  },

  /** Derived, aggregate metrics for the Impact dashboard. */
  async derivedInsights(): Promise<DerivedInsights> {
    const [summary, categories, localities, atRisk, factors] = await Promise.all([
      request<ApiDerivedSummary>("insights/summary"),
      getAll<ApiDerivedCategory>("insights/categories"),
      getAll<ApiDerivedLocality>("insights/localities"),
      getAll<ApiDerivedRisk>("insights/at-risk"),
      getAll<ApiImpactFactor>("insights/factors"),
    ]);

    return {
      summary: {
        listedKg: round1(summary.listed_kg ?? 0),
        collectedKg: round1(summary.collected_kg ?? 0),
        recoveryRatePct: summary.recovery_rate_pct,
        medianResponseMinutes: summary.median_response_minutes,
        pickupReliabilityPct: summary.pickup_reliability_pct,
        estimatedMeals: summary.estimated_meals,
        co2eAvoidedKg:
          summary.co2e_avoided_kg == null
            ? null
            : round1(summary.co2e_avoided_kg),
        factorCoveredCollections: summary.factor_covered_collections ?? 0,
        factorMissingCollections: summary.factor_missing_collections ?? 0,
      },
      categories: categories.map((row) => ({
        category: toCategory(row.food_category),
        listingCount: row.listing_count,
        listedKg: round1(row.listed_kg),
        collectedKg: round1(row.collected_kg),
        recoveryRatePct: row.recovery_rate_pct,
        medianResponseMinutes: row.median_response_minutes,
        pickupReliabilityPct: row.pickup_reliability_pct,
        estimatedMeals: row.estimated_meals,
        co2eAvoidedKg: row.co2e_avoided_kg,
      })),
      localities: localities.map((row) => ({
        locality: row.pickup_locality,
        category: toCategory(row.food_category),
        listingCount: row.listing_count,
        offeredKg: round1(row.offered_kg),
        observedClaimKg: round1(row.observed_claim_kg),
        unclaimedOrPendingKg: round1(row.unclaimed_or_pending_kg),
        observedClaimRatePct: row.observed_claim_rate_pct,
      })),
      atRisk: atRisk.map((row) => ({
        foodId: row.food_id,
        foodName: row.food_name,
        category: toCategory(row.food_category),
        providerName: row.provider_name,
        pickupAddress: row.collection_address,
        remainingKg: round1(row.remaining_quantity_kg),
        hoursLeft: row.hours_left,
        deadline: row.collection_deadline,
        historyScope: row.history_scope,
        historyListingCount: row.history_listing_count,
        medianResponseMinutes: row.median_response_minutes,
        estimatedUnclaimedKg:
          row.estimated_unclaimed_kg == null
            ? null
            : round1(row.estimated_unclaimed_kg),
      })),
      factors: factors.map((row) => ({
        category: toCategory(row.food_category),
        mealsPerKg: row.meals_per_kg,
        co2eKgPerKg: row.co2e_kg_per_kg,
        sourceName: row.source_name,
        sourceUrl: row.source_url,
        sourcePublicationYear: row.source_publication_year,
      })),
    };
  },

  async myProfile(token: string): Promise<OwnProfile> {
    const profile = await request<ApiOwnProfile>("profile/me/read", {
      method: "POST",
      token,
      body: JSON.stringify({ token }),
    });
    return {
      role: profile.role,
      name: profile.name,
      contactName: profile.contact_name ?? "",
      phone: profile.phone ?? "",
      address: profile.address,
      latitude: profile.latitude,
      longitude: profile.longitude,
      profileImageUrl: profile.profile_image_url,
    };
  },

  async updateMyProfile(token: string, input: OwnProfileInput): Promise<OwnProfile> {
    const profile = await request<ApiOwnProfile>("profile/me/update", {
      method: "POST",
      token,
      body: JSON.stringify({
        token,
        name: input.name,
        contact_name: input.contactName,
        phone: input.phone,
        address: input.address,
        latitude: input.latitude,
        longitude: input.longitude,
      }),
    });
    return {
      role: profile.role,
      name: profile.name,
      contactName: profile.contact_name ?? "",
      phone: profile.phone ?? "",
      address: profile.address,
      latitude: profile.latitude,
      longitude: profile.longitude,
      profileImageUrl: profile.profile_image_url,
    };
  },

  /** POST through the same-origin auth route so admin tokens stay HttpOnly. */
  async login(
    email: string,
    password: string,
    expectedRole?: "PROVIDER" | "RECEIVER" | "ADMIN"
  ): Promise<ApiLogin> {
    let response: Response;
    try {
      response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, ...(expectedRole ? { expectedRole } : {}) }),
        cache: "no-store",
      });
    } catch {
      throw new ZweApiError("You appear to be offline.", 0);
    }

    let result: unknown;
    try {
      result = await response.json();
    } catch {
      throw new ZweApiError("The sign-in service returned an unreadable response.", 502);
    }

    if (
      typeof result !== "object" ||
      result === null ||
      !("success" in result) ||
      result.success !== true ||
      !("role" in result) ||
      typeof result.role !== "string"
    ) {
      const message =
        typeof result === "object" &&
        result !== null &&
        "message" in result &&
        typeof result.message === "string"
          ? result.message
          : "Invalid email or password.";
      throw new ZweApiError(message, response.status || 401);
    }
    if (!response.ok) {
      const message =
        "message" in result && typeof result.message === "string"
          ? result.message
          : "Invalid email or password.";
      throw new ZweApiError(message, response.status);
    }
    if (result.role !== "ADMIN" && (!("token" in result) || typeof result.token !== "string" || !result.token)) {
      throw new ZweApiError("The sign-in service did not return a user session.", 502);
    }
    const token = "token" in result && typeof result.token === "string" ? result.token : undefined;

    return {
      role: toRole(result.role),
      name:
        "name" in result && typeof result.name === "string"
          ? result.name
          : undefined,
      profileImageUrl:
        "profileImageUrl" in result && typeof result.profileImageUrl === "string"
          ? result.profileImageUrl
          : undefined,
      providerId:
        "providerId" in result && typeof result.providerId === "number"
          ? result.providerId
          : undefined,
      clientId:
        "receiverId" in result && typeof result.receiverId === "number"
          ? result.receiverId
          : undefined,
      verificationStatus:
        "verificationStatus" in result && typeof result.verificationStatus === "string"
          ? result.verificationStatus
          : undefined,
      accountStatus:
        "accountStatus" in result && typeof result.accountStatus === "string"
          ? result.accountStatus
          : undefined,
      token,
    };
  },

  /**
   * POST auth/register. The handler validates name, email, password (8+)
   * and an account type of PROVIDER or CLIENT. The organisation type is sent
   * under the names a provider or receiver row would use.
   */
  async register(input: RegisterPayload): Promise<{ message: string; login?: ApiLogin }> {
    const isProvider = input.accountType === "PROVIDER";
    const res = await request<ApiLoginResponse & { message?: string }>("auth/register", {
      method: "POST",
      body: JSON.stringify({
        account_type: input.accountType,
        accountType: input.accountType,
        role: input.accountType,
        name: input.name,
        email: input.email,
        password: input.password,
        phone: input.phone || null,
        address: input.address || null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        sub_type: input.subType,
        subType: input.subType,
        ...(isProvider
          ? { business_type: input.subType, business_name: input.name }
          : { receiver_type: input.subType, client_type: input.subType, org_name: input.name }),
      }),
      fallbackError: "Registration failed. Please check your details and try again.",
    });
    if (res && res.success === false) {
      throw new ZweApiError(res.message ?? "Registration failed.", 400);
    }
    return {
      message:
        res?.message ??
        "Registration submitted. Your account will go live once an admin verifies it.",
      login: res?.token
        ? {
            role: toRole(res.role ?? input.accountType),
            name: res.name ?? input.name,
            providerId: res.providerId ?? undefined,
            clientId: res.receiverId ?? undefined,
            verificationStatus: res.verificationStatus ?? undefined,
            accountStatus: res.accountStatus ?? undefined,
            token: res.token,
          }
        : undefined,
    };
  },

  /** POST claims/ (receiver only) */
  async claim(token: string, foodId: number, quantityKg: number) {
    return request<{ claim_id: number; pickup_code: string; claim_status: string }>("claims", {
      method: "POST",
      token,
      body: JSON.stringify({ token, food_id: foodId, quantity_kg: quantityKg }),
      fallbackError:
        "The claim could not be completed. Refresh the listing and check that your receiver account is verified and active.",
    });
  },

  /** POST claims/:id (cancel, receiver only) */
  async cancelClaim(token: string, claimId: number) {
    return request<{ success: boolean }>(`claims/${claimId}`, {
      method: "POST",
      token,
      body: "{}",
      fallbackError: "This claim could not be cancelled.",
    });
  },

  /** POST receiver/me/claims using the signed token in the JSON body. */
  async myClaims(token: string, clientId: number): Promise<Claim[]> {
    const response = await request<OrdsCollection<ApiReceiverClaim>>("receiver/me/claims", {
      method: "POST",
      token,
      body: JSON.stringify({ token }),
      fallbackError: "Your saved claims could not be loaded. Try again.",
    });
    return (response.items ?? []).map((row) => mapReceiverClaim(row, clientId));
  },

  /** POST provider/me/dashboard using the signed token in the JSON body. */
  async providerDashboard(token: string): Promise<{ listings: FoodItem[]; claims: Claim[] }> {
    const response = await request<ApiProviderDashboard>("provider/me/dashboard", {
      method: "POST",
      token,
      body: JSON.stringify({ token }),
      fallbackError: "Your provider listings and claims could not be loaded. Try again.",
    });
    if (!Array.isArray(response.listings) || !Array.isArray(response.claims)) {
      throw new Error("Oracle returned an invalid provider dashboard response.");
    }
    return {
      listings: response.listings.map(mapFood),
      claims: response.claims.map(mapProviderClaim),
    };
  },

  /** POST pickup/confirm (provider only) */
  async confirmPickup(token: string, pickupCode: string) {
    return request<{ success: boolean; claim_status: string }>("pickup/confirm", {
      method: "POST",
      token,
      body: JSON.stringify({ token, pickup_code: pickupCode }),
      fallbackError: "Code not found, already used, or not for your listings.",
    });
  },
};

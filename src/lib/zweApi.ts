/**
 * Typed client for the Oracle ORDS module `zwe/v1`, reached through the
 * Next.js proxy at `/api/zwe`. Every response is mapped into the frontend
 * types in `@/types/zwe`, so pages never see raw ORDS column names.
 */
import type {
  Claim,
  ClaimStatus,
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
  estimated_meals: number;
  co2e_avoided_kg: number;
  confirmed_collections: number;
}

interface ApiImpactCategory {
  food_category: string;
  food_redistributed_kg: number;
  estimated_meals: number;
  co2e_avoided_kg: number;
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

interface ApiLoginResponse {
  success: boolean;
  role?: string;
  name?: string | null;
  displayName?: string | null;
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
    pickup_deadline: f.collection_deadline,
    image_url: f.food_image_url ?? undefined,
    status: STATUS_MAP[f.listing_status] ?? "AVAILABLE",
    created_at: f.created_at,
  };
}

/**
 * The API has no providers endpoint yet, so providers are derived from the
 * listings (name + coordinates). business_type is unknown until one exists.
 */
export function providersFromFood(rows: ApiFood[]): Provider[] {
  const seen = new Map<number, Provider>();
  for (const f of rows) {
    if (seen.has(f.provider_id)) continue;
    seen.set(f.provider_id, {
      provider_id: f.provider_id,
      business_name: f.provider_name ?? `Provider #${f.provider_id}`,
      business_type: "OTHER",
      email: "",
      address: f.collection_address ?? "",
      latitude: f.latitude ?? -20.1609,
      longitude: f.longitude ?? 57.5012,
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

/* ------------------------------------------------------------------ */
/* Public types returned to the app                                    */
/* ------------------------------------------------------------------ */

export interface LiveImpact {
  kgDiverted: number;
  mealsProvided: number;
  co2eAvoided: number;
  collections: number;
}

export interface ImpactBreakdown {
  categories: { cat: FoodCategory; kg: number; meals: number; co2e: number; collections: number }[];
  monthly: { month: string; kg: number; collections: number }[];
}

export interface ApiLogin {
  role: UserRole;
  name?: string;
  providerId?: number;
  clientId?: number;
  verificationStatus?: string;
  accountStatus?: string;
  token: string;
}

export interface RegisterPayload {
  accountType: "PROVIDER" | "CLIENT";
  name: string;
  email: string;
  password: string;
  subType: string;
  phone?: string;
  address?: string;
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
        mealsProvided: Math.round(s.estimated_meals ?? 0),
        co2eAvoided: round1(s.co2e_avoided_kg ?? 0),
        collections: s.confirmed_collections ?? 0,
      },
      breakdown: {
        categories: cats.map((c) => ({
          cat: toCategory(c.food_category),
          kg: round1(c.food_redistributed_kg ?? 0),
          meals: Math.round(c.estimated_meals ?? 0),
          co2e: round1(c.co2e_avoided_kg ?? 0),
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

  /** POST auth/login. Backend role RECEIVER maps to the frontend CLIENT. */
  async login(email: string, password: string): Promise<ApiLogin> {
    const res = await request<ApiLoginResponse>("auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      fallbackError: "Invalid email or password.",
    });
    if (!res?.success || !res.token) {
      throw new ZweApiError(res?.message ?? "Invalid email or password.", 401);
    }
    return {
      role: toRole(res.role),
      name: res.name ?? res.displayName ?? undefined,
      providerId: res.providerId ?? undefined,
      clientId: res.receiverId ?? undefined,
      verificationStatus: res.verificationStatus ?? undefined,
      accountStatus: res.accountStatus ?? undefined,
      token: res.token,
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
      body: JSON.stringify({ food_id: foodId, quantity_kg: quantityKg }),
      fallbackError:
        "The claim was refused. The listing may have less left than requested, or your account may not be a verified receiver.",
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

  /** GET receiver/me/claims */
  async myClaims(token: string, clientId: number): Promise<Claim[]> {
    const rows = await getAll<ApiReceiverClaim>("receiver/me/claims", token);
    return rows.map((r) => mapReceiverClaim(r, clientId));
  },

  /** POST pickup/confirm (provider only) */
  async confirmPickup(token: string, pickupCode: string) {
    return request<{ success: boolean; claim_status: string }>("pickup/confirm", {
      method: "POST",
      token,
      body: JSON.stringify({ pickup_code: pickupCode }),
      fallbackError: "Code not found, already used, or not for your listings.",
    });
  },
};

"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilitySettings,
  Claim,
  Client,
  FoodCategory,
  FoodItem,
  ListingType,
  Provider,
  QuantityUnit,
  SessionUser,
  VerificationStatus,
} from "@/types/zwe";
import { generatePickupCode, IMPACT_ASSUMPTIONS } from "@/lib/geo";
import { ORACLE_DEMO_MEDIA } from "@/lib/oracle-media";
import {
  zweApi,
  ApiLogin,
  ImpactBreakdown,
  LiveImpact,
  OwnProfile,
  OwnProfileInput,
  ZweApiError,
} from "@/lib/zweApi";

const STORAGE_KEY = "zwe_state_v1";
const A11Y_STORAGE_KEY = "zwe_a11y_v1";
const LIVE_ORACLE_UNAVAILABLE_MSG =
  "Oracle is currently unavailable. No changes were made; try again when the connection is restored.";

function hoursFromNow(h: number): string {
  return new Date(Date.now() + h * 3600 * 1000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
}

const DEMO_IMAGES = {
  meal: ORACLE_DEMO_MEDIA.meal.fallbackPath,
  mealTrays: ORACLE_DEMO_MEDIA.mealTrays.fallbackPath,
  bread: ORACLE_DEMO_MEDIA.bread.fallbackPath,
  breadLoaf: ORACLE_DEMO_MEDIA.loaf.fallbackPath,
  harvest: ORACLE_DEMO_MEDIA.harvest.fallbackPath,
  vegetables: ORACLE_DEMO_MEDIA.vegetables.fallbackPath,
  yogurt: ORACLE_DEMO_MEDIA.yogurt.fallbackPath,
  kitchen: ORACLE_DEMO_MEDIA.kitchen.fallbackPath,
} as const;

const INITIAL_PROVIDERS: Provider[] = [
  {
    provider_id: 1,
    business_name: "Ember & Orchard Kitchen",
    business_type: "RESTAURANT",
    contact_person: "Camille Beeharry",
    email: "ember.orchard@example.invalid",
    address: "Moka District, Mauritius",
    profile_image_url: DEMO_IMAGES.meal,
    latitude: -20.222,
    longitude: 57.499,
    verification_status: "VERIFIED",
    created_at: daysAgo(18),
  },
  {
    provider_id: 2,
    business_name: "Tideglass Bakehouse",
    business_type: "BAKERY",
    contact_person: "Nolan Payet",
    email: "tideglass.bakehouse@example.invalid",
    address: "Curepipe District, Mauritius",
    profile_image_url: DEMO_IMAGES.bread,
    latitude: -20.317,
    longitude: 57.520,
    verification_status: "VERIFIED",
    created_at: daysAgo(15),
  },
  {
    provider_id: 3,
    business_name: "Canopy Harvest Co-op",
    business_type: "SUPERMARKET",
    contact_person: "Asha Lall",
    email: "canopy.harvest@example.invalid",
    address: "Flacq District, Mauritius",
    profile_image_url: DEMO_IMAGES.harvest,
    latitude: -20.189,
    longitude: 57.715,
    verification_status: "VERIFIED",
    created_at: daysAgo(12),
  },
];

const INITIAL_CLIENTS: Client[] = [
  {
    client_id: 1,
    org_name: "Lantern Table Community Kitchen",
    client_type: "COMMUNITY_KITCHEN",
    contact_person: "Kavish Mootoo",
    email: "lantern.table@example.invalid",
    address: "Port Louis District, Mauritius",
    profile_image_url: DEMO_IMAGES.mealTrays,
    latitude: -20.161,
    longitude: 57.501,
    verification_status: "VERIFIED",
    created_at: daysAgo(17),
  },
  {
    client_id: 2,
    org_name: "Kindred Pantry Network",
    client_type: "NGO",
    contact_person: "Mira Boodhoo",
    email: "kindred.pantry@example.invalid",
    address: "Beau Bassin District, Mauritius",
    profile_image_url: DEMO_IMAGES.vegetables,
    latitude: -20.226,
    longitude: 57.471,
    verification_status: "VERIFIED",
    created_at: daysAgo(14),
  },
  {
    client_id: 3,
    org_name: "Northstar Family Shelter",
    client_type: "SHELTER",
    contact_person: "Talia Perrin",
    email: "northstar.shelter@example.invalid",
    address: "Curepipe District, Mauritius",
    profile_image_url: DEMO_IMAGES.kitchen,
    latitude: -20.317,
    longitude: 57.517,
    verification_status: "VERIFIED",
    created_at: daysAgo(11),
  },
];

const INITIAL_FOOD_ITEMS: FoodItem[] = [
  {
    food_id: 1,
    provider_id: 1,
    food_name: "Roasted root-vegetable curry with rice",
    description: "Sealed meal trays prepared today; keep chilled and reheat thoroughly before serving.",
    category: "COOKED_MEALS",
    qty_total_kg: 24,
    qty_left_kg: 15,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 118,
    allergens: "Contains sesame",
    best_before: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Moka District, Mauritius",
    pickup_deadline: hoursFromNow(8),
    image_url: DEMO_IMAGES.meal,
    status: "AVAILABLE",
    created_at: hoursFromNow(-5),
  },
  {
    food_id: 2,
    provider_id: 2,
    food_name: "Banana-oat breakfast loaves",
    description: "Wrapped loaves baked this morning and available for same-day collection.",
    category: "BAKERY",
    qty_total_kg: 18,
    qty_left_kg: 15,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 42,
    allergens: "Contains wheat and gluten",
    best_before: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Curepipe District, Mauritius",
    pickup_deadline: hoursFromNow(9),
    image_url: DEMO_IMAGES.bread,
    status: "AVAILABLE",
    created_at: hoursFromNow(-7),
  },
  {
    food_id: 3,
    provider_id: 3,
    food_name: "Tomato, okra and herb harvest crates",
    description: "Washed seasonal produce packed in reusable crates for kitchen preparation.",
    category: "FRUIT_VEG",
    qty_total_kg: 30,
    qty_left_kg: 22,
    listing_type: "FREE",
    price_per_kg_rs: 0,
    allergens: "None declared",
    best_before: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Flacq District, Mauritius",
    pickup_deadline: hoursFromNow(10),
    image_url: DEMO_IMAGES.harvest,
    status: "AVAILABLE",
    created_at: hoursFromNow(-10),
  },
  {
    food_id: 4,
    provider_id: 1,
    food_name: "Herbed lentil and yoghurt bowls",
    description: "Chilled individual portions prepared today; keep refrigerated until collection.",
    category: "COOKED_MEALS",
    qty_total_kg: 12,
    qty_left_kg: 9,
    listing_type: "FREE",
    price_per_kg_rs: 0,
    allergens: "Contains milk and legumes",
    best_before: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Moka District, Mauritius",
    pickup_deadline: hoursFromNow(6),
    image_url: DEMO_IMAGES.yogurt,
    status: "AVAILABLE",
    created_at: hoursFromNow(-2),
  },
  {
    food_id: 5,
    provider_id: 2,
    food_name: "Wholegrain rolls and seeded loaves",
    description: "Freshly baked rolls and sliced loaves packed for a community meal service.",
    category: "BAKERY",
    qty_total_kg: 14,
    qty_left_kg: 14,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 32,
    allergens: "Contains wheat and gluten; may contain sesame",
    best_before: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Curepipe District, Mauritius",
    pickup_deadline: hoursFromNow(7),
    image_url: DEMO_IMAGES.breadLoaf,
    status: "AVAILABLE",
    created_at: hoursFromNow(-1),
  },
  {
    food_id: 6,
    provider_id: 3,
    food_name: "Citrus and leafy-green produce crates",
    description: "A mixed crate of seasonal citrus, greens and cooking vegetables.",
    category: "FRUIT_VEG",
    qty_total_kg: 21,
    qty_left_kg: 12,
    listing_type: "FREE",
    price_per_kg_rs: 0,
    allergens: "None declared",
    best_before: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Flacq District, Mauritius",
    pickup_deadline: hoursFromNow(8),
    image_url: DEMO_IMAGES.vegetables,
    status: "AVAILABLE",
    created_at: hoursFromNow(-4),
  },
  {
    food_id: 7,
    provider_id: 1,
    food_name: "Plain yoghurt cups with fruit",
    description: "Sealed chilled cups packed for same-day collection.",
    category: "DAIRY",
    qty_total_kg: 9,
    qty_left_kg: 9,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 54,
    allergens: "Contains milk",
    best_before: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    pickup_address: "Collection point, Moka District, Mauritius",
    pickup_deadline: hoursFromNow(5),
    image_url: DEMO_IMAGES.yogurt,
    status: "AVAILABLE",
    created_at: hoursFromNow(-1),
  },
];

const INITIAL_CLAIMS: Claim[] = [
  {
    claim_id: 1,
    food_id: 1,
    client_id: 1,
    qty_kg: 5,
    pickup_code: "DEMO-ORCHARD-01",
    status: "COLLECTED",
    claimed_at: hoursFromNow(-6),
    collected_at: hoursFromNow(-5),
  },
  {
    claim_id: 2,
    food_id: 1,
    client_id: 2,
    qty_kg: 4,
    pickup_code: "DEMO-ORCHARD-02",
    status: "RESERVED",
    claimed_at: hoursFromNow(-3),
  },
  {
    claim_id: 3,
    food_id: 2,
    client_id: 3,
    qty_kg: 3,
    pickup_code: "DEMO-BAKEHOUSE-01",
    status: "COLLECTED",
    claimed_at: hoursFromNow(-8),
    collected_at: hoursFromNow(-7),
  },
  {
    claim_id: 4,
    food_id: 3,
    client_id: 1,
    qty_kg: 8,
    pickup_code: "DEMO-HARVEST-01",
    status: "COLLECTED",
    claimed_at: hoursFromNow(-16),
    collected_at: hoursFromNow(-15),
  },
  {
    claim_id: 5,
    food_id: 4,
    client_id: 2,
    qty_kg: 3,
    pickup_code: "DEMO-LENTIL-01",
    status: "RESERVED",
    claimed_at: hoursFromNow(-2),
  },
  {
    claim_id: 6,
    food_id: 6,
    client_id: 3,
    qty_kg: 4,
    pickup_code: "DEMO-CITRUS-01",
    status: "COLLECTED",
    claimed_at: hoursFromNow(-12),
    collected_at: hoursFromNow(-11),
  },
  {
    claim_id: 7,
    food_id: 6,
    client_id: 1,
    qty_kg: 5,
    pickup_code: "DEMO-CITRUS-02",
    status: "RESERVED",
    claimed_at: hoursFromNow(-3),
  },
];

const DEFAULT_A11Y: AccessibilitySettings = {
  highContrast: false,
  textSize: "normal",
  dyslexiaMode: false,
  reducedMotion: false,
  autoSpeak: false,
};

interface NewListingInput {
  food_name: string;
  description: string;
  category: FoodCategory;
  qty_total_kg: number;
  unit?: QuantityUnit;
  listing_type: ListingType;
  price_per_kg_rs: number;
  allergens?: string;
  best_before?: string;
  pickup_address: string;
  latitude?: number | null;
  longitude?: number | null;
  pickup_deadline: string;
  image_url?: string;
  image_base64?: string;
}

interface UpdateListingInput {
  food_name?: string;
  description?: string;
  category?: FoodCategory;
  unit?: QuantityUnit;
  listing_type?: ListingType;
  price_per_kg_rs?: number;
  allergens?: string;
  pickup_address?: string;
  latitude?: number | null;
  longitude?: number | null;
  image_url?: string;
  image_base64?: string;
}

interface RegisterInput {
  accountType: "PROVIDER" | "CLIENT";
  name: string;
  subType: string;
  email: string;
  phone: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  /** Required by Oracle `auth/register` (8+ characters). */
  password?: string;
}

const LIVE_ONLY_MSG =
  "Demo accounts are switched off while the app is connected to the live database. Sign in with your email and password.";

/** Statuses the backend may send that should block sign-in. */
const BLOCKED_VERIFICATION = ["PENDING", "REJECTED", "SUSPENDED"];
const BLOCKED_ACCOUNT = ["PENDING", "SUSPENDED", "DISABLED", "LOCKED", "INACTIVE", "BLOCKED", "REJECTED"];

interface ZweContextValue {
  providers: Provider[];
  clients: Client[];
  foodItems: FoodItem[];
  claims: Claim[];
  claimsLoading: boolean;
  claimsError: string | null;
  refreshMyClaims: () => Promise<void>;
  providerListings: FoodItem[];
  providerClaims: Claim[];
  providerDashboardLoading: boolean;
  providerDashboardError: string | null;
  refreshMyProviderDashboard: () => Promise<void>;
  session: SessionUser | null;
  a11y: AccessibilitySettings;
  impact: {
    kgDiverted: number;
    mealsProvided: number | null;
    co2eAvoided: number | null;
    collections: number;
  };
  /** "live" once the Oracle API answered; "offline" means local demo data. */
  apiStatus: "loading" | "live" | "offline";
  /** Per-category and monthly impact from the API (null in demo mode). */
  impactBreakdown: ImpactBreakdown | null;
  refreshLiveData: () => Promise<void>;
  /** True only when the API is unreachable and the local demo data is in use. */
  demoMode: boolean;
  loginAsDemo: (email: string) => { ok: boolean; error?: string; redirect?: string };
  loginWithPassword: (
    email: string,
    password: string,
    expectedRole?: "PROVIDER" | "CLIENT"
  ) => Promise<{ ok: boolean; error?: string; redirect?: string }>;
  loginWithAdminPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; redirect?: string }>;
  updateProfilePhoto: (
    profileImageBase64: string
  ) => Promise<{ ok: boolean; error?: string; profileImageUrl?: string }>;
  getMyProfile: () => Promise<OwnProfile>;
  updateMyProfile: (
    profile: OwnProfileInput
  ) => Promise<{ ok: boolean; error?: string }>;
  updateMyPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  registerAccount: (input: RegisterInput) => Promise<{ ok: boolean; message: string; redirect?: string }>;
  createListing: (
    input: NewListingInput
  ) => Promise<{ ok: boolean; error?: string; food?: FoodItem }>;
  updateListing: (
    foodId: number,
    patch: UpdateListingInput
  ) => Promise<{ ok: boolean; error?: string }>;
  cancelListing: (foodId: number) => Promise<{ ok: boolean; error?: string }>;
  claimFood: (
    foodId: number,
    qtyKg: number
  ) => Promise<{ ok: boolean; error?: string; claim?: Claim }>;
  confirmPickup: (pickupCode: string) => Promise<{ ok: boolean; error?: string; claim?: Claim }>;
  setVerificationStatus: (
    kind: "PROVIDER" | "CLIENT",
    id: number,
    status: VerificationStatus
  ) => void;
  updateA11y: (patch: Partial<AccessibilitySettings>) => void;
  resetDemoData: () => void;
  getProviderById: (id: number) => Provider | undefined;
  getClientById: (id: number) => Client | undefined;
  getFoodById: (id: number) => FoodItem | undefined;
}

/** Matches the `zwe_ords_token` cookie's maxAge set by /api/auth/login. */
const API_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function isSessionExpired(session: SessionUser): boolean {
  return (
    session.source === "api" &&
    (typeof session.expires_at !== "number" || session.expires_at <= Date.now())
  );
}

/**
 * Restores a stored session. Oracle sessions from before the token moved into
 * the HttpOnly cookie (no `expires_at`) or past their expiry are dropped, and
 * any token left in old saved state is discarded.
 */
function restoreSession(stored: unknown): SessionUser | null {
  if (!stored || typeof stored !== "object") return null;
  const { token: _legacyToken, ...session } = stored as SessionUser & { token?: unknown };
  void _legacyToken;
  return isSessionExpired(session) ? null : session;
}

const ZweContext = createContext<ZweContextValue | null>(null);

export function ZweProvider({ children }: { children: React.ReactNode }) {
  const [providers, setProviders] = useState<Provider[]>(INITIAL_PROVIDERS);
  const [clients, setClients] = useState<Client[]>(INITIAL_CLIENTS);
  const [foodItems, setFoodItems] = useState<FoodItem[]>(INITIAL_FOOD_ITEMS);
  const [claims, setClaims] = useState<Claim[]>(INITIAL_CLAIMS);
  const [session, setSession] = useState<SessionUser | null>(null);
  const [a11y, setA11y] = useState<AccessibilitySettings>(DEFAULT_A11Y);
  const [hydrated, setHydrated] = useState(false);

  // Live Oracle data (not persisted; refetched on load)
  const [apiStatus, setApiStatus] = useState<"loading" | "live" | "offline">("loading");
  const [liveFood, setLiveFood] = useState<FoodItem[]>([]);
  const [liveProviders, setLiveProviders] = useState<Provider[]>([]);
  const [liveImpact, setLiveImpact] = useState<LiveImpact | null>(null);
  const [impactBreakdown, setImpactBreakdown] = useState<ImpactBreakdown | null>(null);
  const [apiClaims, setApiClaims] = useState<Claim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState<string | null>(null);
  const [providerListings, setProviderListings] = useState<FoodItem[]>([]);
  const [providerClaims, setProviderClaims] = useState<Claim[]>([]);
  const [providerDashboardLoading, setProviderDashboardLoading] = useState(false);
  const [providerDashboardError, setProviderDashboardError] = useState<string | null>(null);

  const isLive = apiStatus === "live";
  const demoMode = apiStatus === "offline";
  const isApiSession = session?.source === "api";

  // Connected to Oracle: drop any demo session left in localStorage
  useEffect(() => {
    if (isLive && session && session.source !== "api") setSession(null);
  }, [isLive, session]);
  const activeFood = isLive ? liveFood : foodItems;
  const setActiveFood = isLive ? setLiveFood : setFoodItems;

  // One shared request at a time (React dev mode runs effects twice)
  const inFlight = useRef<Promise<boolean> | null>(null);

  const loadLive = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    inFlight.current = (async () => {
      try {
        const [{ food, providers: derived }, impactRes] = await Promise.all([
          zweApi.listFood(),
          zweApi.impact(),
        ]);
        setLiveFood(food);
        setLiveProviders(derived);
        setLiveImpact(impactRes.summary);
        setImpactBreakdown(impactRes.breakdown);
        setApiStatus("live");
        return true;
      } catch (error) {
        console.error("Could not load live Oracle food and impact data:", error);
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  }, []);

  const refreshLiveData = useCallback(async () => {
    await loadLive();
  }, [loadLive]);

  // First load: retry a few times before falling back to demo data, because
  // Oracle can be slow to wake up or drop a connection.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const delay of [0, 2000, 5000]) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        if (cancelled) return;
        if (await loadLive()) return;
      }
      if (!cancelled) setApiStatus((prev) => (prev === "live" ? prev : "offline"));
    })();
    return () => {
      cancelled = true;
    };
  }, [loadLive]);

  // While offline, keep trying to reconnect in the background
  useEffect(() => {
    if (apiStatus !== "offline") return;
    const id = setInterval(() => {
      loadLive();
    }, 30_000);
    return () => clearInterval(id);
  }, [apiStatus, loadLive]);

  // Load the signed-in receiver's claims from Oracle
  const refreshMyClaims = useCallback(async () => {
    if (session?.source !== "api" || session.role !== "CLIENT") return;
    setClaimsLoading(true);
    setClaimsError(null);
    try {
      setApiClaims(await zweApi.myClaims(session.client_id ?? 0));
    } catch (error) {
      console.error("Could not load receiver claims from Oracle:", error);
      setClaimsError(
        error instanceof Error ? error.message : "Your saved claims could not be loaded."
      );
    } finally {
      setClaimsLoading(false);
    }
  }, [session]);

  const refreshMyProviderDashboard = useCallback(async () => {
    if (session?.source !== "api" || session.role !== "PROVIDER") {
      setProviderListings([]);
      setProviderClaims([]);
      setProviderDashboardError(null);
      setProviderDashboardLoading(false);
      return;
    }

    setProviderDashboardLoading(true);
    setProviderDashboardError(null);
    try {
      const dashboard = await zweApi.providerDashboard();
      setProviderListings(dashboard.listings);
      setProviderClaims(dashboard.claims);
    } catch (error) {
      console.error("Could not load provider dashboard from Oracle:", error);
      setProviderDashboardError(
        error instanceof Error
          ? error.message
          : "Your provider listings and claims could not be loaded."
      );
    } finally {
      setProviderDashboardLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (!isApiSession) {
      setApiClaims([]);
      setClaimsError(null);
      setClaimsLoading(false);
      return;
    }
    void refreshMyClaims();
  }, [isApiSession, refreshMyClaims]);

  useEffect(() => {
    if (session?.source === "api" && session.role === "PROVIDER") {
      void refreshMyProviderDashboard();
    } else {
      setProviderListings([]);
      setProviderClaims([]);
      setProviderDashboardError(null);
      setProviderDashboardLoading(false);
    }
  }, [session?.source, session?.role, refreshMyProviderDashboard]);

  // Hydrate from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.providers) setProviders(parsed.providers);
        if (parsed.clients) setClients(parsed.clients);
        if (parsed.foodItems) setFoodItems(parsed.foodItems);
        if (parsed.claims) setClaims(parsed.claims);
        if (parsed.session !== undefined) setSession(restoreSession(parsed.session));
      }
      const rawA11y = localStorage.getItem(A11Y_STORAGE_KEY);
      if (rawA11y) {
        setA11y({ ...DEFAULT_A11Y, ...JSON.parse(rawA11y) });
      }
    } catch {
      // Ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  // Persist app state
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ providers, clients, foodItems, claims, session })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [providers, clients, foodItems, claims, session, hydrated]);

  // Apply accessibility classes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("a11y-high-contrast", a11y.highContrast);
    root.classList.toggle("a11y-text-lg", a11y.textSize === "lg");
    root.classList.toggle("a11y-text-xl", a11y.textSize === "xl");
    root.classList.toggle("a11y-dyslexia", a11y.dyslexiaMode);
    root.classList.toggle("a11y-reduced-motion", a11y.reducedMotion);

    if (hydrated) {
      try {
        localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(a11y));
      } catch {
        // Ignore
      }
    }
  }, [a11y, hydrated]);

  // Live impact counters — ONLY COLLECTED claims count (Decision 4)
  const localImpact = useMemo(() => {
    const collected = claims.filter((c) => c.status === "COLLECTED");
    const kgDiverted =
      Math.round(collected.reduce((sum, c) => sum + c.qty_kg, 0) * 10) / 10;
    const mealsProvided = Math.round(kgDiverted / IMPACT_ASSUMPTIONS.kg_per_meal);
    const co2eAvoided =
      Math.round(kgDiverted * IMPACT_ASSUMPTIONS.co2e_kg_per_kg * 10) / 10;
    return {
      kgDiverted,
      mealsProvided,
      co2eAvoided,
      collections: collected.length,
    };
  }, [claims]);

  const impact = isLive && liveImpact ? liveImpact : localImpact;

  const loginAsDemo = (email: string): { ok: boolean; error?: string; redirect?: string } => {
    if (!demoMode) return { ok: false, error: LIVE_ONLY_MSG };
    const normalized = email.trim().toLowerCase();
    const provider = providers.find((p) => p.email.toLowerCase() === normalized);
    if (provider) {
      if (provider.verification_status !== "VERIFIED") {
        return {
          ok: false,
          error: `Provider account "${provider.business_name}" is currently ${provider.verification_status}. An Admin must verify it first.`,
        };
      }
      setSession({
        source: "demo",
        role: "PROVIDER",
        email: provider.email,
        name: provider.business_name,
        provider_id: provider.provider_id,
        profile_image_url: provider.profile_image_url,
        latitude: provider.latitude,
        longitude: provider.longitude,
      });
      return { ok: true, redirect: "/provider" };
    }

    const client = clients.find((c) => c.email.toLowerCase() === normalized);
    if (client) {
      if (client.verification_status !== "VERIFIED") {
        return {
          ok: false,
          error: `Client account "${client.org_name}" is currently ${client.verification_status}. An Admin must verify it first.`,
        };
      }
      setSession({
        source: "demo",
        role: "CLIENT",
        email: client.email,
        name: client.org_name,
        client_id: client.client_id,
        profile_image_url: client.profile_image_url,
        latitude: client.latitude,
        longitude: client.longitude,
      });
      return { ok: true, redirect: "/client" };
    }

    return {
      ok: false,
      error: "Account not found. Choose one of the demo accounts or sign up below.",
    };
  };

  const logout = useCallback(() => {
    setSession(null);
    setApiClaims([]);
    setClaimsError(null);
    setClaimsLoading(false);
    void fetch("/api/auth/logout", { method: "POST" }).catch((error: unknown) => {
      console.error("Could not clear the server sign-in session:", error);
    });
  }, []);

  const updateProfilePhoto = async (profileImageBase64: string) => {
    if (
      !session ||
      session.source !== "api" ||
      (session.role !== "PROVIDER" && session.role !== "CLIENT")
    ) {
      return {
        ok: false,
        error: "Sign in with a provider or client account to update its profile photo.",
      };
    }

    try {
      const response = await fetch("/api/profile/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileImageBase64,
          profileImageContentType: "image/jpeg",
        }),
      });
      const result: unknown = await response.json();
      const profileImageUrl =
        typeof result === "object" &&
        result !== null &&
        "profileImageUrl" in result &&
        typeof result.profileImageUrl === "string"
          ? result.profileImageUrl
          : null;
      if (
        !response.ok ||
        profileImageUrl === null
      ) {
        if (response.status === 401 || response.status === 403) logout();
        const message =
          typeof result === "object" &&
          result !== null &&
          "message" in result &&
          typeof result.message === "string"
            ? result.message
            : "Oracle could not update your profile photo.";
        return { ok: false, error: message };
      }

      setSession((current) =>
        current ? { ...current, profile_image_url: profileImageUrl } : current
      );
      return { ok: true, profileImageUrl };
    } catch (error) {
      console.error("Profile photo update request failed:", error);
      return { ok: false, error: "Could not reach Oracle to update your profile photo." };
    }
  };

  const getMyProfile = useCallback(async (): Promise<OwnProfile> => {
    if (!session || (session.role !== "PROVIDER" && session.role !== "CLIENT")) {
      throw new Error("Sign in with a provider or client account to edit your profile.");
    }

    if (session.source === "api") {
      try {
        return await zweApi.myProfile();
      } catch (error) {
        if (error instanceof ZweApiError && [401, 403, 404].includes(error.status)) {
          logout();
        }
        throw error;
      }
    }

    if (session.role === "PROVIDER" && session.provider_id) {
      const provider =
        liveProviders.find((item) => item.provider_id === session.provider_id) ??
        providers.find((item) => item.provider_id === session.provider_id);
      if (!provider) throw new Error("Could not find this provider profile.");
      return {
        role: "PROVIDER",
        name: provider.business_name,
        contactName: provider.contact_person ?? "",
        phone: provider.phone ?? "",
        address: provider.address,
        latitude: provider.latitude,
        longitude: provider.longitude,
        profileImageUrl: provider.profile_image_url ?? null,
      };
    }

    if (session.role === "CLIENT" && session.client_id) {
      const client = clients.find((item) => item.client_id === session.client_id);
      if (!client) throw new Error("Could not find this client profile.");
      return {
        role: "CLIENT",
        name: client.org_name,
        contactName: client.contact_person ?? "",
        phone: client.phone ?? "",
        address: client.address,
        latitude: client.latitude,
        longitude: client.longitude,
        profileImageUrl: client.profile_image_url ?? null,
      };
    }

    throw new Error("Could not find this account profile.");
  }, [clients, liveProviders, logout, providers, session]);

  const updateMyProfile = useCallback(async (profile: OwnProfileInput) => {
    if (!session || (session.role !== "PROVIDER" && session.role !== "CLIENT")) {
      return { ok: false, error: "Sign in with a provider or client account to edit your profile." };
    }

    try {
      let updated: OwnProfile;
      if (session.source === "api") {
        updated = await zweApi.updateMyProfile(profile);
      } else {
        const role = session.role;
        updated = {
          ...profile,
          role,
          profileImageUrl: session.profile_image_url ?? null,
        };
      }

      if (session.role === "PROVIDER" && session.provider_id) {
        const providerPatch = {
          business_name: updated.name,
          contact_person: updated.contactName,
          phone: updated.phone,
          address: updated.address,
          latitude: updated.latitude,
          longitude: updated.longitude,
        };
        setProviders((previous) =>
          previous.map((item) =>
            item.provider_id === session.provider_id ? { ...item, ...providerPatch } : item
          )
        );
        setLiveProviders((previous) =>
          previous.map((item) =>
            item.provider_id === session.provider_id ? { ...item, ...providerPatch } : item
          )
        );
      } else if (session.client_id) {
        const clientPatch = {
          org_name: updated.name,
          contact_person: updated.contactName,
          phone: updated.phone,
          address: updated.address,
          latitude: updated.latitude,
          longitude: updated.longitude,
        };
        setClients((previous) =>
          previous.map((item) =>
            item.client_id === session.client_id ? { ...item, ...clientPatch } : item
          )
        );
      }

      setSession((current) =>
        current
          ? {
              ...current,
              name: updated.name,
              contact_name: updated.contactName,
              phone: updated.phone,
              address: updated.address,
              latitude: updated.latitude,
              longitude: updated.longitude,
            }
          : current
      );
      return { ok: true };
    } catch (error) {
      if (error instanceof ZweApiError && [401, 403, 404].includes(error.status)) {
        logout();
      }
      console.error("Could not update own profile:", error);
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not update your profile.",
      };
    }
  }, [logout, session]);

  const updateMyPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (
        !session ||
        session.source !== "api" ||
        (session.role !== "PROVIDER" && session.role !== "CLIENT")
      ) {
        return {
          ok: false,
          error: "Sign in to your active provider or client account to change its password.",
        };
      }
      if (!isLive) {
        return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
      }
      if (newPassword.length < 8 || newPassword.length > 4000) {
        return { ok: false, error: "Your new password must be 8-4000 characters long." };
      }
      if (currentPassword === newPassword) {
        return { ok: false, error: "Choose a new password different from your current one." };
      }

      try {
        const response = await fetch("/api/profile/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const result: unknown = await response.json();
        const message =
          typeof result === "object" &&
          result !== null &&
          "message" in result &&
          typeof result.message === "string"
            ? result.message
            : "Could not update your password.";
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) logout();
          return { ok: false, error: message };
        }
        if (
          typeof result !== "object" ||
          result === null ||
          !("success" in result) ||
          result.success !== true
        ) {
          return { ok: false, error: "Oracle returned an invalid password update response." };
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Could not reach Oracle to update your password.",
        };
      }
    },
    [isLive, logout, session]
  );

  /** Turns an Oracle login (or register) response into a session. */
  const startApiSession = (res: ApiLogin, email: string) => {
    const account = res.accountStatus?.toUpperCase();
    if (account && BLOCKED_ACCOUNT.includes(account)) {
      return {
        ok: false,
        error:
          account === "PENDING"
            ? "This account is pending. An Admin must verify it before you can sign in."
            : `This account is ${account.toLowerCase()}.`,
      };
    }
    const verification = res.verificationStatus?.toUpperCase();
    if (res.role !== "ADMIN" && verification && BLOCKED_VERIFICATION.includes(verification)) {
      return {
        ok: false,
        error: `This account is ${verification.toLowerCase()}. An Admin must verify it first.`,
      };
    }
    if (res.role === "PUBLIC") {
      return { ok: false, error: "This account has no Provider, Client or Admin role yet." };
    }
    const provider =
      res.providerId != null ? liveProviders.find((p) => p.provider_id === res.providerId) : undefined;
    setSession({
      source: "api",
      expires_at: Date.now() + API_SESSION_TTL_MS,
      role: res.role,
      email,
      name: res.name || provider?.business_name || email.split("@")[0],
      profile_image_url: res.profileImageUrl,
      provider_id: res.providerId,
      client_id: res.clientId,
      latitude: provider?.latitude,
      longitude: provider?.longitude,
    });
    const redirect =
      res.role === "ADMIN" ? "/admin" : res.role === "PROVIDER" ? "/provider" : "/client";
    return { ok: true, redirect };
  };

  /** Real sign-in against Oracle `auth/login`. */
  const loginWithPassword = async (
    email: string,
    password: string,
    expectedRole?: "PROVIDER" | "CLIENT"
  ) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      return { ok: false, error: "Enter your email and password." };
    }
    try {
      const apiRole = expectedRole === "CLIENT" ? "RECEIVER" : expectedRole === "PROVIDER" ? "PROVIDER" : undefined;
      const res = await zweApi.login(normalized, password, apiRole);
      if (expectedRole && res.role !== expectedRole) {
        return {
          ok: false,
          error: `This email belongs to a ${res.role === "ADMIN" ? "Admin" : res.role} account.`,
        };
      }
      return startApiSession(res, normalized);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Sign-in failed." };
    }
  };

  const loginWithAdminPassword = async (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      return { ok: false, error: "Enter your admin email and password." };
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, password, expectedRole: "ADMIN" }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "message" in result &&
          typeof result.message === "string"
            ? result.message
            : "Admin sign-in failed.";
        return { ok: false, error: message };
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("success" in result) ||
        result.success !== true ||
        !("role" in result) ||
        result.role !== "ADMIN" ||
        !("email" in result) ||
        typeof result.email !== "string"
      ) {
        return { ok: false, error: "Oracle returned an invalid admin sign-in response." };
      }
      if (
        "accountStatus" in result &&
        typeof result.accountStatus === "string" &&
        result.accountStatus !== "ACTIVE"
      ) {
        return { ok: false, error: "This admin account is not active." };
      }

      setSession({
        source: "api",
        role: "ADMIN",
        email: result.email,
        name:
          "name" in result && typeof result.name === "string"
            ? result.name
            : "Administrator",
      });
      return { ok: true, redirect: "/admin" };
    } catch (error) {
      console.error("Admin sign-in request failed:", error);
      return { ok: false, error: "Could not reach the Oracle sign-in service. Try again." };
    }
  };

  const registerAccount = async (
    input: RegisterInput
  ): Promise<{ ok: boolean; message: string; redirect?: string }> => {
    const normalized = input.email.trim().toLowerCase();

    if (!demoMode) {
      try {
        const res = await zweApi.register({
          accountType: input.accountType,
          name: input.name.trim(),
          email: normalized,
          password: input.password ?? "",
          subType: input.subType,
          phone: input.phone.trim(),
          address: input.address.trim(),
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
        });
        return { ok: true, message: res.message };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : "Registration failed.",
        };
      }
    }

    const exists =
      providers.some((p) => p.email.toLowerCase() === normalized) ||
      clients.some((c) => c.email.toLowerCase() === normalized);
    if (exists) {
      return { ok: false, message: "An account with this email already exists." };
    }

    if (input.accountType === "PROVIDER") {
      const nextId = Math.max(0, ...providers.map((p) => p.provider_id)) + 1;
      const newProv: Provider = {
        provider_id: nextId,
        business_name: input.name.trim(),
        business_type: (input.subType as Provider["business_type"]) || "OTHER",
        email: normalized,
        phone: input.phone.trim(),
        address: input.address.trim() || "Port Louis, Mauritius",
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        verification_status: "PENDING",
        created_at: new Date().toISOString(),
      };
      setProviders((prev) => [newProv, ...prev]);
    } else {
      const nextId = Math.max(0, ...clients.map((c) => c.client_id)) + 1;
      const newClient: Client = {
        client_id: nextId,
        org_name: input.name.trim(),
        client_type: (input.subType as Client["client_type"]) || "NGO",
        email: normalized,
        phone: input.phone.trim(),
        address: input.address.trim() || "Port Louis, Mauritius",
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        verification_status: "PENDING",
        created_at: new Date().toISOString(),
      };
      setClients((prev) => [newClient, ...prev]);
    }

    return {
      ok: true,
      message:
        "Registration submitted as PENDING. Switch to Admin to verify and activate this account.",
    };
  };

  const createListing = async (input: NewListingInput) => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can create listings." };
    }
    if (session.source === "api" && !isLive) {
      return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
    }
    if (isLive && session.source !== "api") {
      return { ok: false, error: "The demo session is no longer available. Sign in again." };
    }
    if (session.source === "api") {
      if (isSessionExpired(session)) return { ok: false, error: "Your sign-in session has expired. Sign in again." };
      if (input.unit === "item") {
        return { ok: false, error: "Live Oracle listings currently support quantities in kilograms." };
      }
      try {
        await zweApi.createListing({
          food_name: input.food_name.trim(),
          description: input.description.trim(),
          category: input.category,
          image_url: input.image_url,
          image_base64: input.image_base64,
          quantity_kg: input.qty_total_kg,
          listing_type: input.listing_type,
          price_per_kg: input.listing_type === "FREE" ? 0 : input.price_per_kg_rs,
          allergens: input.allergens?.trim() || "None specified",
          pickup_address: input.pickup_address.trim(),
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          pickup_deadline: input.pickup_deadline,
        });
        await refreshLiveData();
        await refreshMyProviderDashboard();
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Could not publish the listing.",
        };
      }
    }
    const unit = input.unit || "kg";
    if (input.qty_total_kg <= 0) {
      return { ok: false, error: `Quantity must be greater than 0 ${unit === "item" ? "items" : "kg"}.` };
    }
    if (input.listing_type === "DISCOUNTED" && input.price_per_kg_rs <= 0) {
      return { ok: false, error: `Discounted listings require a price above Rs 0/${unit}.` };
    }

    const nextId = Math.max(0, ...activeFood.map((f) => f.food_id)) + 1;
    const food: FoodItem = {
      food_id: nextId,
      provider_id: session.provider_id,
      food_name: input.food_name.trim(),
      description: input.description.trim(),
      category: input.category,
      qty_total_kg: Number(input.qty_total_kg),
      qty_left_kg: Number(input.qty_total_kg),
      unit,
      listing_type: input.listing_type,
      price_per_kg_rs: input.listing_type === "FREE" ? 0 : Number(input.price_per_kg_rs),
      allergens: input.allergens?.trim() || "None specified",
      best_before: input.best_before || undefined,
      pickup_address: input.pickup_address.trim(),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      pickup_deadline: input.pickup_deadline,
      image_url: input.image_url,
      status: "AVAILABLE",
      created_at: new Date().toISOString(),
    };

    setActiveFood((prev) => [food, ...prev]);
    return { ok: true, food };
  };

  const updateListing = async (
    foodId: number,
    patch: UpdateListingInput
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can edit listings." };
    }
    if (session.source === "api" && !isLive) {
      return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
    }
    if (isLive && session.source !== "api") {
      return { ok: false, error: "The demo session is no longer available. Sign in again." };
    }
    const listingSource = session.source === "api" ? providerListings : activeFood;
    const existing = listingSource.find(
      (f) => f.food_id === foodId && f.provider_id === session.provider_id
    );
    if (!existing) {
      return { ok: false, error: "Listing not found." };
    }
    const nextType = patch.listing_type ?? existing.listing_type;
    const nextPrice =
      nextType === "FREE" ? 0 : Number(patch.price_per_kg_rs ?? existing.price_per_kg_rs);
    if (nextType === "DISCOUNTED" && nextPrice <= 0) {
      return { ok: false, error: "Discounted listings require a price above Rs 0/kg." };
    }

    if (session.source === "api") {
      if (isSessionExpired(session)) {
        return { ok: false, error: "Your sign-in session has expired. Sign in again." };
      }
      if (patch.unit === "item") {
        return { ok: false, error: "Live Oracle listings currently support quantities in kilograms." };
      }

      const categories: Record<FoodCategory, string> = {
        COOKED_MEALS: "COOKED_MEALS",
        BAKERY: "BAKERY",
        FRUIT_VEG: "FRUITS_VEGETABLES",
        PACKAGED: "PACKAGED_FOOD",
        DAIRY: "DAIRY",
        OTHER: "OTHER",
      };
      try {
        await zweApi.updateProviderListing(foodId, {
          food_name: patch.food_name ?? existing.food_name,
          food_category: categories[patch.category ?? existing.category],
          description: patch.description ?? existing.description,
          listing_type: nextType,
          price_per_kg: nextPrice,
          allergens: patch.allergens ?? existing.allergens ?? "None specified",
          collection_address: patch.pickup_address ?? existing.pickup_address,
          latitude: patch.latitude === undefined ? existing.latitude ?? null : patch.latitude,
          longitude: patch.longitude === undefined ? existing.longitude ?? null : patch.longitude,
          ...(patch.image_base64
            ? {
                food_image_base64: patch.image_base64,
                food_image_content_type: "image/jpeg" as const,
              }
            : patch.image_url !== undefined
              ? { food_image_url: patch.image_url || null }
              : {}),
        });
        await Promise.all([refreshLiveData(), refreshMyProviderDashboard()]);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Could not update listing.",
        };
      }
    }

    setActiveFood((prev) =>
      prev.map((f) =>
        f.food_id === foodId
          ? {
              ...f,
              ...patch,
              image_url: patch.image_base64
                ? `data:image/jpeg;base64,${patch.image_base64}`
                : patch.image_url === undefined
                  ? existing.image_url
                  : patch.image_url || undefined,
              listing_type: nextType,
              price_per_kg_rs: nextPrice,
            }
          : f
      )
    );
    return { ok: true };
  };

  const cancelListing = async (foodId: number): Promise<{ ok: boolean; error?: string }> => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can cancel listings." };
    }
    if (session.source === "api" && !isLive) {
      return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
    }
    if (isLive && session.source !== "api") {
      return { ok: false, error: "The demo session is no longer available. Sign in again." };
    }
    if (session.source === "api") {
      if (isSessionExpired(session)) {
        return { ok: false, error: "Your sign-in session has expired. Sign in again." };
      }
      try {
        await zweApi.cancelProviderListing(foodId);
        await Promise.all([refreshLiveData(), refreshMyProviderDashboard()]);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Could not cancel listing.",
        };
      }
    }
    const listing = activeFood.find(
      (item) => item.food_id === foodId && item.provider_id === session.provider_id
    );
    if (!listing) {
      return { ok: false, error: "Listing not found or not owned by this provider." };
    }
    setActiveFood((prev) =>
      prev.map((f) => (f.food_id === foodId ? { ...f, status: "CANCELLED" } : f))
    );
    return { ok: true };
  };

  const claimFood = async (
    foodId: number,
    qtyKg: number
  ): Promise<{ ok: boolean; error?: string; claim?: Claim }> => {
    if (!session || session.role !== "CLIENT" || !session.client_id) {
      return { ok: false, error: "Please log in as a verified Client to claim food." };
    }
    if (session.source === "api" && !isLive) {
      return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
    }
    if (isLive && session.source !== "api") {
      return { ok: false, error: "The demo session is no longer available. Sign in again." };
    }
    const food = activeFood.find((f) => f.food_id === foodId);
    if (
      !food ||
      food.status !== "AVAILABLE" ||
      new Date(food.pickup_deadline).getTime() <= Date.now()
    ) {
      return { ok: false, error: "This listing is no longer available." };
    }
    if (
      !Number.isFinite(qtyKg) ||
      qtyKg <= 0 ||
      (food.unit === "item" && !Number.isInteger(qtyKg))
    ) {
      return {
        ok: false,
        error:
          food.unit === "item"
            ? "Enter a whole number of items."
            : "Enter a valid quantity in kilograms.",
      };
    }
    const normalizedQty =
      food.unit === "item" ? qtyKg : Math.round(qtyKg * 1000) / 1000;
    if (normalizedQty <= 0 || normalizedQty > food.qty_left_kg) {
      const unitLabel = food.unit === "item" ? "items" : "kg";
      return { ok: false, error: `Only ${food.qty_left_kg} ${unitLabel} left.` };
    }

    if (session.source === "api") {
      if (isSessionExpired(session)) {
        return { ok: false, error: "Your sign-in session has expired. Sign in again." };
      }
      try {
        const res = await zweApi.claim(foodId, normalizedQty);
        const claim: Claim = {
          claim_id: res.claim_id,
          food_id: foodId,
          client_id: session.client_id,
          qty_kg: normalizedQty,
          pickup_code: res.pickup_code,
          status: "RESERVED",
          claimed_at: new Date().toISOString(),
          food_name: food.food_name,
          pickup_address: food.pickup_address,
          pickup_deadline: food.pickup_deadline,
        };
        setApiClaims((prev) => [claim, ...prev.filter((c) => c.claim_id !== claim.claim_id)]);
        refreshLiveData();
        refreshMyClaims();
        return { ok: true, claim };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Claim failed." };
      }
    }

    const nextId = Math.max(0, ...claims.map((c) => c.claim_id)) + 1;
    const claim: Claim = {
      claim_id: nextId,
      food_id: foodId,
      client_id: session.client_id,
      qty_kg: normalizedQty,
      pickup_code: generatePickupCode(),
      status: "RESERVED",
      claimed_at: new Date().toISOString(),
    };

    const newLeft = Math.round((food.qty_left_kg - normalizedQty) * 1000) / 1000;
    setClaims((prev) => [claim, ...prev]);
    setActiveFood((prev) =>
      prev.map((f) =>
        f.food_id === foodId
          ? {
              ...f,
              qty_left_kg: newLeft,
              status: newLeft <= 0 ? "FULLY_CLAIMED" : "AVAILABLE",
            }
          : f
      )
    );

    return { ok: true, claim };
  };

  const confirmPickup = async (
    pickupCode: string
  ): Promise<{ ok: boolean; error?: string; claim?: Claim }> => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can confirm pickups." };
    }
    if (session.source === "api" && !isLive) {
      return { ok: false, error: LIVE_ORACLE_UNAVAILABLE_MSG };
    }
    if (isLive && session.source !== "api") {
      return { ok: false, error: "The demo session is no longer available. Sign in again." };
    }
    const clean = pickupCode.trim().toUpperCase();

    if (session.source === "api") {
      if (isSessionExpired(session)) {
        return { ok: false, error: "Your sign-in session has expired. Sign in again." };
      }
      try {
        await zweApi.confirmPickup(clean);
        await Promise.all([refreshLiveData(), refreshMyProviderDashboard()]);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Pickup confirmation failed." };
      }
    }

    const targetClaim = claims.find((c) => {
      if (c.pickup_code.toUpperCase() !== clean || c.status !== "RESERVED") return false;
      const food = activeFood.find((f) => f.food_id === c.food_id);
      return food?.provider_id === session.provider_id;
    });

    if (!targetClaim) {
      return {
        ok: false,
        error: "Code not found, already used, or not for your listings.",
      };
    }

    const updated: Claim = {
      ...targetClaim,
      status: "COLLECTED",
      collected_at: new Date().toISOString(),
    };

    setClaims((prev) =>
      prev.map((c) => (c.claim_id === targetClaim.claim_id ? updated : c))
    );
    return { ok: true, claim: updated };
  };

  const setVerificationStatus = (
    kind: "PROVIDER" | "CLIENT",
    id: number,
    status: VerificationStatus
  ) => {
    if (kind === "PROVIDER") {
      setProviders((prev) =>
        prev.map((p) => (p.provider_id === id ? { ...p, verification_status: status } : p))
      );
    } else {
      setClients((prev) =>
        prev.map((c) => (c.client_id === id ? { ...c, verification_status: status } : c))
      );
    }
  };

  const updateA11y = (patch: Partial<AccessibilitySettings>) => {
    setA11y((prev) => ({ ...prev, ...patch }));
  };

  const resetDemoData = () => {
    setProviders(INITIAL_PROVIDERS);
    setClients(INITIAL_CLIENTS);
    setFoodItems(INITIAL_FOOD_ITEMS);
    setClaims(INITIAL_CLAIMS);
    setSession(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  // Live providers win over demo ones that share an id
  const activeProviders = useMemo(() => {
    if (!isLive) return providers;
    const liveIds = new Set(liveProviders.map((p) => p.provider_id));
    return [...liveProviders, ...providers.filter((p) => !liveIds.has(p.provider_id))];
  }, [isLive, liveProviders, providers]);
  const activeClaims = isApiSession ? apiClaims : claims;

  const getProviderById = (id: number) => activeProviders.find((p) => p.provider_id === id);
  const getClientById = (id: number) => clients.find((c) => c.client_id === id);
  const getFoodById = (id: number) => activeFood.find((f) => f.food_id === id);

  return (
    <ZweContext.Provider
      value={{
        providers: activeProviders,
        clients,
        foodItems: activeFood,
        claims: activeClaims,
        claimsLoading,
        claimsError,
        refreshMyClaims,
        providerListings,
        providerClaims,
        providerDashboardLoading,
        providerDashboardError,
        refreshMyProviderDashboard,
        session,
        a11y,
        impact,
        apiStatus,
        impactBreakdown,
        refreshLiveData,
        demoMode,
        loginAsDemo,
        loginWithPassword,
        loginWithAdminPassword,
        updateProfilePhoto,
        getMyProfile,
        updateMyProfile,
        updateMyPassword,
        logout,
        registerAccount,
        createListing,
        updateListing,
        cancelListing,
        claimFood,
        confirmPickup,
        setVerificationStatus,
        updateA11y,
        resetDemoData,
        getProviderById,
        getClientById,
        getFoodById,
      }}
    >
      {children}
    </ZweContext.Provider>
  );
}

export function useZwe() {
  const ctx = useContext(ZweContext);
  if (!ctx) throw new Error("useZwe must be used inside ZweProvider");
  return ctx;
}

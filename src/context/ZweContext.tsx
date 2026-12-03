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
import { zweApi, ApiLogin, ImpactBreakdown, LiveImpact } from "@/lib/zweApi";

const STORAGE_KEY = "zwe_state_v1";
const A11Y_STORAGE_KEY = "zwe_a11y_v1";

function hoursFromNow(h: number): string {
  return new Date(Date.now() + h * 3600 * 1000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
}

const INITIAL_PROVIDERS: Provider[] = [
  {
    provider_id: 1,
    business_name: "Demo Beach Hotel",
    business_type: "HOTEL",
    contact_person: "Rajesh Moorthy",
    email: "hotel@demo.example",
    phone: "+230 263 4100",
    address: "Royal Road, Grand Baie",
    latitude: -20.0126,
    longitude: 57.5805,
    verification_status: "VERIFIED",
    created_at: daysAgo(45),
  },
  {
    provider_id: 2,
    business_name: "Demo Bakery",
    business_type: "BAKERY",
    contact_person: "Claire Laurent",
    email: "bakery@demo.example",
    phone: "+230 674 2290",
    address: "St Jean Road, Curepipe",
    latitude: -20.3178,
    longitude: 57.5207,
    verification_status: "VERIFIED",
    created_at: daysAgo(30),
  },
  {
    provider_id: 3,
    business_name: "Island Fresh Market",
    business_type: "SUPERMARKET",
    contact_person: "Devika Ramgoolam",
    email: "market@demo.example",
    phone: "+230 465 8811",
    address: "Bagatelle, Moka",
    latitude: -20.2236,
    longitude: 57.4975,
    verification_status: "VERIFIED",
    created_at: daysAgo(20),
  },
  {
    provider_id: 4,
    business_name: "Flic-en-Flac Coastal Bistro",
    business_type: "RESTAURANT",
    contact_person: "Jean-Marc Noel",
    email: "bistro@demo.example",
    phone: "+230 453 1904",
    address: "Coastal Road, Flic-en-Flac",
    latitude: -20.2756,
    longitude: 57.3694,
    verification_status: "PENDING",
    created_at: daysAgo(1),
  },
];

const INITIAL_CLIENTS: Client[] = [
  {
    client_id: 1,
    org_name: "Demo Community Kitchen",
    client_type: "COMMUNITY_KITCHEN",
    contact_person: "Amina Peerbocus",
    email: "kitchen@demo.example",
    phone: "+230 243 5510",
    address: "Pamplemousses",
    latitude: -20.1006,
    longitude: 57.5754,
    verification_status: "VERIFIED",
    created_at: daysAgo(40),
  },
  {
    client_id: 2,
    org_name: "Demo Shelter",
    client_type: "SHELTER",
    contact_person: "Samuel Joseph",
    email: "shelter@demo.example",
    phone: "+230 212 9044",
    address: "Port Louis",
    latitude: -20.1609,
    longitude: 57.5012,
    verification_status: "VERIFIED",
    created_at: daysAgo(35),
  },
  {
    client_id: 3,
    org_name: "Curepipe Solidarity NGO",
    client_type: "NGO",
    contact_person: "Nadia Boodoo",
    email: "ngo@demo.example",
    phone: "+230 670 3312",
    address: "Curepipe",
    latitude: -20.3167,
    longitude: 57.5167,
    verification_status: "PENDING",
    created_at: daysAgo(2),
  },
];

const INITIAL_FOOD_ITEMS: FoodItem[] = [
  {
    food_id: 1,
    provider_id: 1,
    food_name: "Buffet surplus: mixed hot dishes",
    description:
      "Freshly prepared hotel lunch buffet trays (vegetable curry, basmati rice, grilled fish). Kept hot in sealed gastronorm trays.",
    category: "COOKED_MEALS",
    qty_total_kg: 20,
    qty_left_kg: 20,
    listing_type: "FREE",
    price_per_kg_rs: 0,
    allergens: "Fish, may contain traces of nuts",
    best_before: new Date().toISOString().slice(0, 10),
    pickup_address: "Service Gate B, Demo Beach Hotel, Grand Baie",
    pickup_deadline: hoursFromNow(5),
    status: "AVAILABLE",
    created_at: hoursFromNow(-1),
  },
  {
    food_id: 2,
    provider_id: 2,
    food_name: "Day-end bread and pastries",
    description:
      "Assorted baguettes, wholewheat loaves, croissants, and pain au chocolat baked this morning.",
    category: "BAKERY",
    qty_total_kg: 8,
    qty_left_kg: 8,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 80,
    allergens: "Gluten, dairy, eggs",
    best_before: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    pickup_address: "Demo Bakery, St Jean Road, Curepipe",
    pickup_deadline: hoursFromNow(4),
    status: "AVAILABLE",
    created_at: hoursFromNow(-2),
  },
  {
    food_id: 3,
    provider_id: 3,
    food_name: "Seasonal island produce crates",
    description:
      "Slightly blemished but fresh tomatoes, carrots, leafy greens, bananas, and papayas ready for community kitchens.",
    category: "FRUIT_VEG",
    qty_total_kg: 18,
    qty_left_kg: 12,
    listing_type: "FREE",
    price_per_kg_rs: 0,
    allergens: "None",
    best_before: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    pickup_address: "Loading Bay 2, Island Fresh Market, Moka",
    pickup_deadline: hoursFromNow(7),
    status: "AVAILABLE",
    created_at: hoursFromNow(-3),
  },
  {
    food_id: 4,
    provider_id: 3,
    food_name: "Short-dated yoghurt & milk packs",
    description:
      "Chilled UHT milk cartons and natural yoghurt tubs with 2 days remaining before best-before date.",
    category: "DAIRY",
    qty_total_kg: 10,
    qty_left_kg: 10,
    listing_type: "DISCOUNTED",
    price_per_kg_rs: 65,
    allergens: "Milk / Dairy",
    best_before: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    pickup_address: "Cold Store Counter, Island Fresh Market, Moka",
    pickup_deadline: hoursFromNow(6),
    status: "AVAILABLE",
    created_at: hoursFromNow(-1.5),
  },
];

const INITIAL_CLAIMS: Claim[] = [
  {
    claim_id: 1,
    food_id: 1,
    client_id: 1,
    qty_kg: 25,
    pickup_code: "ZWE84K2M",
    status: "COLLECTED",
    claimed_at: daysAgo(38),
    collected_at: daysAgo(38),
  },
  {
    claim_id: 2,
    food_id: 2,
    client_id: 2,
    qty_kg: 18,
    pickup_code: "ZWE91P4R",
    status: "COLLECTED",
    claimed_at: daysAgo(24),
    collected_at: daysAgo(24),
  },
  {
    claim_id: 3,
    food_id: 3,
    client_id: 1,
    qty_kg: 32,
    pickup_code: "ZWE73N6W",
    status: "COLLECTED",
    claimed_at: daysAgo(12),
    collected_at: daysAgo(12),
  },
  {
    claim_id: 4,
    food_id: 4,
    client_id: 2,
    qty_kg: 15,
    pickup_code: "ZWE52T9Q",
    status: "COLLECTED",
    claimed_at: daysAgo(4),
    collected_at: daysAgo(4),
  },
  {
    claim_id: 5,
    food_id: 3,
    client_id: 2,
    qty_kg: 6,
    pickup_code: "DEMO4829",
    status: "RESERVED",
    claimed_at: hoursFromNow(-1),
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
  pickup_deadline: string;
  image_url?: string;
}

interface RegisterInput {
  accountType: "PROVIDER" | "CLIENT";
  name: string;
  subType: string;
  email: string;
  phone: string;
  address: string;
  /** Required by Oracle `auth/register` (8+ characters). */
  password?: string;
}

const LIVE_ONLY_MSG =
  "Demo accounts are switched off while the app is connected to the live database. Sign in with your email and password.";
const NOT_IN_API_MSG =
  "This isn't connected to the database yet, so nothing was changed. Ask the backend team for a listings endpoint.";

/** Statuses the backend may send that should block sign-in. */
const BLOCKED_VERIFICATION = ["PENDING", "REJECTED", "SUSPENDED"];
const BLOCKED_ACCOUNT = ["PENDING", "SUSPENDED", "DISABLED", "LOCKED", "INACTIVE", "BLOCKED", "REJECTED"];

interface ZweContextValue {
  providers: Provider[];
  clients: Client[];
  foodItems: FoodItem[];
  claims: Claim[];
  session: SessionUser | null;
  a11y: AccessibilitySettings;
  impact: {
    kgDiverted: number;
    mealsProvided: number;
    co2eAvoided: number;
    collections: number;
  };
  /** "live" once the Oracle API answered; "offline" means local demo data. */
  apiStatus: "loading" | "live" | "offline";
  /** Per-category and monthly impact from the API (null in demo mode). */
  impactBreakdown: ImpactBreakdown | null;
  refreshLiveData: () => Promise<void>;
  /** True only when the API is unreachable and the local demo data is in use. */
  demoMode: boolean;
  loginAsDemo: (email: string) => { ok: boolean; error?: string };
  loginAsAdmin: (email: string) => { ok: boolean; error?: string };
  loginWithPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; redirect?: string }>;
  logout: () => void;
  registerAccount: (input: RegisterInput) => Promise<{ ok: boolean; message: string; redirect?: string }>;
  createListing: (input: NewListingInput) => { ok: boolean; error?: string; food?: FoodItem };
  updateListing: (
    foodId: number,
    patch: Partial<Omit<FoodItem, "food_id" | "provider_id" | "created_at">>
  ) => { ok: boolean; error?: string };
  cancelListing: (foodId: number) => { ok: boolean; error?: string };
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

  const isLive = apiStatus === "live";
  const demoMode = apiStatus === "offline";
  const isApiSession = session?.source === "api" && !!session.token;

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
          zweApi.impact().catch(() => null),
        ]);
        setLiveFood(food);
        setLiveProviders(derived);
        if (impactRes) {
          setLiveImpact(impactRes.summary);
          setImpactBreakdown(impactRes.breakdown);
        }
        setApiStatus("live");
        return true;
      } catch {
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
    if (session?.source !== "api" || !session.token || session.role !== "CLIENT") return;
    try {
      setApiClaims(await zweApi.myClaims(session.token, session.client_id ?? 0));
    } catch {
      // receiver/me/claims unavailable: keep the claims made this session
    }
  }, [session]);

  useEffect(() => {
    if (!isApiSession) {
      setApiClaims([]);
      return;
    }
    refreshMyClaims();
  }, [isApiSession, refreshMyClaims]);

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
        if (parsed.session !== undefined) setSession(parsed.session);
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

  const loginAsDemo = (email: string): { ok: boolean; error?: string } => {
    if (!demoMode) return { ok: false, error: LIVE_ONLY_MSG };
    const normalized = email.trim().toLowerCase();
    if (["admin@zerowaste.mu", "admin", "aman", "tooshar"].includes(normalized)) {
      setSession({
        source: "demo",
        role: "ADMIN",
        email: "admin@zerowaste.mu",
        name: "Platform Admin",
      });
      return { ok: true };
    }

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
        latitude: provider.latitude,
        longitude: provider.longitude,
      });
      return { ok: true };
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
        latitude: client.latitude,
        longitude: client.longitude,
      });
      return { ok: true };
    }

    return {
      ok: false,
      error: "Account not found. Choose one of the demo accounts or sign up below.",
    };
  };

  const loginAsAdmin = (email: string): { ok: boolean; error?: string } => {
    if (!demoMode) return { ok: false, error: LIVE_ONLY_MSG };
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes("@")) {
      return { ok: false, error: "Please enter a valid admin email address." };
    }
    setSession({
      source: "demo",
      role: "ADMIN",
      email: normalized,
      name: "Platform Admin",
    });
    return { ok: true };
  };

  const logout = () => {
    setSession(null);
    setApiClaims([]);
  };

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
      token: res.token,
      role: res.role,
      email,
      name: res.name || provider?.business_name || email.split("@")[0],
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
  const loginWithPassword = async (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      return { ok: false, error: "Enter your email and password." };
    }
    try {
      const res = await zweApi.login(normalized, password);
      return startApiSession(res, normalized);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Sign-in failed." };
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
        });
        // If the backend signs the new account straight in, start the session
        if (res.login) {
          const started = startApiSession(res.login, normalized);
          if (started.ok) return { ok: true, message: res.message, redirect: started.redirect };
        }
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
        latitude: -20.1609,
        longitude: 57.5012,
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
        latitude: -20.1609,
        longitude: 57.5012,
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

  const createListing = (input: NewListingInput) => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can create listings." };
    }
    if (isLive) return { ok: false, error: NOT_IN_API_MSG };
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
      pickup_deadline: input.pickup_deadline,
      image_url: input.image_url,
      status: "AVAILABLE",
      created_at: new Date().toISOString(),
    };

    setActiveFood((prev) => [food, ...prev]);
    return { ok: true, food };
  };

  const updateListing = (
    foodId: number,
    patch: Partial<Omit<FoodItem, "food_id" | "provider_id" | "created_at">>
  ) => {
    if (!session || session.role !== "PROVIDER" || !session.provider_id) {
      return { ok: false, error: "Only verified providers can edit listings." };
    }
    if (isLive) return { ok: false, error: NOT_IN_API_MSG };
    const existing = activeFood.find(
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

    setActiveFood((prev) =>
      prev.map((f) =>
        f.food_id === foodId
          ? {
              ...f,
              ...patch,
              listing_type: nextType,
              price_per_kg_rs: nextPrice,
            }
          : f
      )
    );
    return { ok: true };
  };

  const cancelListing = (foodId: number): { ok: boolean; error?: string } => {
    if (isLive) return { ok: false, error: NOT_IN_API_MSG };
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
    const food = activeFood.find((f) => f.food_id === foodId);
    if (!food || food.status !== "AVAILABLE" || new Date(food.pickup_deadline) < new Date()) {
      return { ok: false, error: "This listing is no longer available." };
    }
    if (qtyKg <= 0 || qtyKg > food.qty_left_kg) {
      const unitLabel = food.unit === "item" ? "items" : "kg";
      return { ok: false, error: `Only ${food.qty_left_kg} ${unitLabel} left.` };
    }

    if (isApiSession && session.token) {
      try {
        const res = await zweApi.claim(session.token, foodId, Math.round(qtyKg * 100) / 100);
        const claim: Claim = {
          claim_id: res.claim_id,
          food_id: foodId,
          client_id: session.client_id,
          qty_kg: Math.round(qtyKg * 100) / 100,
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
      qty_kg: Math.round(qtyKg * 100) / 100,
      pickup_code: generatePickupCode(),
      status: "RESERVED",
      claimed_at: new Date().toISOString(),
    };

    const newLeft = Math.round((food.qty_left_kg - qtyKg) * 100) / 100;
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
    const clean = pickupCode.trim().toUpperCase();

    if (isApiSession && session.token) {
      try {
        await zweApi.confirmPickup(session.token, clean);
        refreshLiveData();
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
        session,
        a11y,
        impact,
        apiStatus,
        impactBreakdown,
        refreshLiveData,
        demoMode,
        loginAsDemo,
        loginAsAdmin,
        loginWithPassword,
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

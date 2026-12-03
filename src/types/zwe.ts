export type UserRole = "PUBLIC" | "PROVIDER" | "CLIENT" | "ADMIN";

export type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export type BusinessType =
  | "HOTEL"
  | "RESTAURANT"
  | "BAKERY"
  | "SUPERMARKET"
  | "CAFE"
  | "OTHER";

export type ClientType =
  | "NGO"
  | "CHARITY"
  | "SHELTER"
  | "COMMUNITY_KITCHEN"
  | "INDIVIDUAL";

export type FoodCategory =
  | "COOKED_MEALS"
  | "BAKERY"
  | "FRUIT_VEG"
  | "PACKAGED"
  | "DAIRY"
  | "OTHER";

export type ListingType = "FREE" | "DISCOUNTED";

export type QuantityUnit = "kg" | "item";

export type FoodStatus = "AVAILABLE" | "FULLY_CLAIMED" | "EXPIRED" | "CANCELLED";

export type ClaimStatus = "RESERVED" | "COLLECTED" | "CANCELLED" | "EXPIRED";

export interface Provider {
  provider_id: number;
  business_name: string;
  business_type: BusinessType;
  contact_person?: string;
  email: string;
  phone?: string;
  address: string;
  profile_image_url?: string;
  latitude: number | null;
  longitude: number | null;
  verification_status: VerificationStatus;
  created_at: string;
}

export interface Client {
  client_id: number;
  org_name: string;
  client_type: ClientType;
  contact_person?: string;
  email: string;
  phone?: string;
  address: string;
  profile_image_url?: string;
  latitude: number | null;
  longitude: number | null;
  verification_status: VerificationStatus;
  created_at: string;
}

export interface FoodItem {
  food_id: number;
  provider_id: number;
  food_name: string;
  description: string;
  category: FoodCategory;
  qty_total_kg: number;
  qty_left_kg: number;
  unit?: QuantityUnit;
  listing_type: ListingType;
  price_per_kg_rs: number;
  allergens?: string;
  best_before?: string;
  pickup_address: string;
  latitude?: number | null;
  longitude?: number | null;
  pickup_deadline: string; // ISO string (Mauritius UTC+4)
  image_url?: string;
  status: FoodStatus;
  created_at: string;
}

export interface Claim {
  claim_id: number;
  food_id: number;
  client_id: number;
  qty_kg: number;
  pickup_code: string;
  status: ClaimStatus;
  claimed_at: string;
  collected_at?: string;
  /** Snapshot fields returned by the Oracle API (`receiver/me/claims`). */
  food_name?: string;
  client_name?: string;
  provider_name?: string;
  pickup_address?: string;
  pickup_deadline?: string;
  total_price?: number;
  payment_status?: string;
}

export interface SessionUser {
  role: UserRole;
  email: string;
  name: string;
  contact_name?: string;
  phone?: string;
  address?: string;
  provider_id?: number;
  client_id?: number;
  latitude?: number | null;
  longitude?: number | null;
  profile_image_url?: string;
  /** "api" sessions came from Oracle `auth/login`; "demo" ones are local. */
  source?: "api" | "demo";
  /**
   * When the Oracle sign-in cookie expires (epoch ms). The token itself lives
   * only in the HttpOnly `zwe_ords_token` cookie, never in browser storage.
   */
  expires_at?: number;
}

export interface AccessibilitySettings {
  highContrast: boolean;
  textSize: "normal" | "lg" | "xl";
  dyslexiaMode: boolean;
  reducedMotion: boolean;
  autoSpeak: boolean;
}

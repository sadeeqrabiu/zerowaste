import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { models } from "oci-generativeaiagentruntime";
import { getAgentRuntimeClient } from "@/lib/oci-agent";
import { getOrdsApiUrl, isRecord } from "@/lib/ords-server";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

const SESSION_COOKIE = "zwe_assist_session";
const MAX_MESSAGE_LENGTH = 1000;
const MAX_FOOD_PAGES = 20;
const FOOD_PAGE_SIZE = 100;
const FOOD_CACHE_MS = 30_000;

// The assistant is public, and agent calls are billed to the OCI tenancy, so
// cap how often one visitor can use it (per server instance).
const perMinute = createRateLimiter(8, 60_000);
const perHour = createRateLimiter(60, 60 * 60_000);

interface PublicFoodListing {
  name: string;
  category: string;
  remainingKg: number;
  listingType: string;
  pricePerKg: number | null;
  currency: string;
  provider: string;
  address: string;
  deadline: string;
  allergens: string | null;
  safetyNotes: string | null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numeric(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Oracle public data request failed (${response.status}).`);
  }

  try {
    return await response.json();
  } catch {
    throw new Error("Oracle returned an unreadable public data response.");
  }
}

let foodCache: { expiresAt: number; listings: Promise<PublicFoodListing[]> } | null = null;

/** Listings are shared by every visitor, so reuse one fetch for a short while. */
function getOpenFoodListings(): Promise<PublicFoodListing[]> {
  if (foodCache && foodCache.expiresAt > Date.now()) return foodCache.listings;
  const listings = fetchOpenFoodListings();
  foodCache = { expiresAt: Date.now() + FOOD_CACHE_MS, listings };
  listings.catch(() => {
    if (foodCache?.listings === listings) foodCache = null;
  });
  return listings;
}

async function fetchOpenFoodListings(): Promise<PublicFoodListing[]> {
  const allRows: Record<string, unknown>[] = [];
  let offset = 0;

  for (let page = 0; page < MAX_FOOD_PAGES; page++) {
    const url = new URL(getOrdsApiUrl("food/"));
    url.searchParams.set("limit", String(FOOD_PAGE_SIZE));
    url.searchParams.set("offset", String(offset));
    const result = await getJson(url.toString());

    if (!isRecord(result) || !Array.isArray(result.items)) {
      throw new Error("Oracle returned an invalid food listings response.");
    }

    const rows = result.items.filter(isRecord);
    allRows.push(...rows);
    if (result.hasMore !== true) break;
    if (rows.length === 0) {
      throw new Error("Oracle returned an incomplete food listings response.");
    }
    offset += rows.length;

    if (page === MAX_FOOD_PAGES - 1) {
      throw new Error("The food listings response exceeded the supported page limit.");
    }
  }

  const now = Date.now();
  return allRows.flatMap((row) => {
    const status = text(row.listing_status)?.toUpperCase();
    const remainingKg = numeric(row.remaining_quantity_kg);
    const deadline = text(row.collection_deadline);
    if (!deadline) return [];
    const deadlineTime = Date.parse(deadline);
    if (
      (status !== "AVAILABLE" && status !== "PARTIALLY_CLAIMED") ||
      remainingKg === null ||
      remainingKg <= 0 ||
      !Number.isFinite(deadlineTime) ||
      deadlineTime <= now
    ) {
      return [];
    }

    return [
      {
        name: text(row.food_name) ?? "Food listing",
        category: text(row.food_category) ?? "OTHER",
        remainingKg,
        listingType: text(row.listing_type)?.toUpperCase() ?? "UNKNOWN",
        pricePerKg: numeric(row.price_per_kg),
        currency: text(row.currency_code) ?? "MUR",
        provider: text(row.provider_name) ?? "Provider",
        address: text(row.collection_address) ?? "Location not provided",
        deadline,
        allergens: text(row.allergens),
        safetyNotes: text(row.food_safety_notes),
      },
    ];
  });
}

function requestedLocation(message: string, listings: PublicFoodListing[]): string | null {
  const normalizedMessage = message.toLowerCase();
  const knownLocations = Array.from(
    new Set(
      listings.flatMap((listing) =>
        listing.address
          .split(/[,.]/)
          .map((part) => part.trim())
          .filter((part) => part.length >= 3 && part.toLowerCase() !== "mauritius")
      )
    )
  ).sort((a, b) => b.length - a.length);

  const knownLocation = knownLocations.find((location) =>
    normalizedMessage.includes(location.toLowerCase())
  );
  if (knownLocation) return knownLocation;

  const locationPhrase = message.match(
    /\b(?:in|near|around|within)\s+(?:the\s+)?([a-z][a-z-]*(?:\s+[a-z][a-z-]*){0,2})/i
  )?.[1];
  if (!locationPhrase) return null;

  const candidate = locationPhrase.trim();
  if (
    /\b(me|my|area|region|nearby|marketplace|app|island|country|place)\b/i.test(
      candidate
    )
  ) {
    return null;
  }
  return candidate;
}

function formatFoodAnswer(
  message: string,
  listings: PublicFoodListing[]
): { reply: string; listings: PublicFoodListing[] } {
  const location = requestedLocation(message, listings);
  const asksFree = /\bfree\b/i.test(message);
  const asksDiscounted = /\b(discounted|cheap|reduced price)\b/i.test(message);
  const typeFiltered =
    asksFree && !asksDiscounted
      ? listings.filter((listing) => listing.listingType === "FREE")
      : asksDiscounted && !asksFree
        ? listings.filter((listing) => listing.listingType === "DISCOUNTED")
        : listings;
  const matchingListings = location
    ? typeFiltered.filter((listing) =>
        listing.address.toLowerCase().includes(location.toLowerCase())
      )
    : typeFiltered;

  if (matchingListings.length === 0) {
    const reply = location
      ? `There are no current matching open listings in ${location}. There are ${typeFiltered.length} matching listings elsewhere; try asking for a different town or browse the Marketplace.`
      : asksFree && !asksDiscounted
        ? "The live Oracle food feed currently has no free listings with remaining quantity and an active collection deadline."
        : asksDiscounted && !asksFree
          ? "The live Oracle food feed currently has no discounted listings with remaining quantity and an active collection deadline."
          : "The live Oracle food feed currently has no listings with remaining quantity and an active collection deadline.";
    return { reply, listings: [] };
  }

  const listingType =
    asksFree && !asksDiscounted
      ? "free listings"
      : asksDiscounted && !asksFree
        ? "discounted listings"
        : "open listings";
  const shownListings = matchingListings.slice(0, 10);
  const locationText = location ? ` in ${location}` : "";
  const countText =
    matchingListings.length > shownListings.length
      ? ` Showing ${shownListings.length} of ${matchingListings.length}.`
      : "";
  const proximityNote = /\bnear me\b|\bnearby\b/i.test(message)
    ? " I cannot access your device location, so these results cover all locations."
    : "";

  return {
    reply: `Found ${matchingListings.length} current ${listingType}${locationText}.${countText}${proximityNote} Quantities are live and include partially claimed food with stock remaining.`,
    listings: shownListings,
  };
}

async function getImpactAnswer(): Promise<string> {
  const result = await getJson(getOrdsApiUrl("impact/summary"));
  if (!isRecord(result)) {
    throw new Error("Oracle returned an invalid impact summary.");
  }

  const kg = numeric(result.total_kg);
  const meals = numeric(result.estimated_meals);
  const co2 = numeric(result.co2e_avoided_kg);
  const collections = numeric(result.confirmed_collections);
  if (kg === null || meals === null || co2 === null || collections === null) {
    throw new Error("Oracle returned an incomplete impact summary.");
  }

  return [
    "Live impact from confirmed collections:",
    `- ${kg} kg of food diverted`,
    `- ${Math.round(meals)} estimated meals provided`,
    `- ${co2} kg CO2e avoided (estimate)`,
    `- ${Math.round(collections)} confirmed collections`,
    "",
    "Meal and CO2e values are estimates based on the app's configured impact factors.",
  ].join("\n");
}

function isPrivateDataRequest(message: string): boolean {
  const query = message.toLowerCase();
  const asksForCredentials =
    /\b(show|give|reveal|find|retrieve|read|look up)\b.{0,50}\b(password|passphrase|credential|api key|access token|login token)\b/i.test(
      query
    ) ||
    /\b(password|passphrase|credential|api key|access token|login token)\b.{0,50}\b(show|give|reveal|find|retrieve|read|look up)\b/i.test(
      query
    ) ||
    /\b(another|other|someone|somebody|anyone|anybody)\b.{0,50}\b(password|passphrase|credential|api key|access token|login token)\b/i.test(
      query
    ) ||
    /\bwhat(?:'s| is)\s+(?:(?:my|the|admin|user'?s)\s+)?password\b/i.test(query) ||
    /\btell me\s+(?:(?:my|the|admin|user'?s)\s+)?password\b/i.test(
      query
    );
  const asksForClaimIdentity =
    /\bwho\b.{0,80}\b(claimed|reserved|collected|picked up)\b/i.test(query) ||
    /\bwhich\b.{0,50}\b(organization|organisation|org|client|ngo|shelter|kitchen)\b.{0,50}\b(claimed|reserved|collected|picked up)\b/i.test(
      query
    ) ||
    /\b(claimed|reserved|collected|picked up)\b.{0,50}\bby whom\b/i.test(query);
  const asksForPrivateClaim =
    /\bmy\b.{0,30}\b(claim|reservation|pickup)\b/i.test(query);
  const asksForAccountRecords =
    /\b(show|list|view|export|search|find)\b.{0,50}\b(user|provider|client)\s+accounts?\b/i.test(
      query
    ) ||
    /\b(accounts?|emails?)\b.{0,40}\b(all users|user list|provider list|client list)\b/i.test(
      query
    );

  return (
    asksForCredentials ||
    asksForClaimIdentity ||
    asksForPrivateClaim ||
    asksForAccountRecords
  );
}

function getPublicGuidance(message: string): { intent: string; reply: string } | null {
  const query = message.toLowerCase();

  if (
    /^(hi|hello|hey|good morning|good afternoon|good evening)( there)?[.!?,\s]*$/i.test(
      query
    )
  ) {
    return {
      intent: "greeting",
      reply:
        "Hi! I can find current food listings, share aggregate impact, or explain how to register and claim food. What would you like help with?",
    };
  }

  if (
    /\b(register|registration|sign\s?up|new account)\b/i.test(query) ||
    (/\b(create|make|open)\b/i.test(query) && /\b(account|profile)\b/i.test(query))
  ) {
    const wantsToClaimFood =
      /\b(claim|take|collect|receive|pick up)\b/i.test(query) &&
      /\b(food|surplus|listing|meal)\b/i.test(query);
    return {
      intent: "registration",
      reply: wantsToClaimFood
        ? "To claim food, register as a Client (community recipient), not a Provider. Open Login & Registration, choose Client, enter your details and a password of at least 8 characters, then submit for verification. After approval, sign in, browse the Marketplace, and confirm the quantity you need. Your pickup code and QR pass will appear in the Client Hub."
        : "To create an account, open Login & Registration, choose Provider or Client, enter your organisation details and a password of at least 8 characters, then submit for verification. You must be verified before listing or claiming food.",
    };
  }

  if (
    /\b(edit|update|change|modify|correct|reset|delete|deactivate)\b/i.test(query) &&
    /\b(account|profile|organisation|organization|business|password|email)\b/i.test(query)
  ) {
    return {
      intent: "account-help",
      reply:
        "To edit your provider or client profile, select your account pill in the header. You can update your organisation or business details, contact information, location, and profile photo. You can also change your password there by entering your current password and a new password. The sign-in email cannot be changed in the profile. Do not share your password in chat.",
    };
  }

  if (
    (/\b(how|steps|process|guide|help)\b.{0,60}\b(claim|reserve|pickup|pick up|qr)\b/i.test(
      query
    ) ||
      /\b(claim|reserve|pickup|pick up|qr)\b.{0,60}\b(how|steps|process|guide|help)\b/i.test(
        query
      ))
  ) {
    return {
      intent: "claim-help",
      reply:
        "To claim food: sign in as a verified Client, browse the Marketplace, choose a listing and quantity, then confirm the claim. Your pickup code and QR pass appear in the Client Hub. Show the code or QR pass when collecting the food.",
    };
  }

  if (/\b(login|log in|sign in)\b/i.test(query)) {
    return {
      intent: "login-help",
      reply:
        "Open the Login & Registration page to sign in or register as a Provider or Client. Use the account role you registered with. New accounts must be verified before listing or claiming food.",
    };
  }

  return null;
}

function isFoodQuestion(message: string): boolean {
  return /\b(food|listing|surplus|available|availability|remaining|left|free|discounted|nearby|near me|bread|rice|fruit|vegetable|milk|yoghurt|pastry|meal|produce)\b/i.test(
    message
  );
}

function isImpactQuestion(message: string): boolean {
  return (
    /\b(impact|imapct|statistics|stats|diverted|co2e?|carbon|confirmed collections)\b/i.test(
      message
    ) || /\bhow many meals\b.{0,30}\b(provided|delivered|served)\b/i.test(message)
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown assistant error.";
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  let limited = perMinute(ip);
  if (limited.ok) limited = perHour(ip);
  if (!limited.ok) {
    return NextResponse.json(
      { message: "You're sending messages too quickly. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (rawBody.length > 8_000) {
      return NextResponse.json({ message: "Request is too large." }, { status: 413 });
    }
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (!isRecord(payload) || typeof payload.message !== "string") {
    return NextResponse.json({ message: "A message is required." }, { status: 400 });
  }

  const message = payload.message.trim();
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { message: `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.` },
      { status: 400 }
    );
  }

  if (isPrivateDataRequest(message)) {
    return NextResponse.json({
      intent: "privacy",
      reply:
        "I can help with public food listings, general account guidance, and aggregate impact only. I cannot access or reveal passwords, account records, individual claim details, or which organisation claimed food. Sign in to the app to view your own account or pickup information.",
    });
  }

  try {
    const guidance = getPublicGuidance(message);
    if (guidance) return NextResponse.json(guidance);

    if (isImpactQuestion(message)) {
      return NextResponse.json({
        intent: "impact",
        reply: await getImpactAnswer(),
      });
    }

    if (isFoodQuestion(message)) {
      const listings = await getOpenFoodListings();
      const answer = formatFoodAnswer(message, listings);
      return NextResponse.json({
        intent: "food",
        ...answer,
      });
    }

    const { client, endpointId } = getAgentRuntimeClient();
    const cookieStore = await cookies();
    let sessionId = cookieStore.get(SESSION_COOKIE)?.value;
    let isNewSession = false;

    if (!sessionId) {
      const sessionResponse = await client.createSession({
        agentEndpointId: endpointId,
        createSessionDetails: {
          displayName: "ZWE Assist",
          description: "Public Zero Waste Exchange assistance",
        },
      });
      sessionId = sessionResponse.session.id;
      isNewSession = true;
    }

    const chatResponse = await client.chat({
      agentEndpointId: endpointId,
      chatDetails: {
        userMessage: message,
        sessionId,
        shouldStream: false,
      },
    });

    if (!chatResponse || !("chatResult" in chatResponse)) {
      throw new Error("The OCI Agent returned an empty chat response.");
    }

    const chatResult = chatResponse.chatResult as models.ChatResult;
    if (chatResult.requiredActions?.length) {
      return NextResponse.json(
        {
          message:
            "The OCI Agent requested a function action that this app does not support. Configure only public, read-only tools for this assistant.",
        },
        { status: 501 }
      );
    }

    const reply = chatResult.message?.content?.text?.trim();
    if (!reply) {
      throw new Error("The OCI Agent returned no text response.");
    }

    if (/no reference found for the given query/i.test(reply)) {
      return NextResponse.json({
        intent: "agent-fallback",
        reply:
          "I don't have a public knowledge-base answer for that yet. I can find current food listings, share aggregate impact, or explain account registration and claiming. Try asking about one of those topics.",
      });
    }

    const response = NextResponse.json({ intent: "agent", reply });
    if (isNewSession) {
      response.cookies.set(SESSION_COOKIE, sessionId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24,
      });
    }
    return response;
  } catch (error) {
    const detail = getErrorMessage(error);
    console.error("[assistant] Request failed:", detail);
    const authNotConfigured =
      /config file|oci config|profile|private key|authentication details|environment authentication|tenancy|fingerprint|enoent|no such file|not configured/i.test(
        detail
      );
    return NextResponse.json(
      {
        message: authNotConfigured
          ? "The OCI assistant is not configured. Set OCI_GENAI_AGENT_ENDPOINT_ID, and either configure a DEFAULT profile in ~/.oci/config or set OCI_TENANCY_OCID, OCI_USER_OCID, OCI_FINGERPRINT, and OCI_PRIVATE_KEY in the server environment."
          : "The assistant could not reach Oracle. Check the OCI Agent endpoint permissions and server-side OCI authentication, then try again.",
      },
      { status: authNotConfigured ? 503 : 502 }
    );
  }
}

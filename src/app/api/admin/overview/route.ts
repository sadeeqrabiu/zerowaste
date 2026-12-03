import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";

function getNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key] ?? record[key.toUpperCase()];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ORDS_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Admin sign-in is required." }, { status: 401 });
  }

  try {
    const result = await postOrdsJson("admin/overview-query", { token });
    if (result.status < 200 || result.status >= 300) {
      const status = result.status >= 500 ? 502 : result.status;
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle could not load the admin overview."
          ),
        },
        { status }
      );
    }

    const body = isRecord(result.body) ? result.body : null;
    const row =
      body && Array.isArray(body.items) && isRecord(body.items[0])
        ? body.items[0]
        : body;
    if (!row) {
      return NextResponse.json(
        { message: "Oracle returned an invalid admin overview." },
        { status: 502 }
      );
    }

    const providerCount = getNumber(row, "provider_count");
    const receiverCount = getNumber(row, "receiver_count");
    const foodListings = getNumber(row, "food_listings");
    const totalClaims = getNumber(row, "total_claims");
    const confirmedKgDiverted = getNumber(row, "confirmed_kg_diverted");

    if (
      providerCount === null ||
      receiverCount === null ||
      foodListings === null ||
      totalClaims === null ||
      confirmedKgDiverted === null
    ) {
      return NextResponse.json(
        { message: "Oracle returned incomplete admin overview data." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      providerCount,
      receiverCount,
      foodListings,
      totalClaims,
      confirmedKgDiverted,
    });
  } catch (error) {
    console.error("Oracle admin overview request failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to load the admin overview." },
      { status: 502 }
    );
  }
}

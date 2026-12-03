import { NextResponse } from "next/server";
import { getOrdsErrorMessage, isRecord, postOrdsJson } from "@/lib/ords-server";

const PROVIDER_TYPES = [
  "HOTEL",
  "RESTAURANT",
  "BAKERY",
  "SUPERMARKET",
  "CAFE",
  "OTHER",
];
const RECEIVER_TYPES = [
  "NGO",
  "CHARITY",
  "SHELTER",
  "COMMUNITY_KITCHEN",
  "INDIVIDUAL",
];

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return NextResponse.json({ message: "Registration details are required." }, { status: 400 });
  }

  const accountType = payload.accountType;
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const subType = typeof payload.subType === "string" ? payload.subType.trim().toUpperCase() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const address =
    typeof payload.address === "string" && payload.address.trim()
      ? payload.address.trim()
      : "Port Louis, Mauritius";
  const latitude =
    payload.latitude === null || payload.latitude === undefined
      ? null
      : typeof payload.latitude === "number"
        ? payload.latitude
        : Number.NaN;
  const longitude =
    payload.longitude === null || payload.longitude === undefined
      ? null
      : typeof payload.longitude === "number"
        ? payload.longitude
        : Number.NaN;

  if (accountType !== "PROVIDER" && accountType !== "CLIENT") {
    return NextResponse.json({ message: "Choose a provider or client account." }, { status: 400 });
  }
  if (!name || name.length > 200) {
    return NextResponse.json({ message: "Enter a name of at most 200 characters." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
  }
  if (password.length < 8 || password.length > 4000) {
    return NextResponse.json(
      { message: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }
  if (phone.length > 30 || address.length > 500) {
    return NextResponse.json({ message: "Phone or address is too long." }, { status: 400 });
  }
  if (
    (latitude === null) !== (longitude === null) ||
    (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
    (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180))
  ) {
    return NextResponse.json(
      { message: "Choose a valid map location, or leave it unset." },
      { status: 400 }
    );
  }

  const allowedTypes = accountType === "PROVIDER" ? PROVIDER_TYPES : RECEIVER_TYPES;
  if (!allowedTypes.includes(subType)) {
    return NextResponse.json({ message: "Choose a valid account type." }, { status: 400 });
  }

  try {
    const result = await postOrdsJson("auth/register", {
      accountType,
      name,
      subType,
      contactName: name,
      email,
      password,
      phone,
      address,
      latitude,
      longitude,
    });

    if (result.status < 200 || result.status >= 300) {
      const status = result.status >= 500 ? 502 : result.status;
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle could not create the account. Confirm the registration SQL patch is installed."
          ),
        },
        { status }
      );
    }

    if (!isRecord(result.body) || result.body.success !== true) {
      return NextResponse.json(
        { message: "Oracle returned an invalid registration response." },
        { status: 502 }
      );
    }

    return NextResponse.json(result.body, { status: 201 });
  } catch (error) {
    console.error("Oracle account registration request failed:", error);
    return NextResponse.json(
      { message: "Could not reach the Oracle registration service." },
      { status: 502 }
    );
  }
}

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";
import { isOracleDemoImageUrl } from "@/lib/oracle-media";

const PROVIDER_TYPES = [
  "HOTEL",
  "RESTAURANT",
  "BAKERY",
  "SUPERMARKET",
  "CAFE",
  "OTHER",
];
const CLIENT_TYPES = [
  "NGO",
  "CHARITY",
  "SHELTER",
  "COMMUNITY_KITCHEN",
  "INDIVIDUAL",
  "OTHER",
];
const ACTIONS = ["VERIFY", "REJECT", "UPDATE", "DEACTIVATE", "REACTIVATE", "DELETE"];
const MAX_PROFILE_IMAGE_BASE64_LENGTH = 1_300_000;

async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(ORDS_SESSION_COOKIE)?.value ?? null;
}

function getProxyStatus(status: number): number {
  return status >= 500 ? 502 : status;
}

export async function GET() {
  const token = await getSessionToken();
  if (!token) {
    return NextResponse.json({ message: "Admin sign-in is required." }, { status: 401 });
  }

  try {
    const result = await postOrdsJson("admin/accounts-profile-query", { token });
    if (result.status < 200 || result.status >= 300) {
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle could not load admin accounts."
          ),
        },
        { status: getProxyStatus(result.status) }
      );
    }

    if (!isRecord(result.body) || !Array.isArray(result.body.items)) {
      return NextResponse.json(
        { message: "Oracle returned an invalid admin account list." },
        { status: 502 }
      );
    }

    return NextResponse.json({ accounts: result.body.items });
  } catch (error) {
    console.error("Oracle admin account list request failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to load admin accounts." },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  const token = await getSessionToken();
  if (!token) {
    return NextResponse.json({ message: "Admin sign-in is required." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 1_600_000) {
    return NextResponse.json(
      { message: "Profile photos must be smaller than 900 KB after image optimization." },
      { status: 413 }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return NextResponse.json({ message: "Admin account action is required." }, { status: 400 });
  }

  const accountType = payload.accountType;
  const action = typeof payload.action === "string" ? payload.action.toUpperCase() : "";
  const accountId = payload.accountId;

  if (
    (accountType !== "PROVIDER" && accountType !== "CLIENT") ||
    typeof accountId !== "number" ||
    !Number.isSafeInteger(accountId) ||
    accountId <= 0 ||
    !ACTIONS.includes(action)
  ) {
    return NextResponse.json(
      { message: "A valid account type, account ID, and action are required." },
      { status: 400 }
    );
  }

  const forwardedPayload: Record<string, unknown> = {
    accountType,
    accountId,
    action,
  };

  if (action === "UPDATE") {
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const subType =
      typeof payload.subType === "string" ? payload.subType.trim().toUpperCase() : "";
    const submittedContactName =
      typeof payload.contactName === "string" ? payload.contactName.trim() : "";
    const contactName =
      accountType === "PROVIDER" ? submittedContactName || name : submittedContactName;
    const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
    const address = typeof payload.address === "string" ? payload.address.trim() : "";
    const profileImageUrl =
      typeof payload.profileImageUrl === "string" ? payload.profileImageUrl.trim() : "";
    const hasProfileImageUpload = payload.profileImageBase64 !== undefined;
    const profileImageBase64 = payload.profileImageBase64;
    const profileImageContentType =
      typeof payload.profileImageContentType === "string"
        ? payload.profileImageContentType.trim().toLowerCase()
        : "";
    const latitudeInput = payload.latitude;
    const longitudeInput = payload.longitude;
    const latitude =
      latitudeInput === "" || latitudeInput === null
        ? null
        : typeof latitudeInput === "number"
          ? latitudeInput
          : typeof latitudeInput === "string"
            ? Number(latitudeInput)
            : Number.NaN;
    const longitude =
      longitudeInput === "" || longitudeInput === null
        ? null
        : typeof longitudeInput === "number"
          ? longitudeInput
          : typeof longitudeInput === "string"
            ? Number(longitudeInput)
            : Number.NaN;
    const allowedTypes = accountType === "PROVIDER" ? PROVIDER_TYPES : CLIENT_TYPES;

    if (!name || name.length > 200 || !allowedTypes.includes(subType)) {
      return NextResponse.json(
        { message: "Enter a valid name and account type." },
        { status: 400 }
      );
    }
    if (
      contactName.length > 150 ||
      phone.length > 30 ||
      !address ||
      address.length > 500
    ) {
      return NextResponse.json(
        { message: "Check the contact, phone, and address fields." },
        { status: 400 }
      );
    }
    if (
      profileImageUrl.length > 1000 ||
      (profileImageUrl !== "" && !isOracleDemoImageUrl(profileImageUrl))
    ) {
      return NextResponse.json(
        { message: "Choose an image stored in Oracle or leave the profile photo blank." },
        { status: 400 }
      );
    }
    if (
      hasProfileImageUpload &&
      (typeof profileImageBase64 !== "string" ||
        profileImageBase64.length < 4 ||
        profileImageBase64.length > MAX_PROFILE_IMAGE_BASE64_LENGTH ||
        profileImageBase64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(profileImageBase64) ||
        profileImageContentType !== "image/jpeg")
    ) {
      return NextResponse.json(
        { message: "Upload a valid JPEG photo smaller than 900 KB." },
        { status: 400 }
      );
    }
    if (
      (latitude === null) !== (longitude === null) ||
      (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
      (longitude !== null &&
        (!Number.isFinite(longitude) || longitude < -180 || longitude > 180))
    ) {
      return NextResponse.json(
        { message: "Enter valid latitude and longitude coordinates, or leave both blank." },
        { status: 400 }
      );
    }

    Object.assign(forwardedPayload, {
      name,
      subType,
      contactName,
      phone,
      address,
      profileImageUrl,
      latitude,
      longitude,
    });
    if (hasProfileImageUpload) {
      Object.assign(forwardedPayload, {
        profileImageBase64,
        profileImageContentType,
      });
    } else if (payload.profileImageContentType !== undefined) {
      return NextResponse.json(
        { message: "A photo content type requires an uploaded photo." },
        { status: 400 }
      );
    }
  }

  try {
    const ordsPath =
      action === "DELETE"
        ? "admin/account-delete"
        : action === "REACTIVATE"
          ? "admin/account-reactivate"
          : action === "UPDATE"
            ? "admin/account-profile"
            : "admin/accounts/";
    const result = await postOrdsJson(
      ordsPath,
      { ...forwardedPayload, token }
    );
    if (result.status < 200 || result.status >= 300) {
      if (action === "REACTIVATE" && result.status === 404) {
        return NextResponse.json(
          {
            message:
              "Oracle's reactivation endpoint is not installed. Run patch_ords_account_reactivation_v21.sql in the ZWE schema, then retry.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle could not complete the admin account action."
          ),
        },
        { status: getProxyStatus(result.status) }
      );
    }

    if (!isRecord(result.body) || result.body.success !== true) {
      return NextResponse.json(
        { message: "Oracle returned an invalid admin account response." },
        { status: 502 }
      );
    }

    return NextResponse.json(result.body);
  } catch (error) {
    console.error("Oracle admin account operation failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to update the account." },
      { status: 502 }
    );
  }
}

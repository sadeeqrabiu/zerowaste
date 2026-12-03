import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";

const MAX_BASE64_LENGTH = 1_300_000;

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ORDS_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Sign in before updating your profile photo." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 1_600_000) {
    return NextResponse.json(
      { message: "Profile photos must be smaller than 900 KB after optimization." },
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
    return NextResponse.json({ message: "A JPEG profile photo is required." }, { status: 400 });
  }

  const base64 = payload.profileImageBase64;
  const contentType = payload.profileImageContentType;
  if (
    typeof base64 !== "string" ||
    base64.length < 4 ||
    base64.length > MAX_BASE64_LENGTH ||
    base64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) ||
    contentType !== "image/jpeg"
  ) {
    return NextResponse.json(
      { message: "Upload a valid JPEG photo smaller than 900 KB." },
      { status: 400 }
    );
  }

  try {
    const result = await postOrdsJson(
      "profile/photo",
      { profileImageBase64: base64, profileImageContentType: contentType, token }
    );
    if (result.status < 200 || result.status >= 300) {
      return NextResponse.json(
        { message: getOrdsErrorMessage(result.body, "Oracle could not update your profile photo.") },
        { status: result.status >= 500 ? 502 : result.status }
      );
    }
    if (
      !isRecord(result.body) ||
      result.body.success !== true ||
      typeof result.body.profileImageUrl !== "string"
    ) {
      return NextResponse.json(
        { message: "Oracle returned an invalid profile photo response." },
        { status: 502 }
      );
    }
    return NextResponse.json({ profileImageUrl: result.body.profileImageUrl });
  } catch (error) {
    console.error("Oracle profile photo update failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to update your profile photo." },
      { status: 502 }
    );
  }
}

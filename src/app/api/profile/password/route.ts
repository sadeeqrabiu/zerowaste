import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ORDS_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Sign in before changing your password." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return NextResponse.json({ message: "Current and new passwords are required." }, { status: 400 });
  }

  const currentPassword = payload.currentPassword;
  const newPassword = payload.newPassword;
  if (
    typeof currentPassword !== "string" ||
    currentPassword.length === 0 ||
    currentPassword.length > 4000 ||
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    newPassword.length > 4000
  ) {
    return NextResponse.json(
      { message: "Enter your current password and a new password of at least 8 characters." },
      { status: 400 }
    );
  }
  if (currentPassword === newPassword) {
    return NextResponse.json(
      { message: "Choose a new password different from your current one." },
      { status: 400 }
    );
  }

  try {
    const result = await postOrdsJson("profile/me/password", {
      token,
      current_password: currentPassword,
      new_password: newPassword,
    });
    if (result.status < 200 || result.status >= 300) {
      return NextResponse.json(
        { message: getOrdsErrorMessage(result.body, "Could not update your password.") },
        { status: result.status >= 500 ? 502 : result.status }
      );
    }
    if (!isRecord(result.body) || result.body.success !== true) {
      return NextResponse.json(
        { message: "Oracle returned an invalid password update response." },
        { status: 502 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Oracle password update request failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to update your password." },
      { status: 502 }
    );
  }
}

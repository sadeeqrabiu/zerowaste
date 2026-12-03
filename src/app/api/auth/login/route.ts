import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return NextResponse.json({ message: "Email and password are required." }, { status: 400 });
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const expectedRole = payload.expectedRole;
  if (!email || !password) {
    return NextResponse.json({ message: "Email and password are required." }, { status: 400 });
  }
  if (
    expectedRole !== undefined &&
    expectedRole !== "ADMIN" &&
    expectedRole !== "PROVIDER" &&
    expectedRole !== "RECEIVER"
  ) {
    return NextResponse.json({ message: "Invalid account role." }, { status: 400 });
  }

  try {
    const result = await postOrdsJson("auth/login", { email, password });
    if (result.status < 200 || result.status >= 300) {
      const status = result.status >= 500 ? 502 : result.status;
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle sign-in failed. Confirm the auth/login SQL handler is installed."
          ),
        },
        { status }
      );
    }

    if (
      !isRecord(result.body) ||
      result.body.success !== true ||
      typeof result.body.token !== "string" ||
      (result.body.role !== "PROVIDER" &&
        result.body.role !== "RECEIVER" &&
        result.body.role !== "ADMIN")
    ) {
      return NextResponse.json(
        { message: "Oracle returned an invalid sign-in response." },
        { status: 502 }
      );
    }
    if (expectedRole && result.body.role !== expectedRole) {
      const roleName =
        result.body.role === "ADMIN"
          ? "administrator"
          : result.body.role === "RECEIVER"
            ? "client"
            : "provider";
      return NextResponse.json(
        { message: `This email belongs to a ${roleName} account.` },
        { status: 403 }
      );
    }

    const response = NextResponse.json({
      success: true,
      email,
      role: result.body.role,
      name:
        typeof result.body.name === "string"
          ? result.body.name
          : typeof result.body.displayName === "string"
            ? result.body.displayName
            : undefined,
      profileImageUrl:
        typeof result.body.profileImageUrl === "string"
          ? result.body.profileImageUrl
          : undefined,
      providerId: result.body.providerId,
      receiverId: result.body.receiverId,
      verificationStatus: result.body.verificationStatus,
      accountStatus: result.body.accountStatus,
      // The token stays server-side in the HttpOnly cookie below; the
      // /api/zwe proxy and admin/profile routes attach it to Oracle calls.
    });

    response.cookies.set(ORDS_SESSION_COOKIE, result.body.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    return response;
  } catch (error) {
    console.error("Oracle sign-in request failed:", error);
    return NextResponse.json(
      { message: "Could not reach the Oracle sign-in service." },
      { status: 502 }
    );
  }
}

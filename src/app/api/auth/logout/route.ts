import { NextResponse } from "next/server";
import { ORDS_SESSION_COOKIE } from "@/lib/ords-server";

export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ORDS_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

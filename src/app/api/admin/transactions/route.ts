import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOrdsErrorMessage,
  isRecord,
  ORDS_SESSION_COOKIE,
  postOrdsJson,
} from "@/lib/ords-server";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ORDS_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: "Admin sign-in is required." }, { status: 401 });
  }

  try {
    const result = await postOrdsJson("admin/transactions-query", { token });
    if (result.status < 200 || result.status >= 300) {
      return NextResponse.json(
        {
          message: getOrdsErrorMessage(
            result.body,
            "Oracle could not load admin transactions."
          ),
        },
        { status: result.status >= 500 ? 502 : result.status }
      );
    }

    if (!isRecord(result.body) || !Array.isArray(result.body.items)) {
      return NextResponse.json(
        { message: "Oracle returned an invalid admin transaction list." },
        { status: 502 }
      );
    }

    return NextResponse.json({ transactions: result.body.items });
  } catch (error) {
    console.error("Oracle admin transactions request failed:", error);
    return NextResponse.json(
      { message: "Could not reach Oracle to load admin transactions." },
      { status: 502 }
    );
  }
}

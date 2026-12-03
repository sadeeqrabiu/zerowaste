import { NextRequest } from "next/server";
import { fetchOrds, getOrdsApiBaseUrl, ORDS_SESSION_COOKIE } from "@/lib/ords-server";

/**
 * Server-side proxy to the Oracle ORDS module `zwe/v1`.
 *
 * The browser calls `/api/zwe/<path>` and this forwards to
 * the shared ORDS base URL, so sign-in and API requests reach the same
 * database and there are no CORS issues (ORDS only allows
 * GET from localhost) and the Oracle host can change via an env var.
 */
const API_BASE = getOrdsApiBaseUrl().replace(/\/+$/, "");

/**
 * ORDS templates defined with a trailing slash (`food/`, `claims/`) answer
 * `food` with a 301, which would turn a POST into a GET. Next.js strips the
 * trailing slash before we see the path, so add it back for these roots.
 */
const SLASH_TEMPLATES = new Set(["food", "claims"]);

export const dynamic = "force-dynamic";
// Oracle can take 5-15s to answer; give serverless hosts (e.g. Vercel) room to wait.
export const maxDuration = 30;

function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin fetches from older browsers, curl
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!path?.length || path.some((seg) => seg === ".." || seg === "." || seg.includes("/"))) {
    return Response.json({ success: false, message: "Invalid API path" }, { status: 400 });
  }
  if (path.length === 2 && path[0] === "auth" && path[1] === "login") {
    return Response.json(
      { success: false, message: "Use the same-origin sign-in route." },
      { status: 404 }
    );
  }

  let target = `${API_BASE}/${path.map(encodeURIComponent).join("/")}`;
  if (path.length === 1 && SLASH_TEMPLATES.has(path[0])) target += "/";
  if (req.nextUrl.search) target += req.nextUrl.search;

  const hasBody = req.method !== "GET" && req.method !== "HEAD";

  // The session cookie authenticates writes, so refuse cross-site requests.
  if (hasBody && !isSameOrigin(req)) {
    return Response.json({ success: false, message: "Cross-site request refused." }, { status: 403 });
  }

  const headers = new Headers({ Accept: "application/json" });
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  let body = hasBody ? await req.text() : undefined;

  // The Oracle token lives in an HttpOnly cookie set by /api/auth/login, so
  // browser code never sees it. Attach it the ways the ORDS handlers read it:
  // Authorization, X-ZWE-Token, and a `token` field in JSON bodies.
  const token = path[0] === "auth" ? undefined : req.cookies.get(ORDS_SESSION_COOKIE)?.value;
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-ZWE-Token", token);
    if (body && contentType?.toLowerCase().startsWith("application/json")) {
      try {
        const json: unknown = JSON.parse(body);
        if (json && typeof json === "object" && !Array.isArray(json)) {
          body = JSON.stringify({ ...json, token });
        }
      } catch {
        // Not JSON after all: forward unchanged and let Oracle reject it.
      }
    }
  }

  try {
    const upstream = await fetchOrds(target, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return Response.json(
      {
        success: false,
        message: timedOut
          ? "The Zero Waste Exchange database took too long to answer."
          : "Could not reach the Zero Waste Exchange database.",
      },
      { status: timedOut ? 504 : 502 }
    );
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };

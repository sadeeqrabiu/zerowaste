import { NextRequest } from "next/server";

/**
 * Server-side proxy to the Oracle ORDS module `zwe/v1`.
 *
 * The browser calls `/api/zwe/<path>` and this forwards to
 * `${ZWE_API_BASE}/<path>`, so there are no CORS issues (ORDS only allows
 * GET from localhost) and the Oracle host can change via an env var.
 */
const API_BASE = (
  process.env.ZWE_API_BASE ??
  "https://g2c75d23ce9f169-zwe.adb.uk-london-1.oraclecloudapps.com/ords/zerowasteexchange/zwe/v1"
).replace(/\/+$/, "");

/**
 * ORDS templates defined with a trailing slash (`food/`, `claims/`) answer
 * `food` with a 301, which would turn a POST into a GET. Next.js strips the
 * trailing slash before we see the path, so add it back for these roots.
 */
const SLASH_TEMPLATES = new Set(["food", "claims"]);

export const dynamic = "force-dynamic";
// Oracle can take 5-15s to answer; give serverless hosts (e.g. Vercel) room to wait.
export const maxDuration = 30;

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!path?.length || path.some((seg) => seg === ".." || seg === "." || seg.includes("/"))) {
    return Response.json({ success: false, message: "Invalid API path" }, { status: 400 });
  }

  let target = `${API_BASE}/${path.map(encodeURIComponent).join("/")}`;
  if (path.length === 1 && SLASH_TEMPLATES.has(path[0])) target += "/";
  if (req.nextUrl.search) target += req.nextUrl.search;

  const headers = new Headers({ Accept: "application/json" });
  const auth = req.headers.get("authorization");
  if (auth) headers.set("Authorization", auth);
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.text() : undefined;

  // Autonomous DB sometimes drops the connection; GETs are safe to retry once.
  const attempts = req.method === "GET" ? 2 : 1;
  const send = async (attempt: number): Promise<Response> => {
    try {
      return await fetch(target, {
        method: req.method,
        headers,
        body,
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(25_000),
      });
    } catch (err) {
      const cause = err instanceof Error ? (err.cause as { code?: string } | undefined)?.code ?? err.message : err;
      console.error(`[zwe-proxy] ${req.method} ${path.join("/")} failed (attempt ${attempt}): ${cause}`);
      if (attempt < attempts && !(err instanceof Error && err.name === "TimeoutError")) {
        await new Promise((r) => setTimeout(r, 400));
        return send(attempt + 1);
      }
      throw err;
    }
  };

  try {
    const upstream = await send(1);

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

import { getOrdsApiUrl } from "@/lib/ords-server";
import { isOracleDemoImageKey } from "@/lib/oracle-media";
const ALLOWED_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(
  _request: Request,
  context: { params: Promise<{ imageKey: string }> }
) {
  const { imageKey } = await context.params;
  if (!isOracleDemoImageKey(imageKey)) {
    return new Response("Image not found.", { status: 404 });
  }

  try {
    const upstream = await fetch(getOrdsApiUrl(`media/${encodeURIComponent(imageKey)}`), {
      headers: { Accept: "image/*" },
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    if (upstream.status === 404) {
      return new Response("Image not found.", { status: 404 });
    }
    if (!upstream.ok || !upstream.body) {
      console.error(`Oracle media endpoint returned HTTP ${upstream.status}.`);
      return new Response("Oracle could not load this image.", { status: 502 });
    }

    const contentType = (upstream.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
      console.error("Oracle media endpoint returned an unsupported image type.");
      return new Response("Oracle returned an unsupported image type.", { status: 502 });
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Oracle media request failed:", error);
    return new Response("Could not reach Oracle to load this image.", { status: 502 });
  }
}

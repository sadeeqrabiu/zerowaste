/**
 * Small in-memory, fixed-window rate limiter for server routes.
 *
 * It is per server instance: on a serverless host each warm instance keeps its
 * own counts, so it caps bursts from one visitor rather than giving an exact
 * global quota. Use a shared store (e.g. Redis/Upstash) if that is needed.
 */
interface Window {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_KEYS = 5_000;

export function createRateLimiter(limit: number, windowMs: number) {
  const windows = new Map<string, Window>();

  return function check(key: string): { ok: true } | { ok: false; retryAfterSec: number } {
    const now = Date.now();
    const current = windows.get(key);

    if (!current || current.resetAt <= now) {
      if (windows.size >= MAX_TRACKED_KEYS) {
        for (const [k, w] of windows) {
          if (w.resetAt <= now) windows.delete(k);
        }
        // Still full of live windows: drop the oldest entry.
        if (windows.size >= MAX_TRACKED_KEYS) {
          const oldest = windows.keys().next().value;
          if (oldest !== undefined) windows.delete(oldest);
        }
      }
      windows.set(key, { count: 1, resetAt: now + windowMs });
      return { ok: true };
    }

    if (current.count >= limit) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
    }
    current.count += 1;
    return { ok: true };
  };
}

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "local";
}

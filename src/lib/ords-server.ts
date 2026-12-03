const DEFAULT_ORDS_API_BASE_URL =
  "https://g2c75d23ce9f169-zwe.adb.uk-london-1.oraclecloudapps.com/ords/zerowasteexchange/zwe/v1/";

export const ORDS_SESSION_COOKIE = "zwe_ords_token";

export function getOrdsApiBaseUrl(): string {
  return (
    process.env.ZWE_API_BASE ||
    process.env.ZWE_ORDS_API_BASE_URL ||
    DEFAULT_ORDS_API_BASE_URL
  );
}

export function getOrdsApiUrl(path: string): string {
  const baseUrl = getOrdsApiBaseUrl();
  return new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

/**
 * Oracle sometimes takes longer than Node's 10s connect limit, or drops a
 * connection. A request that never connected never reached Oracle, so it is
 * safe to retry for any method; other failures are only retried for GETs.
 */
const CONNECT_ERRORS = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
]);
const MAX_ATTEMPTS = 3;
const ORDS_TIMEOUT_MS = 25_000;

function errorCode(err: unknown): string {
  return err instanceof Error
    ? (err.cause as { code?: string } | undefined)?.code ?? err.name
    : String(err);
}

/** `fetch` to Oracle with a timeout and retries for connection failures. */
export async function fetchOrds(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, {
        cache: "no-store",
        ...init,
        signal: AbortSignal.timeout(ORDS_TIMEOUT_MS),
      });
    } catch (err) {
      const code = errorCode(err);
      const path = url.replace(/^.*\/v1\//, "");
      console.error(`[ords] ${method} ${path} failed (attempt ${attempt}): ${code}`);
      const retryable =
        code !== "TimeoutError" && (CONNECT_ERRORS.has(code) || method === "GET");
      if (!retryable || attempt >= MAX_ATTEMPTS) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

async function readOrdsResponse(response: Response): Promise<{ status: number; body: unknown }> {
  const responseText = await response.text();
  let body: unknown = {};

  if (responseText) {
    try {
      body = JSON.parse(responseText);
    } catch {
      body = { message: "The Oracle API returned an unreadable response." };
    }
  }

  return { status: response.status, body };
}

export async function getOrdsJson(
  path: string,
  token: string
): Promise<{ status: number; body: unknown }> {
  const response = await fetchOrds(getOrdsApiUrl(path), {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-ZWE-Token": token,
      Authorization: `Bearer ${token}`,
    },
  });
  return readOrdsResponse(response);
}

export async function postOrdsJson(
  path: string,
  payload: Record<string, unknown>,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...extraHeaders,
  };
  const token = headers["X-ZWE-Token"];
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetchOrds(getOrdsApiUrl(path), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  return readOrdsResponse(response);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function getOrdsErrorMessage(body: unknown, fallback: string): string {
  if (isRecord(body) && typeof body.message === "string") {
    return body.message;
  }
  return fallback;
}

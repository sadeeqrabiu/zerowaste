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
  const response = await fetch(getOrdsApiUrl(path), {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-ZWE-Token": token,
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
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

  const response = await fetch(getOrdsApiUrl(path), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    cache: "no-store",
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

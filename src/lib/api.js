const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const configuredBase = document.querySelector('meta[name="api-base-url"]')?.content?.trim();
const defaultBase = LOCAL_HOSTS.has(window.location.hostname)
  ? "http://localhost:5000/api"
  : "https://project-green-country-bend.onrender.com/api";

export const API_BASE_URL = (configuredBase || defaultBase).replace(/\/+$/, "");
const TOKEN_KEY = "green-country-session-token";

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveSession(token, user) {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem("green-country-session-user", JSON.stringify(user));
}

export function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem("green-country-session-user");
}

export function getSessionUser() {
  try {
    return JSON.parse(sessionStorage.getItem("green-country-session-user") || "null");
  } catch {
    clearSession();
    return null;
  }
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "NETWORK_ERROR", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const bodyIsForm = options.body instanceof FormData;
  if (options.body !== undefined && !bodyIsForm && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new ApiError("The request timed out. Please try again.", { code: "TIMEOUT" });
    }
    throw new ApiError("Could not reach the Green Country service. Check your connection and try again.");
  } finally {
    window.clearTimeout(timeout);
  }

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
      if (window.location.pathname.includes("/admin/")) {
        window.location.assign("/login.html?expired=1");
      }
    }
    const message = payload?.error?.message || payload?.message ||
      `The request failed (${response.status}).`;
    throw new ApiError(message, {
      status: response.status,
      code: payload?.error?.code || payload?.code || "HTTP_ERROR",
      details: payload,
    });
  }
  return payload;
}

export async function downloadCsv(path, filename) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { headers, signal: controller.signal });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new ApiError(payload?.error?.message || `Export failed (${response.status}).`, {
        status: response.status,
        code: payload?.error?.code || "EXPORT_FAILED",
      });
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  } finally {
    window.clearTimeout(timeout);
  }
}

const API_BASE_URL =
  typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app"
    ? ""
    : (import.meta.env.VITE_API_URL || "http://localhost:4000");

const TOKEN_KEY = "smart-dukaan-token";
const SESSION_KEY = "smart-dukaan-session-id";

export function getSharedSessionId(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

function rotateSharedSession(): void {
  localStorage.setItem(
    SESSION_KEY,
    crypto.randomUUID()
  );
}

let refreshPromise: Promise<string> | null = null;
let sessionVersion = 0;

export function getSessionVersion(): number {
  return sessionVersion;
}

function assertSessionVersion(version: number): void {
  if (version !== sessionVersion) {
    throw new ApiRequestError(
      "Account session changed",
      409
    );
  }
}

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveAccessToken(token: string): void {
  rotateSharedSession();
  sessionVersion++;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken(): void {
  rotateSharedSession();
  sessionVersion++;
  localStorage.removeItem(TOKEN_KEY);
}

function expireCurrentSession(
  version: number,
  sharedSession: string | null
): void {
  assertSessionVersion(version);

  if (sharedSession !== getSharedSessionId()) {
    throw new ApiRequestError(
      "Account session changed",
      409
    );
  }

  clearAccessToken();

  window.location.replace("/login");
}

const AUTH_REFRESH_LOCK = "smart-dukaan-auth-refresh";

async function renewAccessToken(): Promise<string> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const version = sessionVersion;
  const sharedSession = getSharedSessionId();
  const previousToken = getAccessToken();

  function assertRefreshSession(): void {
    assertSessionVersion(version);

    if (sharedSession !== getSharedSessionId()) {
      throw new ApiRequestError(
        "Account session changed",
        409
      );
    }

    if (!getAccessToken()) {
      throw new ApiRequestError(
        "Session ended",
        401
      );
    }
  }

  async function performRefresh(): Promise<string> {
    assertRefreshSession();

    const latestToken = getAccessToken();

    if (
      latestToken &&
      latestToken !== previousToken
    ) {
      return latestToken;
    }

    const response = await fetch(
      `${API_BASE_URL}/api/auth/refresh`,
      {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    assertRefreshSession();

    const result = await response.json().catch(() => null);

    assertRefreshSession();

    if (!response.ok) {
      if (response.status === 401) {
        expireCurrentSession(
          version,
          sharedSession
        );
      }

      throw new ApiRequestError(
        result?.message || "Unable to renew session",
        response.status
      );
    }

    const token = result?.data?.accessToken;

    if (typeof token !== "string" || !token) {
      throw new ApiRequestError(
        "Invalid refresh response",
        500
      );
    }

    assertRefreshSession();

    localStorage.setItem(TOKEN_KEY, token);

    return token;
  }

  async function coordinatedRefresh(): Promise<string> {
    if (!navigator.locks) {
      return performRefresh();
    }

    return navigator.locks.request(
      AUTH_REFRESH_LOCK,
      { mode: "exclusive" },
      async () => {
        assertRefreshSession();
        return performRefresh();
      }
    );
  }

  const pending = coordinatedRefresh();

  refreshPromise = pending;

  try {
    return await pending;
  } finally {
    if (refreshPromise === pending) {
      refreshPromise = null;
    }
  }
}


export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const publicEndpoints = [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/refresh",
    "/api/auth/logout",
  ];

  const isPublic = publicEndpoints.includes(
    endpoint.split("?")[0] || ""
  );

  const originalToken = getAccessToken();
  const requestSessionVersion = sessionVersion;
  const requestSharedSession = getSharedSessionId();

  function assertRequestSession(): void {
    if (!isPublic) {
      assertSessionVersion(requestSessionVersion);

      if (
        requestSharedSession !== getSharedSessionId()
      ) {
        throw new ApiRequestError(
          "Account changed in another browser tab",
          409
        );
      }
    }

    options.signal?.throwIfAborted();
  }

  async function send(token: string | null) {
    assertRequestSession();

    const headers = new Headers(options.headers);

    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (token && !isPublic) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    return fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      credentials: "include",
      headers,
    });
  }

  let response = await send(originalToken);

  assertRequestSession();

  if (
    response.status === 401 &&
    !isPublic &&
    originalToken
  ) {
    const currentToken = getAccessToken();

    if (!currentToken) {
      throw new ApiRequestError("Session ended", 401);
    }

    const renewedToken =
      currentToken !== originalToken
        ? currentToken
        : await renewAccessToken();

    assertRequestSession();

    response = await send(renewedToken);

    assertRequestSession();
  }

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiRequestError(
      result?.message || "Something went wrong",
      response.status
    );
  }

  assertRequestSession();

  return result as T;
}
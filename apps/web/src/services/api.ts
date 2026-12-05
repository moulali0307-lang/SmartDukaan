const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:4000";

const TOKEN_KEY = "smart-dukaan-token";

let refreshPromise: Promise<string> | null = null;
let sessionVersion = 0;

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
  sessionVersion++;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken(): void {
  sessionVersion++;
  localStorage.removeItem(TOKEN_KEY);
}

async function renewAccessToken(): Promise<string> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const version = sessionVersion;

  refreshPromise = (async () => {
    const response = await fetch(
      `${API_BASE_URL}/api/auth/refresh`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    const result = await response.json().catch(() => null);

    if (!response.ok) {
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

    if (version !== sessionVersion) {
      throw new ApiRequestError(
        "Account session changed",
        409
      );
    }

    saveAccessToken(token);
    return token;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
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

  async function send(token: string | null) {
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

    response = await send(renewedToken);
  }

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiRequestError(
      result?.message || "Something went wrong",
      response.status
    );
  }

  return result as T;
}

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:4000";

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem("smart-dukaan-token");
}

export function saveAccessToken(token: string): void {
  localStorage.setItem("smart-dukaan-token", token);
}

export function clearAccessToken(): void {
  localStorage.removeItem("smart-dukaan-token");
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAccessToken();

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const result = await response.json();

  if (!response.ok) {
    throw new ApiRequestError(
      result.message || "Something went wrong",
      response.status
    );
  }

  return result as T;
}

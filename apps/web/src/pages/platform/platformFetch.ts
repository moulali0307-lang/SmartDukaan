const RETRYABLE = new Set([502, 503, 504]);
const TIMEOUT_MS = 45000;

function pause(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Request cancelled", "AbortError"));
      return;
    }

    const cancel = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(new DOMException("Request cancelled", "AbortError"));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, ms);

    signal?.addEventListener("abort", cancel, { once: true });
  });
}

// MB_ADMIN_URL_NORMALIZATION
export function normalizePlatformUrl(url: string): string {
  const match = url.match(
    /^((?:https?:\/\/[^/?#]+)?\/api\/platform(?:\/[^?#]*)?)([?#].*)?$/
  );

  if (!match) return url;

  return match[1].replace(/\/+$/, "") + (match[2] ?? "");
}

export async function platformFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const method = (options.method ?? "GET").toUpperCase();
  const safeRead = method === "GET" || method === "HEAD";
  const attempts = safeRead ? 2 : 1;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const external = options.signal;

    const cancel = () => controller.abort();

    if (external?.aborted) {
      throw new DOMException("Request cancelled", "AbortError");
    }

    external?.addEventListener("abort", cancel, { once: true });

    const timer = setTimeout(cancel, TIMEOUT_MS);
    let retry = false;

    try {
      const response = await fetch(normalizePlatformUrl(url), {
        ...options,
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal
      });

      if (
        safeRead &&
        RETRYABLE.has(response.status) &&
        attempt + 1 < attempts
      ) {
        await response.body?.cancel();
        retry = true;
      } else {
        const raw = await response.text();

        if (external?.aborted) {
          throw new DOMException("Request cancelled", "AbortError");
        }

        let parsed: unknown;

        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = null;
        }

        if (
          !parsed ||
          typeof parsed !== "object" ||
          Array.isArray(parsed)
        ) {
          const message =
            response.status === 401
              ? "UNAUTHORIZED"
              : response.status === 429
                ? "Too many requests. Please wait and try again."
                : response.status >= 500
                  ? "Server temporarily unavailable. Please retry."
                  : "Unexpected server response. Please refresh.";

          parsed = {
            success: false,
            message
          };
        }

        return new Response(JSON.stringify(parsed), {
          status: response.status === 204 ||
                  response.status === 205 ||
                  response.status === 304
                    ? 502
                    : response.status,
          headers: {
            "Content-Type": "application/json"
          }
        });
      }

    } catch (error) {
      if (external?.aborted) {
        throw new DOMException("Request cancelled", "AbortError");
      }

      if (safeRead && attempt + 1 < attempts) {
        retry = true;
      } else if (!safeRead) {
        throw new Error(
          "Request could not be confirmed. Check the current status before trying again."
        );
      } else if (controller.signal.aborted) {
        throw new Error(
          "Server response timed out. Please refresh and try again."
        );
      } else {
        throw new Error(
          "Unable to connect to Mana Business. Check your connection."
        );
      }
    } finally {
      clearTimeout(timer);
      external?.removeEventListener("abort", cancel);
    }

    if (retry) {
      await pause(1500, external);
    }
  }

  throw new Error("Server temporarily unavailable.");
}
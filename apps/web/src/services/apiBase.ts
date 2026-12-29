const configured = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "");
const staging = typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app";

function resolveApiBase(): string {
  if (staging) return "";
  if (!configured) return import.meta.env.PROD ? "" : "http://localhost:4000";
  if (import.meta.env.PROD) {
    const target = new URL(configured, window.location.origin);
    if (target.protocol !== "https:" || target.username || target.password ||
        target.search || target.hash) {
      throw new Error("Invalid production API address");
    }
    return target.href.replace(/\/+$/, "");
  }
  return configured;
}

export const API_BASE_URL = resolveApiBase();

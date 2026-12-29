export function webOrigins(env = process.env): string[] {
  const production = env.NODE_ENV === "production";
  const fallback = production ? "" : "http://localhost:5173";
  const origins = (env.WEB_ORIGIN || fallback).split(",").map(value => value.trim());
  if (production && origins.some(value => {
    try {
      const url = new URL(value);
      return url.protocol !== "https:" || url.origin !== value || value.includes("*");
    } catch {
      return true;
    }
  })) {
    throw new Error("WEB_ORIGIN must list exact HTTPS origins in production");
  }
  return origins;
}

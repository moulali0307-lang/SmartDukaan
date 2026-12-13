export function registerManaBusinessPwa() {

  if (
    !import.meta.env.PROD ||
    import.meta.env.VITE_PWA_ENABLED !== "true" ||
    !window.isSecureContext ||
    !("serviceWorker" in navigator)
  ) return;

  navigator.serviceWorker
    .register("/mb-sw.js", { scope: "/" })
    .catch(() => {
      console.warn(
        "Mana Business offline fallback unavailable."
      );
    });
}
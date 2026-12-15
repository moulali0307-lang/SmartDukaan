import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
  }>;
}

export default function InstallApp() {
  const [prompt, setPrompt] =
    useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };

    const installed = () => setPrompt(null);

    window.addEventListener(
      "beforeinstallprompt", handler
    );

    window.addEventListener(
      "appinstalled", installed
    );

    return () => {
      window.removeEventListener(
        "beforeinstallprompt", handler
      );

      window.removeEventListener(
        "appinstalled", installed
      );
    };
  }, []);

  if (!prompt) return null;

  async function install() {
    if (!prompt) return;

    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      // Browser may reject an unavailable prompt.
    } finally {
      setPrompt(null);
    }
  }

  return (
    <button
      type="button"
      id="mb-pwa-install-button"
      onClick={install}
      style={{
        position: "fixed",
        bottom: "max(76px, env(safe-area-inset-bottom))",
        right: 18,
        zIndex: 850,
        padding: "12px 18px",
        border: 0,
        borderRadius: 12,
        background: "#2563eb",
        color: "#ffffff",
        fontFamily: "inherit",
        fontWeight: 600,
        cursor: "pointer",
        boxShadow: "0 6px 20px #00000020"
      }}
    >
      Install Mana Business
    </button>
  );
}
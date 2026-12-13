import { registerManaBusinessPwa } from "./services/offline/registerPwa";
import InstallApp from "./components/system/InstallApp";
import AppErrorBoundary from "./components/system/AppErrorBoundary";
import ConnectivityMonitor from "./components/system/ConnectivityMonitor";
import './themes/SignatureFinal.css';
import './themes/SignatureWorkspace.css';
import { installPremiumThemeSelector } from "./themes/installPremiumThemes";

import './hooks/useTheme';
import './styles/themes.css';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './themes/EnterpriseDesign.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <><AppErrorBoundary><><App /><InstallApp /></></AppErrorBoundary><ConnectivityMonitor /></>
  </StrictMode>,
)


if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    installPremiumThemeSelector,
    { once: true }
  );
} else {
  installPremiumThemeSelector();
}


if (
  import.meta.env.PROD &&
  "serviceWorker" in navigator
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sd-sw.js")
      .catch(() => {
        console.warn(
          "Mana Business service worker unavailable"
        );
      });
  });
}

registerManaBusinessPwa();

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
    <App />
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

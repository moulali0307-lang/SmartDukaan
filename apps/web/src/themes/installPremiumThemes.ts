import {
  premiumThemes,
  getSavedTheme,
  applyPremiumTheme,
  DEFAULT_THEME
} from "./premiumThemes";

import "./PremiumThemes.css";

export function installPremiumThemeSelector() {
  applyPremiumTheme(getSavedTheme().id, false);

  if (document.getElementById("sdp-theme-launcher")) {
    return;
  }

  const launcher = document.createElement("button");

  launcher.id = "sdp-theme-launcher";
  launcher.type = "button";
  launcher.title = "Mana Business themes";
  launcher.setAttribute("aria-label", "Choose application theme");

  launcher.innerHTML = `
    <svg viewBox="0 0 24 24" width="21" height="21"
      fill="none" stroke="currentColor" stroke-width="1.7"
      aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 1.4-3.4
        1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3
        9 9 0 0 0-9-9Z"/>
      <circle cx="7.5" cy="11" r="1"/>
      <circle cx="10" cy="7" r="1"/>
      <circle cx="15" cy="7.5" r="1"/>
      <circle cx="17" cy="11.5" r="1"/>
    </svg>
    <span>Themes</span>
  `;

  const dialog = document.createElement("dialog");

  dialog.id = "sdp-theme-dialog";
  dialog.setAttribute("aria-labelledby", "sdp-theme-title");

  let selected = getSavedTheme().id;
  let original = selected;
  let committed = false;

  function render() {
    dialog.innerHTML = `
      <div class="sdp-theme-header">
        <div>
          <small>MANA BUSINESS SIGNATURE</small>
          <h2 id="sdp-theme-title">Make it yours.</h2>
          <p>Choose from 10 premium appearances.</p>
        </div>
        <button type="button" data-action="close"
          aria-label="Close theme selector">×</button>
      </div>

      <div class="sdp-theme-grid">
        ${premiumThemes.map(t => `
          <button type="button"
            class="sdp-theme-card ${selected === t.id ? "selected" : ""}"
            data-theme-id="${t.id}"
            aria-pressed="${selected === t.id}"
            style="--preview-accent:${t.accent}">
            <div class="sdp-mini-preview"
              style="background:${t.background};color:${t.text}">
              <div class="sdp-mini-header">
                <span style="background:${t.accent}"></span>
                MANA BUSINESS
              </div>
              <div class="sdp-mini-revenue"
                style="background:${t.surface}">
                <small>Business revenue</small>
                <strong>&#8377;24,850</strong>
                <svg viewBox="0 0 160 38" aria-hidden="true">
                  <path d="M0 32 Q20 12 40 23 T80 17 T120 12 T160 3"
                    fill="none" stroke="${t.accent}"
                    stroke-width="3"/>
                </svg>
              </div>
              <div class="sdp-mini-stats">
                <div style="background:${t.surface}">148<br><small>Orders</small></div>
                <div style="background:${t.surface}">386<br><small>Customers</small></div>
              </div>
            </div>
            <div class="sdp-theme-name">
              <strong>${t.name}</strong>
              <small>${t.description}</small>
            </div>
          </button>
        `).join("")}
      </div>

      <div class="sdp-theme-footer">
        <button type="button" data-action="reset">
          Default theme
        </button>
        <button type="button" data-action="apply">
          Apply theme
        </button>
      </div>
    `;
  }

  launcher.addEventListener("click", () => {
    original = getSavedTheme().id;
    selected = original;
    committed = false;

    render();

    if (!dialog.open) dialog.showModal();
  });

  dialog.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const themeButton = target.closest<HTMLElement>("[data-theme-id]");

    if (themeButton?.dataset.themeId) {
      selected = themeButton.dataset.themeId;
      applyPremiumTheme(selected, false);
      render();

      dialog.querySelector<HTMLElement>(
        `[data-theme-id="${selected}"]`
      )?.focus({ preventScroll: true });

      return;
    }

    const action = target.closest<HTMLElement>("[data-action]")
      ?.dataset.action;

    if (action === "reset") {
      selected = DEFAULT_THEME;
      applyPremiumTheme(selected, false);
      render();
    }

    if (action === "apply") {
      applyPremiumTheme(selected, true);
      committed = true;
      dialog.close();
    }

    if (action === "close" || target === dialog) {
      dialog.close();
    }
  });

  dialog.addEventListener("close", () => {
    if (!committed) {
      applyPremiumTheme(original, false);
    }

    launcher.focus();
  });

  window.addEventListener("storage", event => {
    if (event.key === "smart-dukaan-premium-theme" && !dialog.open) {
      applyPremiumTheme(getSavedTheme().id, false);
    }
  });

  document.body.append(launcher, dialog);
}

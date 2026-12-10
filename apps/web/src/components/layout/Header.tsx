import { getBusinessConfig, canAccessBusinessModule } from "../../config/businessTypes";
import ProductRequestNotifications from "./ProductRequestNotifications";
import NotificationPanel from "./NotificationPanel";
import { useProductRequestNotifications } from "../../hooks/useProductRequestNotifications";
import { useNotifications } from "../../hooks/useNotifications";

import { useLanguage, type Language, type TranslationKey } from "../../i18n/language";
import { useTheme, setTheme, type Theme } from "../../hooks/useTheme";
import { useState } from "react";
import {
  Bell,
  Search,
  LogOut,
  Menu,
  Settings,
  User,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

interface HeaderProps {
  businessTypeCode: string;
  userRole: string;
  storeId: string | undefined;
  title: string;
  description: string;
  onLogout: () => void;
  userInitials: string;
  onMenuToggle: () => void;
}

const moduleKeys: Record<string, TranslationKey> = {
  "/": "dashboard",
  "/billing": "billing",
  "/products": "products",
  "/inventory": "inventory",
  "/customers": "customers",
  "/suppliers": "suppliers",
  "/transactions": "transactions",
  "/reports": "reports",
  "/settings": "settings",
};

const modules = [
  { name: "Dashboard", path: "/" },
  { name: "Billing / POS", path: "/billing" },
  { name: "Products", path: "/products" },
  { name: "Inventory", path: "/inventory" },
  { name: "Customers", path: "/customers" },
  { name: "Suppliers", path: "/suppliers" },
  { name: "Transactions", path: "/transactions" },
  { name: "Reports & Analytics", path: "/reports" },
  { name: "Settings", path: "/settings" },
];

export default function Header({
  businessTypeCode,
  title,
  description,
  onLogout,
  userInitials,
  onMenuToggle,
  userRole,
  storeId,
}: HeaderProps) {
  const [panel, setPanel] = useState<
    "profile" | "search" | "notifications" | null
  >(null);

  const notifications = useNotifications(panel === "notifications");

  const productRequests = useProductRequestNotifications(
    panel === "notifications",
    userRole,
    storeId
  );

  const notificationTotal =
    (
      userRole === "OWNER" || userRole === "MANAGER"
        ? notifications.data?.total ?? 0
        : 0
    ) +
    (productRequests.data?.total ?? 0);
  const industry = getBusinessConfig(businessTypeCode);
  const theme = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const [query, setQuery] = useState("");

  const results = modules.filter(item =>
    canAccessBusinessModule(businessTypeCode, item.path)
  ).filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()) || t(moduleKeys[item.path]).toLowerCase().includes(query.toLowerCase())
  );

  return (
    <header className="topbar">
      <button
        className="icon-btn mobile-menu-btn sd-global-menu-toggle"
        aria-label="Toggle navigation"
        onClick={onMenuToggle}
      >
        <Menu size={22} />
      </button>

      <div>
        <h1>{title}</h1>
        {businessTypeCode !== "LOADING" && (
          <div className="sd-header-industry" style={{ color: industry.color }}>
            <span className="sd-industry-dot" />
            {industry.name}
          </div>
        )}
        <p>{description}</p>
      </div>

      <div className="top-actions profile-menu-wrapper">
        <button
          className="icon-btn sd-premium-search"
          aria-label="Search"
          aria-expanded={panel === "search"}
          onClick={() =>
            setPanel(panel === "search" ? null : "search")
          }
        >
          <Search size={19} /><span>Search modules</span>
        </button>

        <button
          className="icon-btn"
          aria-label="Notifications"
          aria-expanded={panel === "notifications"}
          onClick={() =>
            setPanel(
              panel === "notifications" ? null : "notifications"
            )
          }
        >
          <Bell size={19} />
          {notificationTotal > 0 && (
            <span className="sd-notification-count">
              {notificationTotal > 99
                ? "99+"
                : notificationTotal}
            </span>
          )}
        </button>

        <button
          className="profile-btn"
          aria-label="User profile"
          aria-expanded={panel === "profile"}
          onClick={() =>
            setPanel(panel === "profile" ? null : "profile")
          }
        >
          {userInitials || "U"}
        </button>

        {panel && (
          <div
            className="profile-dropdown sd-header-panel"
            onKeyDown={(event) => {
              if (event.key === "Escape") setPanel(null);
            }}
          >
            <div className="sd-header-panel-title">
              <strong>
                {panel === "profile"
                  ? t("account")
                  : panel === "search"
                    ? "Search modules"
                    : t("notifications")}
              </strong>

              <button
                className="icon-btn"
                aria-label="Close panel"
                onClick={() => setPanel(null)}
              >
                <X size={16} />
              </button>
            </div>

            {panel === "profile" && (
              <>
                <div className="profile-dropdown-heading">
                  <div className="profile-dropdown-avatar">
                    {userInitials || "U"}
                  </div>
                  <div>
                    <strong>{t("account")}</strong>
                    <span>Smart Dukaan</span>
                  </div>
                </div>

                <Link
                  to="/settings"
                  className="profile-dropdown-item"
                  onClick={() => setPanel(null)}
                >
                  <User size={17} />
                  {t("profile")}
                </Link>

                <Link
                  to="/settings"
                  className="profile-dropdown-item"
                  onClick={() => setPanel(null)}
                >
                  <Settings size={17} />
                  {t("settings")}
                </Link>

                <div className="sd-theme-picker">
  <label htmlFor="sd-header-theme">{t("appearance")}</label>
  <select
    id="sd-header-theme"
    value={theme}
    onChange={(event) =>
      setTheme(event.target.value as Theme)
    }
  >
    <option value="Light">{t("light")}</option>
    <option value="Dark">{t("dark")}</option>
    <option value="System">{t("system")}</option>
  </select>
</div>
<div className="sd-theme-picker">
  <label htmlFor="sd-language">
    {t("language")}
  </label>

  <select
    id="sd-language"
    value={language}
    onChange={(event) =>
      setLanguage(event.target.value as Language)
    }
  >
    <option value="en">English</option>
    <option value="te">Ã Â°Â¤Ã Â±â€ Ã Â°Â²Ã Â±ÂÃ Â°â€”Ã Â±Â</option>
    <option value="hi">Ã Â¤Â¹Ã Â¤Â¿Ã Â¤Â¨Ã Â¥ÂÃ Â¤Â¦Ã Â¥â‚¬</option>
  </select>
</div>
<div className="profile-dropdown-divider" />

                <button
                  className="profile-dropdown-item logout-item"
                  onClick={onLogout}
                >
                  <LogOut size={17} />
                  {t("logout")}
                </button>
              </>
            )}

            {panel === "search" && (
              <>
                <input
                  className="sd-module-search"
                  placeholder="Search modules..."
                  aria-label="Search modules"
                  value={query}
                  onChange={(event) =>
                    setQuery(event.target.value)
                  }
                  autoFocus
                />

                {results.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    className="profile-dropdown-item"
                    onClick={() => {
                      setPanel(null);
                      setQuery("");
                    }}
                  >
                    {t(moduleKeys[item.path])}
                  </Link>
                ))}

                {results.length === 0 && (
                  <p className="sd-header-empty">
                    No matching modules.
                  </p>
                )}
              </>
            )}

            {panel === "notifications" && (
              <>
  <ProductRequestNotifications
    state={productRequests}
    onClose={() => setPanel(null)}
  />

  {(userRole === "OWNER" ||
    userRole === "MANAGER") && (
    <NotificationPanel
      state={notifications}
      onClose={() => setPanel(null)}
    />
  )}

  {userRole !== "OWNER" &&
    userRole !== "MANAGER" && (
    <p className="sd-header-empty">
      No notifications available for your role.
    </p>
  )}
</>
            )}
          </div>
        )}
      </div>
    </header>
  );
}





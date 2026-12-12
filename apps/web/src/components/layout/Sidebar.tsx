import { BRANDING } from "../../config/branding";
import { getBusinessConfig, canAccessBusinessModule } from "../../config/businessTypes";
import { CreditCard as SubscriptionIcon } from "lucide-react";
import { Wallet as ExpenseMenuIcon } from "lucide-react";
import { RotateCcw as SalesReturnIcon } from "lucide-react";
import { Banknote as CashRegisterIcon } from "lucide-react";
import { Wallet as SdCreditIcon, ShoppingBag as SdPurchaseIcon } from "lucide-react";
import { useLanguage } from "../../i18n/language";

import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  Receipt,
  BarChart3,
  Settings,
  Truck,
  Warehouse,
  ClipboardList,
  ClipboardCheck,
} from "lucide-react";
import { NavLink, useLocation as useSidebarLocation } from "react-router-dom";

interface SidebarProps {
  storeName: string;
  businessTypeCode: string;
  userName: string;
  userRole: string;
  shopInitials: string;
  userInitials: string;
}

const menuItems = [
  { name: "dashboard" as const, path: "/", icon: LayoutDashboard },
  { name: "billing" as const, path: "/billing", icon: ShoppingCart },
  { name: "billing" as const, path: "/sales-returns", icon: SalesReturnIcon },
  { name: "billing" as const, path: "/cash-register", icon: CashRegisterIcon },
  { name: "products" as const, path: "/products", icon: Package },
  { name: "inventory" as const, path: "/inventory", icon: Warehouse },
  { name: "customers" as const, path: "/udhaar", icon: SdCreditIcon },
  { name: "customers" as const, path: "/customers", icon: Users },
  { name: "suppliers" as const, path: "/suppliers", icon: Truck },
{ name: "suppliers" as const, path: "/purchases", icon: SdPurchaseIcon },
  { name: "transactions" as const, path: "/transactions", icon: Receipt },
  { name: "reports" as const, path: "/expenses", icon: ExpenseMenuIcon },
  { name: "reports" as const, path: "/reports", icon: BarChart3 },
];

export default function Sidebar({
  storeName,
  businessTypeCode,
  userName,
  userRole,
  shopInitials,
  userInitials,
}: SidebarProps) {
  const sidebarLocation = useSidebarLocation();
  const industry = getBusinessConfig(businessTypeCode);

  const supplierLedgerActive =
    sidebarLocation.pathname === "/supplier-ledger" ||
    sidebarLocation.pathname.startsWith("/supplier-ledger/");

  const { t, language } = useLanguage();

  const canReviewRequests = userRole === "OWNER";

  const canViewCashRegister = [
    "OWNER",
    "MANAGER"
  ].includes(userRole);

  const cashRegisterLabels = {
    en: "Cash Register",
    te: "\u0c15\u0c4d\u0c2f\u0c3e\u0c37\u0c4d \u0c30\u0c3f\u0c1c\u0c3f\u0c38\u0c4d\u0c1f\u0c30\u0c4d",
    hi: "\u0915\u0948\u0936 \u0930\u091c\u093f\u0938\u094d\u091f\u0930"
  };

  const cashRegisterLabel =
    cashRegisterLabels[
      language as keyof typeof cashRegisterLabels
    ] ?? cashRegisterLabels.en;

  const canViewMyRequests = [
    "OWNER",
    "MANAGER",
    "CASHIER"
  ].includes(userRole);

  const requestLabels = {
    en: {
      review: "Product Requests",
      mine: "My Requests"
    },
    te: {
      review: "\u0c09\u0c24\u0c4d\u0c2a\u0c24\u0c4d\u0c24\u0c3f \u0c05\u0c2d\u0c4d\u0c2f\u0c30\u0c4d\u0c25\u0c28\u0c32\u0c41",
      mine: "\u0c28\u0c3e \u0c05\u0c2d\u0c4d\u0c2f\u0c30\u0c4d\u0c25\u0c28\u0c32\u0c41"
    },
    hi: {
      review: "\u0909\u0924\u094d\u092a\u093e\u0926 \u0905\u0928\u0941\u0930\u094b\u0927",
      mine: "\u092e\u0947\u0930\u0947 \u0905\u0928\u0941\u0930\u094b\u0927"
    }
  };

  const labels =
    requestLabels[language as keyof typeof requestLabels] ??
    requestLabels.en;
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-logo">{shopInitials || BRANDING.initials}</div>
        <div>
          <h2>{storeName}</h2>
          {businessTypeCode !== "LOADING" && (
            <div className="sd-business-type-badge" style={{ color: industry.color }}>
              <span className="sd-industry-dot" />
              {industry.name}
            </div>
          )}
          <span>{BRANDING.brandFirst} {BRANDING.brandSecond}</span>
        </div>
      </div>

      <p className="nav-label">{t("mainMenu")}</p>

      <nav>

        {userRole === "OWNER" && (
          <NavLink
            to="/subscription"
            className={({ isActive }) =>
              isActive ? "active" : ""
            }
          >
            <SubscriptionIcon size={20} />
            <span>
              {language === "te"
                ? "\u0c28\u0c3e \u0c38\u0c2c\u0c4d\u0c38\u0c4d\u0c15\u0c4d\u0c30\u0c3f\u0c2a\u0c4d\u0c37\u0c28\u0c4d"
                : language === "hi"
                  ? "\u092e\u0947\u0930\u0940 \u0938\u0926\u0938\u094d\u092f\u0924\u093e"
                  : "My Subscription"}
            </span>
          </NavLink>
        )}

        {menuItems.filter(item =>
          canAccessBusinessModule(businessTypeCode, item.path)
        ).filter(item =>
          !["/cash-register", "/expenses", "/reports"].includes(item.path) ||
          canViewCashRegister
        ).map((item) => {
            if (item.path === "/sales-returns" && !["OWNER", "MANAGER"].includes(userRole)) return null;
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
  (isActive ||
    (item.path === "/suppliers" && supplierLedgerActive))
    ? "nav-item active"
    : "nav-item"
}
            >
              <Icon size={18} />
              <span>{(item.path === "/cash-register" ? cashRegisterLabel : item.path === "/expenses" ? (language === "te" ? "\u0c16\u0c30\u0c4d\u0c1a\u0c41\u0c32\u0c41" : language === "hi" ? "\u0916\u0930\u094d\u091a" : "Expenses") : item.path === "/purchases" ? "Purchases" : item.path === "/udhaar" ? "Udhaar / Credit" : (item.path === "/sales-returns" ? (language === "te" ? "\u0c38\u0c47\u0c32\u0c4d\u0c38\u0c4d \u0c30\u0c3f\u0c1f\u0c30\u0c4d\u0c28\u0c4d\u0c38\u0c4d" : language === "hi" ? "\u092c\u093f\u0915\u094d\u0930\u0940 \u0935\u093e\u092a\u0938\u0940" : "Sales Returns") : t(item.name)))}</span>
            </NavLink>
          );
        })}

        {canReviewRequests && canAccessBusinessModule(businessTypeCode, "/product-requests") && (
          <NavLink
            to="/product-requests"
            className={({ isActive }) =>
              isActive ? "nav-item active" : "nav-item"
            }
          >
            <ClipboardList size={18} />
            <span>{labels.review}</span>
          </NavLink>
        )}

        {canViewMyRequests && canAccessBusinessModule(businessTypeCode, "/my-product-requests") && (
          <NavLink
            to="/my-product-requests"
            className={({ isActive }) =>
              isActive ? "nav-item active" : "nav-item"
            }
          >
            <ClipboardCheck size={18} />
            <span>{labels.mine}</span>
          </NavLink>
        )}

              {userRole === "OWNER" && (
          <NavLink
            to="/staff"
            className={({ isActive }) =>
              isActive ? "nav-item active" : "nav-item"
            }
          >
            <Users size={18} />
            <span>Staff Management</span>
          </NavLink>
        )}
</nav>

      <div className="sidebar-bottom">
        <NavLink to="/settings" className="nav-item">
          <Settings size={18} />
          <span>{t("settings")}</span>
        </NavLink>

        <div className="shop-profile">
          <div className="avatar">{userInitials || "U"}</div>
          <div>
            <strong>{userName}</strong>
            <span>{userRole}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}



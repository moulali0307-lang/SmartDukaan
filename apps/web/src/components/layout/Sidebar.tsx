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
  userName: string;
  userRole: string;
  shopInitials: string;
  userInitials: string;
}

const menuItems = [
  { name: "dashboard" as const, path: "/", icon: LayoutDashboard },
  { name: "billing" as const, path: "/billing", icon: ShoppingCart },
  { name: "products" as const, path: "/products", icon: Package },
  { name: "inventory" as const, path: "/inventory", icon: Warehouse },
  { name: "customers" as const, path: "/udhaar", icon: SdCreditIcon },
  { name: "customers" as const, path: "/customers", icon: Users },
  { name: "suppliers" as const, path: "/suppliers", icon: Truck },
{ name: "suppliers" as const, path: "/purchases", icon: SdPurchaseIcon },
  { name: "transactions" as const, path: "/transactions", icon: Receipt },
  { name: "reports" as const, path: "/reports", icon: BarChart3 },
];

export default function Sidebar({
  storeName,
  userName,
  userRole,
  shopInitials,
  userInitials,
}: SidebarProps) {
  const sidebarLocation = useSidebarLocation();

  const supplierLedgerActive =
    sidebarLocation.pathname === "/supplier-ledger" ||
    sidebarLocation.pathname.startsWith("/supplier-ledger/");

  const { t, language } = useLanguage();

  const canReviewRequests = userRole === "OWNER";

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
        <div className="brand-logo">{shopInitials || "SD"}</div>
        <div>
          <h2>{storeName}</h2>
          <span>SMART DUKAAN</span>
        </div>
      </div>

      <p className="nav-label">{t("mainMenu")}</p>

      <nav>
        {menuItems.map((item) => {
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
              <span>{(item.path === "/purchases" ? "Purchases" : item.path === "/udhaar" ? "Udhaar / Credit" : t(item.name))}</span>
            </NavLink>
          );
        })}

        {canReviewRequests && (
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

        {canViewMyRequests && (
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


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
} from "lucide-react";
import { NavLink } from "react-router-dom";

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
  { name: "customers" as const, path: "/customers", icon: Users },
  { name: "suppliers" as const, path: "/suppliers", icon: Truck },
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
  const { t } = useLanguage();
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
                isActive ? "nav-item active" : "nav-item"
              }
            >
              <Icon size={18} />
              <span>{t(item.name)}</span>
            </NavLink>
          );
        })}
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


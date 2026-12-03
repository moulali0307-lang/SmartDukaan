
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

const menuItems = [
  { name: "Dashboard", path: "/", icon: LayoutDashboard },
  { name: "Billing / POS", path: "/billing", icon: ShoppingCart },
  { name: "Products", path: "/products", icon: Package },
  { name: "Inventory", path: "/inventory", icon: Warehouse },
  { name: "Customers", path: "/customers", icon: Users },
  { name: "Suppliers", path: "/suppliers", icon: Truck },
  { name: "Transactions", path: "/transactions", icon: Receipt },
  { name: "Reports & Analytics", path: "/reports", icon: BarChart3 },
];

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-logo">S</div>
        <div>
          <h2>Smart Dukaan</h2>
          <span>SHOP MANAGEMENT</span>
        </div>
      </div>

      <p className="nav-label">MAIN MENU</p>

      <nav>
        {menuItems.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                `nav-item ${isActive ? "active" : ""}`
              }
            >
              <Icon />
              {item.name}
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `nav-item ${isActive ? "active" : ""}`
          }
        >
          <Settings />
          Settings
        </NavLink>

        <div className="shop-profile">
          <div className="avatar">SD</div>
          <div>
            <strong>My Smart Store</strong>
            <span>Administrator</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

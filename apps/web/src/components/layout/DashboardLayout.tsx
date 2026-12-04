
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Header from "./Header";

interface DashboardLayoutProps {
  onLogout: () => void;
}

const pageDetails: Record<
  string,
  { title: string; description: string }
> = {
  "/": {
    title: "Dashboard",
    description: "Welcome back! Here's what's happening today.",
  },
  "/billing": {
    title: "Billing / POS",
    description: "Create sales and manage customer payments.",
  },
  "/products": {
    title: "Products",
    description: "Manage your products and pricing.",
  },
  "/inventory": {
    title: "Inventory",
    description: "Monitor stock levels and product availability.",
  },
  "/customers": {
    title: "Customers",
    description: "Manage your customer database.",
  },
  "/suppliers": {
    title: "Suppliers",
    description: "Manage your suppliers and purchases.",
  },
  "/transactions": {
    title: "Transactions",
    description: "Track all your business transactions.",
  },
  "/reports": {
    title: "Reports & Analytics",
    description: "Analyze your business performance.",
  },
  "/settings": {
    title: "Settings",
    description: "Configure your application.",
  },
};

export default function DashboardLayout({
  onLogout,
}: DashboardLayoutProps) {
  const location = useLocation();

  const page = pageDetails[location.pathname] ?? {
    title: "Smart Dukaan",
    description: "Shop management",
  };

  return (
    <div className="app">
      <Sidebar />

      <main className="main">
        <Header
          title={page.title}
          description={page.description}
          onLogout={onLogout}
        />

        <Outlet />

        <footer>
          {"© 2026 Smart Dukaan. Built for smarter businesses."}
        </footer>
      </main>
    </div>
  );
}

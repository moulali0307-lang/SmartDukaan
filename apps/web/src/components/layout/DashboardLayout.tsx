import { StoreCurrencyProvider } from "../../context/StoreCurrencyContext";
import "./PremiumLayout.css";
import BusinessPanel from "./BusinessPanel";
import { useLanguage, type TranslationKey } from "../../i18n/language";
import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Header from "./Header";
import SubscriptionBanner from "./SubscriptionBanner";
import { apiRequest, ApiRequestError } from "../../services/api";

interface DashboardLayoutProps {
  onLogout: () => void;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  store: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    country: string;
    businessType?: {
      id: string;
      code: string;
      name: string;
    } | null;
  };
}

interface ProfileResponse {
  success: boolean;
  data: UserProfile;
  message?: string;
}

const pageDetails: Record<
  string,
  { title: string; description: string }
> = {
    "/staff": {
    title: "Staff Management",
    description: "Manage employees and store access.",
  },
"/subscription": {
    title: "My Subscription",
    description: "Manage your subscription and billing.",
  },
"/supplier-ledger": {
    title: "Supplier Ledger",
    description: "Manage supplier payments and outstanding balances"
  },

  "/purchases": {
    title: "Purchase Invoices",
    description: "Manage supplier purchases and incoming stock"
  },
  "/udhaar": {
    title: "Udhaar / Credit",
    description: "Manage customer credit and repayments"
  },
  "/": {
    title: "Dashboard",
    description: "Welcome back! Here's what's happening today.",
  },
  "/cash-register": {
    title: "Cash Register",
    description: "Manage daily cash, collections and reconciliation.",
  },

  "/sales-returns": {
    title: "Sales Returns & Refunds",
    description: "Manage customer returns, inventory restoration and refunds.",
  },
"/billing": {
    title: "Billing / POS",
    description: "Create sales and manage customer payments.",
  },
  "/products": {
    title: "Products",
    description: "Manage your products and pricing.",
  },
  "/product-requests": {
    title: "Product Requests",
    description: "Review and approve product registration requests.",
  },
  "/my-product-requests": {
    title: "My Product Requests",
    description: "Track your submitted product registration requests.",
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
  "/expenses": {
    title: "Expense Management",
    description: "Track and manage your business expenses.",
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

function getInitials(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) return "U";

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }

  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export default function DashboardLayout({
  onLogout,
}: DashboardLayoutProps) {
  const location = useLocation();
  const { t } = useLanguage();

  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const response = await apiRequest<ProfileResponse>("/api/auth/me");

        if (active && response.success && response.data) {
          setProfile(response.data);
        }
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) {
          onLogout();
          return;
        }

        console.error("Unable to load user profile:", error);
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [onLogout]);

  const [sidebarOpen, setSidebarOpen] = useState(false); const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const page = pageDetails[location.pathname] ?? {
    title: "Smart Dukaan",
    description: "Shop management",
  };

  const pageKeys: Record<string, TranslationKey> = {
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

  const pageKey = pageKeys[location.pathname];

  const storeName = profile?.store?.name || "Smart Dukaan";
  const userName = profile?.name || "User";
  const userRole = profile?.role || "";
  const businessTypeCode = profile
    ? profile.store.businessType?.code ?? "RETAIL"
    : "LOADING";

  const shopInitials = getInitials(storeName);
  const userInitials = getInitials(userName);

  return (
    <div className={`app ${sidebarOpen ? "sidebar-open" : ""} ${sidebarCollapsed ? "sd-sidebar-collapsed" : ""}`}>
      {sidebarOpen && (
        <button className="mobile-overlay" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
      )}
      <Sidebar
        storeName={storeName}
        businessTypeCode={businessTypeCode}
        userName={userName}
        userRole={userRole}
        shopInitials={shopInitials}
        userInitials={userInitials}
      />

      <main className={`main ${location.pathname === "/billing" ? "sd-premium-pos" : ""}`}>
        <Header
          userRole={userRole}
          storeId={profile?.store.id} onMenuToggle={() => window.innerWidth <= 900 ? setSidebarOpen(value => !value) : setSidebarCollapsed(value => !value)}
          businessTypeCode={businessTypeCode}
          title={pageKey ? t(pageKey) : page.title}
          description={page.description}
          onLogout={onLogout}
          userInitials={userInitials}
        />

        {profile?.store.id && <SubscriptionBanner key={profile.store.id} owner={userRole === "OWNER"} />}
        {userRole === "OWNER" && location.pathname === "/" && profile && <BusinessPanel key={profile.store.id} />}
        {profile?.store.id && profile.store.currency ? (
  <StoreCurrencyProvider
    key={profile.store.id}
    storeId={profile.store.id}
    country={profile.store.country}
    currency={profile.store.currency}
  >
    <Outlet context={{
      userRole,
      storeId: profile.store.id,
      businessTypeCode
    }} />
  </StoreCurrencyProvider>
) : (
  <div className="panel" role="status">
    Loading store configuration...
    <button onClick={() => window.location.reload()}>
      Retry
    </button>
  </div>
)}

        <footer>
          {"Ãƒâ€šÃ‚Â© 2026 Smart Dukaan. Built for smarter businesses."}
        </footer>
      </main>
    </div>
  );
}

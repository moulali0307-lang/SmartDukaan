import publicPages from "./publicPages.json";
const PublicSite = sdRouteLazy(() => import("./pages/PublicSite"));
import { lazy as sdRouteLazy, Suspense as SdRouteSuspense } from "react";
const Subscription = sdRouteLazy(() => import("./pages/Subscription"));
const Pricing = sdRouteLazy(() => import("./pages/Pricing"));
const PlatformAdmin = sdRouteLazy(() => import("./pages/platform/PlatformAdmin"));
const Staff = sdRouteLazy(() => import("./pages/Staff"));
const SalesReturns = sdRouteLazy(() => import("./pages/SalesReturns"));
const CashRegister = sdRouteLazy(() => import("./pages/CashRegister"));
const Transactions = sdRouteLazy(() => import("./pages/Transactions"));
const Reports = sdRouteLazy(() => import("./pages/Reports"));
const Expenses = sdRouteLazy(() => import("./pages/Expenses"));
const SupplierStatement = sdRouteLazy(() => import("./pages/SupplierStatement"));
const SupplierLedger = sdRouteLazy(() => import("./pages/SupplierLedger"));
const Purchases = sdRouteLazy(() => import("./pages/Purchases"));
const Suppliers = sdRouteLazy(() => import("./pages/Suppliers"));
const Udhaar = sdRouteLazy(() => import("./pages/Udhaar"));
const Customers = sdRouteLazy(() => import("./pages/Customers"));
const MyProductRequests = sdRouteLazy(() => import("./pages/MyProductRequests"));
const ProductRequests = sdRouteLazy(() => import("./pages/ProductRequests"));
const Inventory = sdRouteLazy(() => import("./pages/Inventory"));
const Products = sdRouteLazy(() => import("./pages/Products"));

import { useState, useEffect, useRef, useCallback } from "react";
import {
  BrowserRouter,
  useLocation,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";

import DashboardLayout from "./components/layout/DashboardLayout";
import Dashboard from "./pages/Dashboard";
const Billing = sdRouteLazy(() => import("./pages/Billing"));
const Settings = sdRouteLazy(() => import("./pages/Settings"));
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import {
  getAccessToken,
  clearAccessToken,
  getSharedSessionId,
  apiRequest
} from "./services/api";

import "./App.css";


// MB_ADMIN_FLOATING_UI_GUARD
function AdminFloatingUiGuard() {
  const { pathname } = useLocation();

  useEffect(() => {
    const adminRoute =
      /^\/super-admin(?:\/|$)/i.test(pathname);

    const root = document.documentElement;

    root.classList.toggle(
      "mb-super-admin-route",
      adminRoute
    );

    if (adminRoute) {
      const dialog = document.getElementById(
        "sdp-theme-dialog"
      );

      if (
        dialog instanceof HTMLDialogElement &&
        dialog.open
      ) {
        dialog.close();
      }
    }

    return () => {
      root.classList.remove("mb-super-admin-route");
    };
  }, [pathname]);

  return null;
}

function NotFound() {
  return (
    <section className="panel" style={{ marginTop: 24 }}>
      <h2>404 - Page Not Found</h2>
      <p>The page you are looking for does not exist.</p>
    </section>
  );
}

function ProtectedRoutes({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  return isAuthenticated ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace />
  );
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => Boolean(getAccessToken())
  );

  const sessionRef = useRef(getSharedSessionId());

  const logoutLock = useRef(false);

  useEffect(() => {

    function synchronizeSession() {
      const currentSession = getSharedSessionId();

      if (currentSession !== sessionRef.current) {
        sessionRef.current = currentSession;

        window.location.replace("/login");
        return;
      }

      if (!getAccessToken()) {
        setIsAuthenticated(false);
      }
    }

    function handleStorage(event: StorageEvent) {
      if (
        event.storageArea === localStorage &&
        (
          event.key === "smart-dukaan-session-id" ||
          event.key === "smart-dukaan-token" ||
          event.key === null
        )
      ) {
        synchronizeSession();
      }
    }

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", synchronizeSession);

    document.addEventListener(
      "visibilitychange",
      synchronizeSession
    );

    synchronizeSession();

    return () => {
      window.removeEventListener(
        "storage",
        handleStorage
      );

      window.removeEventListener(
        "focus",
        synchronizeSession
      );

      document.removeEventListener(
        "visibilitychange",
        synchronizeSession
      );
    };

  }, []);

  const handleLogin = useCallback(() => {
    sessionRef.current = getSharedSessionId();
    setIsAuthenticated(Boolean(getAccessToken()));
  }, []);

  const handleLogout = useCallback(async () => {
    if (logoutLock.current) return;

    logoutLock.current = true;

    const logoutSession = getSharedSessionId();

    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
      });

      if (logoutSession !== getSharedSessionId()) {
        window.location.replace("/login");
        return;
      }

      clearAccessToken();

      sessionRef.current = getSharedSessionId();

      setIsAuthenticated(false);

    } catch {
      if (logoutSession === getSharedSessionId()) {
        window.alert(
          "Unable to securely logout. Check your connection and try again."
        );
      }
    } finally {
      logoutLock.current = false;
    }
  }, []);

  return (
    <BrowserRouter>
      <AdminFloatingUiGuard />
      <SdRouteSuspense fallback={
  <div
    role="status"
    style={{
      padding: 32,
      color: "var(--sdp-muted)",
      textAlign: "center"
    }}
  >
    Loading workspace...
  </div>
}>
<Routes>
        {(Object.keys(publicPages) as (keyof typeof publicPages)[]).map(path =>
          path !== "/pricing" && (path !== "/" || !isAuthenticated) &&
          <Route key={path} path={path} element={<PublicSite path={path} />} />
        )}
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/super-admin/*" element={<PlatformAdmin />} />
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <Login onLogin={handleLogin} />
            )
          }
        />

        <Route
          path="/register"
          element={
            isAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <Register onLogin={handleLogin} />
            )
          }
        />

        <Route
          element={
            <ProtectedRoutes isAuthenticated={isAuthenticated} />
          }
        >
          <Route
            element={<DashboardLayout onLogout={handleLogout} />}
          >
            <Route path="/staff" element={<Staff />} />
{isAuthenticated && <Route index element={<Dashboard />} />}
            <Route path="/subscription" element={<Subscription />} />

            <Route path="/cash-register" element={<CashRegister />} />
            <Route path="/sales-returns" element={<SalesReturns />} />
          <Route
              path="billing"
              element={<Billing />}
            />

            <Route
              path="products"
              element={<Products />}
            />
          <Route path="product-requests" element={<ProductRequests />} />
          <Route path="my-product-requests" element={<MyProductRequests />} />

            <Route
              path="inventory"
              element={<Inventory />}
            />

            <Route path="/customers" element={<Customers />} />
          <Route path="/udhaar" element={<Udhaar />} />

            <Route path="/suppliers" element={<Suppliers />} />
          <Route path="/supplier-ledger" element={<SupplierLedger />} />
          <Route path="/supplier-ledger/:supplierId" element={<SupplierStatement />} />
          <Route path="/purchases" element={<Purchases />} />

            <Route
              path="transactions"
              element={<Transactions />}
            />

            <Route path="/expenses" element={<Expenses />} />
          <Route
              path="reports"
              element={<Reports />}
            />

            <Route
              path="settings"
              element={<Settings />}
            />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
</SdRouteSuspense>
    </BrowserRouter>
  );
}

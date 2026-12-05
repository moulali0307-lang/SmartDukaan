import Inventory from "./pages/Inventory";
import Products from "./pages/Products";

import { useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";

import DashboardLayout from "./components/layout/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import Billing from "./pages/Billing";
import Settings from "./pages/Settings";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import { getAccessToken, clearAccessToken, apiRequest } from "./services/api";

import "./App.css";

function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="panel" style={{ marginTop: 24 }}>
      <h3>{title}</h3>
      <p style={{ color: "#89958e", marginTop: 10 }}>
        This module is under development.
      </p>
    </section>
  );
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

  const handleLogin = () => {
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
      });

      clearAccessToken();
      setIsAuthenticated(false);
    } catch {
      window.alert(
        "Unable to securely logout. Check your connection and try again."
      );
    }
  };

  return (
    <BrowserRouter>
      <Routes>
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
            <Route index element={<Dashboard />} />

            <Route
              path="billing"
              element={<Billing />}
            />

            <Route
              path="products"
              element={<Products />}
            />

            <Route
              path="inventory"
              element={<Inventory />}
            />

            <Route
              path="customers"
              element={<PlaceholderPage title="Customer Management" />}
            />

            <Route
              path="suppliers"
              element={<PlaceholderPage title="Supplier Management" />}
            />

            <Route
              path="transactions"
              element={<PlaceholderPage title="Transactions" />}
            />

            <Route
              path="reports"
              element={<PlaceholderPage title="Reports & Analytics" />}
            />

            <Route
              path="settings"
              element={<Settings />}
            />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}



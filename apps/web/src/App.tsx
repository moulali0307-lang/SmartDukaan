
import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";

import DashboardLayout from "./components/layout/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";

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

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route index element={<Dashboard />} />

          <Route
            path="billing"
            element={<PlaceholderPage title="Billing / POS" />}
          />

          <Route
            path="products"
            element={<PlaceholderPage title="Products Management" />}
          />

          <Route
            path="inventory"
            element={<PlaceholderPage title="Inventory Management" />}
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

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

import { platformFetch } from "./platformFetch";
import { useState, useEffect } from "react";
import type { FormEvent } from "react";

import {
  ShieldCheck,
  LayoutDashboard,
  Store,
  Users,
  Globe,
  LogOut,
  RefreshCw,
  Search,
  CheckCircle,
  AlertCircle,
  Menu
} from "lucide-react";

import { Eye, EyeOff, ArrowLeft } from "lucide-react";
import PlatformPolicies from "./PlatformPolicies";
import { Receipt, CalendarClock } from "lucide-react";
import SubscriptionSummary from "./SubscriptionSummary";
import RegionalAccess from "./RegionalAccess";
import "./PlatformAdmin.css";

const API =
  typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app"
    ? ""
    : (import.meta.env.VITE_API_URL || "http://localhost:4000");

type Admin = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type Shop = {
  id: string;
  name: string;
  slug: string;
  country: string;
  currency: string;
  status: string;
  createdAt: string;
  _count: { users: number };
};

type Overview = {
  totalStores: number;
  activeStores: number;
  inactiveStores: number;
  totalUsers: number;
  activeUsers: number;
  enabledCountries: number;
  totalCountries: number;
  recentStores: Shop[];
};

type Country = {
  id: string;
  code: string;
  name: string;
  currency: string;
  phoneCode: string;
  isEnabled: boolean;
  registrationEnabled: boolean;
};

type Audit = {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  admin: { name: string };
};

type StorePage = {
  stores: Shop[];
  total: number;
  page: number;
  totalPages: number;
};


type RegionalPrice = {
  id: string;
  currency: string;
  monthlyPrice: string;
  yearlyPrice: string;
  isActive: boolean;
  updatedAt: string;
  plan?: { name: string; code: string };
  type?: string;
};

type PricingCountry = Country & {
  subscriptionPrices: RegionalPrice[];
  addonPrices: RegionalPrice[];
};

type SubscriptionOverview = {
  total: number;
  active: number;
  trial: number;
  pending: number;
  expired: number;
  subscriptions: {
    id: string;
    status: string;
    currency: string;
    agreedPrice: string;
    billingCycle: string;
    trialEndsAt: string | null;
    periodEndsAt: string | null;
    autoRenew: boolean;
    store: { name: string; country: string };
    plan: { name: string };
  }[];
  payments: {
    id: string;
    invoiceNumber: string;
    totalAmount: string;
    currency: string;
    status: string;
    paidAt: string | null;
    subscription: { store: { name: string } };
  }[];
};
type Tab = "dashboard" | "stores" | "countries" | "audit" | "pricing" | "subscriptions" | "tax" | "renewal";

async function platformRequest<T>(
  path: string,
  token = "",
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Content-Type", "application/json");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await platformFetch(`${API}/api/platform${path}`, {
    ...options,
    headers,
    credentials: "omit",
    cache: "no-store"
  });

  if (response.status === 401) {
    throw new Error("UNAUTHORIZED");
  }

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Request failed");
  }

  return result.data as T;
}

export default function PlatformAdmin() {
  const [token, setToken] = useState("");
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] =
    useState<"login" | "forgot" | "reset">("login");

  const [otp, setOtp] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [resendUntil, setResendUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(
      () => setClock(Date.now()), 1000
    );

    return () => window.clearInterval(timer);
  }, []);

  const resendSeconds = Math.max(
    0,
    Math.ceil((resendUntil - clock) / 1000)
  );

  const [tab, setTab] = useState<Tab>("dashboard");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [stores, setStores] = useState<Shop[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [logs, setLogs] = useState<Audit[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");


  const [pricingCountries, setPricingCountries] =
    useState<PricingCountry[]>([]);

  const [pricingCountryId, setPricingCountryId] =
    useState("");

  const [subscriptionOverview, setSubscriptionOverview] =
    useState<SubscriptionOverview | null>(null);

  const [priceDrafts, setPriceDrafts] = useState<
    Record<string, {
      monthlyPrice: string;
      yearlyPrice: string;
      isActive: boolean;
      expectedUpdatedAt: string;
    }>
  >({});

  function editPrice(
    price: RegionalPrice,
    changes: Partial<{
      monthlyPrice: string;
      yearlyPrice: string;
      isActive: boolean;
    }>
  ) {
    setPriceDrafts(previous => ({
      ...previous,
      [price.id]: {
        ...(previous[price.id] ?? {
          monthlyPrice: price.monthlyPrice,
          yearlyPrice: price.yearlyPrice,
          isActive: price.isActive,
          expectedUpdatedAt: price.updatedAt
        }),
        ...changes
      }
    }));
  }

  async function saveRegionalPrice(
    price: RegionalPrice,
    kind: "plan" | "addon"
  ) {
    const draft = priceDrafts[price.id];

    if (!draft || saving || busy) return;

    if (
      !/^\d{1,10}(\.\d{1,2})?$/.test(draft.monthlyPrice) ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(draft.yearlyPrice) ||
      Number(draft.monthlyPrice) <= 0 ||
      Number(draft.yearlyPrice) <= 0
    ) {
      setError("Enter valid positive prices.");
      return;
    }

    if (!window.confirm(
      "Update this regional price? Existing subscription amounts will not be changed."
    )) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      await platformRequest(
        `/pricing-management/${kind}/${encodeURIComponent(price.id)}`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify(draft)
        }
      );

      setPriceDrafts(previous => {
        const next = { ...previous };
        delete next[price.id];
        return next;
      });

      setNotice("Regional pricing updated successfully.");
      setRefresh(value => value + 1);

    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        clearSession();
        setError("Session expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Update failed");
      }
    } finally {
      setSaving(false);
    }
  }

  function priceEditor(
    prices: RegionalPrice[],
    kind: "plan" | "addon"
  ) {
    return (
      <div className="pa-price-grid sd-signature-workspace">
        {prices.map(price => {
          const draft = priceDrafts[price.id] ?? price;

          return (
            <div className="pa-price-card" key={price.id}>
              <h3>
                {price.plan?.name ?? price.type?.replace(/_/g, " ")}
              </h3>

              <p>{price.currency}</p>

              <label>Monthly price</label>
              <input
                inputMode="decimal"
                disabled={saving || busy}
                value={draft.monthlyPrice}
                onChange={e => editPrice(price, {
                  monthlyPrice: e.target.value
                })}
              />

              <label>Yearly price</label>
              <input
                inputMode="decimal"
                disabled={saving || busy}
                value={draft.yearlyPrice}
                onChange={e => editPrice(price, {
                  yearlyPrice: e.target.value
                })}
              />

              <label className="pa-price-toggle">
                <input
                  type="checkbox"
                  disabled={saving || busy}
                  checked={draft.isActive}
                  onChange={e => editPrice(price, {
                    isActive: e.target.checked
                  })}
                />
                Price enabled
              </label>

              <button
                className="pa-primary"
                disabled={saving || busy || !priceDrafts[price.id]}
                onClick={() => void saveRegionalPrice(price, kind)}
              >
                {saving ? "Saving..." : "Save pricing"}
              </button>
            </div>
          );
        })}

        {!prices.length && <p>No prices configured.</p>}
      </div>
    );
  }

  async function changeShopStatus(shop: Shop) {
    if (saving) return;

    const status = shop.status === "ACTIVE"
      ? "SUSPENDED"
      : "ACTIVE";

    const reason = window.prompt(
      `${status === "ACTIVE" ? "Activate" : "Suspend"} ${shop.name}. Enter reason:`
    );

    if (!reason || reason.trim().length < 3) return;

    if (!window.confirm(
      `Confirm ${status.toLowerCase()} status for ${shop.name}?`
    )) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      await platformRequest(
        `/stores/${encodeURIComponent(shop.id)}/status`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify({
            status,
            reason: reason.trim()
          })
        }
      );

      setNotice(`${shop.name}: ${status}`);
      setRefresh(value => value + 1);

    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        clearSession();
        setError("Session expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Update failed");
      }
    } finally {
      setSaving(false);
    }
  }

  async function changeCountry(
    country: Country,
    isEnabled: boolean,
    registrationEnabled: boolean
  ) {
    if (saving) return;

    if (!window.confirm(
      `Update platform settings for ${country.name}?`
    )) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      await platformRequest(
        `/countries/${encodeURIComponent(country.id)}`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify({
            isEnabled,
            registrationEnabled
          })
        }
      );

      setNotice(`${country.name} settings updated`);
      setRefresh(value => value + 1);

    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        clearSession();
        setError("Session expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Update failed");
      }
    } finally {
      setSaving(false);
    }
  }

  function clearSession() {
    setNotice("");
    setToken("");
    setAdmin(null);
    setOverview(null);
    setStores([]);
    setCountries([]);
    setLogs([]);
    setPricingCountries([]);
    setPricingCountryId("");
    setSubscriptionOverview(null);
    setPriceDrafts({});
    setPassword("");
  }


  function changeAuthMode(mode: "login" | "forgot" | "reset") {
    setAuthMode(mode);
    setError("");
    setAuthNotice("");
    setPassword("");
    setConfirmPassword("");
    setOtp("");
    setShowPassword(false);
  }

  async function requestAdminOtp() {
    if (busy || resendSeconds > 0) return;

    setBusy(true);
    setError("");
    setAuthNotice("");

    try {
      await platformRequest("/auth/forgot-password", "", {
        method: "POST",
        body: JSON.stringify({ email })
      });

      setAuthMode("reset");
      setOtp("");
      setResendUntil(Date.now() + 60000);

      setAuthNotice(
        "If your account is eligible, a code will be sent. Check your inbox and spam folder."
      );

    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to request OTP."
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitAdminRecovery(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (authMode === "forgot") {
      await requestAdminOtp();
      return;
    }

    if (busy) return;

    setError("");
    setAuthNotice("");

    if (password.length < 12) {
      setError("Password must contain at least 12 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);

    try {
      await platformRequest("/auth/reset-password", "", {
        method: "POST",
        body: JSON.stringify({ email, otp, password })
      });

      changeAuthMode("login");

      setAuthNotice(
        "Password changed successfully. Sign in with your new password."
      );

    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Password reset failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const result = await platformRequest<{
        accessToken: string;
        admin: Admin;
      }>("/auth/login", "", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });

      if (result.admin.role !== "SUPER_ADMIN") {
        await platformRequest(
          "/auth/logout",
          result.accessToken,
          { method: "POST" }
        );

        throw new Error("Super Admin permission required");
      }

      setToken(result.accessToken);
      setAdmin(result.admin);
      setPassword("");
      setTab("dashboard");

    } catch (err) {
      setError(
        err instanceof Error && err.message !== "UNAUTHORIZED"
          ? err.message
          : "Invalid email or password"
      );
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");

    try {
      await platformRequest(
        "/auth/logout",
        token,
        { method: "POST" }
      );

      clearSession();

    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        clearSession();
      } else {
        setError("Logout failed. Please retry.");
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();
    let active = true;

    async function load() {
      setBusy(true);
      setError("");

      try {
        const options = { signal: controller.signal };

        if (tab === "dashboard") {
          const data = await platformRequest<Overview>(
            "/dashboard", token, options
          );
          if (active) setOverview(data);
        }

        if (tab === "stores") {
          const data = await platformRequest<StorePage>(
            `/stores?page=${page}&q=${encodeURIComponent(query)}`,
            token,
            options
          );

          if (active) {
            setStores(data.stores);
            setTotalPages(data.totalPages);
          }
        }

        if (tab === "countries") {
          const data = await platformRequest<Country[]>(
            "/countries", token, options
          );
          if (active) setCountries(data);
        }


        if (tab === "pricing") {
          const data = await platformRequest<PricingCountry[]>(
            "/pricing-management", token, options
          );

          if (active) {
            setPricingCountries(data);
            setPricingCountryId(previous =>
              data.some(country => country.id === previous)
                ? previous
                : data.find(country => country.code === "IN")?.id
                  ?? data[0]?.id ?? ""
            );
          }
        }

        if (tab === "subscriptions") {
          const data = await platformRequest<SubscriptionOverview>(
            "/subscription-management", token, options
          );

          if (active) setSubscriptionOverview(data);
        }

        if (tab === "audit") {
          const data = await platformRequest<Audit[]>(
            "/audit-logs", token, options
          );
          if (active) setLogs(data);
        }

      } catch (err) {
        if (!active) return;

        if (err instanceof Error && err.message === "UNAUTHORIZED") {
          setToken("");
          setAdmin(null);
          setOverview(null);
          setStores([]);
          setCountries([]);
          setLogs([]);
    setPricingCountries([]);
    setPricingCountryId("");
    setSubscriptionOverview(null);
    setPriceDrafts({});
          setError("Session expired. Please sign in again.");
        } else {
          setError(
            err instanceof Error ? err.message : "Loading failed"
          );
        }
      } finally {
        if (active) setBusy(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };

  }, [token, tab, query, page, refresh]);

  const menu = [
    { id: "dashboard" as const, label: "Dashboard", icon: LayoutDashboard },
    { id: "stores" as const, label: "All Shops", icon: Store },
    { id: "countries" as const, label: "Countries", icon: Globe },
    { id: "pricing" as const, label: "Global Pricing", icon: Globe },
    { id: "subscriptions" as const, label: "Subscriptions", icon: Users },
    { id: "tax" as const, label: "Tax Configuration", icon: Receipt },
    { id: "renewal" as const, label: "Trial & Renewal", icon: CalendarClock },
    { id: "audit" as const, label: "Audit Logs", icon: ShieldCheck }
  ];

  function shopTable(items: Shop[]) {
    return (
      <div className="pa-table-scroll">
        <table className="pa-table">
          <thead>
            <tr>
              <th>Shop Name</th>
              <th>Country</th>
              <th>Users</th>
              <th>Status</th>
              <th>Registered</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map(shop => (
              <tr key={shop.id}>
                <td>
                  <strong>{shop.name}</strong>
                  <small>{shop.slug}</small>
                </td>
                <td>{shop.country}</td>
                <td>{shop._count.users}</td>
                <td>
                  <span className={
                    shop.status === "ACTIVE"
                      ? "pa-status active"
                      : "pa-status inactive"
                  }>
                    {shop.status}
                  </span>
                </td>
                <td>{new Date(shop.createdAt).toLocaleDateString()}</td>
                <td>
                  <button
                    disabled={saving || busy}
                    className={
                      shop.status === "ACTIVE"
                        ? "pa-control danger"
                        : "pa-control success"
                    }
                    onClick={() => void changeShopStatus(shop)}
                  >
                    {shop.status === "ACTIVE" ? "Suspend" : "Activate"}
                  </button>
                </td>
              </tr>
            ))}
            {!items.length && (
              <tr>
                <td colSpan={6}>No shops found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (!admin || !token) {
    return (
      <div className="pa-login">
        <section className="pa-login-brand">
          <ShieldCheck size={52} />
          <h1>Mana Business</h1>
          <h2>Platform Administration</h2>
          <p>Manage your entire business platform securely.</p>
        </section>

        <section className="pa-login-panel">

          <form
            className="pa-login-form"
            onSubmit={authMode === "login" ? login : submitAdminRecovery}
          >
            <div className="pa-login-icon">
              <ShieldCheck size={32} />
            </div>

            <h2>
              {authMode === "login"
                ? "Super Admin Login"
                : authMode === "forgot"
                ? "Forgot Password"
                : "Reset Password"}
            </h2>

            <p>
              {authMode === "login"
                ? "Sign in to your platform account."
                : authMode === "forgot"
                ? "Enter your registered administrator email."
                : "Enter your verification code and new password."}
            </p>

            {error && (
              <div className="pa-error" role="alert">{error}</div>
            )}

            {authNotice && (
              <div className="pa-auth-success" role="status">
                {authNotice}
              </div>
            )}

            <label htmlFor="pa-admin-email">Email address</label>

            <input
              id="pa-admin-email"
              type="email"
              value={email}
              autoComplete="username"
              disabled={busy || authMode === "reset"}
              onChange={e => setEmail(e.target.value)}
              required
            />

            {authMode === "reset" && (
              <>
                <label htmlFor="pa-admin-otp">
                  Verification code
                </label>

                <input
                  id="pa-admin-otp"
                  className="pa-otp-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={otp}
                  onChange={e =>
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  required
                />

                <small>Verification code expires in 10 minutes.</small>
              </>
            )}

            {authMode !== "forgot" && (
              <>
                <label htmlFor="pa-admin-password">
                  {authMode === "login" ? "Password" : "New password"}
                </label>

                <div className="pa-password-field">
                  <input
                    id="pa-admin-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    autoComplete={
                      authMode === "login"
                        ? "current-password"
                        : "new-password"
                    }
                    minLength={authMode === "reset" ? 12 : 1}
                    maxLength={72}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />

                  <button
                    type="button"
                    className="pa-password-eye"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(value => !value)}
                  >
                    {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
              </>
            )}

            {authMode === "reset" && (
              <>
                <label htmlFor="pa-admin-confirm">
                  Confirm new password
                </label>

                <input
                  id="pa-admin-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  required
                />

                <small>Use at least 12 characters.</small>
              </>
            )}

            {authMode === "login" && (
              <button
                type="button"
                className="pa-auth-link pa-forgot-link"
                disabled={busy}
                onClick={() => changeAuthMode("forgot")}
              >
                Forgot password?
              </button>
            )}

            <button
              type="submit"
              className="pa-primary"
              disabled={
                busy ||
                (authMode === "forgot" && resendSeconds > 0)
              }
            >
              {busy
                ? "Please wait..."
                : authMode === "login"
                ? "Sign in securely"
                : authMode === "forgot"
                ? resendSeconds > 0
                  ? `Try again in ${resendSeconds}s`
                  : "Send verification code"
                : "Reset password"}
            </button>

            {authMode === "reset" && (
              <button
                type="button"
                className="pa-auth-link"
                disabled={busy || resendSeconds > 0}
                onClick={() => void requestAdminOtp()}
              >
                {resendSeconds > 0
                  ? `Resend code in ${resendSeconds}s`
                  : "Resend verification code"}
              </button>
            )}

            {authMode !== "login" && (
              <button
                type="button"
                className="pa-auth-link pa-back-login"
                disabled={busy}
                onClick={() => changeAuthMode("login")}
              >
                <ArrowLeft size={16} />
                Back to login
              </button>
            )}

            <small className="pa-auth-footer">
              Authorized platform administrators only.
            </small>
          </form>

        </section>
      </div>
    );
  }

  const cards = [
    { label: "Total Shops", value: overview?.totalStores, icon: Store, color: "blue" },
    { label: "Active Shops", value: overview?.activeStores, icon: CheckCircle, color: "green" },
    { label: "Inactive Shops", value: overview?.inactiveStores, icon: AlertCircle, color: "orange" },
    { label: "Total Users", value: overview?.totalUsers, icon: Users, color: "purple" },
    { label: "Active Users", value: overview?.activeUsers, icon: Users, color: "green" },
    { label: "Enabled Countries", value: overview?.enabledCountries, icon: Globe, color: "blue" }
  ];

  return (
    <div className="pa-layout">

      <aside className={`pa-sidebar ${mobileMenu ? "open" : ""}`}>
        <div className="pa-brand">
          <ShieldCheck size={30} />
          <div>
            <strong>Mana Business</strong>
            <small>SUPER ADMIN</small>
          </div>
        </div>

        <div className="pa-menu-label">PLATFORM MANAGEMENT</div>

        <nav>
          {menu.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={tab === item.id ? "selected" : ""}
                onClick={() => {
                  setTab(item.id);
                  setPage(1);
                  setMobileMenu(false);
                }}
              >
                <Icon size={19} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          className="pa-logout"
          disabled={busy}
          onClick={logout}
        >
          <LogOut size={19} />
          Logout
        </button>
      </aside>

      <main className="pa-main">

        <header className="pa-header">
          <button
            className="pa-mobile-toggle"
            aria-label="Toggle menu"
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            <Menu size={22} />
          </button>

          <h2>{menu.find(item => item.id === tab)?.label}</h2>

          <div className="pa-header-actions">
            <button
              className="pa-refresh"
              aria-label="Refresh data"
              onClick={() => setRefresh(value => value + 1)}
            >
              <RefreshCw size={18} />
            </button>

            <div className="pa-avatar">
              {admin.name.slice(0, 2).toUpperCase()}
            </div>

            <div className="pa-profile">
              <strong>{admin.name}</strong>
              <small>Super Admin</small>
            </div>
          </div>
        </header>

        <div className="pa-content">
          {notice && (
            <div className="pa-notice" role="status">{notice}</div>
          )}

          {error && <div className="pa-error">{error}</div>}
          {busy && <div className="pa-loading">Loading platform data...</div>}

          {tab === "dashboard" && (
            <>
              <div className="pa-welcome">
                <h1>Welcome, {admin.name}</h1>
                <p>Monitor your Mana Business platform in one place.</p>
              </div>

              <div className="pa-stats">
                {cards.map(card => {
                  const Icon = card.icon;
                  return (
                    <div className="pa-stat" key={card.label}>
                      <div className={`pa-stat-icon ${card.color}`}>
                        <Icon size={23} />
                      </div>
                      <p>{card.label}</p>
                      <h2>{card.value ?? "-"}</h2>
                    </div>
                  );
                })}
              </div>

              <section className="pa-panel">
                <h3>Recently Registered Shops</h3>
                {shopTable(overview?.recentStores ?? [])}
              </section>
            </>
          )}

          {tab === "stores" && (
            <section className="pa-panel">
              <h3>All Registered Shops</h3>

              <div className="pa-search">
                <Search size={19} />
                <input
                  placeholder="Search shop name or slug..."
                  value={query}
                  onChange={e => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              {shopTable(stores)}

              <div className="pa-pagination">
                <button
                  disabled={page <= 1 || busy}
                  onClick={() => setPage(p => p - 1)}
                >
                  Previous
                </button>
                <span>Page {page} of {totalPages}</span>
                <button
                  disabled={page >= totalPages || busy}
                  onClick={() => setPage(p => p + 1)}
                >
                  Next
                </button>
              </div>
            </section>
          )}

          {tab === "countries" && <RegionalAccess token={token} />}

          {tab === "countries" && (
            <section className="pa-panel">
              <h3>Country Management</h3>

              <div className="pa-country-grid">
                {countries.map(country => (
                  <div className="pa-country" key={country.id}>
                    <Globe size={25} />
                    <h3>{country.name}</h3>
                    <p>{country.code} | {country.currency} | {country.phoneCode}</p>

                    <span className={
                      country.isEnabled
                        ? "pa-status active"
                        : "pa-status inactive"
                    }>
                      {country.isEnabled ? "Enabled" : "Disabled"}
                    </span>

                    <p>
                      Registration: {
                        country.isEnabled && country.registrationEnabled ? "Open" : "Closed"
                      }
                    </p>
                  </div>
                ))}
              </div>
              {!countries.length && <p>No countries configured.</p>}
              <div className="pa-country-controls">
                {countries.map(country => (
                  <div className="pa-country-control" key={country.id}>
                    <h3>{country.name} Controls</h3>

                    <div className="pa-control-row">
                      <span>Country registration availability</span>

                      <button
                        disabled={saving || busy}
                        className={
                          country.isEnabled
                            ? "pa-control success"
                            : "pa-control danger"
                        }
                        onClick={() => void changeCountry(
                          country,
                          !country.isEnabled,
                          false
                        )}
                      >
                        {country.isEnabled ? "ON" : "OFF"}
                      </button>
                    </div>

                    <div className="pa-control-row">
                      <span>New shop registration</span>

                      <button
                        disabled={saving || busy || !country.isEnabled}
                        className={
                          country.registrationEnabled
                            ? "pa-control success"
                            : "pa-control danger"
                        }
                        onClick={() => void changeCountry(
                          country,
                          country.isEnabled,
                          !country.registrationEnabled
                        )}
                      >
                        {country.registrationEnabled ? "ON" : "OFF"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}


          {tab === "pricing" && (
            <section className="pa-panel">
              <h3>Global Subscription Pricing</h3>
              <p>Manage regional prices for new plan selections.</p>

              <select
                className="pa-country-select"
                value={pricingCountryId}
                onChange={e => setPricingCountryId(e.target.value)}
              >
                {pricingCountries.map(country => (
                  <option key={country.id} value={country.id}>
                    {country.name} ({country.currency})
                  </option>
                ))}
              </select>

              {pricingCountries
                .filter(country => country.id === pricingCountryId)
                .map(country => (
                  <div key={country.id}>
                    <p>
                      Country: {country.isEnabled ? "Enabled" : "Disabled"}
                      {" | "}
                      Registration: {country.registrationEnabled ? "Open" : "Closed"}
                    </p>

                    <h3>Subscription Plans</h3>

                    {priceEditor(country.subscriptionPrices, "plan")}

                    <h3 className="pa-section-space">Add-on Pricing</h3>

                    {priceEditor(country.addonPrices, "addon")}
                  </div>
                ))}
            </section>
          )}

                    {tab === "subscriptions" && (
            <SubscriptionSummary token={token} />
          )}

          {tab === "subscriptions" && (
            <>
              <div className="pa-stats">
                {[
                  ["Total subscriptions", subscriptionOverview?.total],
                  ["Active", subscriptionOverview?.active],
                  ["Free trial", subscriptionOverview?.trial],
                  ["Authorization pending", subscriptionOverview?.pending],
                  ["Expired", subscriptionOverview?.expired]
                ].map(([label, value]) => (
                  <div className="pa-stat" key={String(label)}>
                    <p>{label}</p>
                    <h2>{value ?? "-"}</h2>
                  </div>
                ))}
              </div>

              <section className="pa-panel">
                <h3>Recent Customer Subscriptions</h3>

                <div className="pa-table-scroll">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Shop</th>
                        <th>Country</th>
                        <th>Plan</th>
                        <th>Amount</th>
                        <th>Cycle</th>
                        <th>Status</th>
                        <th>Trial ends</th>
                        <th>AutoPay</th>
                      </tr>
                    </thead>

                    <tbody>
                      {subscriptionOverview?.subscriptions.map(item => (
                        <tr key={item.id}>
                          <td>{item.store.name}</td>
                          <td>{item.store.country}</td>
                          <td>{item.plan.name}</td>
                          <td>{item.currency} {item.agreedPrice}</td>
                          <td>{item.billingCycle}</td>
                          <td>{item.status.replace(/_/g, " ")}</td>
                          <td>
                            {item.trialEndsAt
                              ? new Date(item.trialEndsAt).toLocaleDateString()
                              : "-"}
                          </td>
                          <td>{item.autoRenew ? "ON" : "OFF"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {subscriptionOverview?.subscriptions.length === 0 &&
                  <p>No subscriptions found.</p>}
              </section>

              <section className="pa-panel">
                <h3>Recent Subscription Payments</h3>

                <div className="pa-table-scroll">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Shop</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Paid date</th>
                      </tr>
                    </thead>

                    <tbody>
                      {subscriptionOverview?.payments.map(payment => (
                        <tr key={payment.id}>
                          <td>{payment.invoiceNumber}</td>
                          <td>{payment.subscription.store.name}</td>
                          <td>{payment.currency} {payment.totalAmount}</td>
                          <td>{payment.status}</td>
                          <td>
                            {payment.paidAt
                              ? new Date(payment.paidAt).toLocaleDateString()
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {subscriptionOverview?.payments.length === 0 &&
                  <p>No subscription payments recorded.</p>}
              </section>
            </>
          )}

          {(tab === "tax" || tab === "renewal") && (
            <PlatformPolicies
              key={tab}
              mode={tab}
              token={token}
              refresh={refresh}
              onUnauthorized={() => {
                clearSession();
                setError("Session expired. Please sign in again.");
              }}
            />
          )}

          {tab === "audit" && (
            <section className="pa-panel">
              <h3>Recent Administrative Activity</h3>

              <div className="pa-table-scroll">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Administrator</th>
                      <th>Entity</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map(log => (
                      <tr key={log.id}>
                        <td>{log.action}</td>
                        <td>{log.admin.name}</td>
                        <td>{log.entityType}</td>
                        <td>{new Date(log.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!logs.length && <p>No audit records found.</p>}
            </section>
          )}

        </div>
      </main>
    </div>
  );
}

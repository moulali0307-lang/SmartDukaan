import { API_BASE_URL as API } from "../../services/apiBase";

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
import SubscriptionDirectory from "./SubscriptionDirectory";
import RegionalAccess from "./RegionalAccess";
import "./PlatformAdmin.css";
import "./PlatformEnterprisePro.css";
import "./GlobalPricingPro.css";
import AuditLogsPro from "./AuditLogsPro";
import type { AuditRecord } from "./AuditLogsPro";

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

type MerchantPaymentAnalytics = {
  merchantCollections: { currency: string; count: number; amount: string }[];
  merchantRefunds: { currency: string; count: number; amount: string }[];
  merchantStates: { currency: string; method: string; confirmationStatus: string; settlementStatus: string; count: number; amount: string }[];
  platformSubscriptionRevenue: { currency: string; status: string; count: number; amount: string }[];
  separation: string;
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

type Audit = AuditRecord;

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
  taxInclusive?: boolean;
  plan?: {
    name: string;
    code: string;
    includedShops?: number;
    includedUsers?: number;
  };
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

  useEffect(() => {
    if (!token) return;

    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });

      document.querySelectorAll<HTMLElement>(
        ".pa-main, .pa-content, .pa-layout"
      ).forEach(element => {
        element.scrollTop = 0;
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [tab, token]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [merchantPaymentAnalytics, setMerchantPaymentAnalytics] = useState<MerchantPaymentAnalytics | null>(null);
  const [stores, setStores] = useState<Shop[]>([]);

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

  const [pricingSearch, setPricingSearch] = useState("");
  const [pricingFilter, setPricingFilter] =
    useState<"all" | "enabled" | "configured">("all");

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

    if (draft.expectedUpdatedAt !== price.updatedAt) {
      setError("Pricing changed. Refresh and review before saving.");
      return;
    }

    if (
      draft.monthlyPrice.trim() !== "" &&
      draft.yearlyPrice.trim() !== "" &&
      Number(draft.monthlyPrice) === Number(price.monthlyPrice) &&
      Number(draft.yearlyPrice) === Number(price.yearlyPrice) &&
      draft.isActive === price.isActive
    ) return;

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

  function formatRegionalPrice(value: string | number, currency: string) {
    const amount = Number(value);

    if (String(value).trim() === "" || !Number.isFinite(amount)) {
      return "-";
    }

    try {
      return new Intl.NumberFormat(
        currency === "INR" ? "en-IN" : "en",
        { style: "currency", currency }
      ).format(amount);
    } catch {
      return `${currency} ${amount.toFixed(2)}`;
    }
  }

  function discardRegionalPrice(id: string) {
    setPriceDrafts(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  function priceEditor(
    prices: RegionalPrice[],
    kind: "plan" | "addon"
  ) {
    return (
      <div className="mb-gp-grid">
        {prices.map(price => {
          const draft = priceDrafts[price.id] ?? price;
          const dirty = Boolean(priceDrafts[price.id]) && (
            draft.monthlyPrice.trim() === "" ||
            draft.yearlyPrice.trim() === "" ||
            Number(draft.monthlyPrice) !== Number(price.monthlyPrice) ||
            Number(draft.yearlyPrice) !== Number(price.yearlyPrice) ||
            draft.isActive !== price.isActive
          );
          const monthly = Number(draft.monthlyPrice);
          const yearly = Number(draft.yearlyPrice);

          const valid =
            /^\d{1,10}(\.\d{1,2})?$/.test(draft.monthlyPrice) &&
            /^\d{1,10}(\.\d{1,2})?$/.test(draft.yearlyPrice) &&
            monthly > 0 && yearly > 0;

          const annualSaving = monthly * 12 - yearly;

          const savingPercent = valid && annualSaving > 0
            ? Math.round(annualSaving / (monthly * 12) * 100)
            : 0;

          const stale = dirty &&
            priceDrafts[price.id]?.expectedUpdatedAt !== price.updatedAt;

          const title = price.plan?.name ??
            price.type?.replace(/_/g, " ") ??
            "Regional price";

          return (
            <article
              key={price.id}
              className={`mb-gp-card ${dirty ? "dirty" : ""}`}
            >
              <header className="mb-gp-card-head">
                <div>
                  <small>{kind === "plan" ? "SUBSCRIPTION PLAN" : "ADD-ON"}</small>
                  <h3>{title}</h3>
                </div>

                <span className={`mb-gp-status ${price.isActive ? "on" : "off"}`}>
                  {price.isActive ? "Enabled" : "Disabled"}
                </span>
              </header>

              <div className="mb-gp-amount">
                <strong>
                  {formatRegionalPrice(draft.monthlyPrice, price.currency)}
                </strong>
                <small>/ month</small>
              </div>

              <div className="mb-gp-year">
                {formatRegionalPrice(draft.yearlyPrice, price.currency)} / year
              </div>

              {valid && annualSaving > 0 && (
                <div className="mb-gp-saving">
                  Annual savings {formatRegionalPrice(annualSaving, price.currency)}
                  {" "}({savingPercent}%)
                </div>
              )}

              {valid && annualSaving < 0 && (
                <div className="mb-gp-warning">
                  Yearly price exceeds twelve monthly payments.
                </div>
              )}

              {price.plan &&
                typeof price.plan.includedShops === "number" &&
                typeof price.plan.includedUsers === "number" && (
                <div className="mb-gp-limits">
                  <div>
                    <Store size={18} />
                    <strong>{price.plan.includedShops}</strong>
                    <small>Included shops</small>
                  </div>
                  <div>
                    <Users size={18} />
                    <strong>{price.plan.includedUsers}</strong>
                    <small>Included users</small>
                  </div>
                </div>
              )}

              {typeof price.taxInclusive === "boolean" && (
                <small className="mb-gp-tax">
                  {price.taxInclusive ? "Tax inclusive" : "Tax exclusive"}
                </small>
              )}

              <label>
                Monthly price ({price.currency})
                <input
                  inputMode="decimal"
                  maxLength={13}
                  disabled={saving || busy}
                  value={draft.monthlyPrice}
                  onChange={e => editPrice(price, {
                    monthlyPrice: e.target.value
                  })}
                />
              </label>

              <label>
                Yearly price ({price.currency})
                <input
                  inputMode="decimal"
                  maxLength={13}
                  disabled={saving || busy}
                  value={draft.yearlyPrice}
                  onChange={e => editPrice(price, {
                    yearlyPrice: e.target.value
                  })}
                />
              </label>

              <div className="mb-gp-access">
                <div>
                  <strong>Regional price access</strong>
                  <small>Applies after saving</small>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label={`${title} price access`}
                  aria-checked={draft.isActive}
                  className="mb-gp-switch"
                  disabled={saving || busy}
                  onClick={() => editPrice(price, {
                    isActive: !draft.isActive
                  })}
                >
                  <span />
                </button>
              </div>

              {dirty && (
                <div className="mb-gp-warning" role="status">
                  {stale
                    ? "Server price changed. Discard and review the latest values."
                    : !valid
                    ? "Enter valid positive prices."
                    : "Unsaved changes"}
                </div>
              )}

              <div className="mb-gp-actions">
                <button
                  type="button"
                  className="mb-gp-discard"
                  disabled={!dirty || saving || busy}
                  onClick={() => discardRegionalPrice(price.id)}
                >
                  Discard
                </button>

                <button
                  type="button"
                  className="mb-gp-save"
                  disabled={!dirty || !valid || stale || saving || busy}
                  onClick={() => void saveRegionalPrice(price, kind)}
                >
                  {saving ? "Saving..." : "Save pricing"}
                </button>
              </div>

              <small className="mb-gp-updated">
                Updated: {new Date(price.updatedAt).toLocaleString()}
              </small>
            </article>
          );
        })}

        {!prices.length && (
          <div className="mb-gp-empty">
            No regional prices configured.
          </div>
        )}
      </div>
    );
  }

  function renderGlobalPricing() {
    const search = pricingSearch.trim().toLowerCase();

    const configured = pricingCountries.filter(country =>
      country.subscriptionPrices.length > 0
    );

    const filtered = pricingCountries
      .filter(country =>
        `${country.name} ${country.code} ${country.currency}`
          .toLowerCase().includes(search)
      )
      .filter(country =>
        pricingFilter === "all" ||
        (pricingFilter === "enabled" && country.isEnabled) ||
        (pricingFilter === "configured" &&
          country.subscriptionPrices.length > 0)
      )
      .sort((a, b) =>
        Number(b.isEnabled) - Number(a.isEnabled) ||
        a.name.localeCompare(b.name)
      );

    const selected = filtered.find(
      country => country.id === pricingCountryId
    );

    return (
      <section className="mb-gp">
        <header className="mb-gp-hero">
          <div>
            <small>REVENUE MANAGEMENT</small>
            <h1>Global Pricing</h1>
            <p>Manage regional subscription and add-on prices.</p>
          </div>
          <Globe size={42} />
        </header>

        <div className="mb-gp-stats">
          {[
            ["Total markets", pricingCountries.length],
            ["Configured markets", configured.length],
            ["Enabled markets", pricingCountries.filter(c => c.isEnabled).length],
            ["Unsaved prices", pricingCountries.flatMap(country =>
              [...country.subscriptionPrices, ...country.addonPrices]
            ).filter(price => {
              const draft = priceDrafts[price.id];
              return draft && (
                draft.monthlyPrice.trim() === "" ||
                draft.yearlyPrice.trim() === "" ||
                Number(draft.monthlyPrice) !== Number(price.monthlyPrice) ||
                Number(draft.yearlyPrice) !== Number(price.yearlyPrice) ||
                draft.isActive !== price.isActive
              );
            }).length]
          ].map(([label, value]) => (
            <div key={String(label)}>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>

        <section className="mb-gp-selector">
          <h3>Select pricing market</h3>

          <div className="mb-gp-filters">
            <label>
              Search country
              <input
                placeholder="India, US, INR..."
                disabled={saving}
                value={pricingSearch}
                onChange={e => setPricingSearch(e.target.value)}
              />
            </label>

            <label>
              Market filter
              <select
                disabled={saving}
                value={pricingFilter}
                onChange={e => setPricingFilter(
                  e.target.value as "all" | "enabled" | "configured"
                )}
              >
                <option value="all">All markets</option>
                <option value="enabled">Enabled markets</option>
                <option value="configured">Configured markets</option>
              </select>
            </label>

            <label>
              Country / currency
              <select
                disabled={saving || busy}
                value={selected?.id ?? ""}
                onChange={e => setPricingCountryId(e.target.value)}
              >
                <option value="">Select country</option>
                {filtered.map(country => (
                  <option key={country.id} value={country.id}>
                    {country.name} ({country.currency})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <small>{filtered.length} matching markets</small>
        </section>

        {selected && (
          <>
            <section className="mb-gp-market">
              <div className="mb-gp-country-code">
                {selected.code}
              </div>

              <div className="mb-gp-market-name">
                <h2>{selected.name}</h2>
                <small>{selected.currency}</small>
              </div>

              <span className={`mb-gp-status ${selected.isEnabled ? "on" : "off"}`}>
                Service {selected.isEnabled ? "ON" : "OFF"}
              </span>

              <span className={`mb-gp-status ${selected.registrationEnabled ? "on" : "off"}`}>
                Country registration {selected.registrationEnabled ? "ON" : "OFF"}
              </span>
            </section>

            <div className="mb-gp-heading">
              <h2>Subscription plans</h2>
              <small>Regional prices for {selected.name}</small>
            </div>

            {priceEditor(selected.subscriptionPrices, "plan")}

            <div className="mb-gp-heading">
              <h2>Add-on pricing</h2>
              <small>Additional shop and staff capacity</small>
            </div>

            {priceEditor(selected.addonPrices, "addon")}

            <div className="mb-gp-footer">
              <ShieldCheck size={22} />
              <p>
                Existing agreed subscription amounts are not changed by
                this editor. Country access and global launch permissions
                are managed separately.
              </p>
            </div>
          </>
        )}

        {!selected && !busy && (
          <div className="mb-gp-empty">
            Select a matching country to manage pricing.
          </div>
        )}
      </section>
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

  function clearSession() {
    setNotice("");
    setToken("");
    setAdmin(null);
    setOverview(null);
    setStores([]);

    setLogs([]);
    setPricingCountries([]);
    setPricingCountryId("");
    setPricingSearch("");
    setPricingFilter("all");
    setSubscriptionOverview(null);
    setPriceDrafts({});
    setPassword("");
    setEmail("");
    setShowPassword(false);
    setConfirmPassword("");
    setOtp("");
    setAuthMode("login");
    setAuthNotice("");
    setResendUntil(0);
    setMobileMenu(false);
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
          const [data, paymentData] = await Promise.all([
            platformRequest<Overview>("/dashboard", token, options),
            platformRequest<MerchantPaymentAnalytics>("/merchant-payment-analytics", token, options)
          ]);
          if (active) { setOverview(data); setMerchantPaymentAnalytics(paymentData); }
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

        if (tab === "pricing") {
          const data = await platformRequest<PricingCountry[]>(
            "/pricing-management", token, options
          );

          if (!Array.isArray(data) || data.some(country =>
            !country ||
            !Array.isArray(country.subscriptionPrices) ||
            !Array.isArray(country.addonPrices)
          )) {
            throw new Error("Invalid pricing catalog response.");
          }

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
          if (active) setSubscriptionOverview(null);
          const data = await platformRequest<SubscriptionOverview>(
            "/subscription-management", token, options
          );

          if (
            !data ||
            !Number.isFinite(data.total) ||
            !Array.isArray(data.subscriptions) ||
            !Array.isArray(data.payments) ||
            data.subscriptions.some(item =>
              !item || !item.store || !item.plan ||
              typeof item.status !== "string" ||
              typeof item.store.name !== "string" ||
              typeof item.store.country !== "string" ||
              typeof item.plan.name !== "string"
            ) ||
            data.payments.some(item =>
              !item || !item.subscription?.store ||
              typeof item.status !== "string" ||
              typeof item.invoiceNumber !== "string"
            )
          ) {
            throw new Error("Invalid subscription records response.");
          }

          if (active) setSubscriptionOverview(data);
        }

        if (tab === "audit") {
          if (active) setLogs([]);

          const data = await platformRequest<Audit[]>(
            "/audit-logs", token, options
          );

          if (
            !Array.isArray(data) ||
            data.some(log =>
              !log ||
              typeof log.id !== "string" ||
              typeof log.action !== "string" ||
              typeof log.entityType !== "string" ||
              typeof log.createdAt !== "string" ||
              !Number.isFinite(Date.parse(log.createdAt)) ||
              !log.admin ||
              typeof log.admin.name !== "string" ||
              (
                log.entityId != null &&
                typeof log.entityId !== "string"
              )
            )
          ) {
            throw new Error("Invalid audit records response.");
          }

          if (active) setLogs(data);
        }

      } catch (err) {
        if (!active) return;

        if (err instanceof Error && err.message === "UNAUTHORIZED") {
          setToken("");
          setAdmin(null);
          setOverview(null);
          setStores([]);

          setLogs([]);
    setPricingCountries([]);
    setPricingCountryId("");
    setPricingSearch("");
    setPricingFilter("all");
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
                <h3>Merchant collections and platform subscription revenue</h3>
                <p>{merchantPaymentAnalytics?.separation ?? "Loading separate financial summaries..."}</p>
                <div className="pa-table-wrap"><table className="pa-table"><thead><tr><th>Revenue stream</th><th>Currency</th><th>Count</th><th>Amount</th><th>Status</th></tr></thead><tbody>
                  {(merchantPaymentAnalytics?.merchantCollections ?? []).map((row, index) => <tr key={`merchant-${row.currency}-${index}`}><td>Shop merchant collections</td><td>{row.currency}</td><td>{row.count}</td><td>{row.amount}</td><td>Recorded POS collections</td></tr>)}
                  {(merchantPaymentAnalytics?.merchantRefunds ?? []).map((row, index) => <tr key={`refund-${row.currency}-${index}`}><td>Completed shop refunds</td><td>{row.currency}</td><td>{row.count}</td><td>{row.amount}</td><td>Manual or cash refund records</td></tr>)}
                  {(merchantPaymentAnalytics?.platformSubscriptionRevenue ?? []).map((row, index) => <tr key={`subscription-${row.currency}-${index}`}><td>Platform subscription revenue</td><td>{row.currency}</td><td>{row.count}</td><td>{row.amount}</td><td>{row.status}</td></tr>)}
                </tbody></table></div>
                <h4>Merchant payment confirmation and settlement states</h4>
                <div className="pa-table-wrap"><table className="pa-table"><thead><tr><th>Currency</th><th>Method</th><th>Confirmation</th><th>Settlement</th><th>Count</th><th>Amount</th></tr></thead><tbody>
                  {(merchantPaymentAnalytics?.merchantStates ?? []).map((row, index) => <tr key={`${row.currency}-${row.method}-${row.confirmationStatus}-${row.settlementStatus}-${index}`}><td>{row.currency}</td><td>{row.method}</td><td>{row.confirmationStatus}</td><td>{row.settlementStatus}</td><td>{row.count}</td><td>{row.amount}</td></tr>)}
                </tbody></table></div>
              </section>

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

          {tab === "pricing" && renderGlobalPricing()}

          {tab === "subscriptions" && (
            <div className="mb-sp-workspace">
              <SubscriptionSummary
                token={token}
                refreshKey={refresh}
                onUnauthorized={() => {
                  clearSession();
                  setError("Session expired. Please sign in again.");
                }}
              />

              <SubscriptionDirectory
                data={subscriptionOverview}
                busy={busy}
              />
            </div>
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
            <AuditLogsPro
              logs={logs}
              busy={busy}
              error={error}
            />
          )}

        </div>
      </main>
    </div>
  );
}

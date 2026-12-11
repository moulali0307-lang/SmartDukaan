import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ShieldCheck,
  Globe,
  ArrowLeft,
  Clock
} from "lucide-react";
import "./Pricing.css";

const API =
  import.meta.env.VITE_API_URL ||
  "http://localhost:4000";

interface Country {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
}

interface Price {
  monthlyPrice: string;
  yearlyPrice: string;
  currency: string;
  taxInclusive: boolean;
  plan: {
    code: string;
    name: string;
    description: string;
    includedShops: number;
    includedUsers: number;
    trialDays: number;
    graceDays: number;
    features: Record<string, boolean>;
  };
}

interface Catalog {
  country: Country;
  plans: Price[];
  tax: {
    taxName: string;
    subscriptionTaxRate: string;
    isConfigured: boolean;
  } | null;
  checkoutAvailable: boolean;
}

const featureLabels: Record<string, string> = {
  posBilling: "POS billing",
  barcodeScanning: "Camera barcode scanning",
  barcodeGeneration: "Barcode generation",
  inventory: "Inventory management",
  customerManagement: "Customer management",
  customerCredit: "Customer credit / Udhaar",
  basicReports: "Sales reports",
  taxBilling: "Tax billing",
  manualWhatsAppSharing: "WhatsApp invoice sharing",
  suppliers: "Supplier management",
  purchases: "Purchase management",
  expenses: "Expense management",
  advancedReports: "Advanced reports",
  profitLoss: "Profit and loss reports",
  cashRegister: "Cash register",
  staffPermissions: "Staff permissions",
  cloudBackup: "Cloud backup",
  multiShop: "Multi-shop management",
  combinedDashboard: "Combined dashboard",
  prioritySupport: "Priority support"
};

const plannedFeatures = new Set([
  "cloudBackup",
  "multiShop",
  "combinedDashboard",
  "prioritySupport"
]);

export default function Pricing() {

  const [countries, setCountries] = useState<Country[]>([]);
  const [country, setCountry] = useState("IN");
  const [cycle, setCycle] =
    useState<"MONTHLY" | "YEARLY">("MONTHLY");

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [countryError, setCountryError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {

    const controller = new AbortController();

    async function loadCountries() {
      try {
        const response = await fetch(
          `${API}/api/subscription-catalog/countries`,
          { signal: controller.signal }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error("Unable to load countries");
        }

        const list: Country[] = result.data;

        setCountries(list);

        if (list.length && !list.some(c => c.code === "IN")) {
          setCountry(list[0]!.code);
        }

      } catch {
        if (!controller.signal.aborted) {
          setCountryError("Unable to load available countries.");
        }
      }
    }

    void loadCountries();

    return () => controller.abort();

  }, []);

  useEffect(() => {

    const controller = new AbortController();

    setLoading(true);
    setCatalog(null);
    setError("");

    async function loadPlans() {

      try {

        const response = await fetch(
          `${API}/api/subscription-catalog/plans?country=${encodeURIComponent(country)}`,
          { signal: controller.signal }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Unable to load plans"
          );
        }

        if (!controller.signal.aborted) {
          setCatalog(result.data);
        }

      } catch (err) {

        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load plans"
          );
        }

      } finally {

        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadPlans();

    return () => controller.abort();

  }, [country]);

  function money(amount: string, currency: string) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2
    }).format(Number(amount));
  }

  return (
    <div className="sd-pricing sd-signature-workspace">

      <header className="sp-header">
        <Link to="/login" className="sp-brand">
          <span>SD</span>
          Mana Business
        </Link>

        <Link to="/login" className="sp-login">
          <ArrowLeft size={16} />
          Back to login
        </Link>
      </header>

      <section className="sp-hero">

        <div className="sp-tag">
          <ShieldCheck size={16} />
          SMART BUSINESS SOLUTIONS
        </div>

        <h1>Simple pricing. Smarter business.</h1>

        <p>
          Choose the right plan for your retail business.
          Manage billing, inventory and customers in one place.
        </p>

        <div className="sp-controls">

          <label className="sp-country">
            <Globe size={18} />

            <select
              aria-label="Business country"
              value={country}
              disabled={!countries.length}
              onChange={e => setCountry(e.target.value)}
            >
              {!countries.length && (
                <option value="IN">India</option>
              )}

              {countries.map(item => (
                <option key={item.code} value={item.code}>
                  {item.name} ({item.currency})
                </option>
              ))}
            </select>
          </label>

          <div className="sp-cycle">

            <button
              type="button"
              className={cycle === "MONTHLY" ? "active" : ""}
              onClick={() => setCycle("MONTHLY")}
            >
              Monthly
            </button>

            <button
              type="button"
              className={cycle === "YEARLY" ? "active" : ""}
              onClick={() => setCycle("YEARLY")}
            >
              Yearly
            </button>

          </div>

        </div>

      </section>

      {countryError && (
        <div className="sp-message">{countryError}</div>
      )}

      {loading && (
        <div className="sp-message">Loading plans...</div>
      )}

      {error && (
        <div className="sp-message">{error}</div>
      )}

      {catalog && !loading && !error && (
        <>
          <div className="sp-grid">

            {catalog.plans.map(item => {

              const plan = item.plan;
              const popular = plan.code === "PROFESSIONAL";

              const price = cycle === "MONTHLY"
                ? item.monthlyPrice
                : item.yearlyPrice;

              const saving =
                Number(item.monthlyPrice) * 12 -
                Number(item.yearlyPrice);

              return (
                <article
                  key={plan.code}
                  className={`sp-card ${popular ? "popular" : ""}`}
                >

                  {popular && (
                    <div className="sp-popular">
                      MOST POPULAR
                    </div>
                  )}

                  <h2>{plan.name}</h2>
                  <p className="sp-description">
                    {plan.description}
                  </p>

                  <div className="sp-price">
                    {money(price, item.currency)}
                    <small>
                      /{cycle === "MONTHLY" ? "month" : "year"}
                    </small>
                  </div>

                  {cycle === "YEARLY" && saving > 0 && (
                    <div className="sp-saving">
                      Save {money(String(saving), item.currency)}
                      {" "}per year
                    </div>
                  )}

                  <p className="sp-tax">
                    {item.taxInclusive
                      ? "Tax inclusive"
                      : "Applicable taxes extra"}
                  </p>

                  <button
                    type="button"
                    className="sp-choose"
                    disabled
                  >
                    Checkout coming soon
                  </button>

                  <div className="sp-limits">
                    <span>{plan.includedShops} shop(s)</span>
                    <span>{plan.includedUsers} users</span>
                  </div>

                  <div className="sp-trial">
                    <Clock size={16} />
                    {plan.trialDays}-day trial planned
                  </div>

                  <ul className="sp-features">

                    {Object.entries(featureLabels)
                      .filter(([key]) => plan.features[key])
                      .map(([key, label]) => (
                        <li key={key}>
                          <Check size={17} />
                          <span>
                            {label}
                            {plannedFeatures.has(key) && (
                              <small> (Planned)</small>
                            )}
                          </span>
                        </li>
                      ))}

                  </ul>

                </article>
              );
            })}

          </div>

          {!catalog.plans.length && (
            <div className="sp-message">
              No subscription plans available.
            </div>
          )}

          <div className="sp-notice">
            <ShieldCheck size={25} />
            <div>
              <strong>Payment activation coming soon</strong>
              <p>
                Subscription checkout and automatic renewals
                are currently unavailable. No payment will
                be collected from this page.
              </p>

              {!catalog.tax?.isConfigured && (
                <p>Final tax configuration is pending.</p>
              )}
            </div>
          </div>
        </>
      )}

      <footer className="sp-footer">
        Â© {new Date().getFullYear()} Mana Business.
        Built for smarter businesses.
      </footer>

    </div>
  );
}

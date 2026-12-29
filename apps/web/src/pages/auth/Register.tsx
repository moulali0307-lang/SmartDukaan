import { BRANDING, BRAND_COPYRIGHT } from "../../config/branding";

import LanguageSelector from "../../components/ui/LanguageSelector";
import { useText } from "../../i18n/language";

import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Store,
  User,
  Mail,
  Phone,
  LockKeyhole,
  Building2,
  Eye,
  EyeOff,
} from "lucide-react";
import { apiRequest, saveAccessToken } from "../../services/api";
import "./Login.css";
import "./AuthLightFields.css";

interface RegistrationCountry {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
  phoneCode: string;
}

interface RegistrationPlan {
  monthlyPrice: string;
  yearlyPrice: string;
  currency: string;
  plan: {
    code: string;
    name: string;
    includedShops: number;
    includedUsers: number;
    trialDays: number;
  };
}

interface RegisterResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    store: {
      id: string;
      name: string;
      slug: string;
    };
  };
}

interface RegisterProps {
  onLogin: () => void;
}

export default function Register({ onLogin }: RegisterProps) {
  const navigate = useNavigate();
  const tr = useText();

  const [step, setStep] = useState(1);
  const [businessTypeCode, setBusinessTypeCode] = useState("");
  const [businessTypes, setBusinessTypes] = useState<{
    id: string;
    code: string;
    name: string;
    icon: string | null;
  }[]>([]);
  const [industryLoading, setIndustryLoading] = useState(true);
  const [industryError, setIndustryError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<{
      success: boolean;
      data: typeof businessTypes;
    }>("/api/auth/business-types", {
      signal: controller.signal
    })
      .then(result => {
        if (!controller.signal.aborted) {
          if (result.success !== true || !Array.isArray(result.data)) {
            throw new Error("Invalid business types response.");
          }
          setBusinessTypes(result.data);
          if (!result.data.length) {
            setIndustryError("No business types available.");
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setIndustryError("Unable to load business types. Refresh to retry.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIndustryLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const [storeName, setStoreName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [countries, setCountries] =
    useState<RegistrationCountry[]>([]);

  const [countryCode, setCountryCode] = useState("");

  const [states, setStates] = useState<
    { id: string; name: string }[]
  >([]);

  const [cities, setCities] = useState<
    { id: string; name: string }[]
  >([]);

  const [stateId, setStateId] = useState("");
  const [cityId, setCityId] = useState("");
  const [regionError, setRegionError] = useState("");
  const [statesLoading, setStatesLoading] = useState(false);
  const [citiesLoading, setCitiesLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    setStates([]);
    setCities([]);
    setStateId("");
    setCityId("");
    setRegionError("");

    if (!countryCode) return;

    setStatesLoading(true);

    apiRequest<{
      success: boolean;
      data: { id: string; name: string }[];
    }>(
      `/api/subscription-catalog/states?country=${encodeURIComponent(countryCode)}`,
      { signal: controller.signal }
    )
      .then(result => {
        if (!controller.signal.aborted) {
          if (result.success !== true || !Array.isArray(result.data)) {
            throw new Error("Invalid states response.");
          }
          setStates(result.data);
          if (!result.data.length) {
            setRegionError("No states available for this country.");
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRegionError("Unable to load states.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStatesLoading(false);
        }
      });

    return () => controller.abort();
  }, [countryCode]);

  useEffect(() => {
    const controller = new AbortController();

    setCities([]);
    setCityId("");
    setCitiesLoading(false);

    if (!stateId) return;

    setRegionError("");
    setCitiesLoading(true);

    apiRequest<{
      success: boolean;
      data: { id: string; name: string }[];
    }>(
      `/api/subscription-catalog/cities?state=${encodeURIComponent(stateId)}`,
      { signal: controller.signal }
    )
      .then(result => {
        if (!controller.signal.aborted) {
          if (result.success !== true || !Array.isArray(result.data)) {
            throw new Error("Invalid cities response.");
          }
          setCities(result.data);
          if (!result.data.length) {
            setRegionError("No cities available for this state.");
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRegionError("Unable to load cities.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCitiesLoading(false);
        }
      });

    return () => controller.abort();
  }, [stateId]);
  const [plans, setPlans] =
    useState<RegistrationPlan[]>([]);

  const [planCode, setPlanCode] = useState("");

  const [billingCycle, setBillingCycle] =
    useState<"MONTHLY" | "YEARLY">("MONTHLY");

  const [catalogLoading, setCatalogLoading] =
    useState(true);

  const [catalogError, setCatalogError] = useState("");

  const selectedCountry = countries.find(
    country => country.code === countryCode
  );

  const selectedPlan = plans.find(
    item => item.plan.code === planCode
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadCountries() {
      try {
        const result = await apiRequest<{
          success: boolean;
          data: RegistrationCountry[];
        }>("/api/subscription-catalog/countries", {
          signal: controller.signal
        });

        if (controller.signal.aborted) return;

        if (result.success !== true || !Array.isArray(result.data)) {
          throw new Error("Invalid countries response.");
        }
        setCountries(result.data);

        const first = result.data.find(
          item => item.code === "IN"
        ) || result.data[0];

        if (first) {
          setCountryCode(first.code);
        } else {
          setCatalogError("Registration is currently unavailable.");
          setCatalogLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCatalogError("Unable to load countries.");
          setCatalogLoading(false);
        }
      }
    }

    void loadCountries();

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!countryCode) return;

    const controller = new AbortController();

    setCatalogLoading(true);
    setCatalogError("");
    setPlans([]);
    setPlanCode("");

    async function loadPlans() {
      try {
        const result = await apiRequest<{
          success: boolean;
          data: {
            plans: RegistrationPlan[];
          };
        }>(
          `/api/subscription-catalog/plans?country=${encodeURIComponent(countryCode)}`,
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        if (
          result.success !== true ||
          !Array.isArray(result.data?.plans)
        ) {
          throw new Error("Invalid subscription plans response.");
        }
        setPlans(result.data.plans);

        if (!result.data.plans.length) {
          setCatalogError("No plans available for this country.");
        }
      } catch {
        if (!controller.signal.aborted) {
          setCatalogError("Unable to load subscription plans.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      }
    }

    void loadPlans();

    return () => controller.abort();
  }, [countryCode]);

  function formatPrice(amount: string, currency: string) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2
    }).format(Number(amount));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (step !== 4) return;
    setError("");

    if (
      catalogLoading ||
      !selectedCountry ||
      !selectedPlan ||
      catalogError
    ) {
      setError("Select a valid country and subscription plan.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await apiRequest<RegisterResponse>(
        "/api/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            businessTypeCode,
            countryCode,
            stateId,
            cityId,
            planCode,
            billingCycle,
            storeName: storeName.trim(),
            ownerName: ownerName.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            password,
          }),
        }
      );

      saveAccessToken(response.data.accessToken);
      onLogin();
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create your account."
      );
    } finally {
      setLoading(false);
    }
  }

  function nextStep() {
    if (step === 1 && !businessTypes.some(item => item.code === businessTypeCode)) {
      setError("Please select an available business type.");
      return;
    }

    setError("");

    if (step === 2) {
      if (
        statesLoading ||
        citiesLoading ||
        !states.some(item => item.id === stateId) ||
        !cities.some(item => item.id === cityId)
      ) {
        setError("Please select your state and city.");
        return;
      }
      if (!selectedCountry || storeName.trim().length < 2) {
        setError("Enter your store name and select a country.");
        return;
      }

      if (phone && countryCode === "IN" && !/^\d{10}$/.test(phone)) {
        setError("Enter a valid 10-digit mobile number.");
        return;
      }
    }

    if (step === 3 && (!selectedPlan || catalogLoading || catalogError)) {
      setError("Please select an available subscription plan.");
      return;
    }

    setStep(value => Math.min(4, value + 1));
  }
  return (
    <main className="login-page sd-register-page sd-auth-light-marker">
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="login-brand-icon">
            <Store size={30} />
          </div>
          <span>{BRANDING.brandFirst} <strong>{BRANDING.brandSecond}</strong></span>
        </div>

        <div className="login-brand-content">
          <span className="login-eyebrow">
            START YOUR BUSINESS JOURNEY
          </span>
          <h1>Your store.<br />One smart platform.</h1>
          <p>
            Create your store account and manage billing,
            inventory, customers and business operations
            from one place.
          </p>
        </div>

        <div className="sd-auth-benefits">
  <div><span>01</span> Smart billing and barcode scanning</div>
  <div><span>02</span> Inventory and stock management</div>
  <div><span>03</span> Business reports and customer management</div>
</div>

<div className="login-brand-footer"><div>{BRAND_COPYRIGHT}</div></div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-container">
          <LanguageSelector />
          <div className="login-mobile-brand">
            <Store size={27} />
            <span>{BRANDING.brandFirst} <strong>{BRANDING.brandSecond}</strong></span>
          </div>

          <span className="login-welcome">{tr("CREATE YOUR ACCOUNT", "\u0C16\u0C3E\u0C24\u0C3E \u0C38\u0C43\u0C37\u0C4D\u0C1F\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F", "\u0916\u093E\u0924\u093E \u092C\u0928\u093E\u090F\u0902")}</span>
          <h2>{tr("Register your store", "\u0C2E\u0C40 \u0C26\u0C41\u0C15\u0C3E\u0C23\u0C02 \u0C28\u0C2E\u0C4B\u0C26\u0C41", "\u0905\u092A\u0928\u0940 \u0926\u0941\u0915\u093E\u0928 \u092A\u0902\u091C\u0940\u0915\u0943\u0924 \u0915\u0930\u0947\u0902")}</h2>
          <p className="login-subtitle">
            Set up your business in four simple steps.
          </p>

          <div className="sd-auth-stepper" aria-label="Registration progress">
  {["Industry", "Business", "Plan", "Account"].map((name, index) => (
    <div
      key={name}
      className={`sd-auth-step ${step >= index + 1 ? "active" : ""}`}
      aria-current={step === index + 1 ? "step" : undefined}
    >
      <span>{step > index + 1 ? "\u2713" : index + 1}</span>
      <strong>{name}</strong>
    </div>
  ))}
</div>

<form onSubmit={handleSubmit}>
{step === 1 && (
  <div className="sd-step-content sd-industry-slide">
    <div className="sd-industry-heading">
      <span>YOUR BUSINESS JOURNEY</span>
      <h3>Choose your business type</h3>
      <p>One Software. Every Business.</p>
    </div>

    {industryLoading && <p>Loading business types...</p>}

    {industryError && (
      <div className="login-error">{industryError}</div>
    )}

    <div className="sd-industry-grid">
      {businessTypes.map(item => (
        <button
          key={item.id}
          type="button"
          aria-pressed={businessTypeCode === item.code}
          className={`sd-industry-card ${item.code.toLowerCase()} ${businessTypeCode === item.code ? "selected" : ""}`}
          onClick={() => {
            setBusinessTypeCode(item.code);
            setError("");
          }}
        >
          <span className="sd-industry-icon">
            {item.code === "RETAIL" ? "\u{1F3EA}" :
             item.code === "GROCERY" ? "\u{1F6CD}" :
             item.code === "SUPERMARKET" ? "\u{1F6D2}" : "\u{1F3E2}"}
          </span>

          <strong>{item.name}</strong>

          <small>
            {businessTypeCode === item.code
              ? "Selected"
              : "Select business"}
          </small>
        </button>
      ))}

      {[
        ["PHARMACY", "Medical & Pharmacy", "\u{1F48A}"],
        ["MACHINERY", "Machinery", "\u{2699}"],
        ["HARDWARE", "Hardware & Tools", "\u{1F6E0}"],
        ["ELECTRONICS", "Electronics", "\u{1F4BB}"],
        ["MOBILE", "Mobile & Accessories", "\u{1F4F1}"],
        ["FASHION", "Clothing & Fashion", "\u{1F455}"],
        ["FOOTWEAR", "Footwear", "\u{1F45F}"],
        ["WHOLESALE", "Wholesale", "\u{1F4E6}"],
        ["AUTOMOBILE", "Automobile", "\u{1F697}"],
        ["RESTAURANT", "Restaurant & Hotel", "\u{1F37D}"],
        ["JEWELLERY", "Jewellery", "\u{1F48E}"],
        ["AGRICULTURE", "Agriculture", "\u{1F33E}"],
        ["CONSTRUCTION", "Construction", "\u{1F3D7}"],
        ["SERVICE", "Service & Repair", "\u{1F527}"],
        ["MANUFACTURING", "Manufacturing", "\u{1F3ED}"],
        ["OTHER", "Other Business", "\u{1F3E2}"]
      ].filter(([code]) =>
        !businessTypes.some(item => item.code === code)
      ).map(([code, name, icon]) => (
        <button
          key={code}
          type="button"
          disabled
          className="sd-industry-card coming-soon"
        >
          <span className="sd-industry-icon">{icon}</span>
          <strong>{name}</strong>
          <small>Coming soon</small>
        </button>
      ))}
    </div>
  </div>
)}

            {step === 2 && (
  <div className="sd-step-content">
    <h3>Tell us about your business</h3>
    <div className="sd-register-catalog">

              <label htmlFor="businessCountry">
                Business country
              </label>

              <select
                id="businessCountry"
                value={countryCode}
                disabled={loading || !countries.length}
                onChange={e => {
                  setCatalogLoading(true);
                  setPlanCode("");
                  setPlans([]);
                  setPhone("");
                  setCountryCode(e.target.value);
                }}
                required
              >
                <option value="">Select country</option>

                {countries.map(item => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>

              <label htmlFor="businessState">
                State / Province
              </label>

              <select
                id="businessState"
                value={stateId}
                disabled={loading || statesLoading || !states.length}
                onChange={e => {
                  setCityId("");
                  setCities([]);
                  setStateId(e.target.value);
                }}
                required
              >
                <option value="">
                  {statesLoading ? "Loading states..." : "Select state"}
                </option>

                {states.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>

              <label htmlFor="businessCity">
                City / Town
              </label>

              <select
                id="businessCity"
                value={cityId}
                disabled={loading || citiesLoading || !cities.length}
                onChange={e => setCityId(e.target.value)}
                required
              >
                <option value="">
                  {citiesLoading ? "Loading cities..." : "Select city"}
                </option>

                {cities.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>

              {regionError && (
                <p role="alert">{regionError}</p>
              )}

              {selectedCountry && (
                <div className="sd-register-currency">
                  Currency: {selectedCountry.currency}
                  <br />
                  Country code: {selectedCountry.phoneCode}
                </div>
              )}

              </div>
    <label htmlFor="storeName">{tr("Store name", "\u0C26\u0C41\u0C15\u0C3E\u0C23\u0C02 \u0C2A\u0C47\u0C30\u0C41", "\u0926\u0941\u0915\u093E\u0928 \u0915\u093E \u0928\u093E\u092E")}</label>
            <div className="login-input-wrap">
              <Building2 size={18} />
              <input
                id="storeName"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Your shop name"
                required
                minLength={2}
                maxLength={100}
              />
            </div>


    <label htmlFor="phone">Mobile number (optional)</label>
            <div className="login-input-wrap">
              <Phone size={18} />
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/[^\d+]/g, "").slice(0, 16))
                }
                placeholder={countryCode === "IN" ? "10-digit mobile number" : "Phone number with country code"}
                maxLength={countryCode === "IN" ? 10 : 16}
              />
            </div>


  </div>
)}

{step === 3 && (
  <div className="sd-step-content">
    <div className="sd-plan-section">
  <h3>Choose your business plan</h3>
  <p className="sd-step-description">
    Select the plan that fits your business.
  </p>

  <div className="sd-cycle-switch">
    {(["MONTHLY", "YEARLY"] as const).map(cycle => (
      <button
        key={cycle}
        type="button"
        aria-pressed={billingCycle === cycle}
        className={billingCycle === cycle ? "selected" : ""}
        onClick={() => setBillingCycle(cycle)}
      >
        {cycle === "MONTHLY" ? "1 Month" : "1 Year"}
      </button>
    ))}
  </div>

  {catalogLoading && <p>Loading plans...</p>}

  {catalogError && (
    <div className="login-error">{catalogError}</div>
  )}

  <div className="sd-plan-options">
    {plans.map(item => (
      <button
        key={item.plan.code}
        type="button"
        aria-pressed={planCode === item.plan.code}
        className={`sd-plan-option ${planCode === item.plan.code ? "selected" : ""}`}
        onClick={() => setPlanCode(item.plan.code)}
      >
        <span className="sd-plan-radio" />
        <div className="sd-plan-info">
          <strong>{item.plan.name}</strong>
          <small>
            {item.plan.includedShops} shop(s) / {item.plan.includedUsers} users
          </small>
          <small>{item.plan.trialDays}-day trial planned</small>
        </div>
        <div className="sd-plan-price">
          <strong>
            {formatPrice(
              billingCycle === "MONTHLY"
                ? item.monthlyPrice
                : item.yearlyPrice,
              item.currency
            )}
          </strong>
          <small>
            /{billingCycle === "MONTHLY" ? "month" : "year"}
          </small>
        </div>
      </button>
    ))}
  </div>

  <p className="sd-payment-note">
    Applicable taxes extra. Payment authorization is pending.
    No payment is collected now. Your trial has not started.
  </p>

  <Link reloadDocument className="sd-compare-link" to="/pricing">
    Compare all subscription plans
  </Link>
</div>
  </div>
)}

{step === 4 && (
  <div className="sd-step-content">
    <h3>Create your owner account</h3>
    <label htmlFor="ownerName">{tr("Owner full name", "\u0C2F\u0C1C\u0C2E\u0C3E\u0C28\u0C3F \u0C2A\u0C47\u0C30\u0C41", "\u092E\u093E\u0932\u093F\u0915 \u0915\u093E \u0928\u093E\u092E")}</label>
            <div className="login-input-wrap">
              <User size={18} />
              <input
                id="ownerName"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Your full name"
                required
                minLength={2}
                maxLength={100}
              />
            </div>

            <label htmlFor="registerEmail">{tr("Email address", "\u0C08\u0C2E\u0C46\u0C2F\u0C3F\u0C32\u0C4D", "\u0908\u092E\u0947\u0932")}</label>
            <div className="login-input-wrap">
              <Mail size={18} />
              <input
                id="registerEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>


    <label htmlFor="registerPassword">Create password</label>
            <div className="login-input-wrap">
              <LockKeyhole size={18} />
              <input
                id="registerPassword"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                className="login-password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <label htmlFor="confirmPassword">Confirm password</label>
            <div className="login-input-wrap">
              <LockKeyhole size={18} />
              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                required
              />
            </div>


  </div>
)}
{error && <div className="login-error">{error}</div>}

            <div className="sd-auth-actions">
  {step > 1 && (
    <button
      type="button"
      className="sd-auth-back"
      disabled={loading}
      onClick={() => {
        setError("");
        setStep(value => value - 1);
      }}
    >
      Back
    </button>
  )}

  {step < 4 ? (
    <button
      type="button"
      className="login-submit"
      onClick={nextStep}
      disabled={step === 1 ? industryLoading || !businessTypeCode : catalogLoading}
    >
      Continue
    </button>
  ) : (
    <button
      type="submit"
      className="login-submit"
      disabled={loading || catalogLoading || !selectedPlan}
    >
      {loading ? "Creating account..." : "Create Store Account"}
    </button>
  )}
</div>
          </form>

          <p className="login-help">
            Already have an account?{" "}
            <Link to="/login">{tr("Sign in", "\u0C32\u0C3E\u0C17\u0C3F\u0C28\u0C4D", "\u0932\u0949\u0917\u093F\u0928")}</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

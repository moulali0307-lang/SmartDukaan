import { platformFetch } from "./platformFetch";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  Receipt,
  CalendarClock,
  Clock,
  CreditCard,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Save,
  Globe,
  Bell
} from "lucide-react";

const API =
  typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app"
    ? ""
    : (import.meta.env.VITE_API_URL || "http://localhost:4000");

type Props = {
  mode: "tax" | "renewal";
  token: string;
  refresh: number;
  onUnauthorized: () => void;
};

type TaxSetting = {
  id: string;
  taxName: string;
  subscriptionTaxRate: string;
  taxRegistrationNumber: string | null;
  taxInclusive: boolean;
  isConfigured: boolean;
  updatedAt: string;
};

type TaxCountry = {
  id: string;
  code: string;
  name: string;
  currency: string;
  isEnabled: boolean;
  registrationEnabled: boolean;
  taxSetting: TaxSetting | null;
};

type TaxDraft = {
  taxName: string;
  subscriptionTaxRate: string;
  taxRegistrationNumber: string;
  taxInclusive: boolean;
  expectedUpdatedAt: string;
};

type TrialPolicy = {
  id: string;
  code: string;
  name: string;
  trialDays: number;
  graceDays: number;
  isActive: boolean;
  updatedAt: string;
};

type PolicyDraft = {
  trialDays: string;
  graceDays: string;
  expectedUpdatedAt: string;
};

type RenewalMonitor = {
  monitoringWindowDays: number;
  trialEnding: number;
  renewalDue: number;
  graceEnding: number;
  authorizationPending: number;
  automaticPaymentsEnabled: boolean;
  automatedRemindersEnabled: boolean;
  mandates: {
    status: string;
    gatewayMode: string;
    _count: { _all: number };
  }[];
};

async function request<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Content-Type", "application/json");
  headers.set("Authorization", `Bearer ${token}`);

  const response = await platformFetch(
    `${API}/api/platform${path}`,
    {
      ...options,
      headers,
      credentials: "omit",
      cache: "no-store"
    }
  );

  if (response.status === 401) {
    throw new Error("UNAUTHORIZED");
  }

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Request failed");
  }

  return result.data as T;
}

function makeTaxDraft(setting: TaxSetting): TaxDraft {
  return {
    taxName: setting.taxName,
    subscriptionTaxRate: setting.subscriptionTaxRate,
    taxRegistrationNumber: setting.taxRegistrationNumber ?? "",
    taxInclusive: setting.taxInclusive,
    expectedUpdatedAt: setting.updatedAt
  };
}

function makePolicyDraft(policy: TrialPolicy): PolicyDraft {
  return {
    trialDays: String(policy.trialDays),
    graceDays: String(policy.graceDays),
    expectedUpdatedAt: policy.updatedAt
  };
}

export default function PlatformPolicies({
  mode,
  token,
  refresh,
  onUnauthorized
}: Props) {
  const [countries, setCountries] = useState<TaxCountry[]>([]);
  const [countryId, setCountryId] = useState("");
  const [taxDraft, setTaxDraft] = useState<TaxDraft | null>(null);

  const [policies, setPolicies] = useState<TrialPolicy[]>([]);
  const [policyDrafts, setPolicyDrafts] = useState<
    Record<string, PolicyDraft>
  >({});

  const [monitor, setMonitor] = useState<RenewalMonitor | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  const country = countries.find(item => item.id === countryId);

  function handleError(err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      onUnauthorized();
      return;
    }

    setError(
      err instanceof Error ? err.message : "Request failed"
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const options = { signal: controller.signal };

        if (mode === "tax") {
          const data = await request<TaxCountry[]>(
            "/tax-management",
            token,
            options
          );

          if (!active) return;

          setCountries(data);

          setCountryId(previous =>
            data.some(item => item.id === previous)
              ? previous
              : data.find(item => item.code === "IN")?.id
                ?? data[0]?.id ?? ""
          );
        } else {
          const [plans, overview] = await Promise.all([
            request<TrialPolicy[]>(
              "/trial-policies", token, options
            ),
            request<RenewalMonitor>(
              "/renewal-monitor", token, options
            )
          ]);

          if (!active) return;

          setPolicies(plans);
          setMonitor(overview);

          setPolicyDrafts(
            Object.fromEntries(
              plans.map(plan => [
                plan.id,
                makePolicyDraft(plan)
              ])
            )
          );
        }
      } catch (err) {
        if (active) handleError(err);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [mode, token, refresh, reload]);

  useEffect(() => {
    setTaxDraft(
      country?.taxSetting
        ? makeTaxDraft(country.taxSetting)
        : null
    );
  }, [country]);

  function editTax(changes: Partial<TaxDraft>) {
    setTaxDraft(previous =>
      previous ? { ...previous, ...changes } : null
    );
  }

  async function saveTax(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!country || !taxDraft || saving || loading) return;

    if (
      !/^\d{1,3}(\.\d{1,3})?$/.test(
        taxDraft.subscriptionTaxRate
      ) ||
      Number(taxDraft.subscriptionTaxRate) > 100
    ) {
      setError("Enter a valid tax rate between 0 and 100.");
      return;
    }

    if (!window.confirm(
      `Save draft tax settings for ${country.name}? This does not activate tax collection.`
    )) return;

    setSaving(country.id);
    setError("");
    setNotice("");

    try {
      const updated = await request<TaxSetting>(
        `/tax-management/${encodeURIComponent(country.id)}`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify(taxDraft)
        }
      );

      setCountries(previous =>
        previous.map(item =>
          item.id === country.id
            ? { ...item, taxSetting: updated }
            : item
        )
      );

      setNotice("Tax draft saved. Compliance review pending.");
    } catch (err) {
      handleError(err);
    } finally {
      setSaving("");
    }
  }

  function editPolicy(
    plan: TrialPolicy,
    changes: Partial<PolicyDraft>
  ) {
    setPolicyDrafts(previous => ({
      ...previous,
      [plan.id]: {
        ...(previous[plan.id] ?? makePolicyDraft(plan)),
        ...changes
      }
    }));
  }

  async function savePolicy(plan: TrialPolicy) {
    const draft = policyDrafts[plan.id];

    if (!draft || saving || loading) return;

    const trialDays = Number(draft.trialDays);
    const graceDays = Number(draft.graceDays);

    if (
      !/^\d+$/.test(draft.trialDays) ||
      !/^\d+$/.test(draft.graceDays) ||
      !Number.isInteger(trialDays) ||
      !Number.isInteger(graceDays) ||
      trialDays < 0 || trialDays > 90 ||
      graceDays < 0 || graceDays > 30
    ) {
      setError("Trial must be 0-90 days and grace 0-30 days.");
      return;
    }

    if (!window.confirm(
      `Update ${plan.name} trial and grace policy? Existing subscription dates will not be rewritten by this action.`
    )) return;

    setSaving(plan.id);
    setError("");
    setNotice("");

    try {
      const updated = await request<
        Pick<TrialPolicy,
          "id" | "name" | "trialDays" |
          "graceDays" | "updatedAt">
      >(
        `/trial-policies/${encodeURIComponent(plan.id)}`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify({
            trialDays,
            graceDays,
            expectedUpdatedAt: draft.expectedUpdatedAt
          })
        }
      );

      setPolicies(previous =>
        previous.map(item =>
          item.id === plan.id
            ? { ...item, ...updated }
            : item
        )
      );

      setPolicyDrafts(previous => ({
        ...previous,
        [plan.id]: {
          trialDays: String(updated.trialDays),
          graceDays: String(updated.graceDays),
          expectedUpdatedAt: updated.updatedAt
        }
      }));

      setNotice(`${plan.name} policy updated successfully.`);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving("");
    }
  }

  const rate = Number(taxDraft?.subscriptionTaxRate ?? 0);

  const exampleBase = taxDraft?.taxInclusive
    ? 100 / (1 + rate / 100)
    : 100;

  const exampleTax = exampleBase * rate / 100;

  const exampleTotal = taxDraft?.taxInclusive
    ? 100
    : exampleBase + exampleTax;

  const validRate =
    Number.isFinite(rate) && rate >= 0 && rate <= 100;

  function money(value: number) {
    return `${country?.currency ?? ""} ${value.toFixed(2)}`;
  }

  return (
    <div className="pa-policies">
      <div className="pa-policy-heading">
        <div>
          <h1>
            {mode === "tax"
              ? "Country Tax Configuration"
              : "Trial & Renewal Management"}
          </h1>

          <p>
            {mode === "tax"
              ? "Manage regional subscription tax drafts."
              : "Configure plan policies and monitor upcoming renewals."}
          </p>
        </div>

        <button
          className="pa-policy-refresh"
          disabled={loading || !!saving}
          onClick={() => {
            setNotice("");
            setReload(value => value + 1);
          }}
        >
          <RefreshCw size={17} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="pa-error" role="alert">{error}</div>
      )}

      {notice && (
        <div className="pa-notice" role="status">{notice}</div>
      )}

      {loading && (
        <div className="pa-loading">Loading settings...</div>
      )}

      {!loading && mode === "tax" && (
        <>
          <div className="pa-policy-warning">
            <ShieldCheck size={22} />
            <div>
              <strong>Tax compliance review required</strong>
              <p>
                Settings are saved as drafts. Tax collection and
                live subscription checkout are not activated.
              </p>
            </div>
          </div>

          <div className="pa-tax-layout">
            <section className="pa-policy-card">
              <h3><Globe size={20} /> Regional settings</h3>

              <label htmlFor="pa-tax-country">Country</label>

              <select
                id="pa-tax-country"
                value={countryId}
                disabled={!!saving}
                onChange={event => {
                  setCountryId(event.target.value);
                  setNotice("");
                  setError("");
                }}
              >
                {countries.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name} - {item.currency}
                  </option>
                ))}
              </select>

              {country && (
                <div className="pa-policy-country-status">
                  <span>Currency: {country.currency}</span>
                  <span>
                    Platform: {country.isEnabled ? "Enabled" : "Disabled"}
                  </span>
                  <span>
                    Registration: {country.registrationEnabled ? "Open" : "Closed"}
                  </span>
                </div>
              )}

              {taxDraft ? (
                <form onSubmit={saveTax}>
                  <label htmlFor="pa-tax-name">Tax name</label>

                  <input
                    id="pa-tax-name"
                    value={taxDraft.taxName}
                    minLength={2}
                    maxLength={50}
                    disabled={!!saving}
                    required
                    onChange={event =>
                      editTax({ taxName: event.target.value })
                    }
                  />

                  <label htmlFor="pa-tax-rate">Tax percentage</label>

                  <input
                    id="pa-tax-rate"
                    type="number"
                    min={0}
                    max={100}
                    step="0.001"
                    value={taxDraft.subscriptionTaxRate}
                    disabled={!!saving}
                    required
                    onChange={event =>
                      editTax({
                        subscriptionTaxRate: event.target.value
                      })
                    }
                  />

                  <label htmlFor="pa-tax-number">
                    Tax registration number
                  </label>

                  <input
                    id="pa-tax-number"
                    value={taxDraft.taxRegistrationNumber}
                    maxLength={100}
                    disabled={!!saving}
                    placeholder="Enter registration number"
                    onChange={event =>
                      editTax({
                        taxRegistrationNumber: event.target.value
                      })
                    }
                  />

                  <label className="pa-policy-check">
                    <input
                      type="checkbox"
                      checked={taxDraft.taxInclusive}
                      disabled={!!saving}
                      onChange={event =>
                        editTax({
                          taxInclusive: event.target.checked
                        })
                      }
                    />
                    Tax included in displayed plan prices
                  </label>

                  <button
                    type="submit"
                    className="pa-policy-save"
                    disabled={!!saving || !validRate}
                  >
                    <Save size={17} />
                    {saving ? "Saving..." : "Save tax draft"}
                  </button>
                </form>
              ) : (
                <p>No tax settings configured for this country.</p>
              )}
            </section>

            <section className="pa-policy-card">
              <h3><Receipt size={20} /> Tax calculation preview</h3>

              {taxDraft && validRate ? (
                <>
                  <p>
                    Illustrative calculation using a plan price of
                    {" "}{money(100)}.
                  </p>

                  <div className="pa-policy-summary">
                    <div>
                      <span>Base price</span>
                      <strong>{money(exampleBase)}</strong>
                    </div>

                    <div>
                      <span>
                        {taxDraft.taxName} ({rate}%)
                      </span>
                      <strong>{money(exampleTax)}</strong>
                    </div>

                    <div className="pa-policy-total">
                      <span>Total</span>
                      <strong>{money(exampleTotal)}</strong>
                    </div>
                  </div>

                  <p>
                    Pricing method: {taxDraft.taxInclusive
                      ? "Tax inclusive"
                      : "Tax exclusive"}
                  </p>

                  <p>
                    Configuration: {country?.taxSetting?.isConfigured
                      ? "Configured"
                      : "Draft / review pending"}
                  </p>

                  <small>
                    Preview only. No invoice or payment is created.
                  </small>
                </>
              ) : (
                <p>Select a country and enter a valid tax rate.</p>
              )}
            </section>
          </div>
        </>
      )}

      {!loading && mode === "renewal" && (
        <>
          {monitor && (
            <div className="pa-renewal-stats">
              {[
                {
                  label: "Trials ending",
                  value: monitor.trialEnding,
                  icon: Clock,
                  color: "blue"
                },
                {
                  label: "Renewals due",
                  value: monitor.renewalDue,
                  icon: CalendarClock,
                  color: "green"
                },
                {
                  label: "Grace periods ending",
                  value: monitor.graceEnding,
                  icon: AlertCircle,
                  color: "orange"
                },
                {
                  label: "Authorization pending",
                  value: monitor.authorizationPending,
                  icon: CreditCard,
                  color: "purple"
                }
              ].map(item => {
                const Icon = item.icon;

                return (
                  <div className="pa-policy-stat" key={item.label}>
                    <div className={`pa-stat-icon ${item.color}`}>
                      <Icon size={22} />
                    </div>

                    <span>{item.label}</span>
                    <strong>{item.value}</strong>

                    <small>
                      {item.label === "Authorization pending"
                        ? "All pending"
                        : `Next ${monitor.monitoringWindowDays} days`}
                    </small>
                  </div>
                );
              })}
            </div>
          )}

          <section className="pa-policy-card">
            <h3><CalendarClock size={20} /> Plan trial policies</h3>

            <p>
              Manage trial and grace durations for each plan.
              Existing subscription dates are not rewritten.
            </p>

            <div className="pa-trial-grid">
              {policies.map(plan => {
                const draft =
                  policyDrafts[plan.id] ?? makePolicyDraft(plan);

                return (
                  <div className="pa-trial-card" key={plan.id}>
                    <div className="pa-trial-title">
                      <h4>{plan.name}</h4>
                      <span>{plan.isActive ? "Active" : "Inactive"}</span>
                    </div>

                    <label htmlFor={`trial-${plan.id}`}>
                      Trial duration (days)
                    </label>

                    <input
                      id={`trial-${plan.id}`}
                      type="number"
                      min={0}
                      max={90}
                      step={1}
                      disabled={!!saving}
                      value={draft.trialDays}
                      onChange={event =>
                        editPolicy(plan, {
                          trialDays: event.target.value
                        })
                      }
                    />

                    <label htmlFor={`grace-${plan.id}`}>
                      Grace period (days)
                    </label>

                    <input
                      id={`grace-${plan.id}`}
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      disabled={!!saving}
                      value={draft.graceDays}
                      onChange={event =>
                        editPolicy(plan, {
                          graceDays: event.target.value
                        })
                      }
                    />

                    <button
                      className="pa-policy-save"
                      disabled={!!saving}
                      onClick={() => void savePolicy(plan)}
                    >
                      <Save size={16} />
                      {saving === plan.id
                        ? "Saving..."
                        : "Save policy"}
                    </button>
                  </div>
                );
              })}
            </div>

            {!policies.length && <p>No plans found.</p>}
          </section>

          {monitor && (
            <div className="pa-tax-layout">
              <section className="pa-policy-card">
                <h3><CreditCard size={20} /> Automatic payments</h3>

                <div className="pa-policy-summary">
                  <div>
                    <span>AutoPay</span>
                    <strong>
                      {monitor.automaticPaymentsEnabled
                        ? "Enabled"
                        : "Disabled"}
                    </strong>
                  </div>
                </div>

                <p>
                  Mandate monitoring is available. Payment activation
                  requires gateway integration and verification.
                </p>
              </section>

              <section className="pa-policy-card">
                <h3><Bell size={20} /> Renewal reminders</h3>

                <div className="pa-policy-summary">
                  <div>
                    <span>Automated reminders</span>
                    <strong>
                      {monitor.automatedRemindersEnabled
                        ? "Enabled"
                        : "Disabled"}
                    </strong>
                  </div>
                </div>

                <p>Planned reminder schedule: 7, 3 and 1 day before renewal.</p>
              </section>
            </div>
          )}

          <section className="pa-policy-card">
            <h3><ShieldCheck size={20} /> AutoPay mandate status</h3>

            <div className="pa-table-scroll">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Gateway mode</th>
                    <th>Status</th>
                    <th>Total mandates</th>
                  </tr>
                </thead>

                <tbody>
                  {monitor?.mandates.map(item => (
                    <tr key={`${item.gatewayMode}-${item.status}`}>
                      <td>{item.gatewayMode}</td>
                      <td>{item.status.replace(/_/g, " ")}</td>
                      <td>{item._count._all}</td>
                    </tr>
                  ))}

                  {!monitor?.mandates.length && (
                    <tr>
                      <td colSpan={3}>No payment mandates found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

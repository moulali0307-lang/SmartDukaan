import { platformFetch } from "./platformFetch";
import "./TaxConfigurationPro.css";
import "./TrialRenewalPro.css";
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
  const [taxSearch, setTaxSearch] = useState("");
  const [taxFilter, setTaxFilter] = useState("all");
  const [exampleAmount, setExampleAmount] = useState("100");
  const [taxDraft, setTaxDraft] = useState<TaxDraft | null>(null);

  const [policies, setPolicies] = useState<TrialPolicy[]>([]);
  const [policyDrafts, setPolicyDrafts] = useState<
    Record<string, PolicyDraft>
  >({});

  const [monitor, setMonitor] = useState<RenewalMonitor | null>(null);
  const [planSearch, setPlanSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [mandateSearch, setMandateSearch] = useState("");
  const [mandateStatus, setMandateStatus] = useState("all");
  const [gatewayFilter, setGatewayFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  const country = countries.find(item => item.id === countryId);

  const originalTax = country?.taxSetting
    ? makeTaxDraft(country.taxSetting)
    : null;

  const taxDirty = Boolean(
    taxDraft && originalTax &&
    JSON.stringify(taxDraft) !== JSON.stringify(originalTax)
  );

  const taxStale = Boolean(
    taxDraft && originalTax &&
    taxDraft.expectedUpdatedAt !== originalTax.expectedUpdatedAt
  );

  const matchingCountries = countries
    .filter(item =>
      `${item.name} ${item.code} ${item.currency}`
        .toLowerCase().includes(taxSearch.trim().toLowerCase())
    )
    .filter(item =>
      taxFilter === "all" ||
      (taxFilter === "enabled" && item.isEnabled) ||
      (taxFilter === "configured" && item.taxSetting?.isConfigured) ||
      (taxFilter === "draft" && item.taxSetting && !item.taxSetting.isConfigured) ||
      (taxFilter === "missing" && !item.taxSetting)
    )
    .sort((a, b) =>
      Number(b.isEnabled) - Number(a.isEnabled) ||
      a.name.localeCompare(b.name)
    );

  function selectTaxCountry(id: string) {
    if (saving || loading) return;

    if (
      taxDirty &&
      !window.confirm("Discard unsaved tax changes?")
    ) return;

    setCountryId(id);
    setError("");
    setNotice("");
  }

  function policyChanged(plan: TrialPolicy) {
    const draft = policyDrafts[plan.id];

    return Boolean(
      draft && (
        draft.trialDays !== String(plan.trialDays) ||
        draft.graceDays !== String(plan.graceDays)
      )
    );
  }

  function policyStale(plan: TrialPolicy) {
    const draft = policyDrafts[plan.id];

    return Boolean(
      draft &&
      draft.expectedUpdatedAt !== plan.updatedAt
    );
  }

  function validPolicy(draft: PolicyDraft) {
    return (
      /^\d+$/.test(draft.trialDays) &&
      /^\d+$/.test(draft.graceDays) &&
      Number.isInteger(Number(draft.trialDays)) &&
      Number.isInteger(Number(draft.graceDays)) &&
      Number(draft.trialDays) >= 0 &&
      Number(draft.trialDays) <= 90 &&
      Number(draft.graceDays) >= 0 &&
      Number(draft.graceDays) <= 30
    );
  }

  const dirtyPolicyCount =
    policies.filter(policyChanged).length;

  const visiblePolicies = policies
    .filter(plan =>
      `${plan.name} ${plan.code}`
        .toLowerCase()
        .includes(planSearch.trim().toLowerCase())
    )
    .filter(plan =>
      planFilter === "all" ||
      (planFilter === "active" && plan.isActive) ||
      (planFilter === "inactive" && !plan.isActive) ||
      (planFilter === "changed" && policyChanged(plan))
    );

  const mandateRows = monitor?.mandates ?? [];

  const mandateStatuses = Array.from(
    new Set(mandateRows.map(item => item.status))
  ).sort();

  const gatewayModes = Array.from(
    new Set(mandateRows.map(item => item.gatewayMode))
  ).sort();

  const visibleMandates = mandateRows.filter(item =>
    (mandateStatus === "all" ||
      item.status === mandateStatus) &&
    (gatewayFilter === "all" ||
      item.gatewayMode === gatewayFilter) &&
    `${item.status} ${item.gatewayMode}`
      .replace(/_/g, " ")
      .toLowerCase()
      .includes(mandateSearch.trim().toLowerCase())
  );

  const totalMandates = mandateRows.reduce(
    (total, item) => total + item._count._all,
    0
  );

  const filteredMandates = visibleMandates.reduce(
    (total, item) => total + item._count._all,
    0
  );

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

          if (!Array.isArray(data) || data.some(item =>
            !item ||
            typeof item.id !== "string" ||
            typeof item.name !== "string" ||
            typeof item.code !== "string" ||
            typeof item.currency !== "string" ||
            (item.taxSetting !== null && (
              !item.taxSetting ||
              typeof item.taxSetting.taxName !== "string" ||
              typeof item.taxSetting.subscriptionTaxRate !== "string" ||
              typeof item.taxSetting.updatedAt !== "string" ||
              typeof item.taxSetting.taxInclusive !== "boolean"
            ))
          )) {
            throw new Error("Invalid tax configuration response.");
          }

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

          if (
            !Array.isArray(plans) ||
            plans.some(plan =>
              !plan ||
              typeof plan.id !== "string" ||
              typeof plan.name !== "string" ||
              typeof plan.code !== "string" ||
              typeof plan.updatedAt !== "string" ||
              typeof plan.isActive !== "boolean" ||
              !Number.isInteger(plan.trialDays) ||
              !Number.isInteger(plan.graceDays)
            )
          ) {
            throw new Error("Invalid trial policy response.");
          }

          if (
            !overview ||
            !Array.isArray(overview.mandates) ||
            typeof overview.automaticPaymentsEnabled !== "boolean" ||
            typeof overview.automatedRemindersEnabled !== "boolean" ||
            [
              overview.monitoringWindowDays,
              overview.trialEnding,
              overview.renewalDue,
              overview.graceEnding,
              overview.authorizationPending
            ].some(value =>
              !Number.isInteger(value) || value < 0
            ) ||
            overview.mandates.some(item =>
              !item ||
              typeof item.status !== "string" ||
              typeof item.gatewayMode !== "string" ||
              !item._count ||
              !Number.isInteger(item._count._all) ||
              item._count._all < 0
            )
          ) {
            throw new Error("Invalid renewal monitor response.");
          }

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

    if (
      !country || !taxDraft || saving || loading ||
      !taxDirty || taxStale
    ) return;

    if (
      taxDraft.taxName.trim().length < 2 ||
      taxDraft.taxName.trim().length > 50 ||
      taxDraft.taxRegistrationNumber.trim().length > 100
    ) {
      setError("Enter a valid tax name and registration number.");
      return;
    }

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
      `Save tax draft for ${country.name}? The tax-inclusive mode will also be updated on regional subscription plan prices. Tax collection will remain inactive pending compliance review.`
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
          body: JSON.stringify({
            ...taxDraft,
            taxName: taxDraft.taxName.trim(),
            taxRegistrationNumber:
              taxDraft.taxRegistrationNumber.trim()
          })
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

    if (
      !draft || saving || loading ||
      !policyChanged(plan) || policyStale(plan)
    ) return;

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
  const amount = Number(exampleAmount);

  const validRate = Boolean(
    taxDraft &&
    /^\d{1,3}(\.\d{1,3})?$/.test(taxDraft.subscriptionTaxRate) &&
    Number.isFinite(rate) && rate >= 0 && rate <= 100
  );

  const validAmount =
    /^\d{1,10}(\.\d{1,3})?$/.test(exampleAmount) &&
    Number.isFinite(amount) && amount >= 0;

  const exampleBase = taxDraft?.taxInclusive
    ? amount / (1 + rate / 100)
    : amount;

  const exampleTax = exampleBase * rate / 100;

  const exampleTotal = taxDraft?.taxInclusive
    ? amount
    : exampleBase + exampleTax;

  function money(value: number) {
    if (!Number.isFinite(value)) return "-";

    try {
      return new Intl.NumberFormat(
        country?.currency === "INR" ? "en-IN" : "en",
        {
          style: "currency",
          currency: country?.currency ?? "INR"
        }
      ).format(value);
    } catch {
      return `${country?.currency ?? ""} ${value.toFixed(2)}`;
    }
  }

  return (
    <div className={`pa-policies ${mode === "tax" ? "mb-tax-pro" : "mb-renewal-pro"}`}>
      <div className="pa-policy-heading">
        <div>
          <h1>
            {mode === "tax"
              ? "Tax Configuration Enterprise Pro"
              : "Trial & Renewal Enterprise Pro"}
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
            if (
              mode === "tax" && taxDirty &&
              !window.confirm("Refresh and discard unsaved tax changes?")
            ) return;

            if (
              mode === "renewal" &&
              dirtyPolicyCount > 0 &&
              !window.confirm("Refresh and discard unsaved trial policies?")
            ) return;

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

          <div className="mb-tax-stats">
            {[
              ["Total markets", countries.length],
              ["Tax records", countries.filter(c => c.taxSetting).length],
              ["Configured", countries.filter(c => c.taxSetting?.isConfigured).length],
              ["Draft / review", countries.filter(c =>
                c.taxSetting && !c.taxSetting.isConfigured
              ).length]
            ].map(([label, value]) => (
              <article key={String(label)}>
                <small>{label}</small>
                <strong>{value}</strong>
              </article>
            ))}
          </div>

          <section className="mb-tax-market">
            <h3><Globe size={20} /> Select tax market</h3>

            <div className="mb-tax-filters">
              <label>
                Search country
                <input
                  value={taxSearch}
                  disabled={!!saving}
                  placeholder="India, US, INR..."
                  onChange={event => setTaxSearch(event.target.value)}
                />
              </label>

              <label>
                Configuration status
                <select
                  value={taxFilter}
                  disabled={!!saving}
                  onChange={event => setTaxFilter(event.target.value)}
                >
                  <option value="all">All countries</option>
                  <option value="enabled">Enabled markets</option>
                  <option value="configured">Configured</option>
                  <option value="draft">Draft / review pending</option>
                  <option value="missing">No tax record</option>
                </select>
              </label>

              <label>
                Country / currency
                <select
                  value={countryId}
                  disabled={!!saving || loading}
                  onChange={event => selectTaxCountry(event.target.value)}
                >
                  <option value="">Select country</option>

                  {country && !matchingCountries.some(c => c.id === country.id) && (
                    <option value={country.id}>
                      {country.name} (current selection)
                    </option>
                  )}

                  {matchingCountries.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.currency})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <small>{matchingCountries.length} matching markets</small>
          </section>

          {country && (
            <section className="mb-tax-country">
              <div className="mb-tax-code">{country.code}</div>

              <div className="mb-tax-country-name">
                <h2>{country.name}</h2>
                <small>{country.currency} subscription taxation</small>
              </div>

              <span className="mb-tax-tag">
                Service {country.isEnabled ? "ON" : "OFF"}
              </span>

              <span className="mb-tax-tag">
                {!country.taxSetting
                  ? "No tax record"
                  : country.taxSetting.isConfigured
                  ? "Configured"
                  : "Draft / review pending"}
              </span>
            </section>
          )}

          <div className="pa-tax-layout mb-tax-layout">
            <section className="pa-policy-card">
              <h3><Receipt size={20} /> Tax policy editor</h3>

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

                  <label htmlFor="pa-tax-rate">
                    Subscription tax rate (%)
                  </label>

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

                  <fieldset className="mb-tax-modes">
                    <legend>Tax calculation mode</legend>

                    <label className="mb-tax-mode">
                      <input
                        type="radio"
                        name="tax-mode"
                        checked={!taxDraft.taxInclusive}
                        disabled={!!saving}
                        onChange={() => editTax({ taxInclusive: false })}
                      />
                      <div>
                        <strong>Tax exclusive</strong>
                        <small>Tax added to the displayed price</small>
                      </div>
                    </label>

                    <label className="mb-tax-mode">
                      <input
                        type="radio"
                        name="tax-mode"
                        checked={taxDraft.taxInclusive}
                        disabled={!!saving}
                        onChange={() => editTax({ taxInclusive: true })}
                      />
                      <div>
                        <strong>Tax inclusive</strong>
                        <small>Tax included in the displayed price</small>
                      </div>
                    </label>
                  </fieldset>

                  {taxDirty && (
                    <div className="mb-tax-draft" role="status">
                      {taxStale
                        ? "Server settings changed. Refresh before saving."
                        : "Unsaved tax changes"}
                    </div>
                  )}

                  <div className="mb-tax-actions">
                    <button
                      type="button"
                      className="mb-tax-discard"
                      disabled={!taxDirty || !!saving}
                      onClick={() => {
                        if (country?.taxSetting) {
                          setTaxDraft(makeTaxDraft(country.taxSetting));
                          setError("");
                        }
                      }}
                    >
                      Discard
                    </button>

                    <button
                      type="submit"
                      className="pa-policy-save"
                      disabled={
                        !!saving || loading ||
                        !validRate || !taxDirty || taxStale ||
                        taxDraft.taxName.trim().length < 2
                      }
                    >
                      <Save size={17} />
                      {saving ? "Saving..." : "Save tax draft"}
                    </button>
                  </div>

                  <small className="mb-tax-updated">
                    Last updated: {country?.taxSetting
                      ? new Date(country.taxSetting.updatedAt).toLocaleString()
                      : "-"}
                  </small>
                </form>
              ) : (
                <div className="mb-tax-empty">
                  No existing tax record for this market.
                  Record creation is not supported by this editor.
                </div>
              )}
            </section>

            <section className="pa-policy-card mb-tax-preview">
              <h3><Receipt size={20} /> Live calculation preview</h3>

              <label htmlFor="mb-tax-example">
                Example subscription price ({country?.currency ?? "currency"})
              </label>

              <input
                id="mb-tax-example"
                type="number"
                min={0}
                step="0.001"
                value={exampleAmount}
                onChange={event => setExampleAmount(event.target.value)}
              />

              {taxDraft && validRate && validAmount ? (
                <>
                  <div className="mb-tax-preview-mode">
                    {taxDraft.taxInclusive
                      ? "Tax inclusive calculation"
                      : "Tax exclusive calculation"}
                  </div>

                  <div className="pa-policy-summary">
                    <div>
                      <span>Base amount</span>
                      <strong>{money(exampleBase)}</strong>
                    </div>

                    <div>
                      <span>{taxDraft.taxName} ({rate}%)</span>
                      <strong>{money(exampleTax)}</strong>
                    </div>

                    <div className="pa-policy-total">
                      <span>Total payable</span>
                      <strong>{money(exampleTotal)}</strong>
                    </div>
                  </div>
                </>
              ) : (
                <div className="mb-tax-empty">
                  Select an existing tax record and enter valid values.
                </div>
              )}

              <div className="mb-tax-explanation">
                <ShieldCheck size={22} />
                <div>
                  <strong>Draft configuration only</strong>
                  <p>
                    This calculator is illustrative. It does not
                    create an invoice, collect tax or activate payments.
                    Saving also updates the regional plan tax-inclusive mode.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </>
      )}

      {!loading && mode === "renewal" && (
        <>
          {monitor ? (
            <>
              <div className="mb-rp-window">
                <CalendarClock size={18} />
                Monitoring window: next {monitor.monitoringWindowDays} days
                <small>Authorization pending includes all pending records.</small>
              </div>

              <div className="pa-renewal-stats mb-rp-stats">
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
                    <article className="pa-policy-stat" key={item.label}>
                      <div className={`pa-stat-icon ${item.color}`}>
                        <Icon size={22} />
                      </div>

                      <span>{item.label}</span>
                      <strong>{item.value.toLocaleString()}</strong>

                      <small>
                        {item.label === "Authorization pending"
                          ? "All pending"
                          : `Next ${monitor.monitoringWindowDays} days`}
                      </small>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mb-rp-empty">
              Renewal monitoring data is unavailable.
            </div>
          )}

          <section className="pa-policy-card">
            <div className="mb-rp-section-heading">
              <div>
                <h3><CalendarClock size={20} /> Plan lifecycle policies</h3>
                <p>
                  Configure future trial and grace durations.
                  Existing subscription dates are preserved.
                </p>
              </div>

              <span className="mb-rp-tag">
                {policies.length} plans
              </span>
            </div>

            <div className="mb-rp-filters">
              <label>
                Search plans
                <input
                  value={planSearch}
                  placeholder="Search plan name or code"
                  onChange={event => setPlanSearch(event.target.value)}
                />
              </label>

              <label>
                Plan status
                <select
                  value={planFilter}
                  onChange={event => setPlanFilter(event.target.value)}
                >
                  <option value="all">All plans</option>
                  <option value="active">Active plans</option>
                  <option value="inactive">Inactive plans</option>
                  <option value="changed">Unsaved changes</option>
                </select>
              </label>
            </div>

            {dirtyPolicyCount > 0 && (
              <div className="mb-rp-draft" role="status">
                {dirtyPolicyCount} plan(s) have unsaved changes.
              </div>
            )}

            <div className="pa-trial-grid mb-rp-plan-grid">
              {visiblePolicies.map(plan => {
                const draft =
                  policyDrafts[plan.id] ?? makePolicyDraft(plan);

                const dirty = policyChanged(plan);
                const stale = policyStale(plan);
                const valid = validPolicy(draft);

                const trial = valid ? Number(draft.trialDays) : 0;
                const grace = valid ? Number(draft.graceDays) : 0;
                const total = trial + grace;

                return (
                  <article className="pa-trial-card mb-rp-plan" key={plan.id}>
                    <div className="mb-rp-plan-heading">
                      <div>
                        <small>{plan.code}</small>
                        <h4>{plan.name}</h4>
                      </div>

                      <span className={`mb-rp-status ${plan.isActive ? "active" : ""}`}>
                        {plan.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <div className="mb-rp-current">
                      <div>
                        <small>Saved trial</small>
                        <strong>{plan.trialDays} days</strong>
                      </div>

                      <div>
                        <small>Saved grace</small>
                        <strong>{plan.graceDays} days</strong>
                      </div>
                    </div>

                    <label htmlFor={`trial-${plan.id}`}>
                      Trial duration (0-90 days)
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
                      Grace period (0-30 days)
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

                    {valid ? (
                      <div className="mb-rp-timeline">
                        <strong>Duration comparison</strong>

                        <div className="mb-rp-track">
                          {total > 0 && (
                            <>
                              <span
                                className="mb-rp-trial-bar"
                                style={{ width: `${trial / total * 100}%` }}
                              />
                              <span
                                className="mb-rp-grace-bar"
                                style={{ width: `${grace / total * 100}%` }}
                              />
                            </>
                          )}
                        </div>

                        <div className="mb-rp-legend">
                          <span>Trial: {trial} days</span>
                          <span>Grace: {grace} days</span>
                        </div>

                        <small>
                          Grace applies under subscription lifecycle rules,
                          not automatically after every trial.
                        </small>
                      </div>
                    ) : (
                      <div className="mb-rp-draft" role="alert">
                        Enter valid whole-number durations.
                      </div>
                    )}

                    {dirty && (
                      <div className="mb-rp-draft" role="status">
                        {stale
                          ? "Policy changed on the server. Refresh before saving."
                          : "Unsaved policy changes"}
                      </div>
                    )}

                    <div className="mb-rp-actions">
                      <button
                        type="button"
                        className="mb-rp-secondary"
                        disabled={!!saving || (!dirty && !stale)}
                        onClick={() => {
                          setPolicyDrafts(previous => ({
                            ...previous,
                            [plan.id]: makePolicyDraft(plan)
                          }));
                          setError("");
                        }}
                      >
                        Discard
                      </button>

                      <button
                        type="button"
                        className="pa-policy-save"
                        disabled={
                          !!saving || loading ||
                          !valid || !dirty || stale
                        }
                        onClick={() => void savePolicy(plan)}
                      >
                        <Save size={16} />
                        {saving === plan.id
                          ? "Saving..."
                          : "Save policy"}
                      </button>
                    </div>

                    <small className="mb-rp-updated">
                      Updated: {new Date(plan.updatedAt).toLocaleString()}
                    </small>
                  </article>
                );
              })}
            </div>

            {!visiblePolicies.length && (
              <div className="mb-rp-empty">
                No matching subscription plans.
              </div>
            )}
          </section>

          {monitor && (
            <div className="mb-rp-automation">
              <section className="pa-policy-card">
                <h3><CreditCard size={20} /> Automatic payments</h3>

                <div className="mb-rp-service-row">
                  <span>AutoPay</span>
                  <strong className={`mb-rp-status ${monitor.automaticPaymentsEnabled ? "active" : ""}`}>
                    {monitor.automaticPaymentsEnabled
                      ? "Enabled"
                      : "Disabled"}
                  </strong>
                </div>

                <p>
                  Payment activation requires verified gateway
                  integration. This workspace does not activate payments.
                </p>
              </section>

              <section className="pa-policy-card">
                <h3><Bell size={20} /> Renewal reminders</h3>

                <div className="mb-rp-service-row">
                  <span>Automated reminders</span>
                  <strong className={`mb-rp-status ${monitor.automatedRemindersEnabled ? "active" : ""}`}>
                    {monitor.automatedRemindersEnabled
                      ? "Enabled"
                      : "Disabled"}
                  </strong>
                </div>

                <div className="mb-rp-reminders">
                  {[7, 3, 1].map(day => (
                    <div key={day}>
                      <strong>{day}</strong>
                      <small>day(s) before</small>
                    </div>
                  ))}
                </div>

                <p>
                  Proposed reminder schedule only.
                  No reminders are scheduled by this page.
                </p>
              </section>
            </div>
          )}

          <section className="pa-policy-card">
            <div className="mb-rp-section-heading">
              <div>
                <h3><ShieldCheck size={20} /> AutoPay mandate monitoring</h3>
                <p>Aggregated mandate counts by gateway mode and status.</p>
              </div>

              <span className="mb-rp-tag">
                {monitor ? totalMandates.toLocaleString() : "-"} mandates
              </span>
            </div>

            <div className="mb-rp-filters mb-rp-three">
              <label>
                Search mandate groups
                <input
                  value={mandateSearch}
                  placeholder="Search gateway or status"
                  onChange={event => setMandateSearch(event.target.value)}
                />
              </label>

              <label>
                Gateway mode
                <select
                  value={gatewayFilter}
                  onChange={event => setGatewayFilter(event.target.value)}
                >
                  <option value="all">All gateway modes</option>
                  {gatewayModes.map(value => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>

              <label>
                Mandate status
                <select
                  value={mandateStatus}
                  onChange={event => setMandateStatus(event.target.value)}
                >
                  <option value="all">All statuses</option>
                  {mandateStatuses.map(value => (
                    <option key={value} value={value}>
                      {value.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mb-rp-result">
              {monitor
                ? `${visibleMandates.length} groups | ${filteredMandates} matching mandates`
                : "Monitoring data unavailable"}
            </div>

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
                  {visibleMandates.map(item => (
                    <tr key={`${item.gatewayMode}-${item.status}`}>
                      <td>{item.gatewayMode}</td>
                      <td>
                        <span className="mb-rp-tag">
                          {item.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td>{item._count._all.toLocaleString()}</td>
                    </tr>
                  ))}

                  {!visibleMandates.length && (
                    <tr>
                      <td colSpan={3}>
                        <div className="mb-rp-empty">
                          {!monitor
                            ? "Monitoring data unavailable."
                            : mandateRows.length
                            ? "No matching mandate groups."
                            : "No payment mandates found."}
                        </div>
                      </td>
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

import { platformFetch } from "./platformFetch";
import { useEffect, useState } from "react";
import {
  Store, CalendarClock, CreditCard, Clock,
  RefreshCw, Ban, Calendar, CalendarDays,
  ShieldCheck, Users, AlertCircle
} from "lucide-react";
import "./SubscriptionSummary.css";

const API =
  typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app"
    ? ""
    : (import.meta.env.VITE_API_URL || "http://localhost:4000");

type PaymentTotal = {
  currency: string;
  gateway: string | null;
  _sum: { totalAmount: string | null };
  _count: { _all: number };
};

type Summary = {
  generatedAt: string;
  shops: {
    total: number;
    active: number;
    suspended: number;
  };
  subscriptions: {
    total: number;
    currentTrials: number;
    currentPaidPeriods: number;
    pendingAuthorization: number;
    expired: number;
    cancelled: number;
    suspended: number;
    monthly: number;
    yearly: number;
  };
  autoPay: {
    enabled: number;
    disabled: number;
  };
  upcoming: {
    monitoringDays: number;
    trialsEnding: number;
    renewalsDue: number;
  };
  payments: {
    failed: number;
    mockTotals: PaymentTotal[];
    otherRecordedTotals: PaymentTotal[];
    liveRevenueVerified: boolean;
  };
  platform: {
    launchEnabled: boolean;
    registrationOpen: boolean;
    maintenanceMode: boolean;
    livePaymentsEnabled: boolean;
  };
};

export default function SubscriptionSummary(
  {
    token,
    refreshKey,
    onUnauthorized
  }: {
    token: string;
    refreshKey: number;
    onUnauthorized: () => void;
  }
) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");
    setData(null);

    async function load() {
      try {
        const response = await platformFetch(
          `${API}/api/platform/subscription-summary`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            },
            credentials: "omit",
            cache: "no-store",
            signal: controller.signal
          }
        );

        if (response.status === 401) {
          if (!controller.signal.aborted) onUnauthorized();
          return;
        }

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Unable to load summary"
          );
        }

        if (!controller.signal.aborted) {
          const value = result.data;

          if (
            !value ||
            !value.shops ||
            !value.subscriptions ||
            !value.autoPay ||
            !value.upcoming ||
            !value.payments ||
            !value.platform ||
            !Array.isArray(value.payments.mockTotals) ||
            !Array.isArray(value.payments.otherRecordedTotals)
          ) {
            throw new Error("Invalid subscription summary response.");
          }

          setData(value);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load summary"
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [token, refresh, refreshKey]);

  const cards = [
    {
      label: "Total subscriptions",
      value: data?.subscriptions.total,
      icon: Users,
      color: "blue"
    },
    {
      label: "Total shops",
      value: data?.shops.total,
      icon: Store,
      color: "blue"
    },
    {
      label: "Current free trials",
      value: data?.subscriptions.currentTrials,
      icon: CalendarClock,
      color: "cyan"
    },
    {
      label: "Current paid periods",
      value: data?.subscriptions.currentPaidPeriods,
      icon: CreditCard,
      color: "green"
    },
    {
      label: "Expired subscriptions",
      value: data?.subscriptions.expired,
      icon: Clock,
      color: "red"
    },
    {
      label: "Auto-renew enabled",
      value: data?.autoPay.enabled,
      icon: RefreshCw,
      color: "purple"
    },
    {
      label: "Suspended shops",
      value: data?.shops.suspended,
      icon: Ban,
      color: "orange"
    },
    {
      label: "Monthly subscriptions",
      value: data?.subscriptions.monthly,
      icon: Calendar,
      color: "blue"
    },
    {
      label: "Yearly subscriptions",
      value: data?.subscriptions.yearly,
      icon: CalendarDays,
      color: "cyan"
    },
    {
      label: "Authorization pending",
      value: data?.subscriptions.pendingAuthorization,
      icon: Users,
      color: "orange"
    },
    {
      label: "Failed payments",
      value: data?.payments.failed,
      icon: AlertCircle,
      color: "red"
    },
    {
      label: "Trials ending in 7 days",
      value: data?.upcoming.trialsEnding,
      icon: CalendarClock,
      color: "purple"
    },
    {
      label: "Renewals due in 7 days",
      value: data?.upcoming.renewalsDue,
      icon: CreditCard,
      color: "green"
    }
  ];

  function paymentRows(rows: PaymentTotal[]) {
    if (!rows.length) {
      return <p>No recorded payments.</p>;
    }

    return rows.map(row => (
      <div
        className="sds-line"
        key={`${row.currency}-${row.gateway}`}
      >
        <span>
          {row.currency} / {row.gateway ?? "Unknown"}
          {" "}({row._count._all} payments)
        </span>
        <strong>
          {row.currency} {row._sum.totalAmount ?? "0"}
        </strong>
      </div>
    ));
  }

  return (
    <section className="sds-summary sd-signature-workspace">
      <header className="sds-header">
        <div>
          <span className="sds-eyebrow">
            <ShieldCheck size={16} />
            PLATFORM INTELLIGENCE
          </span>
          <h2>Subscriptions Enterprise Pro</h2>
          <p>
            Monitor customer subscriptions, renewals and recorded payments.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => setRefresh(value => value + 1)}
        >
          <RefreshCw size={16} />
          {loading ? "Loading..." : "Refresh"}
        </button>
      </header>

      {error && (
        <div className="sds-error" role="alert">
          {error}
        </div>
      )}

      <div className="sds-grid">
        {cards.map(card => {
          const Icon = card.icon;

          return (
            <article
              className={`sds-card ${card.color}`}
              key={card.label}
            >
              <div className="sds-icon">
                <Icon size={21} />
              </div>
              <span>{card.label}</span>
              <strong>
                {card.value?.toLocaleString() ?? "--"}
              </strong>
            </article>
          );
        })}
      </div>

      {data && (
        <>
          <div className="sds-panels">
            <article className="sds-panel">
              <h3>Platform status</h3>

              {[
                ["Global launch", data.platform.launchEnabled],
                ["Registration", data.platform.registrationOpen],
                ["Maintenance mode", data.platform.maintenanceMode],
                ["Live payments", data.platform.livePaymentsEnabled]
              ].map(([label, enabled]) => (
                <div className="sds-line" key={String(label)}>
                  <span>{label}</span>
                  <strong className={enabled ? "sds-on" : "sds-off"}>
                    {enabled ? "ON" : "OFF"}
                  </strong>
                </div>
              ))}
            </article>

            <article className="sds-panel">
              <h3>Subscription policy</h3>
              <div className="sds-line">
                <span>Required trial duration</span>
                <strong>14 days</strong>
              </div>
              <div className="sds-line">
                <span>India verification policy</span>
                <strong>INR 1</strong>
              </div>
              <div className="sds-line">
                <span>Auto-renew disabled</span>
                <strong>{data.autoPay.disabled}</strong>
              </div>
              <div className="sds-line">
                <span>Cancelled subscriptions</span>
                <strong>{data.subscriptions.cancelled}</strong>
              </div>
              <div className="sds-line">
                <span>Suspended subscriptions</span>
                <strong>{data.subscriptions.suspended}</strong>
              </div>
              <p>Live verification is not enabled.</p>
            </article>
          </div>

          <div className="sds-panels">
            <article className="sds-panel">
              <h3>Simulated payment totals</h3>
              <p>Test records only. Not real revenue.</p>
              {paymentRows(data.payments.mockTotals)}
            </article>

            <article className="sds-panel">
              <h3>Other recorded payments</h3>
              <p>Live revenue verification pending.</p>
              {paymentRows(data.payments.otherRecordedTotals)}
            </article>
          </div>

          <p className="sds-footer">
            Updated: {new Date(data.generatedAt).toLocaleString()}
            {" | "}Period counts do not guarantee access eligibility.
          </p>
        </>
      )}
    </section>
  );
}

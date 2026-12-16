import MerchantCheckout from "../components/subscription/MerchantCheckout";

import { useEffect, useState, useRef } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Wallet,
  ShieldCheck,
  CalendarDays,
  Users,
  Store,
  RefreshCw,
  CheckCircle2,
  CreditCard
} from "lucide-react";

import { apiRequest } from "../services/api";
import SubscriptionPolicy from "./SubscriptionPolicy";
import "./Subscription.css";

type Cycle = "MONTHLY" | "YEARLY";

interface Plan {
  monthlyPrice: string;
  yearlyPrice: string;
  currency: string;
  taxInclusive: boolean;
  plan: {
    code: string;
    name: string;
    includedShops: number;
    includedUsers: number;
    trialDays: number;
  };
}

interface SubscriptionData {
  id: string;
  status: string;
  billingCycle: Cycle;
  currency: string;
  agreedPrice: string;
  shopLimit: number;
  userLimit: number;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  periodEndsAt: string | null;
  graceEndsAt: string | null;
  autoRenew: boolean;
  plan: {
    code: string;
    name: string;
  };
}

interface CurrentData {
  store: {
    id: string;
    name: string;
    country: string;
    currency: string;
  };
  subscription: SubscriptionData | null;
  checkoutAvailable: boolean;
  mockPaymentAvailable?: boolean;
}

interface Payment {
  id: string;
  invoiceNumber: string;
  totalAmount: string;
  currency: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

function money(value: string, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2
  }).format(Number(value));
}

function dateLabel(value: string | null | undefined) {
  return value
    ? new Date(value).toLocaleDateString("en-IN")
    : "Not started";
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING_AUTHORIZATION: "Authorization pending",
    TRIAL: "Free trial",
    ACTIVE: "Active",
    GRACE_PERIOD: "Grace period",
    EXPIRED: "Expired",
    CANCELLED: "Cancelled",
    SUSPENDED: "Suspended"
  };

  return labels[status] || status;
}

export default function Subscription() {

  const { userRole, storeId } = useOutletContext<{
    userRole: string;
    storeId?: string;
  }>();

  const [current, setCurrent] =
    useState<CurrentData | null>(null);

  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  const [step, setStep] = useState(1);
  const [chosen, setChosen] = useState<Plan | null>(null);
  useEffect(() => { setStep(1); setChosen(null); }, [storeId]);
  const saveLock = useRef(false);

  const subscription = current?.subscription;

  useEffect(() => {

    setCurrent(null);
    setPlans([]);
    setPayments([]);

    if (userRole !== "OWNER" || !storeId) {
      return;
    }

    const controller = new AbortController();

    setLoading(true);
    setError("");
    setCatalogError("");

    async function load() {
      try {

        const result = await apiRequest<ApiResponse<CurrentData>>(
          "/api/subscriptions/current",
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        setCurrent(result.data);

        const paymentResult =
          await apiRequest<ApiResponse<Payment[]>>(
            "/api/subscriptions/payments",
            { signal: controller.signal }
          );

        if (controller.signal.aborted) return;

        setPayments(paymentResult.data);

        if (!result.data.subscription || result.data.subscription.status === "PENDING_AUTHORIZATION") {
          if (result.data.subscription) setCycle(result.data.subscription.billingCycle);

          try {

            const planResult =
              await apiRequest<ApiResponse<Plan[]>>(
                "/api/subscriptions/plans",
                { signal: controller.signal }
              );

            if (!controller.signal.aborted) {
              setPlans(planResult.data);
            }

          } catch (err) {

            if (!controller.signal.aborted) {
              setCatalogError(
                err instanceof Error
                  ? err.message
                  : "Unable to load plans"
              );
            }
          }
        }

      } catch (err) {

        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load subscription"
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

  }, [userRole, storeId, refresh]);

  async function selectPlan(item: Plan) {

    if (
      saveLock.current ||
      saving ||
      loading ||
      (subscription && subscription.status !== "PENDING_AUTHORIZATION") ||
      !current ||
      current.store.id !== storeId ||
      userRole !== "OWNER"
    ) return;

    saveLock.current = true;
    setSaving(true);
    setError("");
    setNotice("");

    try {

      await apiRequest("/api/subscriptions/select", {
        method: "POST",
        body: JSON.stringify({
          planCode: item.plan.code,
          billingCycle: cycle
        })
      });

      setStep(1);
      setChosen(null);
      setNotice(
        "Plan selected successfully. Payment authorization is pending."
      );

    } catch (err) {
      setStep(1);
      setChosen(null);
      setNotice(
        err instanceof Error
          ? err.message
          : "Unable to select plan"
      );

    } finally {

      setLoading(true);
      setRefresh(value => value + 1);
      saveLock.current = false;
      setSaving(false);
    }
  }

  if (!userRole || !storeId) {
    return <div className="sds-message">Loading account...</div>;
  }

  if (userRole !== "OWNER") {
    return (
      <div className="sds-message sd-signature-workspace">
        Only the store owner can manage subscriptions.
      </div>
    );
  }

  if (loading) {
    return <div className="sds-message">Loading subscription...</div>;
  }

  if (error || !current) {
    return (
      <div className="sds-message">
        <p>{error || "Subscription unavailable"}</p>
        <button onClick={() => setRefresh(v => v + 1)}>
          Try again
        </button>
      </div>
    );
  }

  const trialDaysLeft = subscription?.trialEndsAt
    ? Math.max(
        0,
        Math.ceil(
          (new Date(subscription.trialEndsAt).getTime() -
            Date.now()) / 86400000
        )
      )
    : 0;

  return (
    <section className="sds-page">

      <div className="sds-heading">

        <div>
          <h2>My Subscription</h2>
          <p>Manage your plan, billing and payment history.</p>
        </div>

        <button
          className="sds-refresh"
          disabled={saving}
          onClick={() => setRefresh(v => v + 1)}
        >
          <RefreshCw size={16} />
          Refresh
        </button>

      </div>

      <div className="sds-hero">

        <div>
          <span>MANA BUSINESS MEMBERSHIP</span>
          <h2>{current.store.name}</h2>
          <p>
            {current.store.country} | {current.store.currency}
          </p>
        </div>

        <Wallet size={42} />

      </div>


      {step === 1 &&
        current.store.id === storeId &&
        userRole === "OWNER" && (
          <SubscriptionPolicy
            key={`${current.store.id}-${subscription?.id ?? "none"}-${subscription?.agreedPrice ?? ""}-${subscription?.billingCycle ?? ""}`}
            country={current.store.country}
            mockAvailable={current.mockPaymentAvailable === true}
            onRefresh={() => setRefresh(v => v + 1)}
            currency={current.store.currency}
            status={subscription?.status}
            autoRenew={subscription?.autoRenew}
            trialEndsAt={subscription?.trialEndsAt}
            agreedPrice={subscription?.agreedPrice}
            billingCycle={subscription?.billingCycle}
          />
      )}

      {notice && (
        <div className="sds-notice" role="status">{notice}</div>
      )}

      <div className="sds-panel" style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
        {["Current subscription", "Choose plan", "Review & confirm"].map((label,i) => <span key={label} aria-current={step===i+1?"step":undefined} style={{padding:"10px 14px",borderRadius:10,fontWeight:700,background:step===i+1?"#065f46":"transparent",color:step===i+1?"white":undefined}}>{i+1}. {label}</span>)}
      </div>
      {step === 1 && <>
      {(!subscription || subscription.status === "PENDING_AUTHORIZATION") && <div className="sds-panel"><button className="sds-action" onClick={()=>{setChosen(null);setStep(2);}}>{subscription?"Change Plan":"Choose Plan"} →</button></div>}
      <div className="sds-stats">

        <article>
          <Wallet size={22} />
          <span>Current plan</span>
          <strong>
            {subscription?.plan.name || "Not selected"}
          </strong>
        </article>

        <article>
          <ShieldCheck size={22} />
          <span>Subscription status</span>
          <strong>
            {subscription
              ? statusLabel(subscription.status)
              : "No subscription"}
          </strong>
        </article>

        <article>
          <CalendarDays size={22} />
          <span>Free trial</span>
          <strong>
            {subscription?.status === "TRIAL"
              ? `${trialDaysLeft} days remaining`
              : subscription?.trialStartedAt
                ? "Previously started"
                : "Not started"}
          </strong>
        </article>

        <article>
          <CreditCard size={22} />
          <span>Auto renewal</span>
          <strong>
            {subscription?.autoRenew
              ? "Enabled"
              : "Not enabled"}
          </strong>
        </article>

      </div>

      {subscription ? (

        <div className="sds-panel">

          <h3>Subscription details</h3>

          <div className="sds-details">

            <div>
              <span>Selected plan</span>
              <strong>{subscription.plan.name}</strong>
            </div>

            <div>
              <span>Base subscription price</span>
              <strong>
                {money(
                  subscription.agreedPrice,
                  subscription.currency
                )}
              </strong>
            </div>

            <div>
              <span>Billing cycle</span>
              <strong>{subscription.billingCycle}</strong>
            </div>

            <div>
              <span>Shop allowance</span>
              <strong>{subscription.shopLimit}</strong>
            </div>

            <div>
              <span>User allowance</span>
              <strong>{subscription.userLimit}</strong>
            </div>

            <div>
              <span>Trial expiry</span>
              <strong>
                {dateLabel(subscription.trialEndsAt)}
              </strong>
            </div>

            <div>
              <span>Subscription expiry</span>
              <strong>
                {dateLabel(subscription.periodEndsAt)}
              </strong>
            </div>

            <div>
              <span>Grace period expiry</span>
              <strong>
                {dateLabel(subscription.graceEndsAt)}
              </strong>
            </div>

          </div>

          {subscription.status === "PENDING_AUTHORIZATION" && (
            <div className="sds-warning">

              <ShieldCheck size={23} />

              <div>
                <strong>Payment authorization pending</strong>

                <p>
                  Your selected plan has been saved.
                  Your free trial has not started.
                  Payment activation is currently unavailable.
                </p>

                <p>
                  Choose manual payment without a recurring
                  payment mandate. AutoPay is optional.
                </p>

              </div>
            </div>
          )}

        </div>

      ) : null}

      </>}

      {step === 1 &&
        subscription &&
        current.store.id === storeId &&
        userRole === "OWNER" &&
        ["PENDING_AUTHORIZATION", "TRIAL", "ACTIVE",
         "GRACE_PERIOD", "EXPIRED"].includes(subscription.status) && (
        <div className="sds-panel">
          <h3>Subscription payment</h3>

          <p>
            Pay for your selected subscription manually.
            Automatic renewal is not compulsory.
          </p>

          <div className="sds-details">
            <div>
              <span>Selected plan</span>
              <strong>{subscription.plan.name}</strong>
            </div>

            <div>
              <span>Payment duration</span>
              <strong>
                {subscription.billingCycle === "MONTHLY"
                  ? "1 month" : "1 year"}
              </strong>
            </div>

            <div>
              <span>Base subscription price</span>
              <strong>
                {money(
                  subscription.agreedPrice,
                  subscription.currency
                )}
              </strong>
            </div>

            <div>
              <span>Payment method</span>
              <strong>One-time payment</strong>
            </div>

            <div>
              <span>Recurring payment</span>
              <strong>
                {subscription.autoRenew
                  ? "Existing AutoPay enabled"
                  : "Not enabled"}
              </strong>
            </div>

            <div>
              <span>Final payable amount</span>
              <strong>Pending verified tax calculation</strong>
            </div>
          </div>

          <div className="sds-warning">
            <ShieldCheck size={23} />
            <div>
              <strong>Secure checkout preparation</strong>
              <p>
                Online payment is currently unavailable.
                No money will be collected until secure
                payment verification is enabled.
              </p>
            </div>
          </div>

          <div style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginTop: 16
          }}>
            <button
              disabled
              className="sds-action"
            >
              {subscription.status === "ACTIVE"
                ? "Renew subscription"
                : "Pay securely"} - Coming soon
            </button>

            <button
              disabled
              className="sds-refresh"
            >
              Optional AutoPay - Coming soon
            </button>
          </div>

          <p>
            Subscription validity will be updated only
            after successful server-side payment verification.
          </p>
        </div>
      )}
      <MerchantCheckout
        loadQuote={async () => {
          const result = await apiRequest<{
            success: boolean;
            data: {
              storeId: string;
              planName: string;
              billingCycle: "MONTHLY" | "YEARLY";
              subscriptionStatus: string;
              amount: string;
              taxAmount: string;
              totalAmount: string;
              currency: string;
              taxName: string;
              taxRate: string;
              taxInclusive: boolean;
              pendingPayment: boolean;
              mandateReviewRequired: boolean;
              addonReviewRequired: boolean;
              checkoutAvailable: boolean;
            };
          }>("/api/subscriptions/checkout/quote");

          if (!result.success || !result.data) {
            throw new Error("CHECKOUT_QUOTE_UNAVAILABLE");
          }

          return result.data;
        }}
      />

{step === 2 && (!subscription || subscription.status === "PENDING_AUTHORIZATION") && (
        <div className="sds-panel">
          <button className="sds-refresh" onClick={()=>setStep(1)}>← Back</button>
          <div className="sds-plan-heading">

            <div>
              <h3>{subscription ? "Change your plan" : "Choose your business plan"}</h3>
              <p>Existing shop data will remain unchanged.</p>
            </div>

            <div className="sds-cycle">

              <button
                disabled={saving}
                className={cycle === "MONTHLY" ? "active" : ""}
                onClick={() => setCycle("MONTHLY")}
              >
                Monthly
              </button>

              <button
                disabled={saving}
                className={cycle === "YEARLY" ? "active" : ""}
                onClick={() => setCycle("YEARLY")}
              >
                Yearly
              </button>

            </div>

          </div>

          {catalogError && <p>{catalogError}</p>}

          {!catalogError && !plans.length && (
            <p>No plans currently available.</p>
          )}

          <div className="sds-plans">

            {plans.map(item => (

              <article
                key={item.plan.code}
                className={
                  item.plan.code === "PROFESSIONAL"
                    ? "sds-plan featured"
                    : "sds-plan"
                }
              >

                <h3>{item.plan.name}</h3>

                <div className="sds-price">

                  {money(
                    cycle === "MONTHLY"
                      ? item.monthlyPrice
                      : item.yearlyPrice,
                    item.currency
                  )}

                  <small>
                    /{cycle === "MONTHLY" ? "month" : "year"}
                  </small>

                </div>

                <p className="sds-tax">
                  {item.taxInclusive
                    ? "Tax inclusive"
                    : "Applicable taxes extra"}
                </p>

                <p>
                  <Store size={17} />
                  {item.plan.includedShops} shop allowance
                </p>

                <p>
                  <Users size={17} />
                  {item.plan.includedUsers} user allowance
                </p>

                <p>
                  <CheckCircle2 size={17} />
                  {item.plan.trialDays}-day trial after authorization
                </p>

                <button
                  className="sds-action"
                  disabled={saving || (subscription?.plan.code === item.plan.code && subscription.billingCycle === cycle)}
                  onClick={() => {setChosen(item);setStep(3);}}
                >
                  {saving
                    ? "Saving..."
                    : subscription?.plan.code === item.plan.code && subscription.billingCycle === cycle ? "Current plan" : `${subscription ? "Change to" : "Select"} ${item.plan.name}`}
                </button>

              </article>

            ))}

          </div>

        </div>

      )}

      {step === 3 && chosen && (!subscription || subscription.status === "PENDING_AUTHORIZATION") && <div className="sds-panel">
        <h3>Review your plan</h3>
        <div className="sds-details">
          <div><span>Current plan</span><strong>{subscription?.plan.name || "None"}</strong></div>
          <div><span>New plan</span><strong>{chosen.plan.name}</strong></div>
          <div><span>Billing cycle</span><strong>{cycle}</strong></div>
          <div><span>Price</span><strong>{money(cycle === "MONTHLY" ? chosen.monthlyPrice : chosen.yearlyPrice, chosen.currency)}</strong></div>
          <div><span>Shops</span><strong>{chosen.plan.includedShops}</strong></div>
          <div><span>Users</span><strong>{chosen.plan.includedUsers}</strong></div>
        </div>
        <p>{chosen.taxInclusive ? "Tax inclusive." : "Applicable taxes extra."} No payment will be collected now. Selecting a plan does not collect payment or activate a subscription.</p>
        <div style={{display:"flex",gap:12,flexWrap:"wrap"}}><button className="sds-refresh" disabled={saving} onClick={()=>setStep(2)}>← Back</button><button className="sds-action" disabled={saving} onClick={()=>void selectPlan(chosen)}>{saving?"Saving...":"Confirm Plan Change"}</button></div>
      </div>}
      {step === 1 && <>
      <div className="sds-panel">

        <h3>Subscription payment history</h3>

        {!payments.length ? (

          <div className="sds-empty">
            <CreditCard size={34} />
            <strong>No subscription payments yet</strong>
            <p>Your future subscription payments will appear here.</p>
          </div>

        ) : (

          <div className="sds-table-wrap">

            <table>

              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>

                {payments.map(payment => (
                  <tr key={payment.id}>
                    <td>{payment.invoiceNumber}</td>
                    <td>
                      {dateLabel(
                        payment.paidAt || payment.createdAt
                      )}
                    </td>
                    <td>
                      {money(
                        payment.totalAmount,
                        payment.currency
                      )}
                    </td>
                    <td>{payment.status}</td>
                  </tr>
                ))}

              </tbody>

            </table>

          </div>

        )}

      </div>

      <p className="sds-footnote">
        Live payments are disabled. Simulated payments are available only in an isolated test environment.
      </p>

      </>}
    </section>
  );
}

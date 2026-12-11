import { useState } from "react";
import {
  ShieldCheck,
  CalendarDays,
  CreditCard,
  Info,
  CheckCircle2
} from "lucide-react";
import { apiRequest } from "../services/api";
import "./SubscriptionPolicy.css";

interface Props {
  mockAvailable: boolean;
  onRefresh: () => void;
  country: string;
  currency: string;
  status?: string | undefined;
  autoRenew?: boolean | undefined;
  trialEndsAt?: string | null | undefined;
  agreedPrice?: string | undefined;
  billingCycle?: string | undefined;
}

export default function SubscriptionPolicy(props: Props) {

  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function mockAction(action: "activate" | "cancel") {
    if (!props.mockAvailable || busy) return;
    if (action === "activate" && !consent) return;

    if (action === "cancel" && !window.confirm(
      "Cancel simulated AutoPay? Your remaining trial will be preserved."
    )) return;

    setBusy(true);
    setMessage("");

    try {
      await apiRequest(`/api/subscriptions/mock/${action}`, {
        method: "POST",
        body: JSON.stringify(
          action === "activate"
            ? { consentAccepted: true }
            : {}
        )
      });

      props.onRefresh();
    } catch (error) {
      setMessage(error instanceof Error
        ? error.message : "Test action failed.");
    } finally {
      setBusy(false);
    }
  }

  const india =
    props.country === "India" &&
    props.currency === "INR";

  const pending =
    props.status === "PENDING_AUTHORIZATION";

  const trial = props.status === "TRIAL";

  const remaining = props.trialEndsAt
    ? Math.max(
        0,
        Math.ceil(
          (new Date(props.trialEndsAt).getTime() -
            Date.now()) / 86400000
        )
      )
    : 0;

  return (
    <section className="sdsp-policy">

      <header className="sdsp-header">
        <div className="sdsp-header-icon">
          <ShieldCheck size={28} />
        </div>

        <div>
          <span>MANA BUSINESS MEMBERSHIP</span>
          <h2>Start smarter. Grow faster.</h2>
          <p>Transparent subscription and billing policy.</p>
        </div>
      </header>

      <div className="sdsp-grid">

        <article className="sdsp-card blue">
          <CalendarDays size={25} />
          <h3>14 Days</h3>
          <strong>Free trial</strong>
          <p>Starts after successful verification.</p>
        </article>

        <article className="sdsp-card green">
          <ShieldCheck size={25} />
          <h3>{india ? "INR 1" : "Verification"}</h3>
          <strong>Account verification</strong>
          <p>
            {india
              ? "Required before trial activation."
              : "Regional payment verification pending."}
          </p>
        </article>

        <article className="sdsp-card purple">
          <CreditCard size={25} />
          <h3>AutoPay</h3>
          <strong>Subscription renewal</strong>
          <p>Monthly or yearly with your authorization.</p>
        </article>

      </div>

      {trial && (
        <div className="sdsp-trial">
          <CheckCircle2 size={24} />

          <div>
            <h3>
              {remaining > 0
                ? `${remaining} days remaining`
                : "Trial period ended"}
            </h3>

            <p>
              Trial expiry: {
                props.trialEndsAt
                  ? new Date(props.trialEndsAt).toLocaleString()
                  : "Unavailable"
              }
            </p>

            <strong>
              AutoPay: {
                props.autoRenew ? "Enabled" : "Disabled"
              }
            </strong>
          </div>
        </div>
      )}

      {pending && (
        <div className="sdsp-authorization">

          <h3>Payment authorization</h3>

          <div className="sdsp-price">
            <span>Selected base plan price</span>

            <strong>
              {props.currency} {props.agreedPrice ?? "--"}
            </strong>

            <span>
              {props.billingCycle === "YEARLY"
                ? "Per year"
                : "Per month"}
            </span>
          </div>

          <p>Applicable taxes may be additional.</p>

          {india && (
            <label className="sdsp-consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={event =>
                  setConsent(event.target.checked)
                }
              />

              <span>
                I understand the INR 1 verification policy,
                the 14-day trial and the recurring subscription
                charges. Actual AutoPay authorization requires
                separate payment provider consent.
              </span>
            </label>
          )}

          <button
            type="button"
            className="sdsp-payment-button"
            disabled={!props.mockAvailable || !india || !consent || busy}
            onClick={() => void mockAction("activate")}
          >
            {props.mockAvailable
              ? "Simulate INR 1 verification"
              : "Payment verification coming soon"}
          </button>

          <p className="sdsp-small">
            Preview only. No money will be collected
            and no payment mandate will be created.
          </p>
        </div>
      )}

      {props.mockAvailable && (
          <div className="sdsp-authorization">
            <strong>TEST MODE - No real money</strong>
            {trial && props.autoRenew && (
              <button
                className="sdsp-payment-button"
                disabled={busy}
                onClick={() => void mockAction("cancel")}
              >
                Cancel simulated AutoPay
              </button>
            )}
            {message && <p role="alert">{message}</p>}
          </div>
        )}

        <div className="sdsp-information">

        <Info size={22} />

        <div>
          <strong>AutoPay cancellation policy</strong>

          <p>
            You can cancel AutoPay during the free trial.
            Successful cancellation preserves your remaining
            trial period and prevents future automatic charges.
            A valid subscription is required after trial expiry.
          </p>

          <p className="sdsp-small">
            Live payment and cancellation controls
            are not available yet.
          </p>
        </div>

      </div>

    </section>
  );
}

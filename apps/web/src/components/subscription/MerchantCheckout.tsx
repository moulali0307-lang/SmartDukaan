import { apiRequest, getSharedSessionId } from "../../services/api";
import { openRazorpayTestCheckout } from "./razorpayCheckout";
import { useState, useRef } from "react";

import "./MerchantCheckout.css";

type Quote = {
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

type Props = {
  loadQuote: () => Promise<Quote>;
};

function money(
  amount: string,
  currency: string
) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency
  }).format(Number(amount));
}

export default function MerchantCheckout({
  loadQuote
}: Props) {

  const [quote, setQuote] =
    useState<Quote | null>(null);

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");

  const running = useRef(false);

  const [notice, setNotice] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [attempted, setAttempted] = useState(false);

  const localTest =
    import.meta.env.DEV &&
    ["localhost", "127.0.0.1"].includes(
      window.location.hostname
    );

  async function pay() {

    if (
      running.current ||
      attempted ||
      !localTest ||
      !quote ||
      !quote.checkoutAvailable ||
      quote.pendingPayment ||
      quote.mandateReviewRequired ||
      quote.addonReviewRequired
    ) return;

    if (!navigator.locks) {
      setError("Secure test checkout requires a supported browser.");
      return;
    }

    const session = getSharedSessionId();

    if (!session) {
      setError("Login session unavailable.");
      return;
    }

    if (!window.confirm(
      "Start Razorpay TEST payment? No real money will be collected."
    )) return;

    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    function assertSession() {
      if (getSharedSessionId() !== session) {
        throw new Error("CHECKOUT_SESSION_CHANGED");
      }
    }

    try {

      await navigator.locks.request(
        "mb-subscription-test:" + quote.storeId,
        async () => {

          assertSession();

          const fresh = await loadQuote();

          assertSession();

          if (
            fresh.storeId !== quote.storeId ||
            fresh.totalAmount !== quote.totalAmount ||
            fresh.billingCycle !== quote.billingCycle ||
            fresh.pendingPayment ||
            fresh.mandateReviewRequired ||
            fresh.addonReviewRequired ||
            !fresh.checkoutAvailable
          ) {
            throw new Error("CHECKOUT_QUOTE_CHANGED");
          }

          const requestId = crypto.randomUUID();

          const recoveryKey =
            "mb-test-subscription-attempt:" + quote.storeId;

          if (localStorage.getItem(recoveryKey)) {
            throw new Error("EXISTING_ATTEMPT_REVIEW_REQUIRED");
          }

          localStorage.setItem(
            recoveryKey,
            JSON.stringify({
              requestId,
              storeId: quote.storeId,
              createdAt: new Date().toISOString()
            })
          );

          setAttempted(true);

          const order = await apiRequest<{
            success: boolean;
            data: {
              state: string;
              paymentId: string;
              orderId: string;
              keyId: string;
              amountMinor: number;
              currency: "INR";
              checkoutAvailable: boolean;
            };
          }>("/api/subscriptions/checkout/order", {
            method: "POST",
            body: JSON.stringify({
              requestId,
              consentAccepted: true,
              expectedAmountMinor:
                Math.round(Number(fresh.totalAmount) * 100),
              expectedCycle: fresh.billingCycle
            })
          });

          assertSession();

          if (order.data?.paymentId) {
            setPaymentId(order.data.paymentId);

            localStorage.setItem(
              recoveryKey,
              JSON.stringify({
                requestId,
                storeId: quote.storeId,
                paymentId: order.data.paymentId
              })
            );
          }

          if (
            !order.success ||
            !order.data ||
            order.data.state !== "TEST_ORDER_READY" ||
            !order.data.checkoutAvailable ||
            order.data.amountMinor !==
              Math.round(Number(fresh.totalAmount) * 100)
          ) {
            throw new Error("ORDER_REQUIRES_REVIEW");
          }

          const response = await openRazorpayTestCheckout(
            order.data
          );

          assertSession();

          const verified = await apiRequest<{
            success: boolean;
            data: unknown;
          }>("/api/subscriptions/checkout/verify", {
            method: "POST",
            body: JSON.stringify({
              paymentId: order.data.paymentId,
              gatewayOrderId: response.razorpay_order_id,
              gatewayPaymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature
            })
          });

          assertSession();

          if (!verified.success) {
            throw new Error("PAYMENT_REQUIRES_REVIEW");
          }

          const status = await apiRequest<{
            success: boolean;
            data: {
              status: string;
              subscription: {
                status: string;
              };
            };
          }>(
            "/api/subscriptions/checkout/status/" +
            encodeURIComponent(order.data.paymentId)
          );

          assertSession();

          if (
            !status.success ||
            status.data.status !== "PAID" ||
            status.data.subscription.status !== "ACTIVE"
          ) {
            throw new Error("ACTIVATION_REQUIRES_REVIEW");
          }

          localStorage.removeItem(recoveryKey);

          setNotice(
            "Test payment verified. Subscription activated. " +
            "Refresh the subscription page to view validity."
          );
        }
      );

    } catch {

      setError(
        "Checkout stopped or requires verification. " +
        "Check payment history before attempting another payment."
      );

    } finally {

      running.current = false;
      setBusy(false);
    }
  }

  async function checkPayment() {

    if (!localTest || !quote || running.current) return;

    running.current = true;
    setBusy(true);

    try {

      const key =
        "mb-test-subscription-attempt:" + quote.storeId;

      const savedRaw = localStorage.getItem(key);
      const saved = JSON.parse(savedRaw ?? "{}") as {
        storeId?: string;
        paymentId?: string;
        requestId?: string;
      };

      const session = getSharedSessionId();
      if (!session) throw new Error("CHECKOUT_SESSION_CHANGED");

      const id = saved.storeId === quote.storeId
        ? saved.paymentId || paymentId
        : undefined;
      const requestId = saved.storeId === quote.storeId
        ? saved.requestId
        : undefined;
      const validId = !!id && /^[A-Za-z0-9_-]{8,100}$/.test(id);
      const validRequest = !!requestId &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId);
      if (!validId && !validRequest) {
        throw new Error("PAYMENT_REFERENCE_UNAVAILABLE");
      }
      const lookup = validId
        ? "/api/subscriptions/checkout/status/" + encodeURIComponent(id!)
        : "/api/subscriptions/checkout/request/" + encodeURIComponent(requestId!);

      const result = await apiRequest<{
        success: boolean;
        data: {
          id: string;
          status: string;
          subscription: {
            status: string;
          };
        };
      }>(lookup);

      if (getSharedSessionId() !== session ||
        localStorage.getItem(key) !== savedRaw) {
        throw new Error("CHECKOUT_SESSION_CHANGED");
      }

      if (!result.success || !result.data?.id ||
        !/^[A-Za-z0-9_-]{8,100}$/.test(result.data.id)) {
        throw new Error("PAYMENT_STATUS_UNAVAILABLE");
      }

      if (
        result.data.status === "PAID" &&
        result.data.subscription.status === "ACTIVE"
      ) {
        localStorage.removeItem(key);
        setNotice("Payment verified and subscription active.");
        setError("");
      } else {
        setPaymentId(result.data.id);
        localStorage.setItem(key, JSON.stringify({
          ...saved,
          storeId: quote.storeId,
          paymentId: result.data.id
        }));
        setAttempted(true);
        setNotice(
          "Payment status: " + result.data.status +
          ". Manual reconciliation may be required."
        );
      }

    } catch {

      setError(
        "Payment status unavailable. Do not create another payment."
      );

    } finally {

      running.current = false;
      setBusy(false);
    }
  }

  async function review() {

    if (busy) return;

    setBusy(true);
    setError("");
    setQuote(null);

    try {

      const result = await loadQuote();

      if (
        !result ||
        result.currency !== "INR" ||
        !Number.isFinite(Number(result.totalAmount)) ||
        Number(result.totalAmount) <= 0
      ) {
        throw new Error("INVALID_QUOTE");
      }

      setQuote(result);
      setAttempted(previous => previous || Boolean(localStorage.getItem(
        "mb-test-subscription-attempt:" + result.storeId
      )));

    } catch {

      setError(
        "Unable to prepare a verified price. " +
        "Please review your plan or contact support."
      );

    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-checkout-card">

      <div className="mb-checkout-heading">

        <div>
          <span className="mb-checkout-eyebrow">
            MANA BUSINESS SUBSCRIPTION
          </span>

          <h3>Secure payment review</h3>

          <p>
            Review your subscription price before paying.
          </p>
        </div>

        <span className="mb-checkout-tag">
          Preview
        </span>

      </div>

      <button
        type="button"
        className="mb-checkout-primary"
        disabled={busy}
        onClick={() => void review()}
      >
        {busy
          ? "Preparing price..."
          : "Review subscription price"}
      </button>

      {error && (
        <p role="alert" className="mb-checkout-error">
          {error}
        </p>
      )}

      {quote && (
        <div className="mb-checkout-details">

          <h4>{quote.planName}</h4>

          <p>
            {quote.billingCycle === "YEARLY"
              ? "12 months"
              : "1 month"}
            {" - One-time payment"}
          </p>

          <div className="mb-checkout-line">
            <span>Subscription amount</span>
            <strong>
              {money(quote.amount, quote.currency)}
            </strong>
          </div>

          <div className="mb-checkout-line">
            <span>
              {quote.taxName} ({quote.taxRate}%)
            </span>

            <strong>
              {money(quote.taxAmount, quote.currency)}
            </strong>
          </div>

          <div className="mb-checkout-total">
            <span>Total payable</span>
            <strong>
              {money(quote.totalAmount, quote.currency)}
            </strong>
          </div>

          <p>
            {quote.taxInclusive
              ? "Price includes tax."
              : "Applicable tax is added."}
          </p>

          <p>
            AutoPay is not required for this one-time
            payment.
          </p>

          {quote.pendingPayment && (
            <p role="alert">
              An existing payment requires review.
              Do not create another payment.
            </p>
          )}

          {(quote.mandateReviewRequired ||
            quote.addonReviewRequired) && (
            <p role="alert">
              Existing subscription arrangements
              require review.
            </p>
          )}

          <button
            type="button"
            className="mb-checkout-primary"
            disabled={
              busy ||
              attempted ||
              !localTest ||
              !quote.checkoutAvailable ||
              quote.pendingPayment ||
              quote.mandateReviewRequired ||
              quote.addonReviewRequired
            }
            onClick={() => void pay()}
          >
            {localTest && quote.checkoutAvailable
              ? "Pay securely - TEST MODE"
              : "Pay securely - not enabled"}
          </button>

          {localTest && (
            <button
              type="button"
              className="mb-checkout-primary"
              disabled={busy}
              onClick={() => void checkPayment()}
            >
              Check existing payment
            </button>
          )}

          {notice && (
            <p role="status">{notice}</p>
          )}

          <small>
            Test mode only. No real money will be collected.
            Payment execution requires server-side
            verification and activation.
          </small>

        </div>
      )}

    </section>
  );
}

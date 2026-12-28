type CheckoutOrder = {
  keyId: string;
  orderId: string;
  amountMinor: number;
  currency: "INR";
};

type CheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = {
  open(): void;
  on(
    event: string,
    handler: () => void
  ): void;
};

type RazorpayConstructor = new (
  options: Record<string, unknown>
) => RazorpayInstance;

type RazorpayWindow = Window & {
  Razorpay?: RazorpayConstructor;
};

let loading: Promise<void> | undefined;

function loadCheckoutScript(): Promise<void> {

  const browser = window as RazorpayWindow;

  if (browser.Razorpay) {
    return Promise.resolve();
  }

  if (loading) return loading;

  loading = new Promise<void>((resolve, reject) => {

    const script = document.createElement("script");

    script.src =
      "https://checkout.razorpay.com/v1/checkout.js";

    script.async = true;

    const timer = window.setTimeout(() => {
      script.remove();
      reject(new Error("CHECKOUT_LOAD_TIMEOUT"));
    }, 15000);

    script.onload = () => {
      window.clearTimeout(timer);

      if (browser.Razorpay) {
        resolve();
      } else {
        reject(new Error("CHECKOUT_UNAVAILABLE"));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("CHECKOUT_LOAD_FAILED"));
    };

    document.head.appendChild(script);

  }).catch(error => {

    loading = undefined;
    throw error;
  });

  return loading;
}

export async function openRazorpayTestCheckout(
  order: CheckoutOrder
): Promise<CheckoutResponse> {

  if (
    !import.meta.env.DEV ||
    !["localhost", "127.0.0.1"].includes(
      window.location.hostname
    )
  ) {
    throw new Error("TEST_CHECKOUT_LOCAL_ONLY");
  }

  if (
    !/^rzp_test_[A-Za-z0-9]+$/.test(order.keyId) ||
    !/^order_[A-Za-z0-9]{8,80}$/.test(order.orderId) ||
    order.currency !== "INR" ||
    !Number.isSafeInteger(order.amountMinor) ||
    order.amountMinor < 100 ||
    order.amountMinor > 10000000
  ) {
    throw new Error("INVALID_TEST_CHECKOUT_ORDER");
  }

  await loadCheckoutScript();

  const Razorpay = (window as RazorpayWindow).Razorpay;

  if (!Razorpay) {
    throw new Error("CHECKOUT_UNAVAILABLE");
  }

  return new Promise((resolve, reject) => {

    const checkout = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amountMinor,
      currency: order.currency,
      name: "Mana Business",
      description: "Subscription test payment",

      handler: (response: CheckoutResponse) => {

        if (
          response.razorpay_order_id !== order.orderId ||
          !/^pay_[A-Za-z0-9]{8,80}$/.test(
            response.razorpay_payment_id
          ) ||
          !/^[A-Fa-f0-9]{64}$/.test(
            response.razorpay_signature
          )
        ) {
          reject(
            new Error("CHECKOUT_RESPONSE_INVALID")
          );
          return;
        }

        // This response is not proof of payment.
        // The backend must verify it.
        resolve(response);
      },

      modal: {
        ondismiss: () => {
          reject(
            new Error("CHECKOUT_DISMISSED")
          );
        }
      },

      theme: {
        color: "#059669"
      }
    });

    // Razorpay can report a failed attempt while its modal stays open.
    // Keep the original order and wait for success or explicit dismissal.
    // Do not reject the whole checkout on a single failed attempt.

    checkout.open();
  });
}

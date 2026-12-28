import {
  createHmac,
  timingSafeEqual
} from "node:crypto";

const API_BASE = "https://api.razorpay.com/v1";

function getTestCredentials() {
  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim();

  const keySecret =
    process.env.RAZORPAY_KEY_SECRET?.trim();

  if (
    !keyId ||
    !keyId.startsWith("rzp_test_") ||
    !keySecret
  ) {
    throw new Error("RAZORPAY_TEST_KEYS_REQUIRED");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("TEST_GATEWAY_DISABLED_IN_PRODUCTION");
  }

  return { keyId, keySecret };
}

export function getRazorpayPublicKey() {
  return getTestCredentials().keyId;
}

async function gatewayGet<T>(
  path: string
): Promise<T> {

  const { keyId, keySecret } =
    getTestCredentials();

  const authorization = Buffer.from(
    `${keyId}:${keySecret}`
  ).toString("base64");

  const response = await fetch(
    `${API_BASE}${path}`,
    {
      method: "GET",
      headers: {
        Authorization: `Basic ${authorization}`,
        Accept: "application/json"
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) {
    throw new Error(
      `RAZORPAY_REQUEST_FAILED_${response.status}`
    );
  }

  return await response.json() as T;
}

export async function checkRazorpayConnection() {
  await gatewayGet<unknown>("/plans?count=1");

  return {
    connected: true,
    gateway: "RAZORPAY",
    mode: "TEST"
  };
}

function validateId(
  value: string,
  prefix: string
) {
  if (
    !value.startsWith(prefix) ||
    !/^[a-zA-Z0-9_]{5,100}$/.test(value)
  ) {
    throw new Error("INVALID_GATEWAY_ID");
  }

  return value;
}

export interface RazorpayPayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  method: string;
  created_at: number;
}

export interface RazorpaySubscription {
  id: string;
  plan_id: string;
  status: string;
  start_at: number | null;
  charge_at: number | null;
  current_start: number | null;
  current_end: number | null;
  paid_count: number;
  total_count: number;
}

export async function fetchRazorpayPayment(
  paymentId: string
) {
  const id = validateId(paymentId, "pay_");

  return gatewayGet<RazorpayPayment>(
    `/payments/${id}`
  );
}

export async function fetchRazorpaySubscription(
  subscriptionId: string
) {
  const id = validateId(subscriptionId, "sub_");

  return gatewayGet<RazorpaySubscription>(
    `/subscriptions/${id}`
  );
}

function secureSignatureMatch(
  payload: string | Buffer,
  signature: string,
  secret: string
): boolean {

  if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
    return false;
  }

  const expected = createHmac(
    "sha256",
    secret
  ).update(payload).digest();

  const received = Buffer.from(
    signature,
    "hex"
  );

  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}

export function verifySubscriptionSignature(
  paymentId: string,
  expectedSubscriptionId: string,
  signature: string
): boolean {

  const { keySecret } = getTestCredentials();

  validateId(paymentId, "pay_");
  validateId(expectedSubscriptionId, "sub_");

  return secureSignatureMatch(
    `${paymentId}|${expectedSubscriptionId}`,
    signature,
    keySecret
  );
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signature: string
): boolean {

  getTestCredentials();

  const secret =
    process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

  if (!secret) {
    throw new Error(
      "RAZORPAY_WEBHOOK_SECRET_REQUIRED"
    );
  }

  return secureSignatureMatch(
    rawBody,
    signature,
    secret
  );
}


// ONE-TIME SUBSCRIPTION PAYMENT — TEST MODE ONLY

export interface RazorpayTestOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export async function createRazorpayTestOrder(input: {
  amountMinor: number;
  currency: string;
  receipt: string;
}): Promise<RazorpayTestOrder> {

  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NODE_ENV !== "test"
  ) {
    throw new Error("TEST_ORDER_ENVIRONMENT_BLOCKED");
  }

  if (
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true"
  ) {
    throw new Error("TEST_ORDER_CREATION_DISABLED");
  }

  const { keyId, keySecret } = getTestCredentials();

  if (
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor < 100 ||
    input.amountMinor > 10000000
  ) {
    throw new Error("INVALID_ORDER_AMOUNT");
  }

  if (input.currency !== "INR") {
    throw new Error("ORDER_CURRENCY_UNSUPPORTED");
  }

  if (!/^[a-zA-Z0-9_-]{8,40}$/.test(input.receipt)) {
    throw new Error("INVALID_ORDER_RECEIPT");
  }

  const authorization = Buffer.from(
    `${keyId}:${keySecret}`
  ).toString("base64");

  let response: Response;

  try {
    response = await fetch(`${API_BASE}/orders`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new Error(
      "ORDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED"
    );
  }

  if (!response.ok) {
    if (
      response.status >= 500 ||
      [408, 409, 429].includes(response.status)
    ) {
      throw new Error(
        "ORDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED"
      );
    }

    throw new Error(
      `RAZORPAY_ORDER_REQUEST_FAILED_${response.status}`
    );
  }

  let order: RazorpayTestOrder;

  try {
    order = await response.json() as RazorpayTestOrder;
  } catch {
    throw new Error(
      "ORDER_RESPONSE_RECONCILIATION_REQUIRED"
    );
  }

  if (
    !order ||
    typeof order.id !== "string" ||
    !/^order_[a-zA-Z0-9_]{1,94}$/.test(order.id) ||
    order.amount !== input.amountMinor ||
    order.currency !== input.currency ||
    order.receipt !== input.receipt ||
    order.status !== "created"
  ) {
    throw new Error(
      "ORDER_RESPONSE_RECONCILIATION_REQUIRED"
    );
  }

  return {
    id: order.id,
    amount: order.amount,
    currency: order.currency,
    receipt: order.receipt,
    status: order.status
  };
}

export async function fetchRazorpayTestOrder(
  orderId: string
) {
  const id = validateId(orderId, "order_");

  return gatewayGet<RazorpayTestOrder>(
    `/orders/${id}`
  );
}

export async function fetchRazorpayTestOrderPayments(orderId: string) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_PROVIDER_API_RECONCILIATION !== "true" ||
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION !== "true"
  ) {
    throw new Error("PROVIDER_API_RECONCILIATION_DISABLED");
  }
  const id = validateId(orderId, "order_");
  const collection = await gatewayGet<{
    entity: string;
    count: number;
    items: Array<RazorpayPayment & {
      order_id: string | null;
      amount_refunded: number;
    }>;
  }>(`/orders/${id}/payments`);
  if (!collection || collection.entity !== "collection" ||
      !Array.isArray(collection.items) ||
      collection.count !== collection.items.length ||
      collection.items.length > 100) {
    throw new Error("INVALID_ORDER_PAYMENT_COLLECTION");
  }
  return collection.items;
}

export function verifyOneTimePaymentSignature(
  expectedOrderId: string,
  paymentId: string,
  signature: string
): boolean {
  const { keySecret } = getTestCredentials();

  validateId(expectedOrderId, "order_");
  validateId(paymentId, "pay_");

  return secureSignatureMatch(
    `${expectedOrderId}|${paymentId}`,
    signature,
    keySecret
  );
}

export async function fetchOneTimeRazorpayPayment(
  paymentId: string
) {
  const id = validateId(paymentId, "pay_");

  return gatewayGet<RazorpayPayment & {
    order_id: string | null;
    amount_refunded: number;
  }>(`/payments/${id}`);
}

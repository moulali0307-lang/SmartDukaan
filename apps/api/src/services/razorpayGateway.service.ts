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

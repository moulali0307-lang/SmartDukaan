import { claimTestPaymentOrder } from "./paymentOrderClaim.service.js";
import {
  createRazorpayTestOrder,
  type RazorpayTestOrder
} from "./razorpayGateway.service.js";

type ClaimInput = {
  storeId: string;
  userId: string;
  paymentId: string;
};

type OrderInput = {
  amountMinor: number;
  currency: string;
  receipt: string;
};

type ClaimResult = Awaited<
  ReturnType<typeof claimTestPaymentOrder>
>;

type Dependencies = {
  claim: (input: ClaimInput) => Promise<ClaimResult>;
  createOrder: (
    input: OrderInput
  ) => Promise<RazorpayTestOrder>;
};

// Internal orchestration foundation.
// No public checkout route is enabled.

export async function orchestrateTestPaymentOrder(
  input: ClaimInput,
  dependencies: Dependencies
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true"
  ) {
    throw new Error("TEST_ORDER_ORCHESTRATION_DISABLED");
  }

  const claim = await dependencies.claim(input);

  if (claim.paymentId !== input.paymentId) {
    throw new Error("ORDER_CLAIM_PAYMENT_MISMATCH");
  }

  if (claim.mode !== "TEST") {
    throw new Error("INVALID_ORDER_CLAIM_MODE");
  }

  if (claim.state === "ORDER_ALREADY_LINKED") {
    return {
      state: "ORDER_ALREADY_LINKED" as const,
      paymentId: claim.paymentId,
      gatewayOrderId: claim.gatewayOrderId,
      checkoutAvailable: false,
      mode: "TEST" as const
    };
  }

  if (claim.state === "RECONCILIATION_REQUIRED") {
    return {
      state: "RECONCILIATION_REQUIRED" as const,
      paymentId: claim.paymentId,
      checkoutAvailable: false,
      mode: "TEST" as const
    };
  }

  if (claim.state !== "ORDER_CLAIMED") {
    throw new Error("INVALID_ORDER_CLAIM_STATE");
  }

  if (
    !claim.claimId ||
    claim.currency !== "INR" ||
    !Number.isSafeInteger(claim.amountMinor) ||
    claim.amountMinor < 100 ||
    claim.amountMinor > 10000000 ||
    !/^MBT-[a-f0-9]{32}$/.test(claim.receipt)
  ) {
    throw new Error("INVALID_ORDER_CLAIM_DATA");
  }

  let order: RazorpayTestOrder;

  try {
    // Exactly one gateway invocation.
    // Never automatically retry an uncertain outcome.

    order = await dependencies.createOrder({
      amountMinor: claim.amountMinor,
      currency: claim.currency,
      receipt: claim.receipt
    });

    if (
      !order ||
      typeof order.id !== "string" ||
      !/^order_[a-zA-Z0-9_]{1,94}$/.test(order.id) ||
      order.amount !== claim.amountMinor ||
      order.currency !== claim.currency ||
      order.receipt !== claim.receipt ||
      order.status !== "created"
    ) {
      throw new Error("INVALID_GATEWAY_ORDER_RESPONSE");
    }

  } catch {
    return {
      state: "RECONCILIATION_REQUIRED" as const,
      paymentId: claim.paymentId,
      claimId: claim.claimId,
      receipt: claim.receipt,
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      mode: "TEST" as const
    };
  }

  // A successful gateway response is not a linked order.
  // Linking must be committed in a separate guarded step.

  return {
    state: "ORDER_LINK_REQUIRED" as const,
    paymentId: claim.paymentId,
    claimId: claim.claimId,
    gatewayOrderId: order.id,
    receipt: order.receipt,
    amountMinor: order.amount,
    currency: order.currency,
    checkoutAvailable: false,
    automaticRetryAllowed: false,
    mode: "TEST" as const
  };
}

// Actual provider execution remains deliberately disabled
// until durable gateway linking and recovery are implemented.

export async function executeTestPaymentOrder(
  _input: ClaimInput
): Promise<never> {
  throw new Error("GATEWAY_ORDER_LINKING_NOT_READY");
}

export const paymentOrderDependencies = {
  claim: claimTestPaymentOrder,
  createOrder: createRazorpayTestOrder
};
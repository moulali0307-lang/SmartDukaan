import { randomBytes } from "node:crypto";

import {
  reserveTestSubscriptionPayment
} from "./paymentReservation.service.js";

import {
  claimTestPaymentOrder
} from "./paymentOrderClaim.service.js";

import {
  orchestrateTestPaymentOrder
} from "./paymentOrderOrchestration.service.js";

import {
  linkSyntheticTestPaymentOrder
} from "./paymentOrderLink.service.js";

import {
  recordTestPaymentUnknownOutcome
} from "./paymentUnknownOutcome.service.js";

import {
  inspectTestPaymentReconciliation
} from "./paymentReconciliation.service.js";

type WorkflowInput = {
  storeId: string;
  userId: string;
  requestId: string;
  scenario: "SUCCESS" | "TIMEOUT" | "INVALID_RESPONSE";
};

export async function runSyntheticPaymentWorkflow(
  input: WorkflowInput
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_ORDER_LINKING !== "true" ||
    process.env.ENABLE_SYNTHETIC_RECONCILIATION !== "true" ||
    process.env.ENABLE_SYNTHETIC_PAYMENT_WORKFLOW !== "true"
  ) {
    throw new Error("SYNTHETIC_PAYMENT_WORKFLOW_DISABLED");
  }

  if (
    ![
      "SUCCESS",
      "TIMEOUT",
      "INVALID_RESPONSE"
    ].includes(input.scenario)
  ) {
    throw new Error("INVALID_SYNTHETIC_SCENARIO");
  }

  const reservation =
    await reserveTestSubscriptionPayment({
      storeId: input.storeId,
      userId: input.userId,
      requestId: input.requestId
    });

  const paymentInput = {
    storeId: input.storeId,
    userId: input.userId,
    paymentId: reservation.payment.id
  };

  let mockGatewayInvocations = 0;

  const safe = {
    mode: "TEST" as const,
    synthetic: true,
    checkoutAvailable: false,
    automaticRetryAllowed: false,
    subscriptionActivationAllowed: false,
    gatewayOrderCreationAllowed: false,
    realMoneyCollected: false
  };

  const orchestration =
    await orchestrateTestPaymentOrder(
      paymentInput,
      {
        claim: claimTestPaymentOrder,

        createOrder: async orderInput => {

          mockGatewayInvocations++;

          if (input.scenario === "TIMEOUT") {
            throw new Error("SYNTHETIC_GATEWAY_TIMEOUT");
          }

          return {
            id:
              "order_mock_" +
              randomBytes(16).toString("hex"),

            amount:
              input.scenario === "INVALID_RESPONSE"
                ? orderInput.amountMinor + 100
                : orderInput.amountMinor,

            currency: orderInput.currency,
            receipt: orderInput.receipt,
            status: "created"
          };
        }
      }
    );

  if (orchestration.state === "ORDER_ALREADY_LINKED") {

    const state =
      await inspectTestPaymentReconciliation(
        paymentInput
      );

    return {
      ...safe,
      paymentId: paymentInput.paymentId,
      state: state.state,
      reconciliation: state,
      mockGatewayInvocations
    };
  }

  if (
    orchestration.state === "RECONCILIATION_REQUIRED"
  ) {

    // Record an unknown outcome only when this invocation
    // actually attempted the synthetic gateway.

    if (
      mockGatewayInvocations === 1 &&
      "claimId" in orchestration &&
      typeof orchestration.claimId === "string"
    ) {

      await recordTestPaymentUnknownOutcome({
        ...paymentInput,
        claimId: orchestration.claimId,
        reason:
          input.scenario === "TIMEOUT"
            ? "GATEWAY_TIMEOUT"
            : "INVALID_GATEWAY_RESPONSE"
      });
    }

    const state =
      await inspectTestPaymentReconciliation(
        paymentInput
      );

    return {
      ...safe,
      paymentId: paymentInput.paymentId,
      state: state.state,
      reconciliation: state,
      mockGatewayInvocations
    };
  }

  if (orchestration.state !== "ORDER_LINK_REQUIRED") {
    throw new Error("UNEXPECTED_ORCHESTRATION_STATE");
  }

  try {

    await linkSyntheticTestPaymentOrder({
      ...paymentInput,
      claimId: orchestration.claimId,

      order: {
        id: orchestration.gatewayOrderId,
        amount: orchestration.amountMinor,
        currency: orchestration.currency,
        receipt: orchestration.receipt,
        status: "created"
      }
    });

  } catch {

    // A failed link may have an uncertain commit outcome.
    // Inspect persisted state before recording failure.

    const current =
      await inspectTestPaymentReconciliation(
        paymentInput
      );

    if (
      current.state === "RECONCILIATION_REQUIRED"
    ) {
      await recordTestPaymentUnknownOutcome({
        ...paymentInput,
        claimId: orchestration.claimId,
        reason: "ORDER_LINK_FAILURE"
      });
    }

    const recovered =
      await inspectTestPaymentReconciliation(
        paymentInput
      );

    return {
      ...safe,
      paymentId: paymentInput.paymentId,
      state: recovered.state,
      reconciliation: recovered,
      mockGatewayInvocations
    };
  }

  const finalState =
    await inspectTestPaymentReconciliation(
      paymentInput
    );

  return {
    ...safe,
    paymentId: paymentInput.paymentId,
    state: finalState.state,
    reconciliation: finalState,
    mockGatewayInvocations
  };
}
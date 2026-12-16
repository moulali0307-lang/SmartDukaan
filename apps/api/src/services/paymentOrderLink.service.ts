import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import type {
  RazorpayTestOrder
} from "./razorpayGateway.service.js";

type LinkInput = {
  storeId: string;
  userId: string;
  paymentId: string;
  claimId: string;
  order: RazorpayTestOrder;
};

// Internal synthetic integration foundation.
// Never expose this function directly to merchant requests.

export async function linkSyntheticTestPaymentOrder(
  input: LinkInput
) {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_SYNTHETIC_ORDER_LINKING !== "true"
  ) {
    throw new Error("TEST_ORDER_LINKING_DISABLED");
  }

  const order = input.order;

  if (
    !order ||
    typeof order.id !== "string" ||
    !/^order_mock_[a-zA-Z0-9_]{8,80}$/.test(order.id) ||
    order.currency !== "INR" ||
    order.status !== "created" ||
    !Number.isSafeInteger(order.amount) ||
    order.amount < 100 ||
    order.amount > 10000000 ||
    !/^MBT-[a-f0-9]{32}$/.test(order.receipt)
  ) {
    throw new Error("INVALID_SYNTHETIC_ORDER");
  }

  return prisma.$transaction(async tx => {

    const db = await tx.$queryRaw<
      Array<{
        database: string;
        role: string;
        address: string;
        port: number;
      }>
    >`
      SELECT
        current_database() AS database,
        current_user AS role,
        host(inet_server_addr()) AS address,
        inet_server_port() AS port
    `;

    if (
      db[0]?.database !== "manabusiness_payment_test" ||
      db[0]?.role !== "mb_payment_runtime" ||
      db[0]?.address !== "127.0.0.1" ||
      db[0]?.port !== 5432
    ) {
      throw new Error("TEST_DATABASE_REQUIRED");
    }

    const owner = await tx.user.findFirst({
      where: {
        id: input.userId,
        storeId: input.storeId,
        role: "OWNER",
        isActive: true
      }
    });

    if (!owner) {
      throw new Error("PAYMENT_OWNER_REQUIRED");
    }

    const lockKey = `payment-order:${input.paymentId}`;

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${lockKey}, 0)
      )::text AS locked
    `;

    const payment = await tx.subscriptionPayment.findFirst({
      where: {
        id: input.paymentId,
        subscription: {
          storeId: input.storeId
        }
      },
      include: {
        subscription: {
          include: {
            store: true
          }
        }
      }
    });

    if (!payment) {
      throw new Error("PAYMENT_NOT_FOUND");
    }

    if (
      payment.gateway !== "RAZORPAY_TEST" ||
      payment.status !== "PENDING" ||
      payment.currency !== "INR" ||
      payment.gatewayPaymentId ||
      payment.paidAt ||
      payment.periodStartedAt ||
      payment.periodEndsAt ||
      payment.subscription.autoRenew ||
      payment.subscription.store.status !== "ACTIVE"
    ) {
      throw new Error("PAYMENT_LINK_NOT_ELIGIBLE");
    }

    const claims = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: payment.subscriptionId,
        action: "TEST_PAYMENT_ORDER_CLAIMED",
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      },
      take: 2
    });

    if (
      claims.length !== 1 ||
      claims[0]?.id !== input.claimId
    ) {
      throw new Error("VALID_ORDER_CLAIM_REQUIRED");
    }

    const claim = claims[0];

    const metadata = claim.metadata;

    if (
      !metadata ||
      typeof metadata !== "object" ||
      Array.isArray(metadata)
    ) {
      throw new Error("INVALID_ORDER_CLAIM_METADATA");
    }

    const expectedReceipt =
      "MBT-" + payment.requestId.replace(/-/g, "");

    const expectedAmount =
      payment.totalAmount.mul(100).toNumber();

    if (
      metadata.paymentId !== payment.id ||
      metadata.requestId !== payment.requestId ||
      metadata.mode !== "TEST" ||
      metadata.realMoneyCollected !== false ||
      metadata.currency !== "INR" ||
      metadata.receipt !== expectedReceipt ||
      metadata.amountMinor !== expectedAmount ||
      order.receipt !== expectedReceipt ||
      order.amount !== expectedAmount ||
      !payment.amount.plus(payment.taxAmount).equals(
        payment.totalAmount
      )
    ) {
      throw new Error("ORDER_CLAIM_MISMATCH");
    }

    const linkedEvents = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: payment.subscriptionId,
        action: "SYNTHETIC_TEST_ORDER_LINKED",
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      },
      take: 2
    });

    if (payment.gatewayOrderId) {

      if (payment.gatewayOrderId !== order.id) {
        throw new Error("GATEWAY_ORDER_OVERWRITE_BLOCKED");
      }

      const audit = linkedEvents[0]?.metadata;

      if (
        linkedEvents.length !== 1 ||
        !audit ||
        typeof audit !== "object" ||
        Array.isArray(audit) ||
        audit.gatewayOrderId !== order.id ||
        audit.claimId !== claim.id ||
        audit.synthetic !== true
      ) {
        throw new Error("ORDER_LINK_AUDIT_REQUIRED");
      }

      return {
        state: "ORDER_ALREADY_LINKED" as const,
        paymentId: payment.id,
        gatewayOrderId: order.id,
        checkoutAvailable: false,
        synthetic: true,
        mode: "TEST" as const
      };
    }

    if (linkedEvents.length !== 0) {
      throw new Error("ORDER_LINK_STATE_INCONSISTENT");
    }

    const existingOrder =
      await tx.subscriptionPayment.findUnique({
        where: {
          gatewayOrderId: order.id
        }
      });

    if (existingOrder) {
      throw new Error("GATEWAY_ORDER_ALREADY_ASSIGNED");
    }

    const updated = await tx.subscriptionPayment.updateMany({
      where: {
        id: payment.id,
        subscriptionId: payment.subscriptionId,
        gatewayOrderId: null,
        gatewayPaymentId: null,
        gateway: "RAZORPAY_TEST",
        status: "PENDING",
        paidAt: null
      },
      data: {
        gatewayOrderId: order.id
      }
    });

    if (updated.count !== 1) {
      throw new Error("ORDER_LINK_CONFLICT");
    }

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: payment.subscriptionId,
        action: "SYNTHETIC_TEST_ORDER_LINKED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          claimId: claim.id,
          gatewayOrderId: order.id,
          receipt: order.receipt,
          amountMinor: order.amount,
          currency: order.currency,
          synthetic: true,
          mode: "TEST",
          realMoneyCollected: false
        }
      }
    });

    return {
      state: "ORDER_LINKED" as const,
      paymentId: payment.id,
      gatewayOrderId: order.id,
      checkoutAvailable: false,
      synthetic: true,
      mode: "TEST" as const
    };

  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 5000,
    timeout: 15000
  });
}
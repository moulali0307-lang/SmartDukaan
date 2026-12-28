import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/index.js";

import {
  reserveTestSubscriptionPayment
} from "./paymentReservation.service.js";

import {
  claimTestPaymentOrder
} from "./paymentOrderClaim.service.js";

import {
  createRazorpayTestOrder,
  fetchRazorpayTestOrder,
  fetchRazorpayTestOrderPayments,
  fetchOneTimeRazorpayPayment
} from "./razorpayGateway.service.js";

import {
  verifyProviderTestPayment
} from "./providerPaymentVerification.service.js";

import {
  activateProviderTestSubscription
} from "./providerSubscriptionActivation.service.js";

type Identity = {
  storeId: string;
  userId: string;
};

type PaymentIdentity = Identity & {
  paymentId: string;
};

function assertEnabled() {

  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_MERCHANT_TEST_EXECUTION !== "true" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION !== "true" ||
    process.env.ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION !== "true" ||
    !/^rzp_test_[A-Za-z0-9]+$/.test(
      process.env.RAZORPAY_KEY_ID ?? ""
    )
  ) {
    throw new Error("MERCHANT_TEST_EXECUTION_DISABLED");
  }
}

async function assertDatabase(
  tx: Prisma.TransactionClient
) {

  const rows = await tx.$queryRaw<Array<{
    db: string;
    role: string;
    address: string;
    port: number;
    main_access: boolean;
  }>>`
    SELECT
      current_database() AS db,
      current_user AS role,
      host(inet_server_addr()) AS address,
      inet_server_port() AS port,
      has_database_privilege(
        current_user,
        'manabusiness',
        'CONNECT'
      ) AS main_access
  `;

  const db = rows[0];

  if (
    !db ||
    db.db !== "manabusiness_payment_test" ||
    db.role !== "mb_payment_runtime" ||
    db.address !== "127.0.0.1" ||
    db.port !== 5432 ||
    db.main_access
  ) {
    throw new Error("ISOLATED_PAYMENT_DATABASE_REQUIRED");
  }
}

async function ownedPayment(
  tx: Prisma.TransactionClient,
  input: PaymentIdentity
) {

  await assertDatabase(tx);

  const owner = await tx.user.findFirst({
    where: {
      id: input.userId,
      storeId: input.storeId,
      role: "OWNER",
      isActive: true
    }
  });

  if (!owner) {
    throw new Error("ACTIVE_OWNER_REQUIRED");
  }

  const payment = await tx.subscriptionPayment.findFirst({
    where: {
      id: input.paymentId,
      gateway: "RAZORPAY_TEST",
      currency: "INR",
      subscription: {
        storeId: input.storeId,
        store: {
          status: "ACTIVE",
          slug: {
            startsWith: "payment-test-"
          }
        }
      }
    }
  });

  if (!payment) {
    throw new Error("PAYMENT_NOT_FOUND");
  }

  return payment;
}

async function lockPayment(
  tx: Prisma.TransactionClient,
  paymentId: string
) {

  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(
        ${"payment-order:" + paymentId},
        0
      )
    )::text AS locked
  `;
}

async function evidence(
  tx: Prisma.TransactionClient,
  subscriptionId: string,
  paymentId: string,
  action: string
) {

  const events = await tx.subscriptionEvent.findMany({
    where: {
      subscriptionId,
      action,
      metadata: {
        path: ["paymentId"],
        equals: paymentId
      }
    },
    take: 2
  });

  if (events.length !== 1) {
    throw new Error("PAYMENT_EVIDENCE_REQUIRED");
  }

  const event = events[0];

  if (!event) {
    throw new Error("PAYMENT_EVIDENCE_REQUIRED");
  }

  const metadata = event.metadata;

  if (
    !metadata ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    throw new Error("INVALID_PAYMENT_EVIDENCE");
  }

  return {
    id: event.id,
    metadata
  };
}

export async function prepareMerchantTestOrder(
  input: Identity & {
    requestId: string;
    expectedAmountMinor: number;
    expectedCycle: "MONTHLY" | "YEARLY";
  }
) {

  assertEnabled();

  await prisma.$transaction(async tx => {
    await assertDatabase(tx);
  });

  const reservation =
    await reserveTestSubscriptionPayment({
      storeId: input.storeId,
      userId: input.userId,
      requestId: input.requestId,
      expectedAmountMinor: input.expectedAmountMinor,
      expectedCycle: input.expectedCycle
    });

  const paymentId = reservation.payment.id;

  const identity = {
    storeId: input.storeId,
    userId: input.userId,
    paymentId
  };

  const claim = await claimTestPaymentOrder(identity);

  if (claim.state !== "ORDER_CLAIMED") {

    // Never automatically create a second order.
    return {
      paymentId,
      state: "RECONCILIATION_REQUIRED",
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      mode: "TEST"
    };
  }

  if (
    claim.amountMinor !== input.expectedAmountMinor ||
    reservation.payment.billingCycle !== input.expectedCycle
  ) {
    throw new Error("PAYMENT_QUOTE_CHANGED");
  }

  if (claim.currency !== "INR") {
    throw new Error("INVALID_ORDER_CURRENCY");
  }

  try {

    // One provider creation attempt only.
    const order = await createRazorpayTestOrder({
      amountMinor: claim.amountMinor,
      currency: claim.currency,
      receipt: claim.receipt
    });

    const verified = await fetchRazorpayTestOrder(order.id);

    if (
      verified.id !== order.id ||
      verified.amount !== claim.amountMinor ||
      verified.currency !== "INR" ||
      verified.receipt !== claim.receipt ||
      verified.status !== "created"
    ) {
      throw new Error("PROVIDER_ORDER_MISMATCH");
    }

    await prisma.$transaction(async tx => {

      await assertDatabase(tx);
      await lockPayment(tx, paymentId);

      const payment = await ownedPayment(tx, identity);

      if (
        payment.status !== "PENDING" ||
        payment.gatewayOrderId ||
        payment.gatewayPaymentId ||
        payment.paidAt ||
        payment.requestId !== input.requestId ||
        !payment.totalAmount.mul(100).equals(
          claim.amountMinor
        )
      ) {
        throw new Error("PAYMENT_LINK_CONFLICT");
      }

      const audit = await evidence(
        tx,
        payment.subscriptionId,
        payment.id,
        "TEST_PAYMENT_ORDER_CLAIMED"
      );

      if (
        audit.id !== claim.claimId ||
        audit.metadata.receipt !== claim.receipt ||
        audit.metadata.amountMinor !== claim.amountMinor
      ) {
        throw new Error("ORDER_CLAIM_MISMATCH");
      }

      const updated =
        await tx.subscriptionPayment.updateMany({
          where: {
            id: payment.id,
            status: "PENDING",
            gatewayOrderId: null,
            gatewayPaymentId: null,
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
          action: "PROVIDER_TEST_ORDER_LINKED",
          actorType: "USER",
          actorId: input.userId,
          metadata: {
            paymentId: payment.id,
            requestId: payment.requestId,
            claimId: claim.claimId,
            gatewayOrderId: order.id,
            receipt: claim.receipt,
            amountMinor: claim.amountMinor,
            currency: "INR",
            mode: "TEST",
            synthetic: false,
            realMoneyCollected: false
          }
        }
      });

    }, {
      isolationLevel: "Serializable",
      timeout: 15000
    });

    return {
      state: "TEST_ORDER_READY",
      paymentId,
      orderId: order.id,
      keyId: process.env.RAZORPAY_KEY_ID!,
      amountMinor: claim.amountMinor,
      currency: "INR",
      checkoutAvailable: true,
      mode: "TEST",
      realMoneyCollected: false
    };

  } catch {

    // The committed claim prevents blind order retries.
    return {
      paymentId,
      state: "RECONCILIATION_REQUIRED",
      checkoutAvailable: false,
      automaticRetryAllowed: false,
      mode: "TEST"
    };
  }
}

export async function verifyMerchantTestCheckout(
  input: PaymentIdentity & {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    signature: string;
  }
) {

  assertEnabled();

  const expected = await prisma.$transaction(async tx => {

    const payment = await ownedPayment(tx, input);

    if (
      !["PENDING", "PAID"].includes(payment.status) ||
      payment.gatewayOrderId !== input.gatewayOrderId
    ) {
      throw new Error("PAYMENT_ORDER_MISMATCH");
    }

    const link = await evidence(
      tx,
      payment.subscriptionId,
      payment.id,
      "PROVIDER_TEST_ORDER_LINKED"
    );

    const amountMinor = payment.totalAmount.mul(100).toNumber();
    const receipt = "MBT-" + payment.requestId.replace(/-/g, "");

    if (
      link.metadata.gatewayOrderId !== input.gatewayOrderId ||
      link.metadata.amountMinor !== amountMinor ||
      link.metadata.receipt !== receipt ||
      link.metadata.synthetic !== false
    ) {
      throw new Error("ORDER_EVIDENCE_MISMATCH");
    }

    return {
      requestId: payment.requestId,
      subscriptionId: payment.subscriptionId,
      amountMinor,
      receipt
    };
  });

  await verifyProviderTestPayment({
    orderId: input.gatewayOrderId,
    paymentId: input.gatewayPaymentId,
    signature: input.signature,
    amountMinor: expected.amountMinor,
    receipt: expected.receipt,
    currency: "INR"
  });

  await prisma.$transaction(async tx => {

    await assertDatabase(tx);

    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"provider-capture:" + input.gatewayPaymentId},
          0
        )
      )::text AS locked
    `;

    await lockPayment(tx, input.paymentId);

    const payment = await ownedPayment(tx, input);

    if (
      payment.requestId !== expected.requestId ||
      payment.subscriptionId !== expected.subscriptionId ||
      payment.gatewayOrderId !== input.gatewayOrderId ||
      !payment.totalAmount.mul(100).equals(
        expected.amountMinor
      )
    ) {
      throw new Error("PAYMENT_CHANGED_DURING_VERIFICATION");
    }

    const existing =
      await tx.subscriptionEvent.findFirst({
        where: {
          subscriptionId: payment.subscriptionId,
          action: "PROVIDER_TEST_CAPTURE_VERIFIED",
          metadata: {
            path: ["paymentId"],
            equals: payment.id
          }
        }
      });

    if (existing) {

      const m = existing.metadata;

      if (
        !m ||
        typeof m !== "object" ||
        Array.isArray(m) ||
        m.gatewayPaymentId !== input.gatewayPaymentId ||
        m.gatewayOrderId !== input.gatewayOrderId ||
        m.amountMinor !== expected.amountMinor ||
        !(m.signatureVerified === true ||
          (process.env.ENABLE_PROVIDER_API_RECONCILIATION === "true" &&
           m.signatureVerified === false &&
           m.verificationSource === "PROVIDER_API_RECONCILIATION" &&
           m.providerApiReconciled === true)) ||
        m.providerVerified !== true
      ) {
        throw new Error("CAPTURE_EVIDENCE_CONFLICT");
      }

      return;
    }

    if (
      payment.status !== "PENDING" ||
      payment.gatewayPaymentId ||
      payment.paidAt
    ) {
      throw new Error("PAYMENT_CAPTURE_NOT_ELIGIBLE");
    }

    const duplicate =
      await tx.subscriptionPayment.findFirst({
        where: {
          gatewayPaymentId: input.gatewayPaymentId
        }
      });

    if (duplicate) {
      throw new Error("GATEWAY_PAYMENT_ALREADY_ASSIGNED");
    }

    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: payment.subscriptionId,
        action: "PROVIDER_TEST_CAPTURE_VERIFIED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          gatewayOrderId: input.gatewayOrderId,
          gatewayPaymentId: input.gatewayPaymentId,
          amountMinor: expected.amountMinor,
          currency: "INR",
          mode: "TEST",
          synthetic: false,
          signatureVerified: true,
          providerVerified: true,
          paymentMarkedPaid: false,
          subscriptionActivated: false,
          realMoneyCollected: false
        }
      }
    });

  }, {
    isolationLevel: "Serializable",
    timeout: 15000
  });

  // Capture evidence remains durable if activation fails.
  return activateProviderTestSubscription({
    storeId: input.storeId,
    userId: input.userId,
    paymentId: input.paymentId
  });
}

function assertApiReconciliationEnabled() {
  assertEnabled();
  if (process.env.ENABLE_PROVIDER_API_RECONCILIATION !== "true") {
    throw new Error("PROVIDER_API_RECONCILIATION_DISABLED");
  }
}

async function reconciliationSnapshot(
  tx: Prisma.TransactionClient,
  input: PaymentIdentity
) {
  const payment = await ownedPayment(tx, input);
  const orderId = payment.gatewayOrderId;
  const amountMinor = payment.totalAmount.mul(100).toNumber();
  const receipt = "MBT-" + payment.requestId.replaceAll("-", "");
  if (!orderId || !/^order_[A-Za-z0-9]{8,80}$/.test(orderId) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(payment.requestId) ||
      !Number.isSafeInteger(amountMinor) || amountMinor < 100 || amountMinor > 10000000 ||
      !payment.amount.add(payment.taxAmount).equals(payment.totalAmount) ||
      !["PENDING", "PAID"].includes(payment.status)) {
    throw new Error("RECONCILIATION_PAYMENT_NOT_ELIGIBLE");
  }
  const reservation = await evidence(tx, payment.subscriptionId, payment.id, "TEST_PAYMENT_RESERVED");
  const claim = await evidence(tx, payment.subscriptionId, payment.id, "TEST_PAYMENT_ORDER_CLAIMED");
  const link = await evidence(tx, payment.subscriptionId, payment.id, "PROVIDER_TEST_ORDER_LINKED");
  for (const event of [reservation, claim, link]) {
    const m = event.metadata;
    if (m.paymentId !== payment.id || m.requestId !== payment.requestId ||
        m.amountMinor !== amountMinor || m.mode !== "TEST" ||
        m.realMoneyCollected !== false) {
      throw new Error("RECONCILIATION_EVIDENCE_MISMATCH");
    }
  }
  if (claim.metadata.receipt !== receipt || link.metadata.receipt !== receipt ||
      link.metadata.claimId !== claim.id || link.metadata.gatewayOrderId !== orderId ||
      link.metadata.currency !== "INR" || link.metadata.synthetic !== false) {
    throw new Error("RECONCILIATION_LINK_MISMATCH");
  }
  const unknown = await tx.subscriptionEvent.findFirst({
    where: {
      subscriptionId: payment.subscriptionId,
      action: "TEST_PAYMENT_ORDER_OUTCOME_UNKNOWN",
      metadata: { path: ["paymentId"], equals: payment.id }
    },
    select: { id: true }
  });
  if (unknown) throw new Error("MANUAL_ORDER_OUTCOME_REVIEW_REQUIRED");
  return {payment, orderId, amountMinor, receipt};
}

// This path trusts authenticated server-to-server GETs, not browser-provided
// IDs or a fabricated checkout signature. No order/payment creation is allowed.
export async function inspectMerchantProviderApiCapture(input: PaymentIdentity) {
  assertApiReconciliationEnabled();
  const expected = await prisma.$transaction(tx => reconciliationSnapshot(tx,input));
  const order = await fetchRazorpayTestOrder(expected.orderId);
  if (order.id !== expected.orderId || order.receipt !== expected.receipt ||
      order.amount !== expected.amountMinor || order.currency !== "INR" ||
      order.status !== "paid") {
    throw new Error("PROVIDER_ORDER_NOT_VERIFIED_PAID");
  }
  const items = await fetchRazorpayTestOrderPayments(expected.orderId);
  const captures = items.filter(p => p.status === "captured" || p.captured === true);
  if (captures.length !== 1) throw new Error("EXACTLY_ONE_CAPTURE_REQUIRED");
  const candidate = captures[0];
  if (!candidate || !/^pay_[A-Za-z0-9]{8,80}$/.test(candidate.id)) {
    throw new Error("INVALID_CAPTURE_ID");
  }
  const captured = await fetchOneTimeRazorpayPayment(candidate.id);
  if (captured.id !== candidate.id || captured.order_id !== expected.orderId ||
      captured.amount !== expected.amountMinor || captured.currency !== "INR" ||
      captured.status !== "captured" || captured.captured !== true ||
      captured.amount_refunded !== 0) {
    throw new Error("PROVIDER_CAPTURE_NOT_VERIFIED");
  }
  return {
    paymentId: expected.payment.id,
    requestId: expected.payment.requestId,
    subscriptionId: expected.payment.subscriptionId,
    orderId: expected.orderId,
    gatewayPaymentId: captured.id,
    amountMinor: expected.amountMinor,
    receipt: expected.receipt
  };
}

export async function reconcileMerchantProviderApiCapture(
  input: PaymentIdentity,
  expectedGatewayPaymentId?: string
) {
  assertApiReconciliationEnabled();
  const found = await inspectMerchantProviderApiCapture(input);
  if (expectedGatewayPaymentId !== undefined &&
      found.gatewayPaymentId !== expectedGatewayPaymentId) {
    throw new Error("SIGNED_WEBHOOK_CAPTURE_MISMATCH");
  }

  await prisma.$transaction(async tx => {
    await assertDatabase(tx);
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${"provider-capture:" + found.gatewayPaymentId}, 0)
      )::text AS locked
    `;
    await lockPayment(tx, input.paymentId);
    const current = await reconciliationSnapshot(tx,input);
    const payment = current.payment;
    if (current.orderId !== found.orderId || current.amountMinor !== found.amountMinor ||
        current.receipt !== found.receipt || payment.requestId !== found.requestId ||
        payment.subscriptionId !== found.subscriptionId) {
      throw new Error("RECONCILIATION_PAYMENT_CHANGED");
    }
    const existing = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: payment.subscriptionId,
        action: "PROVIDER_TEST_CAPTURE_VERIFIED",
        metadata: { path: ["paymentId"], equals: payment.id }
      },
      take: 2
    });
    if (existing.length > 1) throw new Error("DUPLICATE_CAPTURE_EVIDENCE");
    if (existing.length === 1) {
      const m = existing[0]?.metadata;
      if (!m || typeof m !== "object" || Array.isArray(m) ||
          m.gatewayPaymentId !== found.gatewayPaymentId || m.gatewayOrderId !== found.orderId ||
          m.amountMinor !== found.amountMinor || m.providerVerified !== true ||
          !(m.signatureVerified === true ||
            (m.signatureVerified === false && m.verificationSource === "PROVIDER_API_RECONCILIATION" &&
             m.providerApiReconciled === true))) {
        throw new Error("CAPTURE_EVIDENCE_CONFLICT");
      }
      return;
    }
    if (payment.status !== "PENDING" || payment.gatewayPaymentId || payment.paidAt) {
      throw new Error("PAYMENT_CAPTURE_NOT_ELIGIBLE");
    }
    if (await tx.subscriptionPayment.findFirst({where:{gatewayPaymentId:found.gatewayPaymentId}})) {
      throw new Error("GATEWAY_PAYMENT_ALREADY_ASSIGNED");
    }
    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: payment.subscriptionId,
        action: "PROVIDER_TEST_CAPTURE_VERIFIED",
        actorType: "USER",
        actorId: input.userId,
        metadata: {
          paymentId: payment.id,
          requestId: payment.requestId,
          gatewayOrderId: found.orderId,
          gatewayPaymentId: found.gatewayPaymentId,
          amountMinor: found.amountMinor,
          currency: "INR",
          mode: "TEST",
          synthetic: false,
          signatureVerified: false,
          verificationSource: "PROVIDER_API_RECONCILIATION",
          providerApiReconciled: true,
          providerVerified: true,
          paymentMarkedPaid: false,
          subscriptionActivated: false,
          realMoneyCollected: false
        }
      }
    });
  }, {isolationLevel:"Serializable", timeout:15000});

  return activateProviderTestSubscription(input);
}

export async function recoverMerchantTestActivation(
  input: PaymentIdentity
) {

  assertEnabled();

  // Explicitly opted-in API recovery is test-only and cannot create an order.
  if (process.env.ENABLE_PROVIDER_API_RECONCILIATION === "true") {
    return reconcileMerchantProviderApiCapture(input);
  }

  // Existing signature-verified activation remains the default.
  return activateProviderTestSubscription(input);
}

export async function inspectMerchantTestRecovery(
  input: PaymentIdentity
) {

  assertEnabled();

  return prisma.$transaction(async tx => {

    const payment = await ownedPayment(tx, input);

    const events = await tx.subscriptionEvent.findMany({
      where: {
        subscriptionId: payment.subscriptionId,
        metadata: {
          path: ["paymentId"],
          equals: payment.id
        }
      },
      select: {
        action: true
      }
    });

    const actions = events.map(event => event.action);

    let state = "MANUAL_REVIEW_REQUIRED";

    if (
      payment.status === "PAID" &&
      actions.includes("PROVIDER_TEST_SUBSCRIPTION_ACTIVATED")
    ) {
      state = "ACTIVATED";
    } else if (
      actions.includes("PROVIDER_TEST_CAPTURE_VERIFIED")
    ) {
      state = "CAPTURE_VERIFIED_ACTIVATION_REVIEW";
    } else if (
      payment.gatewayOrderId &&
      actions.includes("PROVIDER_TEST_ORDER_LINKED")
    ) {
      state = "ORDER_LINKED_PAYMENT_REVIEW";
    } else if (
      actions.includes("TEST_PAYMENT_ORDER_CLAIMED")
    ) {
      state = "ORDER_OUTCOME_REVIEW";
    }

    return {
      paymentId: payment.id,
      state,
      paymentStatus: payment.status,
      automaticRetryAllowed: false,
      mode: "TEST",
      realMoneyCollected: false
    };
  });
}

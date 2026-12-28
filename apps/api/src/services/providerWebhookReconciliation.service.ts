import { prisma } from "../lib/prisma.js";
import { validateProviderTestWebhook } from "./providerPaymentVerification.service.js";
import { receiveProviderTestWebhook } from "./providerWebhookInbox.service.js";
import { reconcileMerchantProviderApiCapture } from "./merchantTestExecution.service.js";

type Input = Parameters<typeof validateProviderTestWebhook>[0];
const leaseMs = 120000;
const maxAttempts = 8;

function assertEnabled() {
  const flags = [
    "ENABLE_PROVIDER_WEBHOOK_INBOX",
    "ENABLE_PROVIDER_WEBHOOK_RECONCILIATION",
    "ENABLE_MERCHANT_TEST_EXECUTION",
    "ENABLE_RAZORPAY_TEST_ORDERS",
    "ENABLE_PROVIDER_PAYMENT_VERIFICATION",
    "ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION",
    "ENABLE_PROVIDER_API_RECONCILIATION"
  ];
  if (process.env.NODE_ENV !== "test" ||
      flags.some(f => process.env[f] !== "true") ||
      !/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID ?? "") ||
      !/^postgresql:\/\/mb_payment_runtime:[A-Fa-f0-9]{64}@127\.0\.0\.1:5432\/manabusiness_payment_test$/.test(process.env.DATABASE_URL ?? "")) {
    throw new Error("WEBHOOK_RECONCILIATION_DISABLED");
  }
}

// This is an incoming signed-event processor, not a public production worker.
// The inbox persists and checks database identity before any processing.
export async function reconcileSignedProviderTestWebhook(input: Input) {
  assertEnabled();
  const verified = validateProviderTestWebhook(input);
  const accepted = await receiveProviderTestWebhook(input);
  const inboxId = accepted.inboxId;

  const claim = await prisma.$transaction(async tx => {
    // Serialize only the short claim. No provider requests inside this claim.
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${"webhook-processing:"+inboxId},0))::text AS locked
    `;
    const row = await tx.paymentWebhookEvent.findUnique({where:{id:inboxId}});
    if (!row || row.gateway!=="RAZORPAY" || row.gatewayMode!=="TEST" ||
        row.gatewayEventId!==verified.eventId || row.eventType!==verified.eventType ||
        row.payloadHash!==verified.payloadHash || row.gatewayPaymentId!==verified.paymentId) {
      throw new Error("WEBHOOK_INBOX_CONFLICT");
    }
    if (row.status==="PROCESSED") return {processed:true as const,attempts:row.attempts};
    if (row.attempts>=maxAttempts) throw new Error("WEBHOOK_MANUAL_REVIEW_REQUIRED");
    if (row.status==="PROCESSING" && Date.now()-row.updatedAt.getTime()<leaseMs) {
      throw new Error("WEBHOOK_PROCESSING");
    }
    const update = await tx.paymentWebhookEvent.updateMany({
      where:{id:row.id,status:row.status,attempts:row.attempts,updatedAt:row.updatedAt},
      data:{status:"PROCESSING",attempts:{increment:1},failureReason:null}
    });
    if (update.count!==1) throw new Error("WEBHOOK_CLAIM_CONFLICT");
    return {processed:false as const,attempts:row.attempts+1};
  });
  if (claim.processed) return {received:true,reused:true,reconciled:true,activationReused:verified.eventType!=="payment.failed"};
  try {
    let activationReused = false;
    if (verified.eventType!=="payment.failed") {
      const payment = await prisma.subscriptionPayment.findFirst({
        where:{
          gateway:"RAZORPAY_TEST",currency:"INR",gatewayOrderId:verified.orderId,
          subscription:{store:{slug:{startsWith:"payment-test-"},status:"ACTIVE"}}
        },
        include:{subscription:{select:{storeId:true}}}
      });
      if (!payment || !payment.totalAmount.mul(100).equals(verified.amountMinor)) {
        throw new Error("WEBHOOK_LOCAL_ORDER_MISMATCH");
      }
      const owners = await prisma.user.findMany({
        where:{storeId:payment.subscription.storeId,role:"OWNER",isActive:true,email:{endsWith:"@example.invalid"}},
        select:{id:true},take:2
      });
      if (owners.length!==1 || !owners[0]) throw new Error("WEBHOOK_TEST_OWNER_REQUIRED");
      // Signed event must match the capture independently fetched with
      // Razorpay TEST credentials. The existing atomic activation is reused.
      const outcome = await reconcileMerchantProviderApiCapture({
        storeId:payment.subscription.storeId,userId:owners[0].id,paymentId:payment.id
      },verified.paymentId);
      if(outcome.paymentStatus!=="PAID" || outcome.subscriptionStatus!=="ACTIVE")
        throw new Error("WEBHOOK_ACTIVATION_INCOMPLETE");
      activationReused=outcome.reused;
    }
    // A failed attempt never cancels or activates a subscription.
    const done=await prisma.paymentWebhookEvent.updateMany({
      where:{id:inboxId,status:"PROCESSING",attempts:claim.attempts},
      data:{status:"PROCESSED",processedAt:new Date(),failureReason:null}
    });
    if(done.count!==1) throw new Error("WEBHOOK_COMPLETION_CONFLICT");
    return {received:true,reused:accepted.reused,reconciled:true,activationReused};
  } catch(error) {
    // Store a non-sensitive failure marker; provider may retry the same event.
    await prisma.paymentWebhookEvent.updateMany({
      where:{id:inboxId,status:"PROCESSING",attempts:claim.attempts},
      data:{status:"FAILED",failureReason:"RECONCILIATION_REQUIRED"}
    });
    throw error;
  }
}
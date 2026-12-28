import assert from "node:assert/strict";
import {createInterface} from "node:readline/promises";
import dotenv from "dotenv";
if(!/^postgresql:\/\/mb_payment_runtime:[A-Fa-f0-9]{64}@127\.0\.0\.1:5432\/manabusiness_payment_test$/.test(process.env.DATABASE_URL??""))
  throw new Error("DATABASE_ISOLATION_FAILED");
dotenv.config({quiet:true});
process.env.NODE_ENV="test";
const flags=["ENABLE_MERCHANT_TEST_EXECUTION","ENABLE_RAZORPAY_TEST_ORDERS","ENABLE_PROVIDER_PAYMENT_VERIFICATION","ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION","ENABLE_PROVIDER_API_RECONCILIATION"];
for(const flag of flags) process.env[flag]="true";
if(!/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID??"")||!process.env.RAZORPAY_KEY_SECRET)
  throw new Error("TEST_KEYS_REQUIRED");
const {prisma}=await import("../dist/lib/prisma.js");
let started=false;
let rl;
try {
  const [d]=await prisma.$queryRaw`
    SELECT current_database() AS db,current_user AS role,host(inet_server_addr()) AS host,
    inet_server_port() AS port,has_database_privilege(current_user,'manabusiness','CONNECT') AS main_access
  `;
  assert.ok(d?.db==="manabusiness_payment_test"&&d.role==="mb_payment_runtime"&&d.host==="127.0.0.1"&&Number(d.port)===5432&&d.main_access===false,"DATABASE_ISOLATION_FAILED");
  console.log("DATABASE ISOLATION VERIFIED");
  const checkConstraints=await prisma.$queryRaw`
    SELECT conname,convalidated,pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid=to_regclass('public."SubscriptionEvent"') AND contype='c'
  `;
  const providerCheck=checkConstraints.find(x=>x.conname==="provider_payment_evidence_metadata_check");
  assert.ok(providerCheck && /PROVIDER_API_RECONCILIATION/.test(providerCheck.definition) &&
    /providerApiReconciled/.test(providerCheck.definition) && /signatureVerified/.test(providerCheck.definition),
    "PROVIDER EVIDENCE MIGRATION REQUIRED");
  for(const name of ["synthetic_activation_metadata_check","synthetic_capture_evidence_metadata_check"]) {
    const constraint=checkConstraints.find(x=>x.conname===name);
    assert.ok(constraint && constraint.convalidated === true,"SYNTHETIC CHECK NOT VALIDATED: "+name);
  }
  console.log("PROVIDER API AND SYNTHETIC SIGNATURE CONSTRAINTS VERIFIED");
  const {inspectMerchantProviderApiCapture:inspect,reconcileMerchantProviderApiCapture:reconcile}=await import("../dist/services/merchantTestExecution.service.js");
  const candidates=await prisma.subscriptionPayment.findMany({
    where:{status:"PENDING",gateway:"RAZORPAY_TEST",gatewayOrderId:{not:null},
      createdAt:{gte:new Date(Date.now()-6*60*60*1000)},
      subscription:{store:{slug:{startsWith:"payment-test-"}}}},
    include:{subscription:{select:{storeId:true,id:true}}}
  });
  assert.equal(candidates.length,1,"EXPECTED EXACTLY ONE RECENT PENDING PROVIDER PAYMENT");
  const payment=candidates[0];
  const owner=await prisma.user.findFirst({where:{storeId:payment.subscription.storeId,role:"OWNER",isActive:true,email:{endsWith:"@example.invalid"}}});
  const other=await prisma.user.findFirst({where:{storeId:{not:payment.subscription.storeId},role:"OWNER",isActive:true,email:{endsWith:"@example.invalid"},store:{slug:{startsWith:"payment-test-"}}}});
  assert.ok(owner&&other,"SYNTHETIC OWNERS REQUIRED");
  const input={storeId:owner.storeId,userId:owner.id,paymentId:payment.id};
  const allBefore=await prisma.subscriptionPayment.findMany({where:{subscriptionId:payment.subscriptionId},orderBy:{id:"asc"}});
  assert.ok(allBefore.some(p=>p.id!==payment.id&&p.status==="PAID"&&p.gateway==="RAZORPAY_TEST"),"PREVIOUS PAID RECORD MISSING");
  const beforeSub=await prisma.subscription.findUnique({where:{id:payment.subscriptionId}});
  assert.ok(beforeSub,"SUBSCRIPTION_MISSING");
  await assert.rejects(inspect({...input,storeId:other.storeId,userId:other.id}),/PAYMENT_NOT_FOUND/);
  console.log("CROSS SHOP RECONCILIATION BLOCKED");
  process.env.ENABLE_PROVIDER_API_RECONCILIATION="false";
  await assert.rejects(inspect(input),/PROVIDER_API_RECONCILIATION_DISABLED/);
  process.env.ENABLE_PROVIDER_API_RECONCILIATION="true";
  console.log("DISABLED RECONCILIATION BLOCKED");
  process.env.NODE_ENV="production";
  await assert.rejects(inspect(input),/MERCHANT_TEST_EXECUTION_DISABLED/);
  process.env.NODE_ENV="test";
  console.log("PRODUCTION RECONCILIATION BLOCKED");
  const verified=await inspect(input);
  console.log("EXISTING TEST ORDER VERIFIED PAID");
  console.log("EXACTLY ONE CAPTURED PAYMENT VERIFIED");
  console.log("CAPTURE AMOUNT: INR "+(verified.amountMinor/100).toFixed(2));
  console.log("CAPTURE NOT REFUNDED");
  console.log("NO CHECKOUT SIGNATURE FABRICATED");
  console.log("NO NEW PROVIDER ORDER WILL BE CREATED");
  rl=createInterface({input:process.stdin,output:process.stdout});
  const approve=await rl.question("Type RECONCILE to activate this EXISTING test payment: ");
  rl.close(); rl=undefined;
  if(approve!=="RECONCILE") throw new Error("RECONCILIATION CANCELLED");
  started=true;
  const first=await reconcile(input);
  assert.equal(first.paymentStatus,"PAID");
  assert.equal(first.subscriptionStatus,"ACTIVE");
  const updated=await prisma.subscriptionPayment.findUnique({where:{id:payment.id}});
  const sub=await prisma.subscription.findUnique({where:{id:payment.subscriptionId}});
  assert.ok(updated?.gatewayPaymentId===verified.gatewayPaymentId && updated.status==="PAID" &&
    sub?.status==="ACTIVE" && sub.periodEndsAt && updated.periodEndsAt &&
    sub.periodEndsAt.getTime()===updated.periodEndsAt.getTime() &&
    (!beforeSub.periodEndsAt||sub.periodEndsAt>beforeSub.periodEndsAt),"ACTIVATION_RESULT_INCONSISTENT");
  const captures=await prisma.subscriptionEvent.findMany({where:{subscriptionId:payment.subscriptionId,action:"PROVIDER_TEST_CAPTURE_VERIFIED",metadata:{path:["paymentId"],equals:payment.id}}});
  const activations=await prisma.subscriptionEvent.findMany({where:{subscriptionId:payment.subscriptionId,action:"PROVIDER_TEST_SUBSCRIPTION_ACTIVATED",metadata:{path:["paymentId"],equals:payment.id}}});
  assert.equal(captures.length,1);assert.equal(activations.length,1);
  for(const event of [captures[0],activations[0]]) {
    assert.ok(event.metadata?.verificationSource==="PROVIDER_API_RECONCILIATION"&&event.metadata?.signatureVerified===false&&event.metadata?.providerVerified===true,
      "RECONCILIATION_AUDIT_SOURCE_INVALID");
  }
  console.log("CAPTURE AND ACTIVATION AUDIT SOURCE VERIFIED");
  // Replay the atomic activation using persisted evidence and live provider
  // GETs; it must not create another activation or extend validity.
  const {activateProviderTestSubscription}=await import("../dist/services/providerSubscriptionActivation.service.js");
  const replay=await activateProviderTestSubscription(input);
  assert.equal(replay.reused,true);
  assert.equal(replay.periodEndsAt?.getTime(),updated.periodEndsAt?.getTime());
  const replayEvents=await prisma.subscriptionEvent.count({where:{subscriptionId:payment.subscriptionId,action:"PROVIDER_TEST_SUBSCRIPTION_ACTIVATED",metadata:{path:["paymentId"],equals:payment.id}}});
  assert.equal(replayEvents,1);
  console.log("DUPLICATE ACTIVATION REPLAY PASSED");
  const allAfter=await prisma.subscriptionPayment.findMany({where:{subscriptionId:payment.subscriptionId},orderBy:{id:"asc"}});
  assert.equal(allAfter.length,allBefore.length);
  for(const p of allBefore.filter(p=>p.id!==payment.id)) {
    assert.ok(JSON.stringify(p)===JSON.stringify(allAfter.find(x=>x.id===p.id)),"OTHER PAYMENT CHANGED");
  }
  console.log("EXISTING PAID PAYMENT PRESERVED");
  console.log("PAYMENT STATUS: "+updated.status);
  console.log("SUBSCRIPTION STATUS: "+sub.status);
  console.log("VALID UNTIL: "+sub.periodEndsAt.toISOString());
  console.log("M.4A EXISTING CAPTURE RECOVERY SUCCESS");
} catch(e) {
  console.error("RECOVERY STOPPED:",e?.message??e?.code??"UNKNOWN");
  if(started) console.error("DURABLE EVIDENCE OR ACTIVATION MAY EXIST - DO NOT REPEAT PAYMENT");
  process.exitCode=1;
} finally {
  rl?.close();
  for(const flag of flags) process.env[flag]="false";
  await prisma.$disconnect();
}
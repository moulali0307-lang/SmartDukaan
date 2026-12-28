import assert from "node:assert/strict";
import {randomBytes,createHmac} from "node:crypto";
import dotenv from "dotenv";
if(!/^postgresql:\/\/mb_payment_runtime:[A-Fa-f0-9]{64}@127\.0\.0\.1:5432\/manabusiness_payment_test$/.test(process.env.DATABASE_URL??"")) throw new Error("DATABASE_ISOLATION_FAILED");
dotenv.config({quiet:true});
process.env.NODE_ENV="test";
const flags=["ENABLE_PROVIDER_WEBHOOK_INBOX","ENABLE_PROVIDER_WEBHOOK_RECONCILIATION","ENABLE_MERCHANT_TEST_EXECUTION","ENABLE_RAZORPAY_TEST_ORDERS","ENABLE_PROVIDER_PAYMENT_VERIFICATION","ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION","ENABLE_PROVIDER_API_RECONCILIATION"];
for(const f of flags) process.env[f]="true";
if(!/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID??"")||!process.env.RAZORPAY_KEY_SECRET) throw new Error("TEST_KEY_REQUIRED");
// Ephemeral local signing secret, NOT a provider-delivered webhook.
process.env.RAZORPAY_WEBHOOK_SECRET=randomBytes(32).toString("hex");
process.env.STAGING_LOCKDOWN="false";
const {prisma}=await import("../dist/lib/prisma.js");
let server;
const pass=x=>console.log("PASS: "+x);
try {
 const [d]=await prisma.$queryRaw`SELECT current_database() AS db,current_user AS role,host(inet_server_addr()) AS host,inet_server_port() AS port,has_database_privilege(current_user,'manabusiness','CONNECT') AS main_access`;
 assert.ok(d?.db==="manabusiness_payment_test"&&d.role==="mb_payment_runtime"&&d.host==="127.0.0.1"&&Number(d.port)===5432&&d.main_access===false);pass("isolated database");
 const evidence=await prisma.subscriptionEvent.findFirst({where:{action:"PROVIDER_TEST_SUBSCRIPTION_ACTIVATED",metadata:{path:["verificationSource"],equals:"PROVIDER_API_RECONCILIATION"}},orderBy:{createdAt:"desc"}});
 assert.ok(evidence?.metadata?.paymentId,"RECONCILED PAYMENT EVIDENCE MISSING");
 const payment=await prisma.subscriptionPayment.findUnique({where:{id:evidence.metadata.paymentId},include:{subscription:true}});
 assert.ok(payment?.status==="PAID"&&payment.gateway==="RAZORPAY_TEST"&&payment.gatewayOrderId&&payment.gatewayPaymentId&&payment.subscription.status==="ACTIVE","RECONCILED PAYMENT MISSING");
 const before=JSON.stringify(payment);
 const beforePaymentCount=await prisma.subscriptionPayment.count();
 const beforeActivationCount=await prisma.subscriptionEvent.count({where:{action:"PROVIDER_TEST_SUBSCRIPTION_ACTIVATED"}});
 const {default:app}=await import("../dist/app.js");
 server=await new Promise((resolve,reject)=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));s.once("error",reject);});
 const url="http://127.0.0.1:"+server.address().port+"/api/webhooks/razorpay-test";
 const prefix="mb_m4d_"+randomBytes(10).toString("hex");
 const payload={entity:"event",testRun:prefix,event:"payment.captured",payload:{payment:{entity:{id:payment.gatewayPaymentId,order_id:payment.gatewayOrderId,currency:"INR",amount:payment.totalAmount.mul(100).toNumber(),status:"captured",captured:true,amount_refunded:0}}}};
 const raw=JSON.stringify(payload);
 const sign=body=>createHmac("sha256",process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex");
 async function post(body,eventId,signature=sign(body),extra={}) {
  const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-razorpay-signature":signature,"x-razorpay-event-id":eventId,...extra},body});
  return {status:r.status,body:await r.json()};
 }
 const eventId=prefix+"_capture";
 let r=await post(raw,eventId,"0".repeat(64));
 assert.notEqual(r.status,200);assert.equal(await prisma.paymentWebhookEvent.count({where:{gatewayEventId:eventId}}),0);pass("invalid signature blocked");
 r=await post(raw+" ",eventId,sign(raw));assert.notEqual(r.status,200);pass("tampered raw body blocked");
 r=await post(raw,eventId,sign(raw),{"x-forwarded-for":"203.0.113.10"});
 assert.equal(r.status,404);pass("forwarded request blocked");
 r=await post(raw,eventId);
 assert.equal(r.status,200,"SIGNED CAPTURE RECONCILIATION HTTP FAILED");
 assert.equal(r.body.reconciled,true);assert.equal(r.body.activationReused,true);pass("locally signed capture reconciled against existing provider payment");
 const row=await prisma.paymentWebhookEvent.findFirst({where:{gatewayEventId:eventId}});
 assert.ok(row?.status==="PROCESSED"&&row.attempts===1&&row.processedAt);pass("durable processed inbox state");
 r=await post(raw,eventId);assert.equal(r.status,200);assert.equal(r.body.reused,true);
 const replay=await prisma.paymentWebhookEvent.findUnique({where:{id:row.id}});
 assert.equal(replay.attempts,1);pass("same-event replay reused without another activation");
 r=await post(raw,prefix+"_cross_event");assert.notEqual(r.status,200);pass("cross-event payload replay blocked");
 const wrongAmount=JSON.stringify({...payload,payload:{payment:{entity:{...payload.payload.payment.entity,amount:payload.payload.payment.entity.amount+1}}}});
 r=await post(wrongAmount,eventId);assert.equal(r.status,409);pass("same event ID with changed payload blocked");
 r=await post(wrongAmount,prefix+"_wrong_amount");assert.notEqual(r.status,200);
 const rejected=await prisma.paymentWebhookEvent.findFirst({where:{gatewayEventId:prefix+"_wrong_amount"}});
 assert.equal(rejected?.status,"FAILED");pass("signed wrong-amount event fails closed");
 // Local failed-attempt fixture never triggers activation or provider request.
 const fail=JSON.stringify({entity:"event",event:"payment.failed",payload:{payment:{entity:{...payload.payload.payment.entity,id:"pay_"+randomBytes(9).toString("hex"),status:"failed",captured:false}}}});
 r=await post(fail,prefix+"_failed");assert.equal(r.status,200);pass("failed attempt recorded without activation");
 process.env.ENABLE_PROVIDER_WEBHOOK_INBOX="false";
 r=await post(raw,prefix+"_disabled");assert.equal(r.status,404);pass("disabled webhook blocked");
 process.env.ENABLE_PROVIDER_WEBHOOK_INBOX="true";
 process.env.ENABLE_PROVIDER_WEBHOOK_RECONCILIATION="false";
 // With reconciliation flag off, existing signed inbox behavior remains permitted.
 // Production blocks ALL webhook execution.
 process.env.NODE_ENV="production";
 r=await post(raw,prefix+"_prod");assert.equal(r.status,404);pass("production webhook blocked");
 process.env.NODE_ENV="test";
 const after=await prisma.subscriptionPayment.findUnique({where:{id:payment.id},include:{subscription:true}});
 assert.ok(JSON.stringify(after)===before,"ACTIVATED PAYMENT OR SUBSCRIPTION CHANGED");
 assert.equal(await prisma.subscriptionPayment.count(),beforePaymentCount);
 assert.equal(await prisma.subscriptionEvent.count({where:{action:"PROVIDER_TEST_SUBSCRIPTION_ACTIVATED"}}),beforeActivationCount);
 pass("no new payment and no validity extension");
 console.log("LOCAL SIGNED WEBHOOK RECONCILIATION PASSED");
 console.log("REAL RAZORPAY WEBHOOK DELIVERY NOT TESTED");
} catch(e){console.error("WEBHOOK TEST STOPPED:",e?.message??"UNKNOWN");process.exitCode=1;}
finally{for(const f of flags)process.env[f]="false";if(server)await new Promise(r=>server.close(r));await prisma.$disconnect();}
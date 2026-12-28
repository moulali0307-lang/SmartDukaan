import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import express from "express";
import jwt from "jsonwebtoken";

if (!/^postgresql:\/\/mb_payment_runtime:[A-Fa-f0-9]{64}@127\.0\.0\.1:5432\/manabusiness_payment_test$/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("DATABASE_ISOLATION_FAILED");
}
dotenv.config({ quiet: true });
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomBytes(48).toString("hex");
for (const flag of ["ENABLE_MERCHANT_TEST_EXECUTION", "ENABLE_RAZORPAY_TEST_ORDERS", "ENABLE_PROVIDER_PAYMENT_VERIFICATION", "ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION"]) {
  process.env[flag] = "true";
}
if (!/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID ?? "")) throw new Error("TEST_KEY_REQUIRED");
const { prisma } = await import("../dist/lib/prisma.js");
let server;
let passed = 0;
function pass(name) { passed++; console.log("PASS: " + name); }
try {
  const [identity] = await prisma.$queryRaw`
    SELECT current_database() AS db, current_user AS role,
           host(inet_server_addr()) AS host, inet_server_port() AS port,
           has_database_privilege(current_user,'manabusiness','CONNECT') AS main_access
  `;
  assert.equal(identity.db,"manabusiness_payment_test");
  assert.equal(identity.role,"mb_payment_runtime");
  assert.equal(identity.host,"127.0.0.1");
  assert.equal(Number(identity.port),5432);
  assert.equal(identity.main_access,false);
  pass("database isolation");
  const { default: routes } = await import("../dist/routes/subscription.routes.js");
  const app = express();
  app.use(express.json());
  app.use("/api/subscriptions",routes);
  server = await new Promise((resolve,reject) => {
    const s = app.listen(0,"127.0.0.1",() => resolve(s));
    s.once("error",reject);
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/subscriptions/checkout";
  const token = u => jwt.sign({userId:u.id,storeId:u.storeId,role:u.role},process.env.JWT_SECRET,{algorithm:"HS256",issuer:"smart-dukaan-api",audience:"smart-dukaan-app",expiresIn:"10m"});
  const get = async (path,u,headers={}) => {
    const response = await fetch(base+path,{headers:{...(u?{Authorization:"Bearer "+token(u)}:{}),...headers}});
    return {status:response.status,body:await response.json()};
  };
  const payments = await prisma.subscriptionPayment.findMany({
    where:{status:"PAID",gateway:"RAZORPAY_TEST",subscription:{store:{slug:{startsWith:"payment-test-"}}}},
    include:{subscription:{select:{storeId:true}}}
  });
  const p = payments.find(x => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x.requestId));
  assert.ok(p,"NO EXISTING VERIFIED TEST PAYMENT");
  const owner = await prisma.user.findFirst({where:{storeId:p.subscription.storeId,role:"OWNER",isActive:true,email:{endsWith:"@example.invalid"}}});
  assert.ok(owner,"TEST OWNER MISSING");
  const other = await prisma.user.findFirst({where:{storeId:{not:owner.storeId},role:"OWNER",isActive:true,email:{endsWith:"@example.invalid"},store:{slug:{startsWith:"payment-test-"}}}});
  assert.ok(other,"CROSS SHOP TEST OWNER MISSING");
  const path = "/request/"+p.requestId;
  const before = await prisma.subscriptionPayment.findUnique({where:{id:p.id},include:{subscription:true}});
  let r = await get(path);
  assert.equal(r.status,401); pass("unauthenticated lookup blocked");
  r = await get(path,owner);
  assert.equal(r.status,200,"OWNER REQUEST LOOKUP FAILED");
  assert.equal(r.body.data.id,p.id);
  assert.equal(r.body.data.status,"PAID");
  pass("existing paid payment recovered by request ID");
  r = await get("/status/"+p.id,owner);
  assert.equal(r.status,200); assert.equal(r.body.data.id,p.id);
  pass("original status API preserved");
  r = await get(path,other);
  assert.equal(r.status,404); pass("cross shop lookup blocked");
  r = await get("/request/"+randomUUID(),owner);
  assert.equal(r.status,404); pass("unknown request blocked");
  r = await get("/request/not-a-uuid",owner);
  assert.equal(r.status,400); pass("invalid request blocked");
  r = await get(path,owner,{"x-forwarded-for":"203.0.113.1"});
  assert.equal(r.status,503); pass("forwarded lookup blocked");
  process.env.ENABLE_MERCHANT_TEST_EXECUTION = "false";
  r = await get(path,owner);
  assert.equal(r.status,503); pass("disabled execution blocked");
  process.env.ENABLE_MERCHANT_TEST_EXECUTION = "true";
  process.env.NODE_ENV = "production";
  r = await get(path,owner);
  assert.equal(r.status,503); pass("production execution blocked");
  process.env.NODE_ENV = "test";
  const after = await prisma.subscriptionPayment.findUnique({where:{id:p.id},include:{subscription:true}});
  assert.ok(JSON.stringify(after) === JSON.stringify(before),"EXISTING_PAYMENT_CHANGED");
  pass("existing payment and subscription unchanged");
  console.log("HTTP TESTS PASSED: "+passed);
} catch(error) {
  console.error("REQUEST RECOVERY TEST FAILED:", error?.code ?? error?.message ?? "UNKNOWN");
  process.exitCode = 1;
} finally {
  if(server) await new Promise(resolve => server.close(resolve));
  await prisma.$disconnect();
}
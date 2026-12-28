import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import jwt from 'jsonwebtoken';
const env=process.env;
const m=/^postgresql:\/\/(mb_pos_test_([a-f0-9]{12})):[a-f0-9]{64}@127\.0\.0\.1:5432\/(manabusiness_pos_test_\2)$/.exec(env.DATABASE_URL??'');
assert.ok(m && env.NODE_ENV==='test' && env.MB_POS_ISOLATED_DB===m[3] && env.MB_POS_TEST_CONFIRMED==='yes');
for(const k of ['ENABLE_MERCHANT_TEST_EXECUTION','ENABLE_RAZORPAY_TEST_ORDERS','ENABLE_PROVIDER_API_RECONCILIATION','ENABLE_PROVIDER_WEBHOOK_INBOX','ENABLE_PROVIDER_WEBHOOK_RECONCILIATION','ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION','ENABLE_PROVIDER_PAYMENT_VERIFICATION','ENABLE_POS_TEST_SPLIT_PAYMENTS'])assert.equal(env[k],'false');
const {prisma}=await import('../dist/lib/prisma.js');
let server,count=0;
const uid=()=>randomUUID();
async function test(name,fn){await fn();count++;console.log('PASS: '+name);}
function token(u){return jwt.sign({userId:u.id,storeId:u.storeId,role:u.role},env.JWT_SECRET,{algorithm:'HS256',issuer:'smart-dukaan-api',audience:'smart-dukaan-app',expiresIn:'15m'});}
try{
 const [id]=await prisma.$queryRaw`SELECT current_database() AS db, current_user AS role, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS super`;
 assert.equal(id.db,m[3]);assert.equal(id.role,m[1]);assert.equal(id.super,false);
 assert.equal(await prisma.store.count(),0);
 const country=await prisma.platformCountry.upsert({where:{code:'IN'},update:{name:'India',currency:'INR',isEnabled:true},create:{code:'IN',name:'India',currency:'INR',currencySymbol:'Rs',timezone:'Asia/Kolkata',phoneCode:'+91',isEnabled:true}});
 await prisma.platformLaunchControl.upsert({where:{id:'GLOBAL'},update:{launchEnabled:true,maintenanceMode:false},create:{id:'GLOBAL',launchEnabled:true,maintenanceMode:false}});
 const plan=await prisma.subscriptionPlan.create({data:{code:'POS_SYNTHETIC_ONLY',name:'Synthetic POS test',monthlyPrice:299,yearlyPrice:2999,currency:'INR',features:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true}}});
 const start=new Date(Date.now()-86400000),end=new Date(Date.now()+86400000*30);
 async function shop(slug){
  const store=await prisma.store.create({data:{name:'Synthetic '+slug,slug,country:'India',currency:'INR',settings:{create:{invoicePrefix:'TEST',invoiceCounter:1,taxEnabled:true,taxPercentage:18,timezone:'Asia/Kolkata',paymentCash:true,paymentUPI:true,paymentCard:true}}}});
  const owner=await prisma.user.create({data:{storeId:store.id,name:'Synthetic owner',email:slug+'@example.invalid',passwordHash:'not-a-login-hash',role:'OWNER'}});
  const sub=await prisma.subscription.create({data:{storeId:store.id,planId:plan.id,billingCountryId:country.id,status:'ACTIVE',billingCycle:'MONTHLY',currency:'INR',agreedPrice:299,featureSnapshot:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true},periodStartedAt:start,periodEndsAt:end}});
  await prisma.subscriptionPayment.create({data:{subscriptionId:sub.id,invoiceNumber:'FIXTURE-'+uid(),requestId:uid(),amount:299,totalAmount:299,currency:'INR',status:'PAID',billingCycle:'MONTHLY',gateway:'POS_SYNTHETIC_FIXTURE',gatewayPaymentId:'synthetic-pos-'+uid(),paidAt:start,periodStartedAt:start,periodEndsAt:end}});
  return {store,owner};
 }
 const A=await shop('pos-test-a'),B=await shop('pos-test-b');
 const staff=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic staff',email:'stock-staff@example.invalid',passwordHash:'not-a-login-hash',role:'STAFF'}});
 const {default:app}=await import('../dist/app.js');
 const {default:inv}=await import('../dist/routes/inventory.routes.js');
 const {default:products}=await import('../dist/routes/product.routes.js');
 app.use('/api/inventory',inv);app.use('/api/products',products);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 async function call(path,user,body){
  const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+token(user)}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  return {status:r.status,json:await r.json()};
 }
 async function expect(path,user,body,status){const r=await call(path,user,body);assert.equal(r.status,status,JSON.stringify(r));return r.json.data;}
 const path='/api/inventory/movements';
 function create(owner){return expect('/api/products',owner,{name:'Synthetic stock product',sku:'SM-'+uid(),purchasePrice:50,sellingPrice:100,stock:10,minStock:2,unit:'pcs'},201);}
 const p=await create(A.owner),q=await create(A.owner),foreign=await create(B.owner);
 const body=(id=p.id)=>({requestId:uid(),productId:id,type:'STOCK_IN',quantity:2,reason:'Synthetic manual inventory'});
 const stock=async id=>Number((await prisma.product.findUniqueOrThrow({where:{id}})).stock);
 const moves=async id=>prisma.stockMovement.count({where:{productId:id}});
 let req=body(),first;
 await test('Missing and malformed request ID, unauthorized and cross-store blocked',async()=>{
  const before=await stock(p.id);const {requestId,...old}=req;
  await expect(path,A.owner,old,400);await expect(path,A.owner,{...req,requestId:'invalid'},400);
  await expect(path,null,req,401);await expect(path,staff,req,403);await expect(path,B.owner,req,404);
  assert.equal(await stock(p.id),before);
 });
 await test('First stock movement persisted; exact replay returns same movement and historical balances',async()=>{
  const before=await moves(p.id);first=await expect(path,A.owner,req,201);
  assert.equal(Number(first.previousStock),10);assert.equal(Number(first.newStock),12);
  assert.equal(await stock(p.id),12);
  const again=await expect(path,A.owner,{...req,requestId:req.requestId.toUpperCase()},201);
  assert.equal(again.movementId,first.movementId);assert.equal(Number(again.newStock),12);
  assert.equal(await stock(p.id),12);assert.equal(await moves(p.id),before+1);
 });
 await test('Reused ID with different product, reason, amount or type fails closed',async()=>{
  for(const change of [{productId:q.id},{reason:'Different reason'},{quantity:3},{type:'STOCK_OUT'}])await expect(path,A.owner,{...req,...change},409);
  assert.equal(await stock(p.id),12);assert.equal(await stock(q.id),10);
 });
 await test('Same request ID independently scoped to another shop',async()=>{
  const other=await expect(path,B.owner,{...req,productId:foreign.id},201);
  assert.notEqual(other.movementId,first.movementId);assert.equal(await stock(foreign.id),12);assert.equal(await stock(p.id),12);
 });
 await test('Concurrent identical requests create one movement; replay succeeds',async()=>{
  const r=body(),before=await moves(p.id);
  const results=await Promise.all([call(path,A.owner,r),call(path,A.owner,r),call(path,A.owner,r)]);
  assert.ok(results.some(v=>v.status===201));assert.ok(results.every(v=>[201,409].includes(v.status)));
  const again=await expect(path,A.owner,r,201);
  assert.ok(results.filter(v=>v.status===201).every(v=>v.json.data.movementId===again.movementId));
  assert.equal(await stock(p.id),14);assert.equal(await moves(p.id),before+1);
 });
 await test('A new request ID allows intentional repeated movement; older replay returns old historical balance',async()=>{
  await expect(path,A.owner,body(),201);assert.equal(await stock(p.id),16);
  const historical=await expect(path,A.owner,req,201);assert.equal(Number(historical.newStock),12);assert.equal(await stock(p.id),16);
 });
 await test('Stock-out replay never subtracts stock twice',async()=>{
  const r={...body(),quantity:3,type:'STOCK_OUT'};
  const first=await expect(path,A.owner,r,201),second=await expect(path,A.owner,r,201);
  assert.equal(first.movementId,second.movementId);assert.equal(await stock(p.id),13);
 });
 await test('Forced ledger failure rolls back stock and permits safe retry with same ID',async()=>{
  const r=body(),before=await moves(p.id);
  await prisma.$executeRawUnsafe("CREATE FUNCTION mb_o29_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic rollback'; END; $$");
  try{
   await prisma.$executeRawUnsafe('CREATE TRIGGER mb_o29_rollback BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION mb_o29_rollback()');
   await expect(path,A.owner,r,500);assert.equal(await stock(p.id),13);assert.equal(await moves(p.id),before);
  }finally{
   await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS mb_o29_rollback ON "StockMovement"');
   await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS mb_o29_rollback()');
  }
  await expect(path,A.owner,r,201);assert.equal(await stock(p.id),15);assert.equal(await moves(p.id),before+1);
 });
 assert.equal(await prisma.paymentWebhookEvent.count(),0);
 console.log('STOCK MOVEMENT HTTP REGRESSIONS PASSED: '+count);
}finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 await prisma.$disconnect();
}

import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import jwt from 'jsonwebtoken';

const url=process.env.DATABASE_URL??'';
const match=/^postgresql:\/\/(mb_pos_test_([a-f0-9]{12})):[a-f0-9]{64}@127\.0\.0\.1:5432\/(manabusiness_pos_test_\2)$/.exec(url);
assert.ok(match && process.env.NODE_ENV==='test' &&
  process.env.MB_POS_ISOLATED_DB===match[3] && process.env.MB_POS_TEST_CONFIRMED==='yes',
  'REFUSE NON-ISOLATED POS DATABASE');
for(const f of ['ENABLE_MERCHANT_TEST_EXECUTION','ENABLE_RAZORPAY_TEST_ORDERS','ENABLE_PROVIDER_API_RECONCILIATION',
  'ENABLE_PROVIDER_WEBHOOK_INBOX','ENABLE_PROVIDER_WEBHOOK_RECONCILIATION','ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION','ENABLE_PROVIDER_PAYMENT_VERIFICATION'])
  assert.equal(process.env[f],'false',f);
assert.equal(process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS,'false');
assert.ok((process.env.JWT_SECRET??'').length>=32);
const {prisma}=await import('../dist/lib/prisma.js');
let server, count=0;
async function test(name,fn){await fn();console.log('PASS: '+name);count++;}
function token(user,storeId=user.storeId){return jwt.sign({userId:user.id,storeId,role:user.role},process.env.JWT_SECRET,
 {algorithm:'HS256',issuer:'smart-dukaan-api',audience:'smart-dukaan-app',expiresIn:'15m'});}
let base;
async function call(method,path,user,body){
 const r=await fetch(base+path,{method,headers:{...(user?{Authorization:'Bearer '+(typeof user==='string'?user:token(user))}:{}),
 ...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
 let json;try{json=await r.json();}catch{throw Error(method+' '+path+' non-JSON response '+r.status);}
 return {status:r.status,json};
}
async function expect(method,path,user,body,status){
 const r=await call(method,path,user,body);
 assert.equal(r.status,status,method+' '+path+' returned '+r.status+' '+JSON.stringify(r.json));
 return r.json.data??r.json;
}
const uid=()=>randomUUID();
const n=v=>Number(v);
const pos='/api/pos', products='/api/products', returns='/api/sales-returns';
try{
 const [id]=await prisma.$queryRaw`SELECT current_database() AS db, current_user AS role, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS super`;
 assert.equal(id.db,match[3]);assert.equal(id.role,match[1]);assert.equal(id.super,false);
 assert.equal(await prisma.store.count(),0,'Test DB must contain no existing shops');
 console.log('FRESH DATABASE IDENTITY AND NON-SUPERUSER VERIFIED');
 const country=await prisma.platformCountry.upsert({where:{code:'IN'},update:{name:'India',currency:'INR',isEnabled:true},create:{code:'IN',name:'India',currency:'INR',currencySymbol:'Rs',timezone:'Asia/Kolkata',phoneCode:'+91',isEnabled:true}});
 await prisma.platformLaunchControl.upsert({where:{id:'GLOBAL'},update:{launchEnabled:true,maintenanceMode:false},create:{id:'GLOBAL',launchEnabled:true,maintenanceMode:false}});
 const plan=await prisma.subscriptionPlan.create({data:{code:'POS_SYNTHETIC_ONLY',name:'Synthetic POS test',monthlyPrice:299,yearlyPrice:2999,currency:'INR',features:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true}}});
 const start=new Date(Date.now()-86400000),end=new Date(Date.now()+86400000*30);
 async function shop(slug,paid=true){
   const store=await prisma.store.create({data:{name:'Synthetic '+slug,slug,country:'India',currency:'INR',
    settings:{create:{invoicePrefix:'TEST',invoiceCounter:1,taxEnabled:true,taxPercentage:18,paymentCash:true,paymentUPI:true,paymentCard:true}}}});
   const owner=await prisma.user.create({data:{storeId:store.id,name:'Synthetic owner',email:slug+'@example.invalid',passwordHash:'not-a-login-hash',role:'OWNER'}});
   if(paid){
     const sub=await prisma.subscription.create({data:{storeId:store.id,planId:plan.id,billingCountryId:country.id,status:'ACTIVE',billingCycle:'MONTHLY',currency:'INR',agreedPrice:299,featureSnapshot:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true},periodStartedAt:start,periodEndsAt:end}});
     // Authorized synthetic entitlement fixture only, never a Razorpay payment.
     await prisma.subscriptionPayment.create({data:{subscriptionId:sub.id,invoiceNumber:'FIXTURE-'+uid(),requestId:uid(),amount:299,totalAmount:299,currency:'INR',status:'PAID',billingCycle:'MONTHLY',gateway:'POS_SYNTHETIC_FIXTURE',gatewayPaymentId:'synthetic-pos-'+uid(),paidAt:start,periodStartedAt:start,periodEndsAt:end}});
   }
   return {store,owner};
 }
 const A=await shop('pos-test-a'),B=await shop('pos-test-b'),unpaid=await shop('pos-test-unpaid',false);
 const cashier=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic cashier',email:'cashier@example.invalid',passwordHash:'not-a-login-hash',role:'CASHIER'}});
 const staff=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic staff',email:'staff@example.invalid',passwordHash:'not-a-login-hash',role:'STAFF'}});
 const owner=A.owner,other=B.owner,storeId=A.store.id;
 const {default:app}=await import('../dist/app.js');
 const {default:posRouter}=await import('../dist/routes/pos.routes.js');
 const {default:productRouter}=await import('../dist/routes/product.routes.js');
 app.use(pos,posRouter);app.use(products,productRouter);
 const inv='/api/inventory', drawer='/api/cash-register';
 const {default:inventoryRouter}=await import('../dist/routes/inventory.routes.js');
 const {default:cashRouter}=await import('../dist/routes/cashRegister.routes.js');
 app.use(inv,inventoryRouter); app.use(drawer,cashRouter);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 base='http://127.0.0.1:'+server.address().port;
 const get=(path,user=owner,status=200)=>expect('GET',path,user,undefined,status);
 const post=(path,body,status=201,user=owner)=>expect('POST',path,user,body,status);
 const create=(name,stock,purchasePrice,minStock=2,unit='pcs',user=owner)=>post(products,{name,sku:'OPS-'+uid().slice(0,8),stock,purchasePrice,minStock,unit,sellingPrice:100},201,user);
 const p=await create('Ops rice',10,60), low=await create('Ops low',2,40), empty=await create('Ops empty',0,10);
 const foreign=await create('Ops foreign',100,75,2,'pcs',other);
 const stock=async(id=p.id)=>n((await prisma.product.findUniqueOrThrow({where:{id}})).stock);
 const snapshot=async()=>({stock:await stock(),movements:await prisma.stockMovement.count({where:{storeId}})});
 const movement=(type,quantity,productId=p.id)=>({requestId:uid(),productId,type,quantity,reason:'Synthetic operations test'});
 const adjustment=(expectedStock,actualStock,productId=p.id)=>({productId,expectedStock,actualStock,reason:'Synthetic physical count'});
 await test('Inventory authentication and staff/cashier restrictions',async()=>{
  await get(inv+'/overview',null,401);await get(inv+'/overview',staff,403);await get(inv+'/overview',cashier,403);
  await post(inv+'/movements',movement('STOCK_IN',1),403,staff);
  await get(inv+'/overview',token(owner,B.store.id),401);
 });
 await test('Inventory valuation, low stock and out-of-stock counters',async()=>{
  const x=await get(inv+'/overview');assert.equal(x.totalProducts,3);assert.equal(n(x.totalStockValue),680);
  assert.equal(x.lowStock,1);assert.equal(x.outOfStock,1);assert.equal(x.inStock,1);
  const rows=await get(inv+'/products?search=Ops');
  assert.equal(rows.length,3);assert.equal(rows.find(r=>r.id===low.id).status,'LOW_STOCK');
  assert.equal(rows.find(r=>r.id===empty.id).status,'OUT_OF_STOCK');
  assert.equal(n(rows.find(r=>r.id===p.id).stockValue),600);
  const exported=await get(inv+'/export');assert.equal(exported.length,3);assert.ok(!exported.some(r=>r.id===foreign.id));
 });
 await test('Cross-store inventory movement and adjustment blocked',async()=>{
  const before=await snapshot();await post(inv+'/movements',movement('STOCK_IN',1,foreign.id),404);
  await post(inv+'/adjustments',adjustment(100,99,foreign.id),404);
  assert.equal(await stock(foreign.id),100);assert.deepEqual(await snapshot(),before);
 });
 await test('Stock in and out persist exact ledger entries',async()=>{
  const before=await snapshot();
  const a=await post(inv+'/movements',movement('STOCK_IN',5));assert.equal(n(a.previousStock),10);assert.equal(n(a.newStock),15);
  const b=await post(inv+'/movements',movement('STOCK_OUT',3));assert.equal(n(b.newStock),12);
  assert.equal(await stock(),12);assert.equal((await snapshot()).movements,before.movements+2);
 });
 await test('Stock negative, zero, fractional pieces and excessive precision blocked',async()=>{
  const before=await snapshot();
  for(const q of [0,-1,1.5,0.0001,999999999])await post(inv+'/movements',movement('STOCK_IN',q),400);
  await post(inv+'/movements',movement('STOCK_OUT',13),400);assert.deepEqual(await snapshot(),before);
 });
 await test('Physical adjustment succeeds, stale replay and unchanged count blocked',async()=>{
  await post(inv+'/adjustments',adjustment(12,11));assert.equal(await stock(),11);
  const before=await snapshot();
  await post(inv+'/adjustments',adjustment(12,11),409);await post(inv+'/adjustments',adjustment(11,11),400);
  await post(inv+'/adjustments',adjustment(11,11.5),400);assert.deepEqual(await snapshot(),before);
 });
 await test('Concurrent physical counts cannot both overwrite stock',async()=>{
  const before=await snapshot();
  const results=await Promise.all([call('POST',inv+'/adjustments',owner,adjustment(11,10)),call('POST',inv+'/adjustments',owner,adjustment(11,9))]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.ok([9,10].includes(await stock()));
  assert.equal((await snapshot()).movements,before.movements+1);
 });
 await test('Weighted stock accepts three decimals and rejects excess precision',async()=>{
  const kg=await create('Ops weighted',5,30,1,'kg');
  await post(inv+'/movements',movement('STOCK_IN',0.125,kg.id));assert.equal(await stock(kg.id),5.125);
  await post(inv+'/movements',movement('STOCK_OUT',0.0001,kg.id),400);assert.equal(await stock(kg.id),5.125);
 });
 await test('Stock movement insert failure rolls back stock update',async()=>{
  const before=await snapshot();
  await prisma.$executeRawUnsafe("CREATE FUNCTION mb_ops_force_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic stock rollback'; END; $$");
  try{
   await prisma.$executeRawUnsafe('CREATE TRIGGER mb_ops_force_rollback BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION mb_ops_force_rollback()');
   await post(inv+'/movements',movement('STOCK_IN',1),500);assert.deepEqual(await snapshot(),before);
  }finally{
   await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS mb_ops_force_rollback ON "StockMovement"');
   await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS mb_ops_force_rollback()');
  }
 });
 await test('Movement history restricted to current store',async()=>{
  const a=await get(inv+'/history'),b=await get(inv+'/history',other);
  assert.ok(a.length>=4);assert.ok(a.every(r=>r.product.id!==foreign.id));
  assert.ok(b.every(r=>r.product.id===foreign.id));
 });
 const move=(type,amount)=>({type,amount,reason:'Synthetic drawer movement',requestId:uid()});
 const balance=async(user=owner)=>(await get(drawer+'/balance',user)).balance;
 let reg, otherReg;
 await test('Cash drawer authorization, invalid opening and open once per day',async()=>{
  await get(drawer+'/balance',null,401);await get(drawer+'/balance',cashier,403);await get(drawer+'/balance',staff,403);
  await get(drawer+'/balance',owner,404);await post(drawer+'/open',{openingCash:'-1'},400);
  reg=await post(drawer+'/open',{openingCash:'1000.00'});otherReg=await post(drawer+'/open',{openingCash:'200.00'},201,other);
  await post(drawer+'/open',{openingCash:'1000.00'},409);
  assert.equal(n((await balance()).expectedCash),1000);assert.equal(n((await balance(other)).expectedCash),200);
 });
 await test('Cash sale contributes to drawer; card and UPI sales do not',async()=>{
  for(const method of ['CASH','UPI','CARD']){
   const sale=await post(pos+'/sales',{requestId:uid(),items:[{productId:p.id,quantity:1}],paymentMethod:method,discountAmount:0},201,cashier);
   assert.equal(n(sale.totalAmount),118);
  }
  assert.equal(n((await balance()).cashSales),118);assert.equal(n((await balance()).expectedCash),1118);
 });
 let manual;
 await test('Manual cash movements and exact request replay',async()=>{
  manual=move('CASH_IN','25.00');
  const first=await post(drawer+'/movement',manual,200),replay=await post(drawer+'/movement',manual,200);
  assert.equal(first.id,replay.id);await post(drawer+'/movement',{...manual,amount:'26.00'},409);
  await post(drawer+'/movement',move('CASH_OUT','10.00'),200);
  assert.equal(await prisma.cashRegisterMovement.count({where:{cashRegisterId:reg.id}}),2);
  assert.equal(n((await balance()).expectedCash),1133);
 });
 await test('Drawer concurrent request replay creates exactly one movement',async()=>{
  const m=move('CASH_IN','7.00');
  const r=await Promise.all([call('POST',drawer+'/movement',owner,m),call('POST',drawer+'/movement',owner,m)]);
  assert.ok(r.every(x=>[200,409].includes(x.status)));assert.ok(r.some(x=>x.status===200));
  await post(drawer+'/movement',m,200);
  assert.equal(await prisma.cashRegisterMovement.count({where:{cashRegisterId:reg.id,requestId:m.requestId}}),1);
  assert.equal(n((await balance()).expectedCash),1140);
 });
 // Direct synthetic ledger fixtures here verify cash aggregation, NOT the purchase/credit/expense APIs.
 await test('Cash aggregation includes only eligible recorded ledger entries',async()=>{
  async function ledgers(who){
   const sid=who.storeId;
   const customer=await prisma.customer.create({data:{storeId:sid,name:'Synthetic ledger customer'}});
   for(const [type,amount,paymentMethod] of [['CREDIT',100,null],['REPAYMENT',40,'CASH'],['REPAYMENT',10,'UPI']])
      await prisma.customerCreditEntry.create({data:{storeId:sid,userId:who.id,customerId:customer.id,type,amount,paymentMethod,reference:uid()}});
   const supplier=await prisma.supplier.create({data:{storeId:sid,name:'Synthetic ledger supplier'}});
   for(const status of ['RECEIVED','DRAFT']){
    const purchase=await prisma.purchase.create({data:{storeId:sid,userId:who.id,supplierId:supplier.id,invoiceNumber:uid(),subtotal:100,totalAmount:100,status}});
    for(const [amount,method] of [[30,'CASH'],[10,'CARD']])
      await prisma.purchasePayment.create({data:{purchaseId:purchase.id,amount,method,reference:uid()}});
   }
   for(const [amount,paymentMethod,isVoided] of [[20,'CASH',false],[5,'UPI',false],[15,'CASH',true]])
    await prisma.expense.create({data:{storeId:sid,userId:who.id,title:'Synthetic ledger expense',category:'OTHER',amount,paymentMethod,isVoided,...(isVoided?{voidReason:'Synthetic void',voidedAt:new Date()}:{}),requestId:uid()}});
  }
  await ledgers(owner);await ledgers(other);
  const b=await balance();assert.equal(n(b.customerRepayments),40);assert.equal(n(b.supplierPayments),30);assert.equal(n(b.cashExpenses),20);
  assert.equal(n(b.cashCollections),158);assert.equal(n(b.cashPayments),50);assert.equal(n(b.expectedCash),1130);
  assert.equal(n((await balance(other)).expectedCash),190);
 });
 await test('Cross-store close and shortage without explanation blocked',async()=>{
  await post(drawer+'/close',{registerId:otherReg.id,actualCash:'190.00'},404);
  await post(drawer+'/close',{registerId:reg.id,actualCash:'1129.00'},400);
  assert.equal((await prisma.cashRegister.findUniqueOrThrow({where:{id:reg.id}})).status,'OPEN');
 });
 await test('Close persists shortage, exact totals and supports idempotent replay',async()=>{
  const body={registerId:reg.id,actualCash:'1129.00',notes:'Synthetic shortage'};
  const closed=await post(drawer+'/close',body,200);
  assert.equal(closed.status,'CLOSED');assert.equal(n(closed.expectedCash),1130);assert.equal(n(closed.difference),-1);
  const replay=await post(drawer+'/close',body,200);assert.equal(replay.id,closed.id);assert.equal(replay.closedAt,closed.closedAt);
  await post(drawer+'/close',{...body,actualCash:'1130.00'},409);
  await post(drawer+'/movement',move('CASH_IN','1.00'),409);await post(drawer+'/open',{openingCash:'10.00'},409);
  await get(drawer+'/balance',owner,404);
  const history=await get(drawer+'/history');assert.deepEqual(history.map(r=>r.id),[reg.id]);
  assert.deepEqual((await get(drawer+'/history',other)).map(r=>r.id),[otherReg.id]);
 });
 assert.equal(await prisma.paymentWebhookEvent.count(),0);
 console.log('BUSINESS OPERATIONS AUTHENTICATED HTTP TESTS PASSED: '+count);
 console.log('PURCHASE, SUPPLIER, CREDIT AND EXPENSE CASH AGGREGATION VERIFIED FROM DIRECT SYNTHETIC FIXTURES ONLY');
 console.log('MANUAL STOCK MOVEMENT REQUEST ID REQUIRED; SEE DEDICATED REPLAY REGRESSION');
}finally{
 if(server){await new Promise(resolve=>server.close(resolve));}
 await prisma.$disconnect();
}

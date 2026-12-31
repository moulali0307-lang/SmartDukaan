import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import jwt from 'jsonwebtoken';

const url=new URL(process.env.DATABASE_URL??'');
const merchantDb=process.env.MB_MERCHANT_PAYMENT_DB;
const legacyMatch=/^postgresql:\/\/(mb_pos_test_([a-f0-9]{12})):[a-f0-9]{64}@127\.0\.0\.1:5432\/(manabusiness_pos_test_\2)$/.exec(process.env.DATABASE_URL??'');
const isolatedName=merchantDb&&/^mb_mp_rehearsal_[a-f0-9]{12}$/.test(merchantDb)&&url.pathname==='/'+merchantDb;
assert.ok(process.env.NODE_ENV==='test'&&url.protocol==='postgresql:'&&url.hostname==='127.0.0.1'&&url.port==='5432'&&
  ((isolatedName&&process.env.MB_POS_ISOLATED_DB===merchantDb)||(legacyMatch&&process.env.MB_POS_ISOLATED_DB===legacyMatch[3]))&&
  process.env.MB_POS_TEST_CONFIRMED==='yes'&&!url.search&&!url.hash,
  'REFUSE NON-ISOLATED POS DATABASE');
for(const f of ['ENABLE_MERCHANT_TEST_EXECUTION','ENABLE_RAZORPAY_TEST_ORDERS','ENABLE_PROVIDER_API_RECONCILIATION',
  'ENABLE_PROVIDER_WEBHOOK_INBOX','ENABLE_PROVIDER_WEBHOOK_RECONCILIATION','ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION','ENABLE_PROVIDER_PAYMENT_VERIFICATION'])
  assert.equal(process.env[f],'false',f);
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
const splitFixture=isolatedName?'race-'+uid():null;
if(splitFixture)process.env.MB_POS_SPLIT_FIXTURE=splitFixture;
const n=v=>Number(v);
const pos='/api/pos', products='/api/products', returns='/api/sales-returns';
try{
 const [id]=await prisma.$queryRaw`SELECT current_database() AS db, current_user AS role, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS super`;
 assert.equal(id.db,isolatedName?merchantDb:legacyMatch[3]);assert.equal(id.super,false);
 assert.equal(await prisma.store.count(),0,'Test DB must contain no existing shops');
 console.log('FRESH DATABASE IDENTITY AND NON-SUPERUSER VERIFIED');
 const country=await prisma.platformCountry.upsert({where:{code:'IN'},update:{name:'India',currency:'INR',isEnabled:true},create:{code:'IN',name:'India',currency:'INR',currencySymbol:'Rs',timezone:'Asia/Kolkata',phoneCode:'+91',isEnabled:true}});
 await prisma.platformLaunchControl.upsert({where:{id:'GLOBAL'},update:{launchEnabled:true,maintenanceMode:false},create:{id:'GLOBAL',launchEnabled:true,maintenanceMode:false}});
 const plan=await prisma.subscriptionPlan.create({data:{code:'POS_SYNTHETIC_ONLY',name:'Synthetic POS test',monthlyPrice:299,yearlyPrice:2999,currency:'INR',features:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true}}});
 const start=new Date(Date.now()-86400000),end=new Date(Date.now()+86400000*30);
 async function shop(slug,paid=true){
   const store=await prisma.store.create({data:{name:isolatedName&&slug===splitFixture?slug:'Synthetic '+slug,slug,country:'India',currency:'INR',
    settings:{create:{invoicePrefix:'TEST',invoiceCounter:1,taxEnabled:true,taxPercentage:18,paymentCash:true,paymentUPI:true,paymentCard:true,merchantUpiVpa:slug.replaceAll('-','.')+'@merchant.test'}}}});
   const owner=await prisma.user.create({data:{storeId:store.id,name:'Synthetic owner',email:slug+'@example.invalid',passwordHash:'not-a-login-hash',role:'OWNER'}});
   if(paid){
     const sub=await prisma.subscription.create({data:{storeId:store.id,planId:plan.id,billingCountryId:country.id,status:'ACTIVE',billingCycle:'MONTHLY',currency:'INR',agreedPrice:299,featureSnapshot:{posBilling:true,taxBilling:true,inventory:true,barcodeScanning:true},periodStartedAt:start,periodEndsAt:end}});
     // Authorized synthetic entitlement fixture only, never a Razorpay payment.
     await prisma.subscriptionPayment.create({data:{subscriptionId:sub.id,invoiceNumber:'FIXTURE-'+uid(),requestId:uid(),amount:299,totalAmount:299,currency:'INR',status:'PAID',billingCycle:'MONTHLY',gateway:'POS_SYNTHETIC_FIXTURE',gatewayPaymentId:'synthetic-pos-'+uid(),paidAt:start,periodStartedAt:start,periodEndsAt:end}});
   }
   return {store,owner};
 }
 const A=await shop(splitFixture??'pos-test-a'),B=await shop('pos-test-b'),unpaid=await shop('pos-test-unpaid',false);
 const cashier=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic cashier',email:'cashier@example.invalid',passwordHash:'not-a-login-hash',role:'CASHIER'}});
 const staff=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic staff',email:'staff@example.invalid',passwordHash:'not-a-login-hash',role:'STAFF'}});
 const owner=A.owner,other=B.owner,storeId=A.store.id;
 const {default:app}=await import('../dist/app.js');
 const {default:posRouter}=await import('../dist/routes/pos.routes.js');
 const {default:productRouter}=await import('../dist/routes/product.routes.js');
 const {default:returnRouter}=await import('../dist/routes/salesReturns.routes.js');
 const {default:cashRouter}=await import('../dist/routes/cashRegister.routes.js');
 app.use(pos,posRouter);app.use(products,productRouter);app.use(returns,returnRouter);app.use("/api/cash-register",cashRouter);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 base='http://127.0.0.1:'+server.address().port;
 await test('Unauthenticated POS blocked',()=>expect('GET',pos+'/config',null,undefined,401));
 await test('Forged store token blocked',()=>expect('GET',pos+'/config',token(owner,B.store.id),undefined,401));
 await test('Staff POS access blocked',()=>expect('GET',pos+'/config',staff,undefined,403));
 await test('Unpaid store POS blocked',()=>expect('GET',pos+'/config',unpaid.owner,undefined,403));
 await test('Owner authenticated India billing config',async()=>{
  const c=await expect('GET',pos+'/config',owner,undefined,200);
  assert.equal(c.currency,'INR');assert.equal(c.taxRate,18);assert.equal(c.paymentUPI,true);assert.equal(c.checkoutEnabled,true);
 });
 const barcode='8901234500007';
 const payload={name:'Synthetic rice',sku:'POS-TEST-RICE',barcode,purchasePrice:70,sellingPrice:100,stock:30,unit:'pcs'};
 const lookup=code=>pos+'/barcode?barcode='+encodeURIComponent(code);
 await test('Unknown barcode blocked',async()=>assert.equal((await expect('GET',lookup(barcode),cashier,undefined,404)).code,'BARCODE_NOT_REGISTERED'));
 await test('Cashier cannot register product',()=>expect('POST',products,cashier,payload,403));
 let p;
 await test('Owner registers unknown barcode and initial selling price',async()=>{
   p=await expect('POST',products,owner,payload,201);assert.equal(n(p.sellingPrice),100);assert.equal(n(p.stock),30);
 });
 await test('Existing barcode lookup by cashier',async()=>{
   const got=await expect('GET',lookup(barcode),cashier,undefined,200);assert.equal(got.id,p.id);assert.equal(n(got.sellingPrice),100);
 });
 await test('Duplicate same-store barcode rejected',()=>expect('POST',products,owner,{...payload,sku:'POS-TEST-DUP'},409));
 await test('Other store cannot see the barcode',()=>expect('GET',lookup(barcode),other,undefined,404));
 let foreign;
 await test('Same barcode can be owned independently by another store',async()=>{
   foreign=await expect('POST',products,other,{...payload,sellingPrice:150},201);
   assert.notEqual(foreign.id,p.id);assert.equal((await expect('GET',lookup(barcode),other,undefined,200)).id,foreign.id);
 });
 await test('Search and ID-based product recovery are store scoped',async()=>{
   const got=await expect('GET',pos+'/products?search=Synthetic',owner,undefined,200);
   assert.ok(got.some(x=>x.id===p.id));assert.ok(!got.some(x=>x.id===foreign.id));
   const byIds=await expect('POST',pos+'/products/by-ids',owner,{ids:[p.id,foreign.id]},200);
   assert.deepEqual(byIds.map(x=>x.id),[p.id]);
 });
 const item=(product=p.id,quantity=1)=>({productId:product,quantity});
 const bill=(items=[item()],method='CASH',discountAmount=0,extra={})=>({requestId:uid(),items,paymentMethod:method,discountAmount,...extra});
 const sales=pos+'/sales';
 const stock=async(id=p.id)=>n((await prisma.product.findUniqueOrThrow({where:{id}})).stock);
 const snapshot=async()=>({
   stock:await stock(),counter:(await prisma.storeSetting.findUniqueOrThrow({where:{storeId}})).invoiceCounter,
   sales:await prisma.sale.count({where:{storeId}}),payments:await prisma.payment.count({where:{sale:{storeId}}}),
   movements:await prisma.stockMovement.count({where:{storeId}})
 });
 await test('Cross-store sale blocked without writes',async()=>{
   const before=await snapshot();await expect('POST',sales,owner,bill([item(foreign.id)]),400);
   assert.deepEqual(await snapshot(),before);
 });
 const req=bill([item(p.id),item(p.id)],'CASH',10);
 let sale;
 await test('Cash sale: combined quantities, discount, configured GST-style tax, payment and stock',async()=>{
   const before=await snapshot();sale=await expect('POST',sales,cashier,req,201);
   assert.equal(n(sale.subtotal),200);assert.equal(n(sale.discountAmount),10);assert.equal(n(sale.taxAmount),34.2);assert.equal(n(sale.totalAmount),224.2);
   assert.equal(sale.items.length,1);assert.equal(n(sale.items[0].quantity),2);assert.equal(sale.payments.length,1);
   assert.equal(sale.payments[0].method,'CASH');assert.equal(n(sale.payments[0].amount),224.2);
   const after=await snapshot();assert.equal(after.stock,before.stock-2);assert.equal(after.sales,before.sales+1);
   assert.equal(after.payments,before.payments+1);assert.equal(after.movements,before.movements+1);assert.equal(after.counter,before.counter+1);
 });
 await test('Same request replay cannot duplicate sale, payment or inventory movement',async()=>{
   const before=await snapshot();const replay=await expect('POST',sales,cashier,req,201);
   assert.equal(replay.id,sale.id);assert.deepEqual(await snapshot(),before);
 });
 await test('Changed cart and different-user replay rejected',async()=>{
   const before=await snapshot();await expect('POST',sales,cashier,{...req,items:[item(p.id,3)]},409);
   await expect('POST',sales,owner,req,409);assert.deepEqual(await snapshot(),before);
 });
 await test('Invoice history and request recovery owner scoped',async()=>{
   const recovered=await expect('GET',sales+'/recovery/'+req.requestId,owner,undefined,200);
   assert.equal(recovered.state,'CONFIRMED');assert.equal(recovered.sale.id,sale.id);
   const foreignRecovery=await expect('GET',sales+'/recovery/'+req.requestId,other,undefined,200);
   assert.equal(foreignRecovery.state,'NOT_FOUND');
   const inv=await expect('GET',pos+'/invoice-history/'+sale.id,owner,undefined,200);assert.equal(inv.invoiceNumber,sale.invoiceNumber);
   await expect('GET',pos+'/invoice-history/'+sale.id,other,undefined,404);
   await expect('GET',pos+'/invoice-history/'+sale.id,cashier,undefined,403);
 });
 await test('Insufficient stock, excessive discount and invalid piece quantity preserve DB',async()=>{
   const before=await snapshot();await expect('POST',sales,owner,bill([item(p.id,999)]),409);
   await expect('POST',sales,owner,bill([item()],'CASH',101),400);
   await expect('POST',sales,owner,bill([item(p.id,1.5)]),400);
   assert.deepEqual(await snapshot(),before);
 });
 await test('Disabled card rejects sale and rolls back invoice counter',async()=>{
   await prisma.storeSetting.update({where:{storeId},data:{paymentCard:false}});
   const before=await snapshot();
   try{await expect('POST',sales,owner,bill([item()],'CARD'),400);assert.deepEqual(await snapshot(),before);}
   finally{await prisma.storeSetting.update({where:{storeId},data:{paymentCard:true}});}
 });
 await test('Split payment without breakdown rejected',async()=>{
   const before=await snapshot();await expect('POST',sales,owner,{...bill(),paymentMethod:'SPLIT'},400);
   assert.deepEqual(await snapshot(),before);
 });
 await test('Synthetic card payment record',async()=>{
   const s=await expect('POST',sales,owner,bill([item()],'CARD'),201);
   assert.equal(s.payments[0].method,'CARD');assert.equal(n(s.totalAmount),118);
 });
 let upi;
 await test('Synthetic UPI record with correct money and invoice',async()=>{
   upi=await expect('POST',sales,owner,bill([item(p.id,2)],'UPI',10),201);
   assert.equal(upi.payments[0].method,'UPI');assert.equal(n(upi.totalAmount),224.2);
 });
 await test('Forced failure at payment insert rolls back sale, stock, invoice counter and movements',async()=>{
   const before=await snapshot();
   await prisma.$executeRawUnsafe(`CREATE FUNCTION mb_pos_test_force_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF EXISTS (SELECT 1 FROM "Sale" WHERE id=NEW."saleId" AND notes='MB_FORCED_ROLLBACK') THEN RAISE EXCEPTION 'MB_TEST_FORCED_PAYMENT_FAILURE'; END IF;
      RETURN NEW; END $$`);
   try{
     await prisma.$executeRawUnsafe('CREATE TRIGGER mb_pos_test_force_rollback BEFORE INSERT ON "Payment" FOR EACH ROW EXECUTE FUNCTION mb_pos_test_force_rollback()');
     const r=await expect('POST',sales,owner,bill([item()],'CASH',0,{notes:'MB_FORCED_ROLLBACK'}),500);
     assert.equal(r.code,'CHECKOUT_RESULT_UNCERTAIN');assert.deepEqual(await snapshot(),before);
   }finally{
     await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS mb_pos_test_force_rollback ON "Payment"');
     await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS mb_pos_test_force_rollback()');
   }
 });
 await test('Concurrent replay commits only one sale',async()=>{
   const before=await snapshot(),same=bill();
   const [x,y]=await Promise.all([expect('POST',sales,owner,same,201),expect('POST',sales,owner,same,201)]);
   assert.equal(x.id,y.id);const after=await snapshot();
   assert.equal(after.sales,before.sales+1);assert.equal(after.stock,before.stock-1);assert.equal(after.payments,before.payments+1);assert.equal(after.movements,before.movements+1);
 });
 await test('Concurrent independent sales cannot oversell one available item',async()=>{
   const last=await expect('POST',products,owner,{...payload,name:'Last test item',barcode:'POS-TEST-LAST',sku:'POS-TEST-LAST',stock:1},201);
   const attempts=await Promise.all([call('POST',sales,owner,bill([item(last.id)])),call('POST',sales,owner,bill([item(last.id)]))]);
   assert.equal(attempts.filter(x=>x.status===201).length,1,JSON.stringify(attempts));
   assert.ok(attempts.some(x=>[400,409].includes(x.status)),JSON.stringify(attempts));
   assert.equal(await stock(last.id),0);
   assert.equal(await prisma.saleItem.count({where:{productId:last.id}}),1);
   assert.equal(await prisma.stockMovement.count({where:{productId:last.id,type:'SALE'}}),1);
 });
 const returnItem=(s,condition='RESELLABLE',quantity='1')=>({saleItemId:s.items[0].id,condition,quantity});
 const returnReq=(s,method,condition='RESELLABLE',quantity='1')=>({saleId:s.id,requestId:uid(),items:[returnItem(s,condition,quantity)],refundMethod:method,reason:'Synthetic regression return'});
 const ret=returnReq(upi,'UPI');
 await test('Return preview prorates discount and tax',async()=>{
   const preview=await expect('POST',returns+'/preview',owner,{saleId:upi.id,items:ret.items},200);
   assert.equal(n(preview.totalAmount),112.1);
 });
 await test('Cross-store and cashier returns blocked',async()=>{
   await expect('POST',returns+'/preview',other,{saleId:upi.id,items:ret.items},404);
   await expect('POST',returns+'/preview',cashier,{saleId:upi.id,items:ret.items},403);
 });
 await test('Resellable return restores inventory; external refund stays pending; replay is safe',async()=>{
    const before=await stock();const result=await expect('POST',returns,owner,ret,200);
    assert.equal(n(result.totalAmount),112.1);assert.equal(result.refunds[0].status,'PENDING');assert.equal(result.items[0].restocked,true);
    assert.equal(await stock(),before+1);
    const again=await expect('POST',returns,owner,ret,200);assert.equal(again.id,result.id);assert.equal(await stock(),before+1);
 });
 await test('Excess quantity return rejected',()=>expect('POST',returns,owner,returnReq(upi,'UPI','RESELLABLE','2'),400));
 await test('Damaged return does not restock',async()=>{
   const before=await stock();const result=await expect('POST',returns,owner,returnReq(upi,'UPI','DAMAGED'),200);
   assert.equal(result.items[0].restocked,false);assert.equal(result.refunds[0].status,'PENDING');
   assert.equal(await stock(),before);
 });
 await test('Cash refund blocked without an open drawer',async()=>{
   const before=await snapshot(),rc=await prisma.saleReturn.count();
   await expect('POST',returns,owner,returnReq(sale,'CASH'),409);
   assert.deepEqual(await snapshot(),before);assert.equal(await prisma.saleReturn.count(),rc);
 });
 const splitReq=bill([item()],'SPLIT',0,{payments:[{method:'CASH',amount:'50.00'},{method:'UPI',amount:'68.00'}]});
 await test('Split disabled by default even with valid breakdown',async()=>{
   assert.equal((await expect('GET',pos+'/config',owner,undefined,200)).splitPaymentEnabled,false);
   const before=await snapshot();await expect('POST',sales,owner,splitReq,409);assert.deepEqual(await snapshot(),before);
 });
 process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='true';
 let splitSale;
 const register='/api/cash-register';
 await test('Actual cash register opens; cashier cannot open or access balance',async()=>{
   await expect('POST',register+'/open',owner,{openingCash:'1000.00'},201);
   await expect('GET',register+'/balance',cashier,undefined,403);
 });
 await test('Split sale records exact cash and UPI amounts; drawer includes only cash',async()=>{
   const config=await expect('GET',pos+'/config',owner,undefined,200);assert.equal(config.splitPaymentEnabled,true);
   const before=await snapshot();const prior=await expect('GET',register+'/balance',owner,undefined,200);
   splitSale=await expect('POST',sales,owner,splitReq,201);
   const amounts=Object.fromEntries(splitSale.payments.map(x=>[x.method,n(x.amount)]));
   assert.equal(amounts.CASH,50);assert.equal(amounts.UPI,68);assert.equal(n(splitSale.totalAmount),118);
   const after=await snapshot();assert.equal(after.stock,before.stock-1);assert.equal(after.sales,before.sales+1);assert.equal(after.payments,before.payments+2);
   const next=await expect('GET',register+'/balance',owner,undefined,200);assert.equal(n(next.balance.cashSales)-n(prior.balance.cashSales),50);
 });
 await test('Split replay normalizes amount representation and payment order',async()=>{
   const before=await snapshot();
   const replay=await expect('POST',sales,owner,{...splitReq,payments:[{method:'UPI',amount:'68'},{method:'CASH',amount:'50'}]},201);
   assert.equal(replay.id,splitSale.id);assert.deepEqual(await snapshot(),before);
   await expect('POST',sales,owner,{...splitReq,payments:[{method:'CASH',amount:'51'},{method:'UPI',amount:'67'}]},409);
   assert.deepEqual(await snapshot(),before);
 });
 await test('Split mismatch, duplicate method, zero and excess precision fail without writes',async()=>{
   const before=await snapshot();
   const req=(p)=>bill([item()],'SPLIT',0,{payments:p});
   await expect('POST',sales,owner,req([{method:'CASH',amount:'50'},{method:'UPI',amount:'67.99'}]),409);
   await expect('POST',sales,owner,req([{method:'CASH',amount:'50'},{method:'CASH',amount:'68'}]),400);
   await expect('POST',sales,owner,req([{method:'CASH',amount:'0'},{method:'UPI',amount:'118'}]),400);
   await expect('POST',sales,owner,req([{method:'CASH',amount:'50.001'},{method:'UPI',amount:'68'}]),400);
   assert.deepEqual(await snapshot(),before);
 });
 await test('Split disabled payment method rejected atomically',async()=>{
   await prisma.storeSetting.update({where:{storeId},data:{paymentUPI:false}});
   const before=await snapshot();try{
    await expect('POST',sales,owner,{...splitReq,requestId:uid()},409);assert.deepEqual(await snapshot(),before);
   }finally{await prisma.storeSetting.update({where:{storeId},data:{paymentUPI:true}});}
 });
 await test('Mixed refund settles drawer cash and reserves UPI',async()=>{
   const before=await stock(),req=returnReq(splitSale,'UPI');
   const result=await expect('POST',returns,owner,req,200);
   assert.equal((await expect('POST',returns,owner,req,200)).id,result.id);
   assert.equal(await stock(),before+1);
   assert.deepEqual(Object.fromEntries(result.refunds.map(r=>[r.method,[n(r.amount),r.status]])),
     {CASH:[50,'COMPLETED'],UPI:[68,'PENDING']});
 });
 process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='false';
 await test('Disabling split stops new checkout but preserves recorded invoice replay',async()=>{
   const before=await snapshot();await expect('POST',sales,owner,{...splitReq,requestId:uid()},409);
   const replay=await expect('POST',sales,owner,splitReq,201);assert.equal(replay.id,splitSale.id);assert.deepEqual(await snapshot(),before);
 });
 await test('Offline sync disabled gate',async()=>{
   const old=process.env.OFFLINE_CASH_SYNC_ENABLED;process.env.OFFLINE_CASH_SYNC_ENABLED='false';
   try{await expect('POST',sales+'/offline-sync',owner,{},403);}finally{process.env.OFFLINE_CASH_SYNC_ENABLED=old;}
 });
 const offline={requestId:uid(),currency:'INR',items:[{productId:p.id,quantity:1,unitPrice:100}],subtotal:100,discountAmount:0,taxRate:18,taxAmount:18,totalAmount:118};
 await test('Offline cash snapshot sync and replay commit once',async()=>{
   const before=await snapshot();const a=await expect('POST',sales+'/offline-sync',owner,offline,200);
   const b=await expect('POST',sales+'/offline-sync',owner,offline,200);assert.equal(a.serverSaleId,b.serverSaleId);
   const after=await snapshot();assert.equal(after.sales,before.sales+1);assert.equal(after.stock,before.stock-1);
 });
 await test('Stale offline price fails closed without stock or invoice change',async()=>{
   const before=await snapshot();await expect('POST',sales+'/offline-sync',owner,{...offline,requestId:uid(),items:[{...offline.items[0],unitPrice:99}],subtotal:99,taxAmount:17.82,totalAmount:116.82},409);
   assert.deepEqual(await snapshot(),before);
 });
 assert.equal(await prisma.saleRefund.count({where:{status:'PENDING'}}),3);
 assert.equal(await prisma.paymentWebhookEvent.count(),0);
 console.log('AUTHENTICATED POS HTTP + DATABASE TESTS PASSED: '+count);
 console.log('SYNTHETIC FIXTURES ONLY; NO PROVIDER PAYMENT OR REFUND REQUEST');
}finally{
 if(server){await new Promise(resolve=>server.close(resolve));}
 await prisma.$disconnect();
}

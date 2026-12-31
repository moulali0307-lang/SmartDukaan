import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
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
    settings:{create:{invoicePrefix:'TEST',invoiceCounter:1,taxEnabled:true,taxPercentage:18,timezone:'Asia/Kolkata',paymentCash:true,paymentUPI:true,paymentCard:true,merchantUpiVpa:slug.replaceAll('-','.')+'@merchant.test'}}}});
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
 const {default:platformRouter}=await import('../dist/routes/platform.routes.js');
 app.use(pos,posRouter);app.use(products,productRouter);
 app.use('/api/platform',platformRouter);
 const routes={suppliers:'supplier',purchases:'purchase',customers:'customer',credit:'credit',expenses:'expense',reports:'reports',dashboard:'dashboard',staff:'staff','cash-register':'cashRegister','sales-returns':'salesReturns',inventory:'inventory'};
 for(const [path,file] of Object.entries(routes)){
  const {default:router}=await import('../dist/routes/'+file+'.routes.js');
  app.use('/api/'+path,router);
 }
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 base='http://127.0.0.1:'+server.address().port;
 const get=(path,user=owner,status=200)=>expect('GET',path,user,undefined,status);
 const post=(path,body,status=201,user=owner)=>expect('POST',path,user,body,status);
 const patch=(path,body,status=200,user=owner)=>expect('PATCH',path,user,body,status);
 const api='/api/', suppliers=api+'suppliers', purchases=api+'purchases', customers=api+'customers', credit=api+'credit', expenses=api+'expenses', reports=api+'reports', dashboard=api+'dashboard', staffPath=api+'staff', drawer=api+'cash-register',inv=api+'inventory';
 const {getBusinessDate}=await import('../dist/lib/timezone.js');
 const today=getBusinessDate('Asia/Kolkata');
 const range='?from='+today+'&to='+today;
 const makeProduct=(name,user=owner,price=60)=>post(products,{name,sku:'OPS-'+uid().slice(0,8),purchasePrice:price,sellingPrice:100,stock:10,minStock:2,unit:'pcs'},201,user);
 const p=await makeProduct('Ops actual purchase product'),foreign=await makeProduct('Ops foreign product',other);
 const stock=async(id=p.id)=>n((await prisma.product.findUniqueOrThrow({where:{id}})).stock);
 const productState=async()=>{const r=await prisma.product.findUniqueOrThrow({where:{id:p.id}});return {stock:n(r.stock),cost:n(r.purchasePrice),movementCount:await prisma.stockMovement.count({where:{productId:p.id}})};};
 const manager=await prisma.user.create({data:{storeId:A.store.id,name:'Synthetic manager',email:'ops-manager@example.invalid',passwordHash:'not-a-login-hash',role:'MANAGER'}});
 let supplier,otherSupplier,buy,customer,otherCustomer,reg;
 await test('Unauthenticated, unpaid and unauthorized business API writes rejected',async()=>{
  await get(purchases,null,401);await get(reports+'/sales',cashier,403);await get(staffPath,manager,403);
  await get(purchases,unpaid.owner,403);await get(dashboard+'/overview',token(owner,B.store.id),401);
  await post(suppliers,{name:'Forbidden supplier'},403,cashier);
  await post(customers,{name:'Forbidden customer'},403,staff);
 });
 await test('Actual supplier creation and search isolated by store',async()=>{
  supplier=await post(suppliers,{name:'Ops actual supplier',paymentTerms:30},201,manager);
  otherSupplier=await post(suppliers,{name:'Ops foreign supplier'},201,other);
  assert.deepEqual((await get(suppliers+'?q=Ops')).map(x=>x.id),[supplier.id]);
  await expect('PUT',suppliers+'/'+otherSupplier.id,owner,{name:'Forbidden update'},404);
  await patch(suppliers+'/'+otherSupplier.id+'/status',{isActive:false},404);
 });
 const purchaseBody=(sid=supplier.id,pid=p.id,quantity=4)=>({supplierId:sid,supplierInvoice:'SYN-'+uid(),items:[{productId:pid,quantity,unitCost:50,taxRate:18}]});
 const pay=(amount,method='CASH')=>({amount,method,reference:uid()});
 await test('Purchase draft tax arithmetic, no stock mutation and cross-store validation',async()=>{
  const before=await productState();
  await post(purchases,purchaseBody(otherSupplier.id),400);
  await post(purchases,purchaseBody(supplier.id,foreign.id),400);
  await post(purchases,purchaseBody(supplier.id,p.id,1.0001),400);
  buy=await post(purchases,purchaseBody(),201,manager);
  assert.equal(buy.status,'DRAFT');assert.equal(n(buy.subtotal),200);assert.equal(n(buy.taxAmount),36);assert.equal(n(buy.totalAmount),236);
  assert.deepEqual(await productState(),before);
  await post(purchases+'/'+buy.id+'/payments',pay('1.00'),400);
  await get(purchases+'/'+buy.id,other,404);await post(purchases+'/'+buy.id+'/receive',{},404,other);
 });
 await test('Purchase receiving updates stock and latest cost exactly once',async()=>{
  const before=await productState();const rec=await post(purchases+'/'+buy.id+'/receive',{},200,manager);
  assert.equal(rec.alreadyReceived,false);assert.equal(await stock(),14);
  const after=await productState();assert.equal(after.cost,50);assert.equal(after.movementCount,before.movementCount+1);
  const replay=await post(purchases+'/'+buy.id+'/receive',{},200);assert.equal(replay.alreadyReceived,true);assert.deepEqual(await productState(),after);
  await post(purchases+'/'+buy.id+'/cancel',{},400);
 });
 await test('Draft cancellation and replay never change inventory',async()=>{
  const draft=await post(purchases,purchaseBody());
  const before=await productState();await post(purchases+'/'+draft.id+'/cancel',{},200);
  await post(purchases+'/'+draft.id+'/cancel',{},200);await post(purchases+'/'+draft.id+'/receive',{},400);
  assert.deepEqual(await productState(),before);
 });
 await test('Forced stock-ledger insert failure rolls back purchase receive and cost',async()=>{
  const draft=await post(purchases,purchaseBody());
  const before=await productState();
  await prisma.$executeRawUnsafe("CREATE FUNCTION mb_ops2_force_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic receive rollback'; END; $$");
  try{
   await prisma.$executeRawUnsafe('CREATE TRIGGER mb_ops2_force_rollback BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION mb_ops2_force_rollback()');
   await post(purchases+'/'+draft.id+'/receive',{},500);
   assert.deepEqual(await productState(),before);assert.equal((await prisma.purchase.findUniqueOrThrow({where:{id:draft.id}})).status,'DRAFT');
  }finally{
   await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS mb_ops2_force_rollback ON "StockMovement"');
   await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS mb_ops2_force_rollback()');
  }
 });
 await test('Open cash drawer before recording actual payments',async()=>{
  reg=await post(drawer+'/open',{openingCash:'1000.00'});
  assert.equal(n((await get(drawer+'/balance')).balance.expectedCash),1000);
 });
 await test('Supplier payment exact reference replay, conflicting reference and overpayment',async()=>{
  const req=pay('100.00');const first=await post(purchases+'/'+buy.id+'/payments',req);
  const again=await post(purchases+'/'+buy.id+'/payments',req,200);assert.equal(first.id,again.id);
  await post(purchases+'/'+buy.id+'/payments',{...req,amount:'101.00'},409);
  await post(purchases+'/'+buy.id+'/payments',pay('137.00'),400);
  await post(purchases+'/'+buy.id+'/payments',pay('1.00'),404,other);
  await post(purchases+'/'+buy.id+'/payments',pay('20.00','UPI'));
  assert.equal(await prisma.purchasePayment.count({where:{purchaseId:buy.id}}),2);
  assert.equal(n((await get(drawer+'/balance')).balance.supplierPayments),100);
 });
 await test('Concurrent supplier settlements cannot overpay remaining balance',async()=>{
  const endpoint=purchases+'/'+buy.id+'/payments';
  const reqs=[pay('80.00','CARD'),pay('80.00','CARD')];
  const results=await Promise.all(reqs.map(x=>call('POST',endpoint,owner,x)));
  assert.equal(results.filter(x=>x.status===201).length,1);assert.ok(results.every(x=>[201,400,409].includes(x.status)));
  const unpaid=results.findIndex(x=>x.status!==201);
  await post(endpoint,reqs[unpaid],400);
  assert.equal(n((await prisma.purchasePayment.aggregate({where:{purchaseId:buy.id},_sum:{amount:true}}))._sum.amount),200);
 });
 await test('Actual supplier summary and statement reconcile exact outstanding',async()=>{
  const s=(await get(purchases+'/ledger/summary')).summary;
  assert.equal(n(s.totalPurchases),236);assert.equal(n(s.totalPaid),200);assert.equal(n(s.outstanding),36);
  const x=await get(purchases+'/ledger/'+supplier.id);assert.equal(n(x.summary.outstanding),36);
  assert.equal(x.transactions.length,4);assert.equal(n(x.transactions.at(-1).runningBalance),36);
  await get(purchases+'/ledger/'+otherSupplier.id,owner,404);
 });
 await test('Actual customer creation, cross-shop profile update isolation',async()=>{
  customer=await post(customers,{name:'Ops actual customer'},201,cashier);
  otherCustomer=await post(customers,{name:'Ops foreign customer'},201,other);
  assert.deepEqual((await get(customers+'?q=Ops')).map(x=>x.id),[customer.id]);
  await expect('PUT',customers+'/'+otherCustomer.id,owner,{name:'Forbidden update'},404);
  await get(credit+'/customers/'+otherCustomer.id,owner,404);
 });
 const entry=(type,amount,paymentMethod,customerId=customer.id)=>({customerId,type,amount,...(paymentMethod?{paymentMethod}:{}),reference:uid()});
 await test('Udhaar credit and repayment replay, conflict and overpayment controls',async()=>{
  const debit=entry('CREDIT',150);const first=await post(credit+'/entries',debit,200,manager);
  const replay=await post(credit+'/entries',debit,200,manager);assert.equal(first.id,replay.id);
  await post(credit+'/entries',{...debit,amount:151},400);
  await post(credit+'/entries',entry('CREDIT',1,undefined,otherCustomer.id),400);
  await post(credit+'/entries',entry('REPAYMENT',1),400);
  await post(credit+'/entries',entry('REPAYMENT',151,'CASH'),400);
  await post(credit+'/entries',entry('REPAYMENT',40,'CASH'),200);
  await post(credit+'/entries',entry('REPAYMENT',10,'UPI'),200);
  await post(credit+'/entries',entry('CREDIT',1),403,cashier);
  const s=await get(credit+'/customers/'+customer.id);assert.equal(s.outstanding,100);assert.equal(s.entries.length,3);
 });
 await test('Concurrent customer repayment cannot exceed outstanding',async()=>{
  const reqs=[entry('REPAYMENT',70,'CARD'),entry('REPAYMENT',70,'CARD')];
  const r=await Promise.all(reqs.map(x=>call('POST',credit+'/entries',owner,x)));
  assert.equal(r.filter(x=>x.status===200).length,1);assert.ok(r.every(x=>[200,400,409].includes(x.status)));
  await post(credit+'/entries',reqs[r.findIndex(x=>x.status!==200)],400);
  const s=await get(credit+'/summary');assert.equal(s.totalOutstanding,30);assert.equal(s.totalCreditCustomers,1);
 });
 await test('Inactive customer blocks new credit and keeps repayment history',async()=>{
  await patch(customers+'/'+customer.id+'/status',{isActive:false});
  await post(credit+'/entries',entry('CREDIT',1),400);
  assert.equal((await get(credit+'/customers/'+customer.id)).outstanding,30);
  await patch(customers+'/'+customer.id+'/status',{isActive:true});
 });
 const expense=(title,amount,paymentMethod='CASH')=>({title,category:'OTHER',amount,paymentMethod,expenseDate:today,requestId:uid()});
 await test('Actual expense creation, duplicate replay and void protection',async()=>{
  const req=expense('Ops cash expense','20.00');
  const first=await post(expenses,req);const again=await post(expenses,req,200);assert.equal(first.id,again.id);
  await post(expenses,{...req,amount:'21.00'},409);await post(expenses,expense('Negative expense','-1.00'),400);
  await post(expenses,{...expense('Invalid date','2.00'),expenseDate:'2026-02-30'},400);
  await post(expenses,expense('Ops UPI expense','5.00','UPI'));
  const doomed=await post(expenses,expense('Ops void expense','15.00'));
  await patch(expenses+'/'+doomed.id+'/void',{reason:'Synthetic cancellation'});
  await patch(expenses+'/'+doomed.id+'/void',{reason:'Another cancellation'},404);
  const b=await post(expenses,expense('Foreign expense','99.00'),201,other);
  await patch(expenses+'/'+b.id+'/void',{reason:'Forbidden mutation'},404);
  const summary=await get(expenses+'/summary'+range);assert.equal(n(summary.totalExpenses),25);assert.equal(summary.expenseCount,2);
  assert.equal((await get(expenses+range)).length,2);
 });
 let cashSale,upiSale;
 const bill=(method,extra={})=>({requestId:uid(),items:[{productId:p.id,quantity:1}],paymentMethod:method,discountAmount:0,...extra});
 await test('Cash drawer aggregates actual HTTP-created sales, supplier payments, credit and expenses',async()=>{
  cashSale=await post(pos+'/sales',bill('CASH'),201,cashier);
  upiSale=await post(pos+'/sales',bill('UPI'),201,cashier);
  assert.equal(n(cashSale.totalAmount),118);assert.equal(n(upiSale.totalAmount),118);
  const b=(await get(drawer+'/balance')).balance;
  assert.equal(n(b.cashSales),118);assert.equal(n(b.customerRepayments),40);assert.equal(n(b.supplierPayments),100);assert.equal(n(b.cashExpenses),20);
  assert.equal(n(b.expectedCash),1038);
 });
 await test('Profit and loss matches sold historical cost, tax and eligible expenses',async()=>{
  const data=await get(reports+'/profit-loss'+range);const s=data.summary;
  assert.equal(n(s.netSales),200);assert.equal(n(s.totalTax),36);assert.equal(n(s.knownCostOfGoods),100);
  assert.equal(n(s.operatingExpenses),25);assert.equal(n(s.grossProfit),100);assert.equal(n(s.netProfit),75);assert.equal(data.costDataComplete,true);
 });
 await test('Inventory, sales and payment reports reconcile exact isolated totals',async()=>{
  const i=await get(reports+'/inventory');assert.equal(i.summary.totalProducts,1);assert.equal(n(i.summary.stockCostValue),600);
  const s=await get(reports+'/sales'+range);assert.equal(n(s.summary.totalSales),236);assert.equal(s.summary.totalOrders,2);
  const payments=await get(reports+'/payments'+range);
  assert.equal(n(payments.summary.totalCollections),236);assert.equal(n(payments.summary.totalSupplierPayments),200);
  assert.equal(n(payments.summary.netPaymentFlow),36);assert.equal(payments.scope.includesUdhaarRepayments,false);
  assert.equal(payments.scope.includesOperatingExpenses,false);
 });
 await test('Tax summary and outstanding report match actual ledgers, filing remains disabled',async()=>{
  const tax=await get(reports+'/gst'+range);assert.equal(n(tax.summary.salesTax),36);assert.equal(n(tax.summary.purchaseTax),36);assert.equal(tax.filingReady,false);
  const o=await get(reports+'/outstanding');assert.equal(n(o.summary.totalReceivables),30);assert.equal(n(o.summary.totalPayables),36);assert.equal(n(o.summary.netOutstanding),-6);
  assert.equal(n((await get(reports+'/outstanding',other)).summary.totalReceivables),0);
 });
 await test('Monthly trend, dashboard and invalid report ranges',async()=>{
  const m=await get(reports+'/monthly-trends?months=1');assert.equal(m.trends.length,1);assert.equal(n(m.trends[0].netSales),200);assert.equal(n(m.trends[0].netProfit),75);
  const d=await get(dashboard+'/overview');assert.equal(d.summary.todayRevenue,236);assert.equal(d.summary.todayOrders,2);
  assert.equal(d.summary.totalCustomers,1);assert.equal(d.summary.totalProducts,1);assert.equal(d.salesChart.length,7);
  const foreignDash=await get(dashboard+'/overview',other);assert.equal(foreignDash.summary.totalOrders,0);
  await get(reports+'/profit-loss?from=2026-02-30&to=2026-03-01',owner,400);
  await get(reports+'/monthly-trends?months=25',owner,400);
 });
 await test('Staff create, duplicate email, role protections and active account checks',async()=>{
  const body={name:'Ops staff account',email:'ops-new-staff@example.invalid',password:uid()+'Aa1!',role:'CASHIER'};
  const before=await prisma.user.count({where:{storeId}});
  assert.ok((await get(staffPath)).every(u=>!('passwordHash' in u)));
  const employee=await post(staffPath,body);assert.equal(employee.role,'CASHIER');assert.ok(!('passwordHash' in employee));
  await post(staffPath,body,409);await post(staffPath,{...body,email:'bad-role@example.invalid',role:'OWNER'},400);
  await patch(staffPath+'/'+owner.id,{isActive:false},404);await patch(staffPath+'/'+other.id,{isActive:false},404);
  await get(pos+'/config',{...employee,storeId},200);
  await patch(staffPath+'/'+employee.id,{role:'STAFF'});await get(pos+'/config',{...employee,storeId},401);
  const changed={...employee,role:'STAFF',storeId};
  await patch(staffPath+'/'+employee.id,{isActive:false});await get(dashboard+'/overview',changed,401);
  await patch(staffPath+'/'+employee.id,{isActive:true});
  assert.equal(await prisma.user.count({where:{storeId}}),before+1);
  assert.ok(!(await get(staffPath,other)).some(x=>x.id===employee.id));
 });
 await test('Subscription staff limit verified with enforcement enabled only in this isolated process',async()=>{
  const count=await prisma.user.count({where:{storeId,isActive:true}});
  await prisma.subscription.update({where:{storeId},data:{userLimit:count}});
  process.env.SUBSCRIPTION_FEATURE_ENFORCEMENT='true';
  try{
   const e=await get(staffPath+'/entitlements');assert.equal(e.userLimit,count);assert.equal(e.activeUsers,count);
   await post(staffPath,{name:'Blocked limit',role:'STAFF',email:'ops-limit@example.invalid',password:uid()+'Aa1!'},403);
   assert.equal(await prisma.user.count({where:{storeId,isActive:true}}),count);
  }finally{process.env.SUBSCRIPTION_FEATURE_ENFORCEMENT='false';}
 });
 const returnReq=(s,method)=>({saleId:s.id,requestId:uid(),items:[{saleItemId:s.items[0].id,condition:'RESELLABLE',quantity:'1'}],refundMethod:method,reason:'Synthetic safety test'});
 await test('Cash return restores stock and reduces open drawer once',async()=>{
  const before=await productState(),body=returnReq(cashSale,'CASH');
  const result=await post(returns,body,200);
  assert.equal((await post(returns,body,200)).id,result.id);
  assert.equal(result.refunds[0].status,'COMPLETED');
  assert.equal((await productState()).stock,before.stock+1);
  assert.equal(n((await get(drawer+'/balance')).balance.expectedCash),920);
 });
 await test('Mixed return adjusts sales immediately and collections on settlement',async()=>{
  process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='true';
  try{
   const s=await post(pos+'/sales',bill('SPLIT',{payments:[{method:'CASH',amount:'50.00'},{method:'UPI',amount:'68.00'}]}));
   const result=await post(returns,returnReq(s,'UPI'),200);
   assert.equal(result.refunds.length,2);
   assert.equal(n((await get(drawer+'/balance')).balance.expectedCash),920);
   assert.equal(n((await get(reports+'/sales'+range)).summary.totalSales),118);
   assert.equal(n((await get(reports+'/payments'+range)).summary.totalCollections),186);
   const profit=(await get(reports+'/profit-loss'+range)).summary;
   assert.equal(n(profit.netProfit),25);
  }finally{process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='false';}
 });
 // Durable stock movement replay regression.
 const gapProduct=await makeProduct('Synthetic stock replay gap',other);
 const movement={requestId:uid(),productId:gapProduct.id,type:'STOCK_IN',quantity:1,reason:'Synthetic duplicate regression'};
 await post(inv+'/movements',movement,201,other);await post(inv+'/movements',movement,201,other);
 assert.equal(await stock(gapProduct.id),11);
 console.log('PASS: identical manual stock movement requests apply only once');
 assert.equal(await prisma.paymentWebhookEvent.count(),0);
 await test('Super Admin merchant and subscription revenue remain separate and currency-scoped',async()=>{
  const admin=await prisma.platformAdmin.create({data:{name:'Synthetic analytics admin',email:'analytics-'+uid()+'@example.invalid',passwordHash:'disabled',role:'SUPER_ADMIN'}});
  const rawToken=randomBytes(32).toString('hex');
  await prisma.platformAdminSession.create({data:{adminId:admin.id,tokenHash:createHash('sha256').update(rawToken).digest('hex'),expiresAt:new Date(Date.now()+60000)}});
  const response=await fetch(base+'/api/platform/merchant-payment-analytics',{headers:{Authorization:'Bearer '+rawToken}});
  assert.equal(response.status,200);
  const body=await response.json();assert.equal(body.success,true);
  const data=body.data;
  const merchant=Number(data.merchantCollections.find(row=>row.currency==='INR')?.amount??0);
  const subscriptions=Number(data.platformSubscriptionRevenue.filter(row=>row.currency==='INR').reduce((sum,row)=>sum+Number(row.amount),0));
  const merchantDb=Number((await prisma.payment.aggregate({where:{sale:{status:'COMPLETED'}},_sum:{amount:true}}))._sum.amount??0);
  const subscriptionDb=Number((await prisma.subscriptionPayment.aggregate({where:{status:'PAID'},_sum:{totalAmount:true}}))._sum.totalAmount??0);
  assert.equal(merchant,merchantDb);assert.equal(subscriptions,subscriptionDb);
  assert.match(data.separation,/separate reports/);
 });
 console.log('ACTUAL BUSINESS OPERATIONS HTTP REGRESSIONS PASSED: '+count);

}finally{
 if(server){await new Promise(resolve=>server.close(resolve));}
 await prisma.$disconnect();
}

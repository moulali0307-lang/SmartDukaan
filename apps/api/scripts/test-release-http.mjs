import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {parse} from 'dotenv';
import bcrypt from 'bcryptjs';
import {PrismaClient} from '../dist/generated/prisma/index.js';
import {PrismaPg} from '@prisma/adapter-pg';

const url=new URL(parse(readFileSync('.env.test')).DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.port==='5432'&&
  url.protocol==='postgresql:'&&url.pathname==='/manabusiness_test');
url.hostname='127.0.0.1';url.search='';
const runId=uid().replaceAll('-','').slice(0,12);
Object.assign(process.env,{DATABASE_URL:url.href,NODE_ENV:'test',DOTENV_CONFIG_PATH:'.env.test',
  CHECKPOINT_DISABLE:'1',JWT_SECRET:uid()+uid(),WEB_ORIGIN:'https://shop.example.invalid',
  ENABLE_MOCK_PAYMENTS:'false',SUBSCRIPTION_EXPIRY_ENABLED:'true',OFFLINE_CASH_SYNC_ENABLED:'true'});
const client=new PrismaClient({adapter:new PrismaPg({connectionString:url.href})});
let server,base;
const rollback=new Error('rollback');
async function request(path,token,body,status=200){
  const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  const json=await r.json();
  if(![status].flat().includes(r.status)) throw Error(path+' returned '+r.status+' '+(json.code??''));
  return json.data??json;
}
const password=uid();
const hash=await bcrypt.hash(password,10);
try{
  await client.$transaction(async tx=>{
    const [identity]=await tx.$queryRaw`SELECT current_database() AS db, host(inet_server_addr()) AS ip`;
    assert.equal(identity.db,'manabusiness_test');
    assert.equal(identity.ip,'127.0.0.1');
    console.log('Verified loopback manabusiness_test');
    // Route all service calls through this same rollback-only connection.
    globalThis.prisma=new Proxy(tx,{get(target,key){
      if(key==='$transaction') return async fn=>{
        if(typeof fn==='function'){
          await tx.$executeRaw`SAVEPOINT route_call`;
          try{return await fn(tx)}
          catch(e){await tx.$executeRaw`ROLLBACK TO SAVEPOINT route_call`;throw e}
          finally{await tx.$executeRaw`RELEASE SAVEPOINT route_call`}
        }
        const rows=[];
        for(const query of fn) rows.push(await query);
        return rows;
      };
      // Standalone expense inserts normally auto-rollback on a unique violation.
      if(key==='expense') return new Proxy(target.expense,{get(model,op){
        if(op!=='create') return model[op];
        return async args=>{
          await tx.$executeRaw`SAVEPOINT expense_insert`;
          try {return await model.create(args)}
          catch(e){await tx.$executeRaw`ROLLBACK TO SAVEPOINT expense_insert`;throw e}
          finally {await tx.$executeRaw`RELEASE SAVEPOINT expense_insert`}
        };
      }});
      return target[key];
    }});

  const db=tx;
  const {default:app}=await import('../dist/app.js');
  for(const [path,file] of Object.entries({health:'health',auth:'auth','platform/auth':'platformAuth','platform/launch':'platformLaunch',
    products:'product',pos:'pos',reports:'reports','cash-register':'cashRegister','sales-returns':'salesReturns',customers:'customer',
    credit:'credit',suppliers:'supplier',purchases:'purchase',expenses:'expense',inventory:'inventory'})){
    app.use('/api/'+path,(await import('../dist/routes/'+file+'.routes.js')).default);
  }
  app.use((err,req,res,next)=>res.status(500).json({code:err.code??err.name}));
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port+'/api/';
  const health=await fetch(base+'health',{headers:{Origin:process.env.WEB_ORIGIN}});
  assert.equal(health.status,200);
  assert.equal((await health.json()).database,'connected');
  assert.equal(health.headers.get('access-control-allow-origin'),process.env.WEB_ORIGIN);
  assert.equal(health.headers.get('access-control-allow-credentials'),'true');
  for(const key of ['content-security-policy','strict-transport-security','x-content-type-options']){
    assert.ok(health.headers.get(key),key);
  }
  console.log('PASS database health, allowed CORS and security headers');
  const root=await fetch(base+'reports/sales',{headers:{Origin:'https://untrusted.example.invalid'}});
  assert.equal(root.status,401);assert.equal(root.headers.get('access-control-allow-origin'),null);
  assert.equal(root.headers.get('x-powered-by'),null);assert.ok(root.headers.get('x-content-type-options'));
  for(const role of ['SUPER_ADMIN','SUPPORT']){
    const email=role.toLowerCase()+runId+'@example.invalid';
    await db.platformAdmin.create({data:{role,email,name:role,passwordHash:hash}});
    const {accessToken:t}=await request('platform/auth/login',null,{email,password});
    await request('platform/auth/me',t);
    await request('platform/launch',t,null,role==='SUPER_ADMIN'?200:403);
    await request('platform/auth/logout',t,{});
    await request('platform/auth/me',t,null,401);
  }
  console.log('PASS headers, origin isolation, platform login, roles and revoked sessions');
  await db.platformLaunchControl.upsert({where:{id:'GLOBAL'},update:{registrationOpen:true,launchEnabled:true,maintenanceMode:false},create:{id:'GLOBAL',registrationOpen:true,launchEnabled:true,maintenanceMode:false}});
  const country=await db.platformCountry.upsert({where:{code:'IN'},update:{name:'India',currency:'INR',timezone:'Asia/Kolkata',isEnabled:true,registrationEnabled:true},create:{name:'India',code:'IN',currency:'INR',currencySymbol:'Rs',
    phoneCode:'+91',timezone:'Asia/Kolkata',isEnabled:true,registrationEnabled:true}});
  const state=await db.platformState.create({data:{countryId:country.id,name:'Test',code:runId}});
  const city=await db.platformCity.create({data:{stateId:state.id,name:'Test',code:'TEST'}});
  await db.businessType.upsert({where:{code:'RETAIL'},update:{isActive:true,registrationEnabled:true},create:{code:'RETAIL',name:'Retail',isActive:true,registrationEnabled:true}});
  const price={monthlyPrice:100,yearlyPrice:1000,currency:'INR',isActive:true};
  const plan=await db.subscriptionPlan.create({data:{code:runId.toUpperCase(),name:'Test',...price,isPublic:true,features:{posBilling:true,inventory:true},graceDays:2}});
  await db.subscriptionPlanPrice.create({data:{...price,planId:plan.id,countryId:country.id}});
  const login=async(email,storeSlug)=>(await request('auth/login',null,{email,storeSlug,password})).accessToken;
  async function shop(name){
    name+=runId;
    const email=name+'@example.invalid';
    const {store}=await request('auth/register',null,{email,password,storeName:name,ownerName:'Owner',
      countryCode:'IN',stateId:state.id,cityId:city.id,businessTypeCode:'RETAIL',planCode:runId.toUpperCase(),billingCycle:'MONTHLY'},201);
    const token=await login(email,store.slug);
    await request('reports/sales',token,null,403);
    const period={periodStartedAt:new Date(Date.now()-86400000),periodEndsAt:new Date(Date.now()+86400000)};
    const sub=await db.subscription.update({where:{storeId:store.id},data:{status:'ACTIVE',...period}});
    await db.subscriptionPayment.create({data:{subscriptionId:sub.id,invoiceNumber:uid(),requestId:uid(),amount:100,totalAmount:100,
      currency:'INR',status:'PAID',billingCycle:'MONTHLY',gateway:'SYNTHETIC',gatewayPaymentId:uid(),paidAt:new Date(),...period}});
    await request('reports/sales',token);
    return {store,token};
  }
  const {store,token:a}=await shop('firstshop'),{token:b}=await shop('secondshop');
  if (process.argv.includes('--product-only')) {
    const barcode='8901234567890';
    const product=await request('products',a,{
      name:'Barcode sample',sku:null,barcode,categoryId:null,
      purchasePrice:50,sellingPrice:75,stock:3,minStock:1,unit:'pcs'
    },201);
    const [item]=await request('pos/products?search='+barcode,a);
    assert.equal(item.id,product.id);
    assert.equal(Number(item.stock),3);
    assert.equal((await request('pos/products?search='+barcode,b)).length,0);
    console.log('PASS scanned product registration, opening stock and isolated lookup');
    throw rollback;
  }
  const storeId=store.id;
  async function staff(role){
    const email=role+runId+'@example.invalid';
    await db.user.create({data:{storeId,role,name:role,email:email.toLowerCase(),passwordHash:hash}});
    return login(email,store.slug);
  }
  const origin=process.env.WEB_ORIGIN;
  async function session(path,cookie='',status=200,source=origin){
    const r=await fetch(base+'auth/'+path,{method:'POST',headers:{Origin:source,Cookie:cookie,'Content-Type':'application/json'},
      body:JSON.stringify(path==='login'?{storeSlug:store.slug,email:store.slug+'@example.invalid',password}:{})});
    assert.equal(r.status,status,path);
    if(source===origin)assert.equal(r.headers.get('access-control-allow-origin'),origin);
    const header=r.headers.get('set-cookie')??'';
    if(status===200&&path!=='logout'){
      assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Strict/i);
    }
    return header.split(';')[0];
  }
  const first=await session('login');
  await session('refresh',first,403,'https://other.example.invalid');
  const rotated=await session('refresh',first);
  assert.ok(first!==rotated);
  await session('refresh',first,401);
  await session('logout',rotated);
  await session('refresh',rotated,401);
  console.log('PASS trusted origin, refresh rotation and logout');
  const cashier=await staff('CASHIER'),manager=await staff('MANAGER');
  await request('reports/sales',cashier,null,403);
  await request('suppliers',cashier,{name:'Forbidden'},403);
  await db.store.update({where:{id:storeId},data:{launchApprovalStatus:'SUSPENDED'}});
  await request('reports/sales',a,null,403);
  await db.store.update({where:{id:storeId},data:{launchApprovalStatus:'APPROVED'}});
  console.log('PASS registration, owner login, subscription hold, suspended shop and cashier restrictions');
  const drawer='cash-register/';
  const reg=await request(drawer+'open',a,{openingCash:'0.00'},201);
  const customer=await request('customers',cashier,{name:'Test customer'},201);
  const entry={customerId:customer.id,type:'CREDIT',amount:150,reference:uid()};
  await request('credit/entries',b,entry,400);
  const credit=await request('credit/entries',manager,entry);
  assert.equal((await request('credit/entries',manager,entry)).id,credit.id);
  await request('credit/entries',manager,{...entry,type:'REPAYMENT',paymentMethod:'CASH',amount:40,reference:uid()});
  assert.equal((await request('credit/customers/'+customer.id,a)).outstanding,110);
  const supplier=await request('suppliers',a,{name:'Test supplier'},201);
  const product=await db.product.create({data:{storeId,name:'Soap',barcode:'123456789012',sellingPrice:100,stock:0}});
  const productId=product.id;
  const purchase=await request('purchases',manager,{supplierId:supplier.id,supplierInvoice:uid(),items:[{productId,quantity:5,unitCost:50,taxRate:0}]},201);
  const buy='purchases/'+purchase.id;
  await request(buy,b,null,404);await request(buy+'/receive',manager,{});
  assert.equal((await request(buy+'/receive',manager,{})).alreadyReceived,true);
  await request(buy+'/payments',a,{method:'CASH',amount:'40.00',reference:uid()},[200,201]);
  const today=(await import('../dist/lib/timezone.js')).getBusinessDate('Asia/Kolkata');
  const expense={title:'Expense',category:'OTHER',amount:'1.00',paymentMethod:'CASH',expenseDate:today,requestId:uid()};
  await request('expenses',a,expense,201);await request('expenses',a,expense);
  await request('expenses',a,{...expense,amount:'2.00'},409);
  assert.equal((await request('pos/products?search='+product.barcode,b)).length,0);
  assert.equal((await request('pos/products?search='+product.barcode,cashier))[0].id,productId);
  console.log('PASS ledgers, barcode, cross-store isolation, purchase receive and expense replay');
  const bill=()=>request('pos/sales',cashier,{requestId:uid(),items:[{productId,quantity:1}],paymentMethod:'CASH',discountAmount:0},201);
  const refund=s=>({saleId:s.id,requestId:uid(),items:[{saleItemId:s.items[0].id,quantity:'1',condition:'RESELLABLE'}],refundMethod:'CASH',reason:'Test refund'});
  const sale=await bill(),body=refund(sale);
  const ret='sales-returns';
  await request(ret,a,body,409);
  await request(ret,b,body,[400,404]);
  await request(ret,cashier,body,403);
  const second=await bill();
  await request(ret,a,body); await request(ret,manager,body,409);
  const record=await db.saleReturn.findFirstOrThrow({where:{saleId:sale.id}});
  assert.equal(await db.saleRefund.count({where:{saleReturnId:record.id}}),1);
  const owner=await db.user.findUniqueOrThrow({where:{id:record.userId}});
  assert.equal((await request(ret,owner.role==='OWNER'?a:manager,body)).id,record.id);
  const stock=async()=>Number((await db.product.findUniqueOrThrow({where:{id:productId}})).stock);
  assert.equal(await stock(),4);
  console.log('PASS insufficient drawer, conflicting user and request replay and stock conservation');
  const offline={requestId:uid(),currency:'INR',items:[{productId,quantity:1,unitPrice:100}],
    subtotal:100,discountAmount:0,taxRate:0,taxAmount:0,totalAmount:100};
  const sync='pos/sales/offline-sync';
  await request(sync,cashier,{...offline,requestId:uid(),totalAmount:99},409);
  const synced=await request(sync,cashier,offline);
  assert.equal(synced.serverSaleId,(await request(sync,cashier,offline)).serverSaleId);
  assert.equal(await stock(),3);
  const third=await db.sale.findUniqueOrThrow({where:{id:synced.serverSaleId},include:{items:true}});
  console.log('PASS authenticated offline conflict, sync, replay and single stock deduction');
  const damaged=refund(second);
  damaged.items[0].condition='DAMAGED';
  await request(ret,a,damaged);
  assert.equal(await stock(),3);
  const totals=await request('reports/profit-loss',a);
  assert.equal(Number(totals.summary.knownCostOfGoods),100);
  const last=refund(third);
  const balance=async()=>Number((await request(drawer+'balance',a)).balance.expectedCash);
  const before=await balance();
  await request(drawer+'close',a,{registerId:reg.id,actualCash:before.toFixed(2)});
  await request(ret,manager,last,409);
  assert.equal(Number((await db.cashRegister.findUniqueOrThrow({where:{id:reg.id}})).expectedCash),before);
  console.log('PASS damaged inventory, cost, close and post-close refund rejection');
  await request(drawer+'close',a,{registerId:reg.id,actualCash:before.toFixed(2)});
  await request(drawer+'close',a,{registerId:reg.id,actualCash:'0.00'},409);
  const {synchronizeSubscription}=await import('../dist/services/subscriptionExpiry.service.js');
  assert.equal((await synchronizeSubscription(storeId,new Date(Date.now()+2*86400000))).status,'GRACE_PERIOD');
  assert.equal((await synchronizeSubscription(storeId,new Date(Date.now()+5*86400000))).status,'EXPIRED');
  await request('reports/sales',a,null,403);
  console.log('PASS subscription grace and expiry');
  throw rollback;
  },{timeout:60000,isolationLevel:'Serializable'});
} catch(e){
  if(e!==rollback){
    console.log('FAIL',e.code??e.name,/returned \d+/.test(e.message)?e.message.split(' returned ')[0]+' '+e.message.match(/returned \d+/)[0]:'',e.stack.split('\n').filter(x=>x.includes('test-release-http')).slice(-3));
    process.exitCode=1;
  } else {
    assert.equal(await client.store.count({where:{slug:'firstshop'+runId}}),0);
    console.log('PASS rollback');
  }
} finally {
  if(server) await new Promise(resolve=>server.close(resolve));
  await client.$disconnect();
}

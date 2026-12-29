import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {parse} from 'dotenv';
import jwt from 'jsonwebtoken';
import express from 'express';
import {PrismaClient} from '../dist/generated/prisma/index.js';
import {PrismaPg} from '@prisma/adapter-pg';
import {getBusinessDate} from '../dist/lib/timezone.js';

const url=new URL(parse(readFileSync('.env.test')).DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.port==='5432' &&
  url.protocol==='postgresql:' && url.pathname==='/manabusiness_test');
url.hostname='127.0.0.1';
url.search='';
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:url.href,DOTENV_CONFIG_PATH:'.env.test',
  JWT_SECRET:randomUUID()+randomUUID(),ENABLE_MOCK_PAYMENTS:'false'});
const db=new PrismaClient({adapter:new PrismaPg({connectionString:url.href})});
async function identity(tx){
  const [row]=await tx.$queryRaw`SELECT current_database() db,host(inet_server_addr()) ip,pg_backend_pid() pid`;
  assert.equal(row.db,'manabusiness_test');
  assert.equal(row.ip,'127.0.0.1');
  return row.pid;
}

// Hold both serializable snapshots until distinct PostgreSQL backends have arrived.
// No business queries, transaction isolation settings or commit outcomes are mocked.
let gate,failAtCommit=false;
const billing=process.argv.includes('--checkout');
function barrier(){
  const pids=new Set();
  let release;
  const opened=new Promise(resolve=>{release=resolve});
  return {pids,async arrive(pid){
    pids.add(pid);
    if(pids.size===2)release();
    let timer;
    try{
      await Promise.race([opened,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('missing concurrent participant')),3500);
      })]);
    }finally{clearTimeout(timer)}
  }};
}
globalThis.prisma=new Proxy(db,{get(target,key){
  if(key==='$transaction')return (fn,options)=>{
    assert.equal(typeof fn,'function');
    return db.$transaction(async tx=>{
      const pid=await identity(tx);
      if(billing && !options?.isolationLevel){
        if(gate)await gate.arrive(pid);
        if(failAtCommit){
          const result=await fn(tx);
          assert.ok(result.id && result.payments.length===3);
          failAtCommit=false;
          const {CheckoutConflictError}=await import('../dist/services/pos.service.js');
          throw new CheckoutConflictError('Injected failure before commit');
        }
      }else if(gate && options?.isolationLevel==='Serializable')await gate.arrive(pid);
      return fn(tx);
    },options);
  };
  return target[key];
}});
const app=express();
app.use(express.json());
if(billing)app.use('/api/pos',(await import('../dist/routes/pos.routes.js')).default);
app.use('/api/sales-returns',(await import('../dist/routes/salesReturns.routes.js')).default);
app.use('/api/cash-register',(await import('../dist/routes/cashRegister.routes.js')).default);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/api/';
async function post(user,path,body){
  const token=jwt.sign({userId:user.id,storeId:user.storeId,role:user.role},process.env.JWT_SECRET,
    {issuer:'smart-dukaan-api',audience:'smart-dukaan-app',expiresIn:'2m'});
  const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!body){assert.equal(r.status,200);return (await r.json()).data}
  await r.arrayBuffer();
  return r.status;
}

async function fixture(){
  return db.$transaction(async tx=>{
    await identity(tx);
    const slug='race-'+randomUUID();
    const plan=await tx.subscriptionPlan.findFirstOrThrow({where:{isActive:true},select:{id:true}});
    const country=await tx.platformCountry.findFirstOrThrow({where:{name:'India',currency:'INR',isEnabled:true}});
    const {id:storeId}=await tx.store.create({data:{slug,name:slug,country:'India',currency:'INR',
      settings:{create:{timezone:'Asia/Kolkata'}}}});
    const people=[];
    for(const role of ['OWNER','MANAGER'])people.push(await tx.user.create({data:{storeId,name:role,
      email:role+slug+'@example.invalid',passwordHash:'disabled',role}}));
    const userId=people[0].id;
    const period={periodStartedAt:new Date(Date.now()-86400000),periodEndsAt:new Date(Date.now()+86400000)};
    const sub=await tx.subscription.create({data:{storeId,planId:plan.id,billingCountryId:country.id,
      agreedPrice:100,status:'ACTIVE',featureSnapshot:{posBilling:true},...period}});
    await tx.subscriptionPayment.create({data:{subscriptionId:sub.id,invoiceNumber:slug,requestId:randomUUID(),
      amount:100,totalAmount:100,currency:'INR',status:'PAID',billingCycle:'MONTHLY',gateway:'SYNTHETIC',
      gatewayPaymentId:slug,paidAt:new Date(),...period}});
    const product=await tx.product.create({data:{storeId,name:slug,stock:2,sellingPrice:100}});
    const register=await tx.cashRegister.create({data:{storeId,openedById:userId,openingCash:200,
      businessDate:getBusinessDate('Asia/Kolkata')}});
    const sale=await tx.sale.create({data:{storeId,userId,invoiceNumber:slug,subtotal:100,totalAmount:100,
      items:{create:{productId:product.id,productName:slug,unitPrice:100,lineTotal:100,quantity:1,unitCost:60}},
      payments:{create:{method:'CASH',amount:100}}},include:{items:true}});
    return {slug,storeId,people,register,sale,product};
  });
}
async function cleanup({storeId,slug}){
  await db.$transaction(async tx=>{
    await identity(tx);
    assert.ok(slug.startsWith('race-'));
    await tx.store.findFirstOrThrow({where:{id:storeId,slug,name:slug}});
    await tx.saleRefund.deleteMany({where:{saleReturn:{storeId}}});
    await tx.saleReturnItem.deleteMany({where:{saleReturn:{storeId}}});
    await tx.saleReturn.deleteMany({where:{storeId}});
    await tx.stockMovement.deleteMany({where:{storeId}});
    await tx.sale.deleteMany({where:{storeId}});
    await tx.cashRegister.deleteMany({where:{storeId}});
    await tx.product.deleteMany({where:{storeId}});
    await tx.subscriptionPayment.deleteMany({where:{subscription:{storeId}}});
    await tx.subscription.deleteMany({where:{storeId}});
    await tx.user.deleteMany({where:{storeId}});
    await tx.storeSetting.deleteMany({where:{storeId}});
    await tx.store.delete({where:{id:storeId,slug}});
  });
  assert.equal(await db.store.count({where:{id:storeId}}),0);
}
async function checkout(){
  const f=await fixture();
  try{
    const {storeId,slug,product,people}=f;
    const [owner,manager]=people;
    await db.$transaction(async tx=>{
      await identity(tx);
      await tx.product.update({where:{id:product.id},data:{stock:12}});
      await tx.storeSetting.update({where:{storeId},data:{paymentCash:true,paymentUPI:true,paymentCard:true,taxEnabled:false}});
    });
    Object.assign(process.env,{MB_POS_SPLIT_FIXTURE:slug,MB_POS_ISOLATED_DB:'manabusiness_test',
      MB_POS_TEST_CONFIRMED:'yes',ENABLE_POS_TEST_SPLIT_PAYMENTS:'false',OFFLINE_CASH_SYNC_ENABLED:'true'});
    const productId=product.id,items=[{productId,quantity:1}];
    const payments=[{method:'CASH',amount:'20.01'},{method:'UPI',amount:'30.00'},{method:'CARD',amount:'49.99'}];
    const split={requestId:randomUUID(),items,paymentMethod:'SPLIT',payments};
    const submit=(data,user=owner)=>post(user,'pos/sales',data);
    const snapshot=async()=>[
      await db.sale.count({where:{storeId}}),
      await db.payment.count({where:{sale:{storeId}}}),
      await db.stockMovement.count({where:{storeId}}),
      Number((await db.product.findUniqueOrThrow({where:{id:productId}})).stock),
      (await db.storeSetting.findUniqueOrThrow({where:{storeId}})).invoiceCounter
    ];
    const initial=await snapshot();
    const config=()=>post(owner,'pos/config');
    assert.equal((await config()).splitPaymentEnabled,false);
    assert.equal(await submit(split),409);
    process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='true';
    const {splitEnabledForStore}=await import('../dist/services/pos.service.js');
    assert.equal(await splitEnabledForStore(randomUUID()),false);
    assert.equal(await splitEnabledForStore(storeId),true);
    assert.equal((await config()).splitPaymentEnabled,true);
    const allowCard=enabled=>db.$transaction(async tx=>{
      await identity(tx);
      await tx.storeSetting.update({where:{storeId},data:{paymentCard:enabled}});
    });
    await allowCard(false);
    assert.equal(await submit(split),409);
    await allowCard(true);
    console.log('PASS scoped HTTP feature flag and disabled payment rail');
    for(const invalid of [[payments[0],payments[0]],[payments[0],{method:'CARD',amount:'79.999'}],
        [payments[0],{method:'CARD',amount:'0'}]]){
      assert.equal(await submit({...split,payments:invalid}),400);
    }
    assert.equal(await submit({...split,payments:payments.slice(0,2)}),409);
    assert.deepEqual(await snapshot(),initial);
    failAtCommit=true;
    assert.equal(await submit(split),409);
    assert.equal(failAtCommit,false);
    assert.deepEqual(await snapshot(),initial);
    console.log('PASS disabled, wrong shop, duplicate method, precision, zero, mismatch and rollback after insert');
    for(const paymentMethod of ['CASH','UPI','CARD']){
      const body={requestId:randomUUID(),items,paymentMethod};
      assert.equal(await submit(body),201);
      assert.equal(await submit(body),201);
      const row=await db.sale.findFirstOrThrow({where:{storeId,requestId:body.requestId},include:{payments:true}});
      assert.deepEqual(row.payments.map(p=>[p.method,Number(p.amount)]),[[paymentMethod,100]]);
    }
    console.log('PASS single CASH, UPI and CARD with idempotent retry');
    gate=barrier();
    const results=await Promise.all([submit(split),submit({...split,payments:[payments[2],payments[0],{method:'UPI',amount:'30'}]})]);
    assert.equal(gate.pids.size,2);gate=undefined;
    assert.deepEqual(results,[201,201]);
    assert.equal(await submit(split,manager),409);
    assert.equal(await submit({...split,payments:[{method:'CASH',amount:'50'},{method:'CARD',amount:'50'}]}),409);
    const bill=await db.sale.findFirstOrThrow({where:{storeId,requestId:split.requestId},include:{items:true,payments:true}});
    assert.deepEqual(Object.fromEntries(bill.payments.map(p=>[p.method,p.amount.toFixed(2)])),{CASH:'20.01',UPI:'30.00',CARD:'49.99'});
    assert.deepEqual(await snapshot(),[initial[0]+4,initial[1]+6,initial[2]+4,8,initial[4]+4]);
    console.log('PASS concurrent three-way split, one invoice, exact payments, user and amount conflicts');
    const refund={saleId:bill.id,requestId:randomUUID(),refundMethod:'CARD',reason:'Test split reversal',
      items:[{saleItemId:bill.items[0].id,quantity:'1',condition:'RESELLABLE'}]};
    assert.equal(await post(owner,'sales-returns',refund),200);
    const refunds=await db.saleRefund.findMany({where:{saleReturn:{storeId}}});
    assert.deepEqual(Object.fromEntries(refunds.map(r=>[r.method,[r.amount.toFixed(2),r.status]])),
      {CASH:['20.01','COMPLETED'],UPI:['30.00','PENDING'],CARD:['49.99','PENDING']});
    const pair={...split,requestId:randomUUID(),payments:[{method:'CASH',amount:'25'},{method:'UPI',amount:'75'}]};
    assert.equal(await submit(pair),201);
    process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS='false';
    assert.equal(await submit(pair),201);
    assert.equal(await submit({...pair,requestId:randomUUID()}),409);
    console.log('PASS two-way split, replay after disabling, mixed refund settlement states');
    const offline={requestId:randomUUID(),currency:'INR',items:[{...items[0],unitPrice:100}],
      taxRate:0,taxAmount:0,subtotal:100,discountAmount:0,totalAmount:100};
    const sync=data=>post(owner,'pos/sales/offline-sync',data);
    const before=await snapshot();
    assert.equal(await sync({...offline,items:[{...items[0],unitPrice:90}]}),409);
    assert.deepEqual(await snapshot(),before);
    gate=barrier();
    const synced=await Promise.all([sync(offline),sync(offline)]);
    assert.equal(gate.pids.size,2);gate=undefined;
    assert.deepEqual(synced,[200,200]);
    assert.equal(await sync(offline),200);
    assert.equal(await sync({...offline,totalAmount:99}),409);
    assert.deepEqual(await snapshot(),[before[0]+1,before[1]+1,before[2]+1,before[3]-1,before[4]+1]);
    assert.equal(await post(owner,'cash-register/close',{registerId:f.register.id,actualCash:'525.00'}),200);
    console.log('PASS stale price, concurrent offline sync, lost response recovery and exact cash reconciliation');
    const last=await db.$transaction(async tx=>{
      await identity(tx);
      return tx.product.create({data:{storeId,name:'Final unit',stock:1,sellingPrice:100}});
    });
    const lastBill=user=>submit({requestId:randomUUID(),items:[{productId:last.id,quantity:1}],paymentMethod:'CARD'},user);
    gate=barrier();
    const competing=await Promise.all([lastBill(owner),lastBill(manager)]);
    assert.equal(gate.pids.size,2);gate=undefined;
    assert.deepEqual(competing.sort(),[201,400]);
    assert.equal(Number((await db.product.findUniqueOrThrow({where:{id:last.id}})).stock),0);
    assert.equal(await db.stockMovement.count({where:{storeId,productId:last.id}}),1);
    assert.equal(await db.payment.count({where:{sale:{storeId,items:{some:{productId:last.id}}}}}),1);
    console.log('PASS separate requests for last unit, one charge record and one movement');
  }finally{gate=undefined;await cleanup(f);console.log('PASS scoped cleanup')}
}
try{
  if(billing)await checkout();
  else for(const mode of ['same request','different requests','close vs refund']){
    const f=await fixture();
    try{
      const {people,register,sale,storeId,product}=f;
      const body={saleId:sale.id,requestId:randomUUID(),refundMethod:'CASH',reason:'Synthetic race',
        items:[{saleItemId:sale.items[0].id,quantity:'1',condition:'RESELLABLE'}]};
      const close=()=>post(people[1],'cash-register/close',{registerId:register.id,actualCash:'300.00'});
      const refund=(i,payload=body)=>post(people[i],'sales-returns',payload);
      gate=barrier();
      const racingClose=mode==='close vs refund';
      const statuses=await Promise.all([refund(0),racingClose?close():refund(1,mode==='same request'?body:{...body,requestId:randomUUID()})]);
      assert.equal(gate.pids.size,2);
      gate=undefined;
      assert.deepEqual([...statuses].sort(),[200,409]);
      const count=racingClose&&statuses[1]===200?0:1;
      if(count){
        const winner=statuses.indexOf(200);
        const recorded=await db.saleReturn.findFirstOrThrow({where:{storeId}});
        assert.equal(await refund(winner,{...body,requestId:recorded.requestId}),200);
        assert.equal(await post(people[1],'cash-register/close',{registerId:register.id,actualCash:'200.00'}),200);
      }else assert.equal(await refund(0),409);
      assert.equal(await db.saleReturn.count({where:{storeId}}),count);
      assert.equal(await db.saleRefund.count({where:{saleReturn:{storeId}}}),count);
      assert.equal(await db.stockMovement.count({where:{storeId,type:'RETURN'}}),count);
      assert.equal(Number((await db.product.findUniqueOrThrow({where:{id:product.id}})).stock),2+count);
      const drawer=await db.cashRegister.findUniqueOrThrow({where:{id:register.id}});
      assert.equal(drawer.status,'CLOSED');
      assert.equal(Number(drawer.expectedCash),300-100*count);
      assert.equal(Number(drawer.difference),0);
      console.log('PASS',mode,statuses,'refunds',count,'drawer',Number(drawer.expectedCash));
    }finally{gate=undefined;await cleanup(f);console.log('PASS scoped cleanup')}
  }
}catch(error){
  console.error(error.code??error.name,error instanceof assert.AssertionError?error.message.slice(0,140):'',error.stack.split('\n').filter(x=>x.includes('test-return-races')).slice(-2));
  process.exitCode=1;
}finally{
  await new Promise(resolve=>server.close(resolve));
  await db.$disconnect();
}

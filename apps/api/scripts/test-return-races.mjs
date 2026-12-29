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
let gate;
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
      if(gate && options?.isolationLevel==='Serializable')await gate.arrive(pid);
      return fn(tx);
    },options);
  };
  return target[key];
}});
const app=express();
app.use(express.json());
app.use('/api/sales-returns',(await import('../dist/routes/salesReturns.routes.js')).default);
app.use('/api/cash-register',(await import('../dist/routes/cashRegister.routes.js')).default);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/api/';
async function post(user,path,body){
  const token=jwt.sign({userId:user.id,storeId:user.storeId,role:user.role},process.env.JWT_SECRET,
    {issuer:'smart-dukaan-api',audience:'smart-dukaan-app',expiresIn:'2m'});
  const r=await fetch(base+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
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
try{
  for(const mode of ['same request','different requests','close vs refund']){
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
  console.error(error.code??error.name,error.stack.split('\n').filter(x=>x.includes('test-return-races')).slice(-2));
  process.exitCode=1;
}finally{
  await new Promise(resolve=>server.close(resolve));
  await db.$disconnect();
}

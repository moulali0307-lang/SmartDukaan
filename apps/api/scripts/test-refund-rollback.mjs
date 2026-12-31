// Isolated migration clone only. All fixture and return writes share one
// real serializable transaction. The callback must never commit.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../dist/generated/prisma/index.js';

const name=process.env.MB_MERCHANT_PAYMENT_DB??process.env.MB_MIGRATION_CLONE;
assert.match(name, /^(?:mb_migration_[a-f0-9]{24}|mb_mp_rehearsal_[a-f0-9]{12})$/);
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.origin,'null'); // PostgreSQL is a non-HTTP URL.
assert.equal(url.protocol,'postgresql:');
assert.equal(url.host,'127.0.0.1:5432');
assert.equal(url.pathname,'/'+name);
url.search='';
url.hash='';
Object.assign(process.env,{NODE_ENV:'test',DOTENV_CONFIG_PATH:'.env.nonexistent-rehearsal',
  DATABASE_URL:url.href,JWT_SECRET:uid()+uid(),ENABLE_MOCK_PAYMENTS:'false'});
const db=new PrismaClient({adapter:new PrismaPg({connectionString:url.href})});
const storeId=uid(), userId=uid(), saleId=uid(), saleItemId=uid(), productId=uid();
const rollback=new Error('Injected failure after refund writes');
const input={saleId,requestId:uid(),reason:'Synthetic rollback probe',refundMethod:'CARD',
  items:[{saleItemId,quantity:'1',condition:'RESELLABLE'}]};
let returned;
async function identity(tx){
  const [r]=await tx.$queryRaw`SELECT current_database() AS db, host(inet_server_addr()) AS ip, inet_server_port() AS port`;
  assert.deepEqual(r,{db:name,ip:'127.0.0.1',port:5432});
}

// Wrap the real transaction without mocking any model calls.
globalThis.prisma=new Proxy(db,{get(client,key){
  if(key!=='$transaction')return client[key];
  return (fn,options)=>client.$transaction(async tx=>{
    await identity(tx);
    assert.equal(options.isolationLevel,'Serializable');
    const businessDate=getBusinessDate('Asia/Kolkata');
    await tx.store.create({data:{id:storeId,name:storeId,slug:storeId,currency:'INR',country:'India',
      settings:{create:{timezone:'Asia/Kolkata'}}}});
    await tx.user.create({data:{id:userId,storeId,name:userId,email:userId+'@example.invalid',passwordHash:'disabled',role:'OWNER'}});
    await tx.product.create({data:{id:productId,storeId,name:productId,barcode:uid()}});
    const register=await tx.cashRegister.create({data:{storeId,openedById:userId,businessDate,openingCash:200}});
    await tx.sale.create({data:{id:saleId,storeId,userId,invoiceNumber:uid(),subtotal:200,taxAmount:36,taxRate:18,totalAmount:236,
      items:{create:{id:saleItemId,productId,productName:productId,quantity:2,unitPrice:100,lineTotal:200,unitCost:60}},
      payments:{create:[{method:'CASH',amount:156},{method:'CARD',amount:80}]}}});
    const balance=async()=>Number((await calculateCash(tx,storeId,register.id,businessDate,'200',new Date(Date.now()+1))).expectedCash);
    assert.equal(await balance(),356);
    returned=await fn(tx);
    assert.equal(returned.items.length,1);
    assert.equal(returned.refunds.length,2);
    assert.equal(Number(returned.refunds.find(f=>f.method==='CASH').amount),38);
    assert.equal(returned.refunds.find(f=>f.method==='CARD').status,'PENDING');
    assert.equal(await balance(),318);
    assert.equal(Number((await tx.product.findUniqueOrThrow({where:{id:productId}})).stock),1);
    assert.equal(await tx.stockMovement.count({where:{storeId,type:'RETURN'}}),1);
    throw rollback;
  },options);
}});
const {getBusinessDate}=await import('../dist/lib/timezone.js');
const {calculateCash}=await import('../dist/routes/cashRegister.routes.js');
const {createSalesReturn}=await import('../dist/services/salesReturnTransaction.service.js');
try {
  await assert.rejects(createSalesReturn(storeId,userId,input),e=>e===rollback);
  await identity(db);
  for(const [model,ids] of [
    ['saleReturn',[returned.id]],['saleReturnItem',returned.items.map(r=>r.id)],
    ['saleRefund',returned.refunds.map(r=>r.id)],['store',[storeId]],['product',[productId]]
  ])assert.equal(await db[model].count({where:{id:{in:ids}}}),0,model);
  assert.equal(await db.stockMovement.count({where:{storeId}}),0);
  assert.equal(await db.cashRegister.count({where:{storeId}}),0);
  console.log('PASS mixed refund failure before commit, stock, drawer and zero residual rows');
} finally {
  await db.$disconnect();
}

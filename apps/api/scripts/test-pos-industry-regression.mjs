// DB-free regression: exercises compiled service functions with explicit transaction doubles.
import assert from 'node:assert/strict';
import { Prisma } from '../dist/generated/prisma/index.js';
import { getIndustryBillingModes, inspectIndustryCheckout } from '../dist/services/industryCheckout.service.js';
import { allocateSaleBatches } from '../dist/services/industryBatchCheckout.service.js';
import { allocateSaleVariants } from '../dist/services/industryVariantCheckout.service.js';
import { allocateSaleSerials } from '../dist/services/industrySerialCheckout.service.js';
import { resolveCheckoutPrice } from '../dist/services/industryWholesaleCheckout.service.js';
const D = x => new Prisma.Decimal(x);
let count = 0;
async function test(name, fn) {
  await fn();
  console.log('PASS: '+name);
  count++;
}
const storeId='synthetic-store', productId='synthetic-product', saleItemId='synthetic-item';
const store = code => ({businessType:{code,isActive:true}});
const item = (quantity='2', unitPrice='100') => ({
  id:saleItemId,quantity:D(quantity),unitPrice:D(unitPrice),industryAllocations:[],
  sale:{createdAt:new Date('2026-12-28T06:00:00Z'),store:{settings:{timezone:'Asia/Kolkata'}}}
});
const product = (extra={}) => ({
  id:productId,name:'Synthetic Rice',stock:D(10),industryDetails:null,
  industrySerials:[],industryBatches:[],industryVariants:[],...extra
});
function inspectTx(p=product(), s=store('GROCERY')) {
  return {
    store:{findFirst:async q=>{assert.deepEqual(q.where,{id:storeId,status:'ACTIVE'}); return s;}},
    product:{findMany:async q=>{
      assert.equal(q.where.storeId,storeId); assert.equal(q.where.isActive,true);
      assert.deepEqual(q.where.id.in,[productId]); return p ? [p] : [];
    }}
  };
}
const inspect = (tx=inspectTx(), q='2')=>inspectIndustryCheckout(tx,storeId,new Map([[productId,D(q)]]));
for (const [code,expected] of [
  ['RETAIL',['STANDARD']],['GROCERY',['STANDARD','BATCH']],['SUPERMARKET',['STANDARD','BATCH']],
  ['MOBILE',['STANDARD','SERIAL']],['FASHION',['STANDARD','VARIANT']],['WHOLESALE',['STANDARD','WHOLESALE']]
]) await test(code+' mode mapping',()=>assert.deepEqual(getIndustryBillingModes(code),expected));
await test('Standard grocery quantity accepted',async()=>assert.equal((await inspect()).validatedProducts,1));
await test('Fractional quantity accepted',async()=>assert.equal((await inspect(inspectTx(),'1.125')).validatedProducts,1));
for(const [name,tx,q,re] of [
 ['Unavailable store',inspectTx(product(),null),'1',/Store is unavailable/],
 ['Inactive industry',inspectTx(product(),{businessType:{code:'GROCERY',isActive:false}}),'1',/Business type is unavailable/],
 ['Cross-store / unknown product omitted by scoped query',inspectTx(null),'1',/products are unavailable/],
 ['Zero quantity',inspectTx(),'0',/Invalid checkout quantity/],
 ['Quantity precision',inspectTx(),'1.0001',/Maximum three/],
 ['Insufficient stock',inspectTx(),'11',/Insufficient stock/],
 ['Expired batch',inspectTx(product({industryBatches:[{expiryDate:new Date('2000-01-01Z')}]})),'1',/expired batch/],
 ['Required batch',inspectTx(product({industryBatches:[{expiryDate:null}]})),'1',/batch selection required/],
 ['Required serial',inspectTx(product({industrySerials:[{id:'s'}]})),'1',/serial or IMEI/],
 ['Required variant',inspectTx(product({industryVariants:[{id:'v'}]})),'1',/variant selection/],
 ['Specialized checkout guard',inspectTx(product(),store('PHARMACY')),'1',/Specialized checkout/],
 ['Wholesale allocation required',inspectTx(product({industryDetails:{wholesalePrice:D(80),minimumOrderQuantity:D(2)}}),store('WHOLESALE')),'2',/wholesale checkout required/]
]) await test(name,()=>assert.rejects(inspect(tx,q),re));
const base={storeId,productId,saleItemId};
function allocationTx(kind,{sale=item(), rows=[], count=1}={}) {
  const writes=[]; const allocations=[];
  const model={findMany:async q=>{
    assert.equal(q.where.productId,productId); assert.equal(q.where.product.storeId,storeId);
    return rows;
  },updateMany:async q=>{
    assert.equal(q.where.productId,productId); assert.equal(q.where.product.storeId,storeId);
    writes.push(q); return {count};
  }};
  return {writes,allocations,tx:{
    saleItem:{findFirst:async q=>{assert.equal(q.where.sale.storeId,storeId);assert.equal(q.where.productId,productId);return sale;}},
    product:{findFirst:async q=>{assert.equal(q.where.storeId,storeId);return product({industryDetails:null});}},
    [kind]:model,industrySaleAllocation:{create:async q=>{allocations.push(q.data);return q.data;}}
  }};
}
const batch={id:'b1',quantity:D(8),expiryDate:new Date('2027-12-31T00:00:00Z'),batchNumber:'B1'};
const batchInput={...base,selections:[{batchId:'b1',quantity:'2'}]};
await test('Batch decrement and allocation payload',async()=>{
 const f=allocationTx('industryProductBatch',{rows:[batch]});
 const result=await allocateSaleBatches(f.tx,batchInput);
 assert.equal(result.success,true);assert.equal(f.writes[0].data.quantity.decrement.toString(),'2');
 assert.equal(f.writes[0].where.quantity.gte.toString(),'2');assert.equal(f.allocations[0].type,'BATCH');
});
for(const [name,options,input,re] of [
 ['Duplicate batch',{}, {...batchInput,selections:[...batchInput.selections,...batchInput.selections]},/DUPLICATE_BATCH/],
 ['Batch quantity mismatch',{}, {...batchInput,selections:[{batchId:'b1',quantity:'1'}]},/BATCH_QUANTITY_MISMATCH/],
 ['Batch store isolation query',{rows:[]},batchInput,/BATCH_NOT_FOUND/],
 ['Expired batch cannot allocate',{rows:[{...batch,expiryDate:new Date('2026-12-27T00:00:00Z')}]},batchInput,/EXPIRED_BATCH/],
 ['Insufficient batch stock',{rows:[{...batch,quantity:D(1)}]},batchInput,/INSUFFICIENT_BATCH/],
 ['Batch conditional-update conflict',{rows:[batch],count:0},batchInput,/BATCH_STOCK_CONFLICT/],
 ['Already allocated batch',{sale:{...item(),industryAllocations:[{id:'already'}]}},batchInput,/ALREADY_ALLOCATED/]
]) await test(name,async()=>{const f=allocationTx('industryProductBatch',options);await assert.rejects(allocateSaleBatches(f.tx,input),re);assert.equal(f.allocations.length,0);});
const variant={id:'v1',stock:D(8),sellingPrice:D(100),product:{sellingPrice:D(120),unit:'pcs'},variantName:'Blue',size:'M',color:'blue'};
const variantInput={...base,selections:[{variantId:'v1',quantity:'2'}]};
await test('Variant decrement and price lock',async()=>{
 const f=allocationTx('industryProductVariant',{rows:[variant]});
 await allocateSaleVariants(f.tx,variantInput);
 assert.equal(f.writes[0].data.stock.decrement.toString(),'2');
 assert.equal(f.writes[0].where.stock.gte.toString(),'2');
 assert.equal(f.allocations[0].unitPrice.toString(),'100');
});
for(const [name,options,input,re] of [
 ['Duplicate variants',{}, {...variantInput,selections:[...variantInput.selections,...variantInput.selections]},/DUPLICATE_VARIANT/],
 ['Variant price mismatch',{rows:[{...variant,sellingPrice:D(99)}]},variantInput,/VARIANT_PRICE_MISMATCH/],
 ['Variant stock conflict',{rows:[variant],count:0},variantInput,/VARIANT_STOCK_CONFLICT/],
 ['Fractional piece variant',{sale:item('1.5'),rows:[variant]},{...variantInput,selections:[{variantId:'v1',quantity:'1.5'}]},/INVALID_VARIANT_QUANTITY/]
]) await test(name,async()=>{const f=allocationTx('industryProductVariant',options);await assert.rejects(allocateSaleVariants(f.tx,input),re);assert.equal(f.allocations.length,0);});
const serial={id:'s1',serialNumber:'S1',imei:null};
const serialInput={...base,serialIds:['s1']};
await test('Serial availability lock and allocation',async()=>{
 const f=allocationTx('industryProductSerial',{sale:item('1'),rows:[serial]});
 await allocateSaleSerials(f.tx,serialInput);
 assert.equal(f.writes[0].where.status,'AVAILABLE');assert.equal(f.writes[0].data.status,'SOLD');
 assert.equal(f.allocations[0].quantity.toString(),'1');
});
for(const [name,options,input,re] of [
 ['Duplicate serial',{}, {...serialInput,serialIds:['s1','s1']},/INVALID_SERIAL_SELECTION/],
 ['Serial quantity mismatch',{},serialInput,/SERIAL_QUANTITY_MISMATCH/],
 ['Unavailable serial',{sale:item('1'),rows:[]},serialInput,/SERIAL_UNAVAILABLE/],
 ['Serial conditional-update conflict',{sale:item('1'),rows:[serial],count:0},serialInput,/SERIAL_CHECKOUT_CONFLICT/]
]) await test(name,async()=>{const f=allocationTx('industryProductSerial',options);await assert.rejects(allocateSaleSerials(f.tx,input),re);assert.equal(f.allocations.length,0);});
function priceTx(code='WHOLESALE',extra={}){
 return {store:{findFirst:async q=>{assert.equal(q.where.id,storeId);return store(code);}},
 product:{findFirst:async q=>{assert.equal(q.where.storeId,storeId);assert.equal(q.where.id,productId);return product({sellingPrice:D(100),purchasePrice:D(60),unit:'pcs',industryDetails:{wholesalePrice:D(80),minimumOrderQuantity:D(5)},...extra});}}};
}
const price=(q,tx=priceTx())=>resolveCheckoutPrice(tx,{storeId,productId,quantity:D(q)});
await test('Wholesale threshold preserves retail below minimum',async()=>{const r=await price(4);assert.equal(r.unitPrice.toString(),'100');assert.equal(r.lineTotal.toString(),'400');});
await test('Wholesale threshold price and savings',async()=>{const r=await price(5);assert.equal(r.unitPrice.toString(),'80');assert.equal(r.lineTotal.toString(),'400');assert.equal(r.savings.toString(),'100');});
await test('Retail cannot receive wholesale price',async()=>assert.equal((await price(5,priceTx('RETAIL'))).unitPrice.toString(),'100'));
await test('Fractional piece checkout blocked',()=>assert.rejects(price('1.5'),/INVALID_UNIT_QUANTITY/));
await test('Wholesale insufficient stock blocked',()=>assert.rejects(price(11),/INSUFFICIENT_PRODUCT_STOCK/));
console.log('MOCK TRANSACTION SERVICE TESTS PASSED: '+count);
console.log('NO DATABASE CONNECTION REQUIRED; REAL POS HTTP/DB TRANSACTIONS NOT TESTED');

import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../dist/generated/prisma/index.js';

const rehearsal = process.argv.includes('--migration-clone');
const target = rehearsal ? process.env.MB_MIGRATION_CLONE : 'manabusiness_test';
if (rehearsal) assert.match(target, /^mb_migration_[a-f0-9]{24}$/);
const url = new URL(rehearsal ? process.env.DATABASE_URL : parse(readFileSync('.env.test')).DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) &&
  url.protocol==='postgresql:' && url.port==='5432' && url.pathname==='/'+target);
url.hostname='127.0.0.1';
url.search='';
process.env.NODE_ENV='test';
process.env.DATABASE_URL=url.href;
process.env.DOTENV_CONFIG_PATH=rehearsal ? '.env.nonexistent-rehearsal' : '.env.test';
process.env.JWT_SECRET=uid()+uid();
const db=new PrismaClient({adapter:new PrismaPg({connectionString:url.href})});
const rollback=new Error('rollback');
const slug='synthetic-'+uid();
try {
  await db.$transaction(async tx=>{
    const [identity]=await tx.$queryRaw`SELECT current_database() AS db, host(inet_server_addr()) AS ip`;
    assert.equal(identity.db,target);
    assert.equal(identity.ip,'127.0.0.1');
    console.log('Verified loopback',target);
    // Route all service calls through this same rollback-only connection.
    globalThis.prisma=new Proxy(tx,{get(target,key){
      if(key==='$transaction') return async fn=>{
        if(typeof fn==='function') return fn(tx);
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
    const {createSalesReturn}=await import('../dist/services/salesReturnTransaction.service.js');
    const {confirmSalesRefund}=await import('../dist/services/salesRefundConfirmation.service.js');
    const {getDashboardOverview}=await import('../dist/services/dashboard.service.js');
    const {default:router}=await import('../dist/routes/reports.routes.js');
    const {calculateCash}=await import('../dist/routes/cashRegister.routes.js');
    const {getBusinessDate}=await import('../dist/lib/timezone.js');
    const {id:storeId}=await tx.store.create({data:{name:slug,slug,currency:'INR',country:'India',
      settings:{create:{timezone:'Asia/Kolkata'}}}});
    const {id:userId}=await tx.user.create({data:{storeId,name:slug,email:slug+'@example.invalid',passwordHash:'disabled',role:'OWNER'}});
    const {id:productId}=await tx.product.create({data:{storeId,name:slug,barcode:uid()}});
    const businessDate=getBusinessDate('Asia/Kolkata');
    const register=await tx.cashRegister.create({data:{storeId,openedById:userId,businessDate,openingCash:200}});
    const sale=await tx.sale.create({data:{storeId,userId,invoiceNumber:uid(),subtotal:200,taxAmount:36,taxRate:18,totalAmount:236,
      items:{create:{productId,productName:slug,quantity:2,unitPrice:100,lineTotal:200,unitCost:60}},
      payments:{create:[{method:'CASH',amount:156},{method:'CARD',amount:80}]}},include:{items:true}});
    const input={saleId:sale.id,requestId:uid(),reason:'Synthetic return',refundMethod:'CARD',
      items:[{saleItemId:sale.items[0].id,quantity:'1',condition:'RESELLABLE'}]};
    const submit=data=>createSalesReturn(storeId,userId,data);
    await assert.rejects(createSalesReturn(uid(),userId,input),{status:403});
    const result=await submit(input);
    assert.equal((await submit(input)).id,result.id);
    await assert.rejects(submit({...input,reason:'changed'}),{status:409});
    // A competing insert must wait on the uncommitted request key.
    await assert.rejects(db.$transaction(async other=>{
      const [peer]=await other.$queryRaw`SELECT current_database() AS db, host(inet_server_addr()) AS ip`;
      assert.deepEqual(peer,identity);
      await other.$executeRaw`SET LOCAL lock_timeout = '500ms'`;
      await other.$executeRaw`INSERT INTO "SaleReturn"
        (id,"storeId","saleId","userId","returnNumber","requestId","requestHash",
         subtotal,"totalAmount",reason,"updatedAt")
        VALUES (${uid()},${storeId},${sale.id},${userId},${uid()},${input.requestId}::uuid,
          ${result.requestHash},100,118,'synthetic',now())`;
      throw rollback;
    }),e=>e.code==='P2010' && (e.meta?.code??e.meta?.driverAdapterError?.cause?.originalCode)==='55P03');
    console.log('PASS concurrent request insert blocked');
    const card=result.refunds.find(f=>f.method==='CARD');
    assert.equal(Number(card.amount),80);
    assert.equal(card.status,'PENDING');
    assert.equal(Number(result.refunds.find(f=>f.method==='CASH').amount),38);
    assert.equal(Number((await tx.product.findUniqueOrThrow({where:{id:productId}})).stock),1);
    const balance=await calculateCash(tx,storeId,register.id,businessDate,'200',new Date(Date.now()+1));
    assert.equal(Number(balance.expectedCash),318);
    console.log('PASS partial mixed refund, register, stock, replay, conflict and store guard');
    async function report(path){
      const handler=router.stack.find(layer=>layer.route?.path===path).route.stack.at(-1).handle;
      const body=await handler({auth:{storeId,role:'OWNER'},query:{}},{json:v=>v,status(){return this}});
      assert.ok(body.success,path);
      return body.data;
    }
    assert.equal(Number((await report('/sales')).summary.totalSales),118);
    assert.equal(Number((await report('/gst')).summary.salesTax),18);
    assert.equal(Number((await report('/payments')).summary.totalCollections),198);
    const confirm=()=>confirmSalesRefund(storeId,userId,card.id,'synthetic-only');
    await confirm();
    await confirm();
    assert.equal(Number((await report('/payments')).summary.totalCollections),118);
    const profit=(await report('/profit-loss')).summary;
    assert.equal(Number(profit.netSales),100);
    assert.equal(Number(profit.knownCostOfGoods),60);
    assert.equal(Number((await report('/monthly-trends')).trends.at(-1).netSales),100);
    assert.equal((await getDashboardOverview(storeId)).summary.todayRevenue,118);
    console.log('PASS reports, confirmation replay, GST, costs, monthly and dashboard');
    await submit({...input,requestId:uid(),refundMethod:'CASH'});
    await assert.rejects(submit({...input,requestId:uid()}),/quantity|return/i);
    assert.equal(Number((await report('/sales')).summary.totalSales),0);
    await tx.sale.update({where:{id:sale.id},data:{createdAt:new Date(Date.now()-40*86400000)}});
    await tx.sale.create({data:{storeId,userId,invoiceNumber:uid(),status:'VOIDED',subtotal:100,totalAmount:100}});
    const negative=(await report('/sales')).summary;
    assert.equal(Number(negative.totalSales),-236);
    assert.equal(negative.totalOrders,0);
    assert.equal(Number(negative.averageBill),0);
    assert.equal(Number((await report('/monthly-trends')).trends.at(-1).netSales),-200);
    assert.equal((await getDashboardOverview(storeId)).summary.todayRevenue,-236);
    console.log('PASS return-only month, void exclusion and negative dashboard');
    const invoices=await import('../dist/services/salesReturns.service.js');
    const history=await import('../dist/services/salesReturnHistory.service.js');
    assert.equal((await invoices.searchReturnInvoices(storeId,sale.invoiceNumber)).length,1);
    assert.equal((await invoices.getReturnInvoice(storeId,sale.id)).canReturn,false);
    assert.equal((await history.getSalesReturnHistory(storeId)).pagination.total,2);
    assert.equal(await history.getSalesReturnDetails(uid(),result.id),null);
    console.log('PASS invoice lookup, remaining quantity, history and isolation');

    const {createSale,searchProducts}=await import('../dist/services/pos.service.js');
    const product=await tx.product.update({where:{id:productId},data:{sellingPrice:100}});
    assert.equal((await searchProducts(storeId,product.barcode))[0].id,productId);
    assert.equal((await searchProducts(uid(),slug)).length,0);
    const checkout={items:[{productId,quantity:1}],requestId:uid(),discountAmount:0,paymentMethod:'CASH'};
    const snapshot={currency:'INR',items:[{productId,quantity:1,unitPrice:100}],
      subtotal:100,discountAmount:0,taxAmount:0,taxRate:0,totalAmount:100};
    const sync=()=>createSale(storeId,userId,checkout,snapshot);
    assert.equal((await sync()).id,(await sync()).id);
    assert.equal(Number((await tx.product.findUniqueOrThrow({where:{id:productId}})).stock),1);
    console.log('PASS barcode lookup, offline cash sync service and duplicate replay');

    async function post(module,body,path='/',params={}){
      const {default:routes}=await import('../dist/routes/'+module+'.routes.js');
      const handler=routes.stack.find(l=>l.route?.path===path&&l.route.methods.post).route.stack.at(-1).handle;
      let status=200;
      const response=await handler({auth:{storeId,userId,role:'OWNER'},body,params},
        {json:v=>v,status(v){status=v;return this}});
      assert.ok(status<300,module+' '+status);
      return response.data;
    }
    await post('customer',{name:'Synthetic customer'});
    const supplier=await post('supplier',{name:'Synthetic supplier',paymentTerms:30});
    const purchase=await post('purchase',{supplierId:supplier.id,supplierInvoice:uid(),
      items:[{productId,quantity:2,unitCost:50,taxRate:18}]});
    await post('purchase',{},'/:id/receive',{id:purchase.id});
    assert.equal(Number((await tx.product.findUniqueOrThrow({where:{id:productId}})).stock),3);
    const expense={title:'Synthetic expense',category:'OTHER',amount:'2.00',paymentMethod:'CASH',expenseDate:businessDate,requestId:uid()};
    assert.equal((await post('expense',expense)).id,(await post('expense',expense)).id);
    console.log('PASS customer, supplier, purchase receipt, stock and expense replay');

    const {registerStore,loginUser}=await import('../dist/services/auth.service.js');
    const flags={registrationOpen:true,launchEnabled:true,maintenanceMode:false};
    await tx.platformLaunchControl.upsert({where:{id:'GLOBAL'},update:flags,create:{id:'GLOBAL',...flags}});
    const country=await tx.platformCountry.create({data:{name:slug,code:slug,currency:'INR',currencySymbol:'Rs',
      phoneCode:'+91',timezone:'Asia/Kolkata',isEnabled:true,registrationEnabled:true}});
    const state=await tx.platformState.create({data:{countryId:country.id,name:slug,code:slug}});
    const city=await tx.platformCity.create({data:{stateId:state.id,name:slug,code:slug}});
    await tx.businessType.create({data:{code:slug,name:slug,isActive:true,registrationEnabled:true}});
    const price={monthlyPrice:100,yearlyPrice:1000,currency:'INR',isActive:true};
    const plan=await tx.subscriptionPlan.create({data:{code:slug,name:slug,...price,isPublic:true,features:{posBilling:true}}});
    await tx.subscriptionPlanPrice.create({data:{...price,planId:plan.id,countryId:country.id}});
    const credentials={email:'new-'+slug+'@example.invalid',password:uid()};
    const registered=await registerStore({...credentials,storeName:'New '+slug,ownerName:'Test owner',
      countryCode:slug,stateId:state.id,cityId:city.id,businessTypeCode:slug,planCode:slug,billingCycle:'MONTHLY'});
    const login=await loginUser({...credentials,storeSlug:registered.store.slug});
    assert.equal(login.user.id,registered.owner.id);
    assert.equal((await tx.subscription.findFirstOrThrow({where:{storeId:registered.store.id}})).status,'PENDING_AUTHORIZATION');
    console.log('PASS registration, login and pending subscription');
    const {requireSuperAdmin}=await import('../dist/middleware/platformAuth.middleware.js');
    const {authorize}=await import('../dist/middleware/auth.middleware.js');
    function check(handler,req,expected){
      let outcome;
      handler(req,{status(v){outcome=v;return this},json(){}},()=>{outcome=200});
      assert.equal(outcome,expected);
    }
    check(requireSuperAdmin,{},401);
    check(requireSuperAdmin,{platformAuth:{role:'SUPPORT'}},403);
    check(requireSuperAdmin,{platformAuth:{role:'SUPER_ADMIN'}},200);
    check(authorize('OWNER','MANAGER'),{auth:{role:'STAFF'}},403);
    console.log('PASS staff and Super Admin middleware');
    throw rollback;
  },{isolationLevel:'Serializable',timeout:30000});
} catch(e) {
  if(e!==rollback){
    console.error(e.code??e.name,e.meta?.code,e.stack.split('\n').find(l=>l.includes('test-return')));
    process.exitCode=1;
  } else {
    assert.equal(await db.store.count({where:{slug}}),0);
    console.log('PASS full return, over-return guard and rollback');
  }
} finally {await db.$disconnect()}

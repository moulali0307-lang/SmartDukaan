import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
Object.assign(process.env,{NODE_ENV:'test',DOTENV_CONFIG_PATH:'.env.nonexistent-plans',JWT_SECRET:randomUUID()+randomUUID()});
let country,existing,selected,shops,users;
const count={count:()=>0};
const save=({data})=>selected={id:'fixture',...data};
const tx={
  store:{findUnique:()=>({country:country.name,currency:country.currency,status:'ACTIVE'})},
  platformCountry:{findFirst:({where})=>where.name===country.name&&where.currency===country.currency?country:null},
  subscriptionPlanPrice:{findFirst:({where})=>where.countryId===country.id&&where.currency===country.currency&&
    where.plan.code==='BASIC'&&where.isActive&&where.plan.isPublic&&where.plan.isActive?
    {...country,plan:{id:'basic',includedUsers:2,includedShops:1,features:{expenses:false}}}:null},
  subscription:{findUnique:()=>existing,create:save,update:save},
  subscriptionEvent:{create:()=>{}},subscriptionPayment:count,subscriptionMandate:count,subscriptionAddon:count,
  businessOrganization:{findUnique:()=>({shops:shops.map(id=>({id}))})},
  user:{count:({where})=>where.isActive&&where.storeId.in.includes('shop')?users:0}
};
globalThis.prisma={$transaction:fn=>fn(tx)};
const router=(await import('../dist/routes/subscription.routes.js')).default;
const select=router.stack.find(l=>l.route?.path==='/select').route.stack.at(-1).handle;
const {getBusinessDate}=await import('../dist/lib/timezone.js');
const instant=new Date('2026-12-29T01:00:00Z');
assert.equal(getBusinessDate('Asia/Kolkata',instant),'2026-12-29');
assert.equal(getBusinessDate('America/New_York',instant),'2026-12-28');
async function attempt(billingCycle,expected){
  selected=null;
  const result=await select({auth:{storeId:'shop',userId:'owner'},body:{planCode:'BASIC',billingCycle}},
    {status:code=>({json:body=>({code,body})})});
  assert.equal(result.code,expected);
  if(expected===409){
    assert.match(result.body.message,/exceed/);
    assert.equal(selected,null);
  }else{
    assert.equal(result.body.data.checkoutAvailable,false);
    assert.equal(selected.agreedPrice,billingCycle==='MONTHLY'?country.monthlyPrice:country.yearlyPrice);
    assert.equal(selected.billingCountryId,country.id);
    assert.equal(selected.userLimit,2);
    assert.equal(selected.shopLimit,1);
    assert.equal(selected.featureSnapshot.expenses,false);
  }
}
for(country of [{id:'IN',name:'India',currency:'INR',monthlyPrice:210,yearlyPrice:2100},
  {id:'US',name:'United States',currency:'USD',monthlyPrice:17,yearlyPrice:170}]){
  for(existing of [null,{id:'pending',status:'PENDING_AUTHORIZATION'}]){
    shops=['shop'];users=2;
    await attempt('MONTHLY',201);await attempt('YEARLY',201);
    users=3;await attempt('YEARLY',409);
    shops.push('second');users=2;await attempt('MONTHLY',409);
  }
}
console.log('PASS 16 first and pending plan cases, country pricing, capacity and timezone rollover');

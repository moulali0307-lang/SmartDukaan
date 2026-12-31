// In-memory service doubles only. No real database or payment transport.
import assert from 'node:assert/strict';
import {Prisma} from '../dist/generated/prisma/index.js';
Object.assign(process.env,{NODE_ENV:'test',ENABLE_MOCK_PAYMENTS:'true',
  SUBSCRIPTION_FEATURE_ENFORCEMENT:'true',DOTENV_CONFIG_PATH:'.env.nonexistent-fixtures'});
const price=n=>new Prisma.Decimal(n);
const owner={userId:'owner',storeId:'fixture',consentAccepted:true};
let sub,mandate,users,payment;
const update=target=>({data})=>{Object.assign(target(),data);return {count:1}};
const tx={
  $queryRaw:()=>[{database:'manabusiness_test'}],
  subscription:{findUnique:()=>sub,update:update(()=>sub),updateMany:update(()=>sub)},
  user:{findFirst:()=>({id:owner.userId}),count:()=>users},
  subscriptionMandate:{
    findFirst:()=>mandate,findMany:()=>sub.mandates,
    create:({data})=>{
      mandate={...data,id:'mandate',consents:[],verifications:[]};
      sub.mandates.push(mandate);return mandate;
    },update:update(()=>mandate),updateMany:update(()=>mandate)
  },
  subscriptionConsent:{create:({data})=>mandate.consents.push({...data,id:'consent',verificationAmount:price(data.verificationAmount)}),
    updateMany:update(()=>mandate.consents[0])},
  subscriptionVerification:{create:({data})=>mandate.verifications.push({...data,id:'verify',amount:price(data.amount)}),findFirst:()=>null},
  subscriptionPayment:{findUnique:()=>payment,create:({data})=>payment={id:'payment',...data}},
  subscriptionEvent:{create:()=>({})}
};
globalThis.prisma={...tx,$transaction:fn=>fn(tx)};
const {activateMockTrial}=await import('../dist/services/mockTrial.service.js');
const {cancelMockAutopay}=await import('../dist/services/mockAutopayCancellation.service.js');
const {renewMockSubscription:renew}=await import('../dist/services/mockSubscriptionRenewal.service.js');
const {calculateTransition}=await import('../dist/services/subscriptionExpiry.service.js');
const {assertUserCapacity,getEntitlements,featureFor}=await import('../dist/services/planEntitlements.service.js');
for(const scenario of ['CANCEL','FAILED','SUCCESS']){
  payment=mandate=null;
  sub={id:'sub',storeId:owner.storeId,status:'PENDING_AUTHORIZATION',currency:'INR',agreedPrice:price(240),
    billingCycle:'MONTHLY',store:{status:'ACTIVE',country:'India',currency:'INR'},mandates:[],
    userLimit:2,shopLimit:1,featureSnapshot:{advancedReports:true,expenses:false},plan:{graceDays:2}};
  await assert.rejects(activateMockTrial({...owner,consentAccepted:false}),/CUSTOMER_CONSENT_REQUIRED/);
  assert.equal((await activateMockTrial(owner)).realMoneyCollected,false);
  assert.ok(sub.autoRenew&&sub.status==='TRIAL'&&mandate.firstChargeAt>=sub.trialEndsAt);
  assert.equal(sub.trialEndsAt-sub.trialStartedAt,14*86400000);
  if(scenario==='CANCEL'){
    users=1;await assertUserCapacity(tx,owner.storeId);
    users=2;await assert.rejects(assertUserCapacity(tx,owner.storeId),/SUBSCRIPTION_USER_LIMIT/);
    const e=await getEntitlements(owner.storeId,tx);
    assert.ok(e.eligible&&e.shopLimit===1);
    assert.equal(e.features[featureFor('/api/reports/profit-loss','GET')],true);
    assert.equal(e.features[featureFor('/api/expenses','POST')],false);
    assert.equal(featureFor('/api/cash-register/close','POST'),undefined);
    const grace=calculateTransition(sub,sub.trialEndsAt);
    assert.equal(grace.status,'GRACE_PERIOD');
    assert.equal(calculateTransition({...sub,...grace},grace.graceEndsAt).status,'EXPIRED');
    await cancelMockAutopay(owner);
    assert.equal((await cancelMockAutopay(owner)).alreadyCancelled,true);
    assert.ok(!sub.autoRenew&&mandate.cancelledAt&&mandate.consents[0].withdrawnAt&&sub.status==='TRIAL');
    await assert.rejects(renew({...owner,scenario:'SUCCESS'}),/AUTOPAY_DISABLED/);
  }else{
    await assert.rejects(renew({...owner,scenario}),/RENEWAL_NOT_DUE/);
    sub.trialEndsAt=mandate.nextChargeAt=mandate.firstChargeAt=new Date(Date.now()-100);
    await renew({...owner,scenario});
    assert.equal(payment.status,scenario==='SUCCESS'?'PAID':'FAILED');
    assert.equal(sub.status,scenario==='SUCCESS'?'ACTIVE':'EXPIRED');
    assert.equal(sub.autoRenew,scenario==='SUCCESS');
  }
  console.log('PASS simulated mandate',scenario);
}

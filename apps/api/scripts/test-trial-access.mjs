// In-memory service contract only. No credentials, provider or database.
import assert from "node:assert/strict"
process.env.NODE_ENV="test"
process.env.DOTENV_CONFIG_PATH=".env.nonexistent-certification"
const past=new Date(Date.now()-60000)
const day=86400000
const amount={equals:n=>n===1,greaterThan:n=>n<1}
let subscription,mandate,events=0
const tx={
  subscription:{
    findUnique:async()=>subscription,
    updateMany:async({data})=>{Object.assign(subscription,data);return {count:1}}
  },
  user:{findFirst:async()=>({id:"owner"})},
  subscriptionVerification:{findFirst:async()=>null},
  subscriptionMandate:{findFirst:async({include})=>{
    assert.equal(include.consents.where.trialDays,14)
    assert.equal(include.verifications.where.amount,1)
    assert.equal(include.verifications.where.status,"CAPTURED")
    return mandate
  }},
  subscriptionEvent:{create:async()=>events++}
}
globalThis.prisma={...tx,$transaction:fn=>fn(tx)}
const {activateVerifiedTrial}=await import("../dist/services/trialActivation.service.js")
const {getMandatorySubscriptionAccess}=await import("../dist/services/subscriptionGate.service.js")
const activate=()=>activateVerifiedTrial("sub","mandate")
const access=async()=> (await getMandatorySubscriptionAccess("store")).allowed
for(const billingCycle of ["MONTHLY","YEARLY"]){
  mandate={billingCycle,authorizedAt:past,authorizedAmount:amount,gatewayMode:"TEST",
    gatewaySubscriptionId:"synthetic",currency:"INR",firstChargeAt:past,
    verifications:[{verifiedAt:past,gatewayPaymentId:"synthetic",currency:"INR",amount}],
    consents:[{acceptedAt:past,trialDays:14,recurringAmount:amount,userId:"owner"}]}
  subscription={status:"PENDING_AUTHORIZATION",agreedPrice:1,billingCycle,currency:"INR",
    store:{status:"ACTIVE",country:"India",currency:"INR"},mandates:[mandate],payments:[]}
  assert.equal(await access(),false)
  await assert.rejects(activate(),/FIRST_CHARGE_SCHEDULE_INVALID/)
  mandate.firstChargeAt=new Date(Date.now()+15*day)
  mandate.cancelledAt=past
  await assert.rejects(activate(),/AUTOPAY_AUTHORIZATION_REQUIRED/)
  mandate.cancelledAt=null
  const trial=await activate()
  assert.equal(trial.trialEndsAt-trial.trialStartedAt,14*day)
  assert.equal((await activate()).alreadyActivated,true)
  assert.equal(await access(),true)
  process.env.NODE_ENV="production"
  assert.equal(await access(),false)
  process.env.NODE_ENV="test"
  subscription.trialEndsAt=new Date()
  assert.equal(await access(),false)
  subscription.status="CANCELLED"
  assert.equal(await access(),false)
  console.log("PASS",billingCycle,"14-day trial, replay, expiry, cancellation and test-mode isolation")
}
assert.equal(events,2)

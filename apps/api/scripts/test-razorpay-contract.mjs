// Synthetic transport only. No provider request or database connection is permitted.
import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
const secret=()=>randomBytes(32).toString('hex');
const key=secret(),webhookKey=secret();
Object.assign(process.env,{NODE_ENV:'test',DOTENV_CONFIG_PATH:'.env.nonexistent-certification',
  ENABLE_RAZORPAY_TEST_ORDERS:'true',ENABLE_PROVIDER_PAYMENT_VERIFICATION:'true',
  ENABLE_PROVIDER_WEBHOOK_INBOX:'true',ENABLE_PROVIDER_WEBHOOK_RECONCILIATION:'false',
  RENDER:'true',STAGING_LOCKDOWN:'false',RAZORPAY_KEY_ID:'rzp_test_'+secret().slice(0,14),
  RAZORPAY_KEY_SECRET:key,RAZORPAY_WEBHOOK_SECRET:webhookKey});
let dbAttempts=0;
globalThis.prisma={$transaction:async()=>{dbAttempts++;throw Error('No persistence in this test')}};
const nativeFetch=globalThis.fetch;
const id=randomUUID().replaceAll('-','');
const order={id:'order_'+id,receipt:'MBT-'+id,amount:12000,currency:'INR',status:'paid'};
const payment={id:'pay_'+id,order_id:order.id,amount:order.amount,currency:'INR',
  status:'captured',captured:true,amount_refunded:0};
const sign=(k,v)=>createHmac('sha256',k).update(v).digest('hex');
let capture=payment,calls=0;
globalThis.fetch=async(url,options)=>{
  calls++;
  assert.equal(options.redirect,'error');
  const base='https://api.razorpay.com/v1/';
  if(url===base+'orders'&&options.method==='POST'){
    assert.deepEqual(JSON.parse(options.body),{amount:order.amount,currency:'INR',receipt:order.receipt});
    return Response.json({...order,status:'created'});
  }
  assert.equal(options.method,'GET');
  if(url===base+'orders/'+order.id)return Response.json(order);
  if(url===base+'payments/'+payment.id)return Response.json(capture);
  throw Error('Unexpected gateway request');
};
const gateway=await import('../dist/services/razorpayGateway.service.js');
const {verifyProviderTestPayment,validateProviderTestWebhook}=await import('../dist/services/providerPaymentVerification.service.js');
const input={amountMinor:order.amount,receipt:order.receipt,currency:'INR'};
assert.equal((await gateway.createRazorpayTestOrder(input)).id,order.id);
const checkout={...input,orderId:order.id,paymentId:payment.id,signature:sign(key,order.id+'|'+payment.id)};
await assert.rejects(verifyProviderTestPayment({...checkout,signature:secret()}),/INVALID_CHECKOUT_SIGNATURE/);
assert.equal(calls,1);
const verified=await verifyProviderTestPayment(checkout);
assert.equal(verified.providerResponseValidated,true);
assert.equal(verified.subscriptionActivationAllowed,false);
for(const change of [{amount:99},{currency:'USD'},{captured:false},{order_id:'order_wrongorder'},{amount_refunded:1}]){
  capture={...payment,...change};
  await assert.rejects(verifyProviderTestPayment(checkout),/PROVIDER_CAPTURE_MISMATCH/);
}
console.log('PASS synthetic order creation, checkout signature, captured payment and mismatches');
const event={entity:'event',event:'payment.captured',payload:{payment:{entity:payment}}};
function signed(value){
  const rawBody=Buffer.from(JSON.stringify(value));
  return {rawBody,eventId:'evt_'+id,signature:sign(webhookKey,rawBody)};
}
const valid=signed(event);
const result=validateProviderTestWebhook(valid);
assert.equal(result.signatureVerified,true);
assert.equal(result.subscriptionActivationAllowed,false);
assert.equal(result.payloadHash,validateProviderTestWebhook(valid).payloadHash);
assert.throws(()=>validateProviderTestWebhook({...valid,rawBody:Buffer.concat([valid.rawBody,Buffer.from(' ')])}),/SIGNATURE/);
assert.throws(()=>validateProviderTestWebhook(signed({...event,event:'payment.failed'})),/STATUS_MISMATCH/);
assert.throws(()=>validateProviderTestWebhook(signed({...event,event:'order.paid'})),/ORDER_MISMATCH/);
const failed=change=>signed({...event,event:'payment.failed',payload:{payment:{entity:{
  ...payment,status:'failed',captured:false,...change
}}}});
const failure=validateProviderTestWebhook(failed({}));
assert.equal(failure.subscriptionActivationAllowed,false);
for(const change of [{captured:true},{amount_refunded:1}]){
  assert.throws(()=>validateProviderTestWebhook(failed(change)),/STATUS_MISMATCH/);
}
const {assertMatchingWebhook}=await import('../dist/services/providerWebhookInbox.service.js');
const previous={payloadHash:result.payloadHash,eventType:result.eventType,gatewayPaymentId:result.paymentId};
assertMatchingWebhook(previous,validateProviderTestWebhook(valid));
for(const change of [{payloadHash:failure.payloadHash},{eventType:'payment.failed'},{gatewayPaymentId:null}]){
  assert.throws(()=>assertMatchingWebhook({...previous,...change},result),/PAYLOAD_CONFLICT/);
}
console.log('PASS duplicate event comparison and contradictory failure rejection');
console.log('PASS signed webhook, raw-body tamper and inconsistent events');
const app=(await import('../dist/app.js')).default;
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
try{
  async function send(expected,headers={},body=valid.rawBody){
    const response=await nativeFetch('http://127.0.0.1:'+server.address().port+'/api/webhooks/razorpay-test',{
      method:'POST',redirect:'error',headers:{'content-type':'application/json','x-razorpay-event-id':valid.eventId,
        'x-razorpay-signature':valid.signature,...headers},body,signal:AbortSignal.timeout(5000)});
    assert.equal(response.status,expected);await response.text();
  }
  await send(404,{'x-forwarded-for':'192.0.2.1'});
  await send(404,{'x-forwarded-for':''});
  await send(415,{'content-type':'text/plain'});
  await send(400,{'x-razorpay-signature':'invalid'});
  await send(413,{},Buffer.alloc(262145));
  await send(503,{'x-razorpay-signature':secret()});
  assert.equal(dbAttempts,0);
  await send(503);
  assert.equal(dbAttempts,1);
  process.env.NODE_ENV='production';
  await send(404);
  await assert.rejects(gateway.createRazorpayTestOrder(input),/TEST_ORDER_ENVIRONMENT_BLOCKED/);
  console.log('PASS loopback, size, headers, failed persistence and production disablement');
}finally{await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch}

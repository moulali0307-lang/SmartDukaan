import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';

// Same restricted database as the provider suite. Never load .env or call a gateway.
const url=new URL(process.env.DATABASE_URL);
assert.ok(url.protocol==='postgresql:' && url.host==='127.0.0.1:5432' &&
  url.pathname==='/manabusiness_payment_test' && url.username==='mb_payment_runtime' &&
  /^[a-f0-9]{64}$/i.test(url.password) && !url.search && !url.hash);
const random=()=>randomBytes(16).toString('hex');
const key=random();
Object.assign(process.env,{NODE_ENV:'test',DOTENV_CONFIG_PATH:'.env.nonexistent-inbox',
  RAZORPAY_KEY_ID:'rzp_test_'+random().slice(0,14),RAZORPAY_KEY_SECRET:random(),RAZORPAY_WEBHOOK_SECRET:key});
for(const f of ['PROVIDER_WEBHOOK_INBOX','PROVIDER_WEBHOOK_RECONCILIATION','MERCHANT_TEST_EXECUTION',
  'RAZORPAY_TEST_ORDERS','PROVIDER_PAYMENT_VERIFICATION','PROVIDER_SUBSCRIPTION_ACTIVATION',
  'PROVIDER_API_RECONCILIATION'])process.env['ENABLE_'+f]='true';
let requests=0;
globalThis.fetch=async()=>{requests++;throw Error('Network disabled')};
const {prisma}=await import('../dist/lib/prisma.js');
const {receiveProviderTestWebhook:receive}=await import('../dist/services/providerWebhookInbox.service.js');
const {reconcileSignedProviderTestWebhook:processEvent}=await import('../dist/services/providerWebhookReconciliation.service.js');
function fixture(){
  const entity={id:'pay_'+random(),order_id:'order_'+random(),currency:'INR',amount:15000,
    status:'failed',captured:false,amount_refunded:0};
  const rawBody=Buffer.from(JSON.stringify({entity:'event',event:'payment.failed',payload:{payment:{entity}}}));
  return {eventId:'evt_'+random(),rawBody,signature:createHmac('sha256',key).update(rawBody).digest('hex')};
}
async function identity(){
  const [r]=await prisma.$queryRaw`SELECT current_database() AS db,current_user AS role,host(inet_server_addr()) AS ip,
    inet_server_port() AS port,has_database_privilege(current_user,'manabusiness','CONNECT') AS main_access`;
  assert.ok(r.db===url.pathname.slice(1)&&r.role===url.username&&r.ip===url.hostname&&r.port===5432&&r.main_access===false);
}
try{
  await identity();
  const event=fixture();
  const race=await Promise.all([receive(event),receive(event)]);
  assert.equal(race[0].inboxId,race[1].inboxId);
  assert.equal(race.filter(r=>!r.reused).length,1);
  await prisma.$disconnect();
  await identity();
  const stored=await receive(event);
  assert.ok(stored.reused&&stored.inboxId===race[0].inboxId);
  await assert.rejects(receive({...event,eventId:'evt_'+random()}),/WEBHOOK_PAYLOAD_REPLAY/);
  await assert.rejects(receive({...fixture(),eventId:event.eventId}),/WEBHOOK_EVENT_PAYLOAD_CONFLICT/);
  const where={id:stored.inboxId};
  const row=()=>prisma.paymentWebhookEvent.findUniqueOrThrow({where});
  const mark=async data=>prisma.paymentWebhookEvent.update({where,data});
  await mark({status:'PROCESSING',attempts:1});
  await assert.rejects(processEvent(event),/WEBHOOK_PROCESSING/);
  await mark({updatedAt:new Date(Date.now()-180000)});
  assert.equal((await processEvent(event)).reconciled,true);
  assert.equal((await row()).status,'PROCESSED');
  await processEvent(event);
  assert.equal((await row()).attempts,2);
  const retry=fixture();
  const saved=await receive(retry);
  await prisma.paymentWebhookEvent.update({where:{id:saved.inboxId},data:{status:'FAILED',attempts:1,failureReason:'RECONCILIATION_REQUIRED'}});
  await processEvent(retry);
  const recovered=await prisma.paymentWebhookEvent.findUniqueOrThrow({where:{id:saved.inboxId}});
  assert.ok(recovered.status==='PROCESSED'&&recovered.attempts===2&&!recovered.failureReason);
  assert.equal(requests,0);
  console.log('PASS concurrent inbox insert, reconnect, changed payload, replay, leases and failed retry. No gateway calls.');
}finally{await prisma.$disconnect()}

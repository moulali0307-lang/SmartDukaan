import React from 'react';
import {createRoot} from 'react-dom/client';
import {beginCheckout,getPendingCheckout,acknowledgeConfirmedSale} from '../src/services/checkoutJournal';
import {createOfflineDraft,getOfflineDrafts,deleteOfflineDraft} from '../src/services/offline/offlineSales';
import {queueOfflineCashSale,getOfflineCashSales,updateOfflineCashStatus} from '../src/services/offline/offlineCashQueue';
import {cacheProducts,searchCachedProducts} from '../src/services/offline/productCache';
import {synchronizeOfflineCashSales} from '../src/services/offline/offlineCashSync';
import {saveAccessToken} from '../src/services/api';
import ReceiptActions from '../src/components/billing/ReceiptActions';

const nativeFetch=window.fetch.bind(window);
const resultPath='/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce');
const log:string[]=[];
const assert=(ok:unknown,msg='assertion failed')=>{if(!ok)throw Error(msg);};
const equal=(a:unknown,b:unknown)=>assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify(a)+' != '+JSON.stringify(b));
const reject=async(fn:()=>Promise<unknown>)=>{let rejected=false;try{await fn();}catch{rejected=true;}assert(rejected,'expected rejection');};
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn:()=>unknown){for(let i=0;i<200;i++){const result=fn();if(result)return result;await sleep(50);}throw Error('UI wait timed out');}
async function test(name:string,fn:()=>unknown){await fn();log.push('PASS: '+name);}
const a='synthetic-store-a',b='synthetic-store-b',u='synthetic-user-a',v='synthetic-user-b';
const input=(storeId=a,userId=u)=>({requestId:crypto.randomUUID(),storeId,userId,currency:'INR',items:[{productId:'synthetic-product',name:'Rice <test>',quantity:2,unitPrice:100}],discountAmount:10,taxRate:18});
let profile={id:u,store:{id:a,name:'Synthetic Shop',currency:'INR',gstin:null}};
let syncMode='success',posts=0;
const seen:string[]=[];
window.fetch=async (request,options)=>{
 const path=new URL(typeof request==='string'?request:request instanceof URL?request.href:request.url,location.origin).pathname;
 if(path==='/api/auth/me')return Response.json({success:true,data:profile});
 if(path==='/api/pos/sales/offline-sync'){
  posts++;const p=JSON.parse(String(options?.body));seen.push(p.requestId);
  if(syncMode==='network')throw Error('synthetic network failure');
  if(syncMode==='conflict')return Response.json({success:false,message:'Price changed'},{status:409});
  if(syncMode==='uncertain')return Response.json({success:true,data:{requestId:'wrong',status:'SYNCED',serverSaleId:'x',invoiceNumber:'x',totalAmount:p.totalAmount}});
  return Response.json({success:true,data:{requestId:p.requestId,status:'SYNCED',serverSaleId:'synthetic-sale',invoiceNumber:'TEST-0001',totalAmount:p.totalAmount}});
 }
 throw Error('Unexpected external request blocked: '+path);
};
try{
 assert(location.hostname==='127.0.0.1' && navigator.locks && indexedDB && isSecureContext,'local browser guard');
 saveAccessToken('synthetic-browser-token');
 await test('Actual browser Web Locks serialize checkout journal',async()=>{
  const first=crypto.randomUUID(),second=crypto.randomUUID();
  const results=await Promise.allSettled([beginCheckout(a,u,first),beginCheckout(a,v,second)]);
  equal(results.filter(x=>x.status==='fulfilled').length,1);
  const pending=getPendingCheckout(a)!;
  await reject(()=>acknowledgeConfirmedSale(a,'wrong',pending.requestId));
  equal(getPendingCheckout(a)?.requestId,pending.requestId);
  equal(getPendingCheckout(b),null);
  await acknowledgeConfirmedSale(a,pending.userId,pending.requestId);
  equal(getPendingCheckout(a),null);
 });
 await test('IndexedDB draft scoped to owner and duplicate ID blocked',async()=>{
  const d=await createOfflineDraft(a,u,[{productId:'p',quantity:2}]);
  equal((await getOfflineDrafts(a,u)).length,1);equal((await getOfflineDrafts(a,v)).length,0);
  await reject(()=>createOfflineDraft(a,u,d.items,d.id));
  await reject(()=>deleteOfflineDraft(b,u,d.id));await deleteOfflineDraft(a,u,d.id);
  equal((await getOfflineDrafts(a,u)).length,0);
 });
 await test('IndexedDB product cache and barcode search are account scoped',async()=>{
  await cacheProducts(a,u,[{id:'p',name:'Rice',sku:'RICE',barcode:'8901234',sellingPrice:100,stock:10,unit:'pcs'}]);
  equal((await searchCachedProducts(a,u,'8901234')).map(x=>x.id),['p']);
  equal((await searchCachedProducts(b,u,'8901234')).length,0);
  equal((await searchCachedProducts(a,v,'rice')).length,0);
 });
 await test('Offline queue exact totals, duplicate ID, cross-user update guard',async()=>{
  const i=input(),q=await queueOfflineCashSale(i);
  equal(q.totalAmount,224.2);equal(q.taxAmount,34.2);
  await reject(()=>queueOfflineCashSale(i));equal((await getOfflineCashSales(a,v)).length,0);
  await reject(()=>updateOfflineCashStatus(a,v,q.requestId,'SYNCING'));
  equal((await getOfflineCashSales(a,u))[0].status,'PENDING');
  await reject(()=>updateOfflineCashStatus(a,u,q.requestId,'SYNCED',{serverSaleId:'x',invoiceNumber:'x'}));
 });
 await test('Wrong authenticated profile leaves queue pending and makes no sale request',async()=>{
  profile={...profile,id:v};const before=posts;
  await synchronizeOfflineCashSales(a,u);equal(posts,before);
  equal((await getOfflineCashSales(a,u))[0].status,'PENDING');
  profile={...profile,id:u,store:{...profile.store,id:b}};
  await synchronizeOfflineCashSales(a,u);equal(posts,before);
  profile={...profile,store:{...profile.store,id:a}};
 });
 await test('Reconnect sync marks original request once and prevents duplicate post',async()=>{
  const q=(await getOfflineCashSales(a,u))[0],before=posts;
  await Promise.all([synchronizeOfflineCashSales(a,u),synchronizeOfflineCashSales(a,u)]);
  equal(posts,before+1);equal(seen.at(-1),q.requestId);equal((await getOfflineCashSales(a,u))[0].status,'SYNCED');
  await synchronizeOfflineCashSales(a,u);equal(posts,before+1);
 });
 await test('Network failure retains original pending request; immediate retry throttled',async()=>{
  const q=await queueOfflineCashSale(input());syncMode='network';const before=posts;
  await synchronizeOfflineCashSales(a,u);
  const saved=(await getOfflineCashSales(a,u)).find(x=>x.requestId===q.requestId)!;
  equal(saved.status,'PENDING');equal(saved.attempts,1);equal(posts,before+1);
  await synchronizeOfflineCashSales(a,u);equal(posts,before+1);
 });
 await test('Price conflict requires review and does not mark paid',async()=>{
  profile={...profile,id:v};const q=await queueOfflineCashSale(input(a,v));syncMode='conflict';
  await synchronizeOfflineCashSales(a,v);equal((await getOfflineCashSales(a,v)).find(x=>x.requestId===q.requestId)?.status,'REVIEW_REQUIRED');
  const before=posts;await synchronizeOfflineCashSales(a,v);equal(posts,before);
 });
 await test('Mismatched server receipt leaves transaction pending',async()=>{
  profile={...profile,store:{...profile.store,id:b}};const q=await queueOfflineCashSale(input(b,v));syncMode='uncertain';
  await synchronizeOfflineCashSales(b,v);equal((await getOfflineCashSales(b,v)).find(x=>x.requestId===q.requestId)?.status,'PENDING');
 });
 profile={id:u,store:{id:a,name:'Synthetic Shop',currency:'INR',gstin:null}};
 const host=document.getElementById('root')!;
 const root=createRoot(host);
 const receipt={currency:'INR',invoiceNumber:'TEST-0001',customerPhone:'+910000000000',items:[{productName:'Rice <test>',quantity:2,unit:'pcs',unitPrice:100,lineTotal:200}],subtotal:200,discountAmount:10,taxAmount:34.2,totalAmount:224.2,payments:[{method:'CASH',amount:100},{method:'UPI',amount:124.2}]};
 let share='',printDoc:Document|null=null,printCount=0;
 window.open=((url?:string|URL)=>{
  if(url){share=String(url);return null;}
  printDoc=document.implementation.createHTMLDocument('Synthetic print');
  return {document:printDoc,opener:null,focus(){},print(){printCount++;}} as unknown as Window;
 }) as typeof window.open;
 root.render(<ReceiptActions receipt={receipt}/>);
 const button=(label:string)=>Array.from(host.querySelectorAll('button')).find(x=>x.textContent?.includes(label))!;
 await test('Actual receipt renders with synthetic shop branding',async()=>{
  await waitFor(()=>host.textContent?.includes('Synthetic Shop'));
  assert(host.textContent?.includes('TEST-0001'));
 });
 await test('58mm, 80mm and A4 receipt print documents include payments and escaped product text',()=>{
  for(const label of ['Print 58 mm','Print 80 mm','Print A4']){
   button(label).click();assert(printDoc?.body.textContent?.includes('Rice <test>'));assert(printDoc?.body.textContent?.includes('UPI'));
  }
  equal(printCount,3);
 });
 await test('WhatsApp URL encodes invoice and payment breakdown; no message sent',()=>{
  button('Share on WhatsApp').click();
  const link=new URL(share);equal(link.hostname,'wa.me');
  const msg=link.searchParams.get('text')??'';assert(msg.includes('TEST-0001')&&msg.includes('CASH')&&msg.includes('UPI'));
 });
 await test('PDF invoice generated as PDF blob (download intercepted)',async()=>{
  let blob:Blob|undefined;
  const oldCreate=URL.createObjectURL.bind(URL),oldClick=HTMLAnchorElement.prototype.click,oldDispatch=HTMLAnchorElement.prototype.dispatchEvent;
  URL.createObjectURL=(o:Blob|MediaSource)=>{if(o instanceof Blob && o.type==='application/pdf')blob=o;return oldCreate(o);};
  HTMLAnchorElement.prototype.click=function(){if(!this.href.startsWith('blob:'))return oldClick.call(this);};
  HTMLAnchorElement.prototype.dispatchEvent=function(event){if(event.type==='click'&&this.href.startsWith('blob:'))return true;return oldDispatch.call(this,event);};
  try{
    await waitFor(()=>button('Download PDF Invoice')&&!button('Download PDF Invoice').disabled);
    button('Download PDF Invoice').click();await waitFor(()=>blob);
    const bytes=new Uint8Array(await blob!.arrayBuffer());equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');
  }finally{URL.createObjectURL=oldCreate;HTMLAnchorElement.prototype.click=oldClick;HTMLAnchorElement.prototype.dispatchEvent=oldDispatch;}
 });
 root.unmount();
 await nativeFetch(resultPath,{method:'POST',body:JSON.stringify({ok:true,log})});
}catch(error){
 await nativeFetch(resultPath,{method:'POST',body:JSON.stringify({ok:false,log,error:String(error instanceof Error?error.stack:error)})});
}

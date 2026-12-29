import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route,Outlet} from 'react-router-dom';
import Billing from '../src/pages/Billing';
import {StoreCurrencyProvider} from '../src/context/StoreCurrencyContext';
import {saveAccessToken} from '../src/services/api';
import {getPendingCheckout} from '../src/services/checkoutJournal';

const native=window.fetch.bind(window);
const path='/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce');
const log:string[]=[];
const pause=()=>new Promise(resolve=>setTimeout(resolve,50));
async function waitFor<T>(get:()=>T,label:string){
  for(let i=0;i<120;i++){const v=get();if(v)return v;await pause()}
  throw Error('Missing '+label);
}
const storeId='fixture',userId='user';
const config={currency:'INR',country:'India',checkoutEnabled:true,splitPaymentEnabled:true,
  paymentCash:true,paymentUPI:true,paymentCard:true,taxEnabled:true,taxRate:18};
const product={id:'p1',name:'Soap',stock:5,sellingPrice:100,unit:'pcs',sku:'S1',barcode:'4006381333931'};
const calls:Record<string,unknown>[]=[];
window.fetch=async(input,init)=>{
  const url=new URL(String(input),location.href);
  const ok=(data:unknown)=>Response.json({success:true,data});
  switch(url.pathname){
    case '/api/auth/me':return ok({id:userId,store:{id:storeId,currency:'INR',name:'Synthetic'}});
    case '/api/pos/config':return ok(config);
    case '/api/pos/products':return ok([product]);
    case '/api/pos/sales':{
      const body=JSON.parse(String(init?.body));calls.push(body);
      return ok({id:'s1',currency:'INR',invoiceNumber:'SYN-01',subtotal:100,discountAmount:0,
        totalAmount:118,taxAmount:18,payments:body.payments,items:[]});
    }
    default:return Response.json({success:false},{status:404});
  }
};
window.confirm=()=>true;
saveAccessToken('local-only');
const root=createRoot(document.getElementById('root')!);
try{
  root.render(<MemoryRouter><StoreCurrencyProvider currency="INR" country="India" storeId={storeId}>
    <Routes><Route element={<Outlet context={{storeId,userId,userRole:'OWNER'}}/>}>
      <Route index element={<Billing/>}/></Route></Routes>
  </StoreCurrencyProvider></MemoryRouter>);
  const button=(s:string)=>document.querySelector<HTMLButtonElement>(s);
  (await waitFor(()=>button('.sd-pos-add'),'product')).click();
  (await waitFor(()=>[...document.querySelectorAll('button')].find(b=>b.textContent?.includes('Split (test)')),'split')).click();
  const pay=()=>button('.sd-pos-checkout')!;
  async function set(method:string,value:string){
    const el=await waitFor(()=>document.querySelector<HTMLInputElement>('input[aria-label="'+method+' split amount"]'),method);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));await pause();
  }
  await set('CASH','50.00');await set('UPI','67.99');
  if(!pay().disabled)throw Error('short payment accepted');
  await set('UPI','68.00');
  if(pay().disabled)throw Error('exact double split disabled');
  await set('UPI','30.00');await set('CARD','38.00');
  if(pay().disabled)throw Error('exact triple split disabled');
  pay().click();pay().click();
  await waitFor(()=>document.querySelector('.sd-pos-receipt'),'receipt');
  if(calls.length!==1||calls[0].paymentMethod!=='SPLIT'||!calls[0].requestId||getPendingCheckout(storeId)||
    JSON.stringify(calls[0].payments)!==JSON.stringify([{method:'CASH',amount:'50.00'},
      {method:'UPI',amount:'30.00'},{method:'CARD',amount:'38.00'}]))throw Error('checkout mismatch');
  log.push('PASS tax-inclusive double/triple split, one-paisa guard, double click and journal clearance');
  await native(path,{method:'POST',body:JSON.stringify({ok:true,log})});
}catch(e){await native(path,{method:'POST',body:JSON.stringify({ok:false,error:String(e),log})})}
finally{root.unmount()}

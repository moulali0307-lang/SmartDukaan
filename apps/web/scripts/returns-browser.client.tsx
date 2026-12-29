import React from 'react';
import {createRoot} from 'react-dom/client';
import {saveAccessToken} from '../src/services/api';
import SalesReturns from '../src/pages/SalesReturns';

const send=window.fetch.bind(window);
const path='/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce');
const log:string[]=[];
const sleep=()=>new Promise(resolve=>setTimeout(resolve,40));
const invoice={id:'invoice',invoiceNumber:'TEST-100',createdAt:new Date().toISOString(),totalAmount:'118',
  payments:[{method:'CASH',amount:'38'},{method:'CARD',amount:'80'}],canReturn:true,
  items:[{id:'line',productName:'Soap',unit:'pcs',quantity:'1',unitPrice:'100',returnedQuantity:'0',availableQuantity:'1',canReturn:true}]};
let submitted='';
window.fetch=async(input,init)=>{
  const url=new URL(String(input),location.href);
  const route=url.pathname.split('/').at(-1);
  const data=route==='history'?{records:[],pagination:{page:1,totalPages:0,total:0}}:
    route==='invoices'?[invoice]:route==='invoice'?invoice:
    route==='preview'?{subtotal:'100',taxAmount:'18',discountAmount:'0',totalAmount:'118'}:
    route==='sales-returns'?{returnNumber:'TEST-RETURN',totalAmount:'118',refunds:[
      {id:'a',method:'CARD',amount:'80',status:'PENDING'},{id:'b',method:'CASH',amount:'38',status:'COMPLETED'}]}:null;
  if(route==='sales-returns')submitted=JSON.parse(String(init?.body)).refundMethod;
  return Response.json({success:true,data});
};
try{
  saveAccessToken('local-only');
  for(const width of [375,1280]){
    const frame=document.createElement('iframe');
    frame.width=String(width);frame.height='1800';document.body.append(frame);
    const doc=frame.contentDocument!;
    document.querySelectorAll('style').forEach(s=>doc.head.append(s.cloneNode(true)));
    const root=createRoot(doc.body);
    root.render(<SalesReturns/>);
    const find=async(selector:string)=>{
      for(let i=0;i<100;i++){
        const el=doc.querySelector<HTMLInputElement>(selector);
        if(el&&!el.disabled)return el;
        await sleep();
      }
      throw Error('Missing '+selector);
    };
    const fill=async(selector:string,value:string)=>{
      const el=await find(selector);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')!.set!.call(el,value);
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
      await sleep();
    };
    await fill('.sr-search input','TEST');
    (await find('.sr-search button')).click();
    (await find('.sr-invoice-card')).click();
    await fill('.sr-table input','1');
    (await find('.sr-workspace button.sr-primary')).click();
    await find('.sr-total');
    const preference=width===375?'CARD':'CASH';
    await fill('.sr-summary select',preference);
    await fill('#sr-reason','Synthetic refund');
    if(doc.documentElement.scrollWidth>width+1)throw Error('Horizontal overflow '+width+' '+doc.documentElement.scrollWidth);
    (await find('.sr-summary button')).click();
    const text=(await find('.sr-success')).textContent??'';
    if(submitted!==preference||!text.includes('80.00')||!text.includes('38.00')||!text.includes('PENDING')||!text.includes('COMPLETED'))throw Error('Receipt mismatch');
    log.push('PASS '+width+'px mixed refund controls and receipt');
    root.unmount();frame.remove();
  }
  await send(path,{method:'POST',body:JSON.stringify({ok:true,log})});
}catch(error){await send(path,{method:'POST',body:JSON.stringify({ok:false,log,error:String(error)})});}

import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import PlatformAdmin from '../src/pages/platform/PlatformAdmin';
import '../src/index.css';

const log:string[]=[];
const pause=(ms=60)=>new Promise(r=>setTimeout(r,ms));
const nativeFetch=window.fetch.bind(window);
const query=(s:string)=>document.querySelector<HTMLElement>(s);
async function wait(get:()=>unknown,label:string){for(let i=0;i<100;i++){if(get())return;await pause()}throw Error(label+' timed out')}
function check(value:unknown,label:string){if(!value)throw Error(label)}
async function fill(selector:string,value:string){await wait(()=>query(selector+':not(:disabled)'),selector);const input=query(selector) as HTMLInputElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));await pause()}
async function click(selector:string){await wait(()=>query(selector+':not(:disabled)'),selector);query(selector)!.click();await pause()}
async function run(){
 const params=new URLSearchParams(location.search);
 if(window===window.top){const frame=document.createElement('iframe');frame.width='375';frame.height='850';frame.src=location.href+'&inside=1';document.body.appendChild(frame);return}
 const frame=window.frameElement as HTMLIFrameElement;
 const resultUrl='/__mb_pos_result/'+params.get('nonce');
 let role:'STAFF'|'SUPER_ADMIN'='STAFF',logouts=0;
 const ok=(data:unknown)=>Response.json({success:true,data});
 window.fetch=async(input,init)=>{
  const url=new URL(String(input),location.href),path=url.pathname;
  if(path.endsWith('/auth/login'))return ok({accessToken:'synthetic-token',admin:{id:'fixture',name:'Example Admin',email:'admin@example.invalid',role}});
  if(path.endsWith('/auth/logout')){logouts++;return ok({})}
  if(path.endsWith('/dashboard'))return ok({totalStores:2,activeStores:2,inactiveStores:0,totalUsers:4,activeUsers:4,enabledCountries:1,totalCountries:1,recentStores:[]});
  if(path.endsWith('/merchant-payment-analytics'))return ok({
   separation:'Merchant collections are shop revenue. Subscription revenue belongs to Mana Business.',
   merchantCollections:[{currency:'INR',count:2,amount:'310.00'},{currency:'USD',count:1,amount:'17.00'}],
   merchantRefunds:[],merchantStates:[],platformSubscriptionRevenue:[{currency:'INR',status:'CAPTURED',count:1,amount:'210.00'}]
  });
  throw Error('Unexpected platform request '+path+' '+(init?.method??'GET'));
 };
 const root=createRoot(query('#root')!);
 root.render(<MemoryRouter><PlatformAdmin/></MemoryRouter>);
 await wait(()=>query('#pa-admin-email'),'Super Admin login screen');
 await fill('#pa-admin-email','admin@example.invalid');await fill('#pa-admin-password','synthetic-password');await click('.pa-primary');
 await wait(()=>document.body.innerText.includes('Super Admin permission required'),'non-Super-Admin rejection');
 check(logouts===1,'non-Super-Admin session was not logged out');log.push('PASS non-Super-Admin login rejected and session closed');
 role='SUPER_ADMIN';
 await fill('#pa-admin-email','admin@example.invalid');await fill('#pa-admin-password','synthetic-password');await click('.pa-primary');
 await wait(()=>document.body.innerText.includes('Shop merchant collections')&&document.body.innerText.includes('Platform subscription revenue'),'Super Admin dashboard and analytics');
 check(document.body.innerText.includes('INR')&&document.body.innerText.includes('USD'),'currency-separated analytics');
 for(const width of [375,768,1366]){frame.width=String(width);await pause(150);check(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,'Super Admin horizontal overflow at '+width)}
 log.push('PASS Super Admin dashboard, merchant/subscription revenue separation and INR/USD analytics at 375/768/1366 px');
 await nativeFetch(resultUrl,{method:'POST',body:JSON.stringify({ok:true,log})});
}
run().catch(async error=>{await nativeFetch('/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce'),{method:'POST',body:JSON.stringify({ok:false,log,error:String(error)})})});

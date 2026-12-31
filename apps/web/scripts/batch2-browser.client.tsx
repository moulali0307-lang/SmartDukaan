import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route,Outlet} from 'react-router-dom';
import Login from '../src/pages/auth/Login';
import Register from '../src/pages/auth/Register';
import Dashboard from '../src/pages/Dashboard';
import Billing from '../src/pages/Billing';
import {StoreCurrencyProvider} from '../src/context/StoreCurrencyContext';
import {premiumThemes,applyPremiumTheme,getSavedTheme} from '../src/themes/premiumThemes';
import '../src/themes/PremiumThemes.css';
import '../src/index.css';
import '../src/App.css';

const log:string[]=[];
const send=window.fetch.bind(window);
const pause=(ms=65)=>new Promise(r=>setTimeout(r,ms));
const query=(s:string)=>document.querySelector<HTMLElement>(s);
async function wait(get:()=>unknown,label:string){
  for(let i=0;i<75;i++){if(get())return;await pause()}
  throw Error(label);
}
function check(v:unknown,label:string){if(!v)throw Error(label)}
async function click(s:string){
  await wait(()=>query(s+':not(:disabled)'),s);
  query(s)!.click();await pause();
}
async function fill(s:string,value:string){
  await wait(()=>query(s+':not(:disabled)'),s);
  const el=query(s)!;
  const select=el instanceof HTMLSelectElement;
  Object.getOwnPropertyDescriptor(select?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value')!.set!.call(el,value);
  el.dispatchEvent(new Event(select?'change':'input',{bubbles:true}));await pause();
}
async function run(){
  const params=new URLSearchParams(location.search);
  if(window===window.top){
    const frame=document.createElement('iframe');
    frame.width='375';frame.height='850';frame.src=location.href+'&inside=1';document.body.appendChild(frame);
    return;
  }
  const frame=window.frameElement as HTMLIFrameElement;
  const endpoint='/__mb_pos_result/'+params.get('nonce');
  let auth=0,registration:any,fail=true;
  const countries=[{code:'IN',currency:'INR',name:'India',phoneCode:'+91'},{code:'US',currency:'USD',name:'United States',phoneCode:'+1'}];
  const ok=(data:unknown)=>Response.json({success:true,data});
  const setup={storeId:'demo',userId:'demo',userRole:'OWNER'};
  window.fetch=async(input,init)=>{
    const u=new URL(String(input),location.href);
    const country=countries.find(c=>c.code===u.searchParams.get('country'))||countries[0];
    const us=country.code==='US';
    switch(u.pathname.split('/').at(-1)){
      case 'business-types':return ok([{id:'retail',code:'RETAIL',name:'Retail'}]);
      case 'countries':return ok(countries);
      case 'states':return ok([{id:us?'us-state':'in-state',name:'Sample state'}]);
      case 'cities':return ok([{id:'city',name:'Sample city'}]);
      case 'plans':return ok({country,plans:[{plan:{code:'BASIC',name:'Basic',includedUsers:2,includedShops:1,trialDays:14,features:{}},
        currency:country.currency,monthlyPrice:us?'17':'210',yearlyPrice:us?'170':'2100'}]});
      case 'register':registration=JSON.parse(String(init?.body));delete registration.password;return ok({accessToken:crypto.randomUUID()});
      case 'login':return ok({accessToken:crypto.randomUUID()});
      case 'me':return ok({id:'demo',store:{id:'demo',currency:'USD',name:'Demo'}});
      case 'overview':
        await pause(420);
        if(fail)return Response.json({message:'Fixture unavailable'},{status:503});
        return ok({timezone:'America/New_York',businessDate:'2026-12-29',summary:{todayRevenue:17,todayOrders:1,
          totalRevenue:17,totalOrders:1,totalCustomers:0,totalProducts:0,lowStockCount:0},salesChart:[],recentSales:[],lowStockProducts:[]});
      case 'config':return ok({currency:'USD',country:'United States',checkoutEnabled:true,paymentCash:true,paymentUPI:false,paymentCard:false,taxEnabled:false});
      case 'products':return ok([]);
      default:return Response.json({success:false},{status:404});
    }
  };
  const root=createRoot(query('#root')!);
  const visible=(s:string)=>document.body.innerText.includes(s);
  const show=(UI:React.ReactNode)=>root.render(<MemoryRouter><StoreCurrencyProvider storeId="demo" country="United States" currency="USD">
    <Routes><Route element={<Outlet context={setup}/> }><Route index element={UI}/></Route></Routes>
  </StoreCurrencyProvider></MemoryRouter>);
  async function themes(label:string){
    check(new Set(premiumThemes.map(t=>t.id)).size===10,'theme count');
    for(const width of [375,768,1366]){
      frame.width=String(width);await pause(170);
      for(const t of premiumThemes){
        applyPremiumTheme(t.id);await pause(20);
        const html=document.documentElement;
        check(getSavedTheme().id===t.id&&html.dataset.sdPremiumTheme===t.id&&html.style.getPropertyValue('--sdp-accent')===t.accent,t.id);
        check(html.scrollWidth<=html.clientWidth+1,label+' overflow '+width+' '+html.scrollWidth+'/'+html.clientWidth);
      }
    }
    log.push('PASS '+label+' ten theme selections and 375/768/1366 widths');
  }
  try{
    const pass=crypto.randomUUID();
    show(<Register onLogin={()=>auth++}/>);
    await click('.sd-industry-card.retail');await click('.login-submit');
    await fill('#businessCountry','US');await fill('#businessState','us-state');await fill('#businessCity','city');
    await fill('#storeName','Demo store');await click('.login-submit');
    await wait(()=>visible('17')&&query('.sd-plan-option'),'US monthly');
    await click('.sd-cycle-switch button:last-child');check(visible('170'),'US yearly');
    await click('.sd-plan-option');await click('.login-submit');
    await fill('#ownerName','Example Owner');await fill('#registerEmail','user@example.invalid');
    await fill('#registerPassword',pass);await fill('#confirmPassword',pass);await click('.login-submit');
    await wait(()=>auth===1,'register callback');
    check(registration.countryCode==='US'&&registration.stateId==='us-state'&&registration.businessTypeCode==='RETAIL'&&registration.billingCycle==='YEARLY'&&registration.planCode==='BASIC','registration body');
    show(<Login onLogin={()=>auth++}/>);
    await fill('#storeSlug','demo');await fill('#email','user@example.invalid');await fill('#password',pass);await click('.login-submit');
    await wait(()=>auth===2,'login callback');log.push('PASS mocked US plan cycle, country, region, business type, registration and login');
    show(<Dashboard/>);await wait(()=>visible('Loading your business'),'dashboard loading');
    await wait(()=>visible('Fixture unavailable'),'error state');
    fail=false;[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Refresh'))!.click();
    await wait(()=>visible('No sales recorded')&&visible('No low stock')&&visible('America/New_York')&&visible('USD'),'dashboard retry and empty');
    await themes('Dashboard');
    show(<Billing/>);await wait(()=>visible('No products found'),'POS empty');
    check((query('.sd-pos-checkout') as HTMLButtonElement)?.disabled,'empty checkout');
    await themes('POS');
    await send(endpoint,{method:'POST',body:JSON.stringify({ok:true,log})});
  }catch(e){await send(endpoint,{method:'POST',body:JSON.stringify({ok:false,log,error:String(e)})})}
}
run();

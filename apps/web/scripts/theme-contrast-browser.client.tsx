import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import Pricing from '../src/pages/Pricing';
import {applyPremiumTheme,premiumThemes} from '../src/themes/premiumThemes';
import '../src/themes/PremiumThemes.css';
import '../src/themes/SignatureFinal.css';
import '../src/themes/SignatureWorkspace.css';
import '../src/index.css';
import '../src/pages/Inventory.css';
import '../src/pages/Transactions.css';

const nativeFetch=window.fetch.bind(window);
const pause=(ms=80)=>new Promise(r=>setTimeout(r,ms));
const query=(s:string)=>document.querySelector<HTMLElement>(s);
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
async function wait(get:()=>unknown,label:string){for(let i=0;i<100;i++){if(get())return;await pause()}throw Error(label+' timed out')}
function parseColor(value:string){const m=value.match(/rgba?\((\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?))?\)/);if(!m)throw Error('Unsupported computed color '+value);return [+m[1]!,+m[2]!,+m[3]!,m[4]===undefined?1:+m[4]!]}
function mix(top:number[],bottom:number[]){const a=top[3]!;return [0,1,2].map(i=>top[i]!*a+bottom[i]!*(1-a)).concat(1)}
function background(node:Element|null):number[]{if(!node)return [255,255,255,1];const color=parseColor(getComputedStyle(node).backgroundColor);if(color[3]!>=.999)return color;return mix(color,background(node.parentElement))}
function luminance(rgb:number[]){const c=rgb.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]!+.7152*c[1]!+.0722*c[2]!}
function ratio(fg:number[],bg:number[]){const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
function contrastColor(node:Element,color:string,label:string,minimum=4.5){const actual=ratio(parseColor(color),background(node));check(actual>=minimum,label+' contrast '+actual.toFixed(2)+' < '+minimum+'; '+color)}
function contrast(node:Element,label:string,minimum=4.5,requireVisible=true){const style=getComputedStyle(node);contrastColor(node,style.color,label,minimum);if(requireVisible){const r=node.getBoundingClientRect();check(r.width>0&&r.height>0&&style.visibility!=='hidden'&&Number(style.opacity)>0,label+' not visible')}}
function fill(input:HTMLInputElement,value:string){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))}
async function run(){
 const params=new URLSearchParams(location.search);
 if(window===window.top){const frame=document.createElement('iframe');frame.width='1366';frame.height='1000';frame.src=location.href+'&inside=1';document.body.appendChild(frame);return}
 const frame=window.frameElement as HTMLIFrameElement;
 const endpoint='/__mb_pos_result/'+params.get('nonce');
 window.fetch=async request=>{const url=new URL(String(request),location.href),countryCode=url.searchParams.get('country')??'IN';const country=countryCode==='US'?{code:'US',name:'United States',currency:'USD',currencySymbol:'$'}:{code:'IN',name:'India',currency:'INR',currencySymbol:'₹'};if(url.pathname.endsWith('/countries'))return Response.json({success:true,data:[{code:'IN',name:'India',currency:'INR',currencySymbol:'₹'},{code:'US',name:'United States',currency:'USD',currencySymbol:'$'}]});if(url.pathname.endsWith('/plans'))return Response.json({success:true,data:{country,plans:[{currency:country.currency,monthlyPrice:'210',yearlyPrice:'2100',taxInclusive:false,plan:{code:'BASIC',name:'Basic',description:'Retail tools for a growing shop.',includedShops:1,includedUsers:2,trialDays:14,graceDays:3,features:{posBilling:true,inventory:true,basicReports:true,manualWhatsAppSharing:true}}}],tax:null,checkoutAvailable:false}});throw Error('Unexpected request '+url.pathname)};
 const root=createRoot(query('#root')!);root.render(<MemoryRouter><Pricing/></MemoryRouter>);
 await wait(()=>query('.sp-card'),'pricing catalog');
 const workspace=document.createElement('div');workspace.className='app';workspace.innerHTML='<main class="main"><header class="topbar"><div><h1>Workspace heading</h1><p>Workspace supporting text</p></div></header><section class="panel sd-signature-workspace"><label>Search<input placeholder="Search records"></label><label>Country<select><option selected>India</option></select></label><button disabled>Disabled action</button><table><thead><tr><th>Invoice number</th><th>Total</th></tr></thead><tbody><tr><td>INV-001</td><td>₹210.00</td></tr></tbody></table><span class="sd-history-badge positive">Stock up</span><span class="sd-history-quantity positive">+4</span><span class="txn-method-badge">UPI</span><span class="txn-direction incoming">Received</span><svg width="220" height="30"><text class="recharts-cartesian-axis-tick-value" x="1" y="20">Chart total ₹210</text></svg><div class="invoice-preview">Invoice preview ₹210.00</div><div class="txn-page"><h2>Transactions</h2><p>Daily transaction summary</p><div class="txn-panel"><span class="txn-in">Money in</span><span class="txn-out">Money out</span><span class="txn-direction outgoing">Sent</span><div class="txn-table-wrap"><table class="txn-table"><thead><tr><th>Payment method</th><th>Total</th></tr></thead><tbody><tr><td>UPI</td><td>₹210.00</td></tr></tbody></table></div><button class="txn-primary">Selected action</button><button class="txn-pdf">PDF export</button></div></div><div class="sd-inventory"><div class="sd-inventory-grid"><div class="sd-inventory-card green"><strong>12</strong><small>In stock</small></div><div class="sd-inventory-card orange"><strong>3</strong><small>Low stock</small></div></div><div class="sd-inventory-panel"><div class="sd-stock-table-wrap"><table class="sd-stock-table"><thead><tr><th>Stock status</th></tr></thead><tbody><tr><td><span class="sd-stock-status in_stock">Available</span><small>Updated today</small></td></tr></tbody></table></div></div></div><dialog open style="position:static">Dialog content</dialog></section></main>';document.body.append(workspace);
 const failures:string[]=[];
 try{
  check(premiumThemes.length===10,'expected all ten premium themes');
  for(const theme of premiumThemes){
   applyPremiumTheme(theme.id,false);await pause(90);
   for(const width of [375,768,1366]){
    frame.width=String(width);await pause(110);
    check(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,theme.id+' pricing overflow at '+width);
    for(const selector of ['.sp-hero h1','.sp-hero p','.sp-card h2','.sp-description','.sp-price','.sp-price small','.sp-tax','.sp-saving','.sp-limits span','.sp-trial','.sp-features li','.sp-notice strong','.sp-notice p','.sp-footer']){const node=query(selector);if(node)contrast(node,theme.id+' '+selector)}
    for(const selector of ['.app .topbar h1','.app .topbar p','.app .panel','.app .invoice-preview','.app dialog','.app table td','.sd-history-badge.positive','.sd-history-quantity.positive','.txn-method-badge','.txn-direction.incoming','.txn-direction.outgoing','.txn-page','.txn-page p','.txn-in','.txn-out','.txn-table th','.txn-table td','.txn-primary','.txn-pdf','.recharts-cartesian-axis-tick-value','.sd-inventory-panel','.sd-stock-table th','.sd-stock-table td small','.sd-stock-status.in_stock']){const node=workspace.querySelector(selector);if(node)contrast(node,theme.id+' shared '+selector)}
    for(const node of workspace.querySelectorAll('.sd-inventory-card')){const style=getComputedStyle(node),stops=style.backgroundImage.match(/rgba?\([^)]+\)/gi)??[];check(stops.length>=2,theme.id+' inventory card gradient missing');for(const stop of stops)check(ratio(parseColor(style.color),parseColor(stop))>=3,theme.id+' inventory card gradient contrast below 3:1 at '+stop)}
    const themedInput=workspace.querySelector('input')!;contrast(themedInput,theme.id+' shared input value');contrastColor(themedInput,getComputedStyle(themedInput,'::placeholder').color,theme.id+' shared input placeholder');
    const themedSelect=workspace.querySelector('select')!;contrast(themedSelect,theme.id+' shared dropdown');const themedOption=themedSelect.querySelector('option')!;contrastColor(themedSelect,getComputedStyle(themedOption).color,theme.id+' shared dropdown option');
    contrast(workspace.querySelector('button:disabled')!,theme.id+' shared disabled button');contrast(workspace.querySelector('th')!,theme.id+' table header');
    const country=query('.sp-country select')!;contrast(country,theme.id+' country selector');
    const option=country.querySelector<HTMLOptionElement>('option:checked');if(option)contrast(option,theme.id+' selected country option',4.5,false);
    const icon=query('.sp-country svg');if(icon)contrast(icon,theme.id+' country icon',3);
    const selected=query('.sp-cycle button.active')!;contrast(selected,theme.id+' selected billing cycle');
    const unselected=[...document.querySelectorAll('.sp-cycle button')].find(x=>!x.classList.contains('active'))!;contrast(unselected,theme.id+' unselected billing cycle');
    const checkout=query('.sp-choose')!;check((checkout as HTMLButtonElement).disabled,'checkout must remain disabled');contrast(checkout,theme.id+' disabled checkout label');
    country.focus();const focus=getComputedStyle(country).outlineColor;check(getComputedStyle(country).outlineStyle!=='none',theme.id+' country focus outline missing');check(ratio(parseColor(focus),background(country))>=3,theme.id+' focus outline contrast below 3:1');
    selected.focus();const selectedOutline=getComputedStyle(selected).outlineColor;check(getComputedStyle(selected).outlineStyle!=='none',theme.id+' selected cycle focus outline missing');check(ratio(parseColor(selectedOutline),background(selected))>=3,theme.id+' selected cycle focus contrast below 3:1');
   }
   const yearly=[...document.querySelectorAll('.sp-cycle button')].find(x=>x.textContent?.trim()==='Yearly') as HTMLButtonElement;yearly.click();await pause(100);contrast(query('.sp-price')!,theme.id+' yearly price');contrast(query('.sp-saving')!,theme.id+' yearly saving');check((query('.sp-price')!.textContent??'').includes('2,100')|| (query('.sp-price')!.textContent??'').includes('2100'),theme.id+' yearly price missing');
   const monthly=[...document.querySelectorAll('.sp-cycle button')].find(x=>x.textContent?.trim()==='Monthly') as HTMLButtonElement;monthly.click();await pause(100);contrast(query('.sp-price')!,theme.id+' monthly price');check((query('.sp-price')!.textContent??'').includes('210'),theme.id+' monthly price missing');
   const countrySelect=query('.sp-country select') as HTMLSelectElement;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(countrySelect,'US');countrySelect.dispatchEvent(new Event('change',{bubbles:true}));await wait(()=>query('.sp-price')?.textContent?.includes('$'),'USD price');check(countrySelect.value==='US',theme.id+' country selection');contrast(countrySelect,theme.id+' USD country selector');contrast(query('.sp-price')!,theme.id+' USD currency/amount');
   Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(countrySelect,'IN');countrySelect.dispatchEvent(new Event('change',{bubbles:true}));await wait(()=>query('.sp-price')?.textContent?.includes('₹'),'INR price');
  }
  const styles=[...document.styleSheets].flatMap(sheet=>{try{return [...sheet.cssRules].map(rule=>rule.cssText)}catch{return []}}).join('\n');check(styles.includes('.sp-cycle button:hover:not(.active):not(:disabled)')&&styles.includes('background: var(--sdp-surface)'), 'theme-aware pricing hover rule absent');
 }catch(error){failures.push(String(error))}
 await nativeFetch(endpoint,{method:'POST',body:JSON.stringify({ok:failures.length===0,log:['Checked pricing contrast, monthly/yearly values, country selector, options, disabled checkout, focus state and responsive width for '+premiumThemes.length+' premium themes.'],error:failures.join('\n')})});
}
run().catch(async error=>{await nativeFetch('/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce'),{method:'POST',body:JSON.stringify({ok:false,log:[],error:String(error)})})});

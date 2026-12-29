import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const nonce=randomUUID();
const testClient=process.argv.includes('--public')?'public-browser.client.tsx':process.argv.includes('--checkout')?'checkout-browser.client.tsx':process.argv.includes('--scanner')?'scanner-browser.client.tsx':process.argv.includes('--returns')?'returns-browser.client.tsx':'pos-browser-regression.client.tsx';
const candidates=[process.env.MB_POS_EDGE_EXE,
 path.join(process.env['ProgramFiles(x86)']??'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),
 path.join(process.env.ProgramFiles??'C:/Program Files','Microsoft/Edge/Application/msedge.exe'),
 path.join(process.env.LOCALAPPDATA??'C:/invalid','Microsoft/Edge/Application/msedge.exe')].filter(Boolean);
const edge=candidates.find(existsSync);
if(!edge)throw Error('MICROSOFT EDGE NOT FOUND - BROWSER CHECK NOT COMPLETE');
const profile=await mkdtemp(path.join(tmpdir(),'MB-POS-Edge-'));
let server,child,result,timeout;
try{
 process.env.NODE_ENV='development';
 process.env.VITE_OFFLINE_CASH_ENABLED='true';
 process.env.VITE_API_URL=process.argv.includes('--public')?'/fixture':'http://127.0.0.1:1';
 const completion=new Promise((resolve,reject)=>{result=resolve;timeout=setTimeout(()=>reject(Error('Browser test timed out')),120000);});
 // Handle rejection while Vite starts.
 completion.catch(()=>{});
 const harness={name:'mb-pos-local-harness',configureServer(vite){vite.middlewares.use((req,res,next)=>{
  const pathname=(req.url??'').split('?')[0];
  if(pathname==='/__mb_pos_test'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   vite.transformIndexHtml(req.url??'/__mb_pos_test','<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/scripts/'+testClient+'"></script></body></html>').then(html=>res.end(html)).catch(e=>{res.statusCode=500;res.end(String(e));});return;
  }
  if(pathname==='/__mb_pos_result/'+nonce && req.method==='POST'){
   let body='';req.on('data',c=>{body+=c;if(body.length>100000)req.destroy();});
   req.on('end',()=>{try{result(JSON.parse(body));res.end('ok');}catch{res.statusCode=400;res.end('invalid');}});return;
  }
  if(process.argv.includes('--public') && pathname.startsWith('/fixture/api/')){
   const country={code:'IN',name:'India',currency:'INR',currencySymbol:'INR'};
   const plan={code:'TEST',name:'Synthetic plan',includedShops:1,includedUsers:2,trialDays:7,features:{posBilling:true}};
   const data=pathname.endsWith('/countries')?[country]:{country,plans:[{plan,currency:'INR',monthlyPrice:'120',yearlyPrice:'999'}]};
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true,data}));return;
  }
  if(pathname.startsWith('/api/')){res.statusCode=403;res.end('Real API blocked');return;}
  next();
 });}};
 server=await createServer({configFile:false,envDir:false,root:process.cwd(),plugins:[harness,react()],server:{host:'127.0.0.1',port:0,strictPort:true},clearScreen:false});
 await server.listen();const address=server.httpServer.address();
 if(!address||typeof address==='string'||address.address!=='127.0.0.1')throw Error('Local browser server guard failed');
 const url='http://127.0.0.1:'+address.port+'/__mb_pos_test?nonce='+nonce;
 child=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-sync','--no-default-browser-check','--user-data-dir='+profile,url],{stdio:'ignore',windowsHide:true});
 child.on('error',e=>result({ok:false,log:[],error:e.message}));
 const r=await completion;
 if(Array.isArray(r.log))for(const line of r.log)console.log(line);
 if(!r.ok)throw Error(r.error??'Browser regression failed');
 console.log('ACTUAL EDGE BROWSER REGRESSION PASSED: '+r.log.length);
 console.log('REAL PRINTER, CAMERA AND WHATSAPP DELIVERY NOT TESTED');
}finally{
 clearTimeout(timeout);
 if(child&&!child.killed){child.kill();await new Promise(r=>setTimeout(r,1000));}
 if(server)await server.close();
 try{await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:300});}catch{console.log('Temporary Edge profile retained: '+profile);}
}

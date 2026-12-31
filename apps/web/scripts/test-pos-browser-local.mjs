import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {randomUUID} from 'node:crypto';
import {appendFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const nonce=randomUUID();
const testClient=process.argv.includes('--theme-contrast')?'theme-contrast-browser.client.tsx':process.argv.includes('--super-admin')?'super-admin-browser.client.tsx':process.argv.includes('--batch2')?'batch2-browser.client.tsx':process.argv.includes('--public')?'public-browser.client.tsx':process.argv.includes('--checkout')?'checkout-browser.client.tsx':process.argv.includes('--scanner')?'scanner-browser.client.tsx':process.argv.includes('--returns')?'returns-browser.client.tsx':'pos-browser-regression.client.tsx';
const candidates=[process.env.MB_POS_EDGE_EXE,
 path.join(process.env['ProgramFiles(x86)']??'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),
 path.join(process.env.ProgramFiles??'C:/Program Files','Microsoft/Edge/Application/msedge.exe'),
 path.join(process.env.LOCALAPPDATA??'C:/invalid','Microsoft/Edge/Application/msedge.exe')].filter(Boolean);
const edge=candidates.find(existsSync);
if(!edge)throw Error('MICROSOFT EDGE NOT FOUND - BROWSER CHECK NOT COMPLETE');
const profile=await mkdtemp(path.join(tmpdir(),'MB-POS-Edge-'));
const diagnosticPath=path.join(tmpdir(),'mana-pos-browser-'+nonce+'.log');
let server,child,result,timeout,pageStartedResolve,completionReceived=false;
const started=new Promise(resolve=>{pageStartedResolve=resolve;});
const stage=(message)=>{const line=new Date().toISOString()+' '+message;console.log(line);return appendFile(diagnosticPath,line+'\n');};
const waitStage=async(promise,label,ms=20000)=>{
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timeout after '+ms+'ms; diagnostics: '+diagnosticPath)),ms);})]);}
 finally{clearTimeout(timer);}
};
try{
 await stage('diagnostics started; browser='+edge);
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
   vite.transformIndexHtml(req.url??'/__mb_pos_test','<!doctype html><html><head></head><body><div id="root"></div><script>fetch(\"/__mb_pos_started/'+nonce+'\",{method:\"POST\"}).catch(()=>{})</script><script type="module" src="/scripts/'+testClient+'"></script></body></html>').then(html=>res.end(html)).catch(e=>{res.statusCode=500;res.end('Browser harness page transform failed');stage('page transform failed').catch(()=>{});});return;
  }
  if(pathname==='/__mb_pos_started/'+nonce && req.method==='POST'){
   pageStartedResolve();res.end('ok');return;
  }
  if(pathname==='/__mb_pos_health'){
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,client:testClient}));return;
  }
  if(pathname==='/__mb_pos_result/'+nonce && req.method==='POST'){
   let body='';req.on('data',c=>{body+=c;if(body.length>100000)req.destroy();});
   req.on('end',()=>{try{completionReceived=true;result(JSON.parse(body));res.end('ok');}catch{res.statusCode=400;res.end('invalid');}});return;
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
 await stage('starting isolated Vite harness');
 server=await createServer({configFile:false,envDir:false,root:process.cwd(),plugins:[harness,react()],server:{host:'127.0.0.1',port:0,strictPort:true},clearScreen:false});
 await waitStage(server.listen().then(()=>true),'Vite server startup');const address=server.httpServer.address();
 if(!address||typeof address==='string'||address.address!=='127.0.0.1')throw Error('Local browser server guard failed');
 const health=await fetch('http://127.0.0.1:'+address.port+'/__mb_pos_health');
 if(!health.ok||(await health.json()).client!==testClient)throw Error('Local browser test server health check failed');
 await stage('local test server ready on loopback; health passed');
 const url='http://127.0.0.1:'+address.port+'/__mb_pos_test?nonce='+nonce;
 const args=['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-sync','--no-default-browser-check','--enable-logging=stderr','--user-data-dir='+profile,url];
 await stage('launching Edge with isolated profile; executable and arguments recorded');
 child=spawn(edge,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});
 let stdout='',stderr='';
 const capture=(stream,label)=>stream?.on('data',chunk=>{const value=String(chunk);if(label==='stdout')stdout=(stdout+value).slice(-12000);else stderr=(stderr+value).slice(-12000);appendFile(diagnosticPath,new Date().toISOString()+' '+label+' '+value.replace(/[\r\n]+/g,' ').slice(0,2000)+'\n').catch(()=>{});});
 capture(child.stdout,'stdout');capture(child.stderr,'stderr');
 let childClosed;
 const closed=new Promise(resolve=>{child.once('close',(code,signal)=>{childClosed={code,signal};stage('Edge process closed; exitCode='+code+' signal='+(signal??'none')).catch(()=>{});if(!completionReceived){pageStartedResolve();result({ok:false,log:[],error:'Edge exited before test completion'});}resolve(childClosed);});});
 child.once('error',e=>{stage('Edge spawn error: '+e.message).catch(()=>{});pageStartedResolve();result({ok:false,log:[],error:'Edge failed to start: '+e.message});});
 const r=await waitStage(started,'Browser page load',30000).then(async()=>{await stage('browser page loaded; waiting for auth and test completion');return waitStage(completion,'Authentication and browser test completion',90000);}).catch(async e=>{await stage('browser stage failure: '+e.message+'; Edge exitCode='+(childClosed?.code??'running')+'; captured output bytes='+(stdout.length+stderr.length));throw e;});
 await stage('browser completion channel received; test ok='+Boolean(r.ok)+' assertions='+(r.log?.length??0));
 if(Array.isArray(r.log))for(const line of r.log)console.log(line);
 if(!r.ok)throw Error((r.error??'Browser regression failed')+'; diagnostics: '+diagnosticPath);
 if(!childClosed)await Promise.race([closed,new Promise(resolve=>setTimeout(resolve,1500))]);
 console.log('ACTUAL EDGE BROWSER REGRESSION PASSED: '+r.log.length);
 console.log('REAL PRINTER, CAMERA AND WHATSAPP DELIVERY NOT TESTED');
 console.log('BROWSER DIAGNOSTICS: '+diagnosticPath);
}finally{
 clearTimeout(timeout);
 if(child&&!child.killed){child.kill();await Promise.race([childClosedPromise(),new Promise(r=>setTimeout(r,1500))]);}
 if(server)await server.close();
 try{await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:300});}catch{console.log('Temporary Edge profile retained: '+profile);}
}

function childClosedPromise(){return child?.exitCode!==null?Promise.resolve():new Promise(resolve=>child?.once('close',resolve));}

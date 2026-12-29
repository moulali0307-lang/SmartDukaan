// Local development only. Run from the repository root with Node.
import {readFileSync,accessSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'node:net';
import {parse} from 'dotenv';
import pg from 'pg';

const api=fileURLToPath(new URL('../',import.meta.url));
const web=resolve(api,'../web'),mobile=resolve(api,'../mobile');
const children=new Set();
let stopping=false;
function stop(code){
  if(stopping)return;
  stopping=true;
  process.exitCode=code;
  for(const child of children)child.kill();
}
process.on('SIGINT',()=>stop(0));
process.on('SIGTERM',()=>stop(0));

async function start(){
  const file=resolve(api,'.env.test');
  const config=parse(readFileSync(file));
  const url=new URL(config.DATABASE_URL);
  if(url.protocol!=='postgresql:'||!['localhost','127.0.0.1'].includes(url.hostname)||
     url.port!=='5432'||url.pathname!=='/manabusiness_test')throw Error();
  url.hostname='127.0.0.1';
  url.search='';
  const db=new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000});
  try{
    await db.connect();
    const {rows:[r]}=await db.query('SELECT current_database() db, host(inet_server_addr()) ip, inet_server_port() port');
    if(r.db!=='manabusiness_test'||r.ip!=='127.0.0.1'||r.port!==5432)throw Error();
  }finally{await db.end()}
  const env={};
  for(const [name,value] of Object.entries(process.env)){
    if(/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|PROGRAMFILES|USERNAME|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|LANG)$/i.test(name))env[name]=value;
  }
  const services=[
    [api,createRequire(import.meta.url).resolve('tsx'),['src/server.ts'],4000,{
      DATABASE_URL:url.href,DOTENV_CONFIG_PATH:file,NODE_ENV:'test',PORT:'4000',
      JWT_SECRET:randomBytes(48).toString('hex'),OTP_HASH_SECRET:randomBytes(48).toString('hex'),
      WEB_ORIGIN:'http://localhost:5173',ENABLE_MOCK_PAYMENTS:'false',ENABLE_MOCK_SCHEDULER:'false',
      ENABLE_RAZORPAY_TEST_ORDERS:'false',ENABLE_PROVIDER_WEBHOOK_INBOX:'false',
      SUBSCRIPTION_EXPIRY_ENABLED:'false',OFFLINE_CASH_SYNC_ENABLED:'true'
    }],
    [web,resolve(web,'node_modules/vite/bin/vite.js'),['--host','localhost','--port','5173','--strictPort'],5173,{
      VITE_API_URL:'http://localhost:4000',VITE_OFFLINE_CASH_ENABLED:'true',VITE_OFFLINE_CASH_CAPTURE_ENABLED:'true'
    }],
    [mobile,resolve(mobile,'node_modules/expo/bin/cli'),['start','--localhost','--port','8081'],8081,{
      EXPO_OFFLINE:'1',EXPO_NO_TELEMETRY:'1',EXPO_NO_DOTENV:'1',CI:'1'
    }]
  ];
  for(const [dir,cli,,port] of services){
    accessSync(dir);accessSync(cli);
    await new Promise((ok,fail)=>{
      const probe=createServer();
      probe.once('error',fail);
      probe.listen(port,()=>probe.close(ok));
    });
  }
  console.log('Verified local manabusiness_test and ports 4000, 5173, 8081.');
  if(process.argv.includes('--check')||stopping)return;
  for(const [cwd,cli,args,,extra] of services){
    const command=cwd===api?['--import',pathToFileURL(cli).href,...args]:[cli,...args];
    const child=spawn(process.execPath,command,{cwd,env:{...env,...extra},stdio:'inherit',windowsHide:true});
    children.add(child);
    child.once('error',()=>stop(1));
    child.once('exit',code=>{children.delete(child);if(!stopping)stop(code||1)});
  }
  console.log('Web http://localhost:5173 | API http://localhost:4000 | Expo localhost:8081 | Ctrl+C stops all');
  if(process.argv.includes('--smoke')){
    for(let attempt=0;attempt<40&&!stopping;attempt++){
      await new Promise(done=>setTimeout(done,750));
      try{
        const results=await Promise.all(['http://localhost:4000/','http://localhost:5173/','http://localhost:8081/status'].map(async endpoint=>{
          const response=await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(1500)});
          await response.text();return response.ok;
        }));
        if(results.every(Boolean)){console.log('PASS API, Vite and Metro responding');stop(0);return}
      }catch{/* Still starting. */}
    }
    stop(1);
  }
}
start().catch(()=>{console.error('Startup blocked. Check dependencies, local .env.test, database identity and free ports.');stop(1)});

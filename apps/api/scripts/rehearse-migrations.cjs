const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict')
const {Client}=require('pg')
const ref='mb_recovery_20261229102714164_924a915e11'
const uri=new URL(require('dotenv').parse(fs.readFileSync('.env')).DATABASE_URL)
assert.ok(['localhost','127.0.0.1'].includes(uri.hostname)&&uri.port==='5432')
const cfg={host:'127.0.0.1',port:5432,user:decodeURIComponent(uri.username),password:decodeURIComponent(uri.password)}

const name='mb_migration_'+crypto.randomBytes(12).toString('hex')
const quote=s=>'"'+s.replaceAll('"','""')+'"'
const sha=value=>crypto.createHash('sha256').update(value).digest('hex')
const root='prisma/migrations/'
const dirs=fs.readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort()
assert.equal(dirs.length,35)
assert.deepEqual(dirs.slice(31),[
  '20261216110139_synthetic_capture_evidence_uniqueness',
  '20261216112828_synthetic_activation_uniqueness',
  '20261216160000_provider_payment_uniqueness',
  '20261228120000_provider_api_reconciliation_evidence'
])
const files=dirs.map(d=>fs.readFileSync(root+d+'/migration.sql','utf8'))
const checks=files.slice(31).map(sql=>[...sql.matchAll(/\bCHECK\s*\(([\s\S]*?)\r?\n\);/g)].at(-1)[1])
const indexes=[]
for(const sql of files.slice(31)){
  for(const m of sql.matchAll(/CREATE UNIQUE INDEX\s+"?(\w+)"?\s+ON [^;]+;/g)){
    const field=/->>\s*'(\w+)'/.exec(m[0])[1]
    const action=/WHERE\s+"?action"?\s*=\s*'(\w+)'/.exec(m[0])[1]
    indexes.push({index:m[1],field,action})
  }
}
assert.equal(indexes.length,12)
assert.equal(new Set(indexes.map(i=>i.index)).size,12)
console.log('Inventory',dirs.length,'unique indexes',indexes.length,'check predicates',checks.length)
const db=new Client({...cfg,database:name})
const rows=async(sql,p)=>(await db.query(sql,p)).rows
async function identity(client,expected){
  const r=(await client.query(`select current_database() db, inet_server_addr() ip,inet_server_port() port,
    current_setting('server_version') ver, datdba=(select oid from pg_roles where rolname=current_user) owned
    from pg_database where datname=current_database()`)).rows[0]
  assert.ok(r.db===expected&&r.ip===cfg.host&&r.port===5432&&r.ver==='18.6')
  if(expected!=='postgres')assert.ok(r.owned&&expected===name&&/^mb_migration_[a-f0-9]{24}$/.test(expected))
  console.log('Verified',r.db,r.ip,r.port,r.ver)
}
const history=async n=>{
  const h=await rows('select migration_name,checksum,finished_at,rolled_back_at from public._prisma_migrations order by migration_name')
  assert.equal(h.length,n)
  h.forEach((r,i)=>assert.ok(r.migration_name===dirs[i]&&r.checksum===sha(files[i])&&r.finished_at&&!r.rolled_back_at))
  console.log('Matched migration names, completion and SHA256',n)
}
async function snapshot(){
  const tables=await rows("select tablename from pg_tables where schemaname='public' order by tablename")
  assert.equal(tables.length,54)
  const data={}
  let total=0
  for(const {tablename:t} of tables){
    if(t==='_prisma_migrations')continue
    const [r]=await rows(`select count(*)::int n, encode(sha256(convert_to(coalesce(string_agg(h,'' order by h collate "C"),''),'UTF8')),'hex') hash
      from (select encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') h from public.${quote(t)} x) hashes`)
    total+=r.n
    data[t]=r
  }
  assert.equal(total,153344)
  console.log('Business data',total,'rows in',Object.keys(data).length,'tables',sha(JSON.stringify(data)))
  return data
}
async function catalog(){
  const keys=await rows(`select conname,contype,convalidated and conenforced ok,pg_get_constraintdef(oid) def
    from pg_constraint where connamespace='public'::regnamespace and contype in ('p','f','u','c','x') order by conname`)
  const idx=await rows(`select c.relname,pg_get_indexdef(c.oid) def,i.indisvalid and i.indisready and i.indislive ok
    from pg_index i join pg_class c on c.oid=i.indexrelid where c.relnamespace='public'::regnamespace order by c.relname`)
  assert.ok(keys.concat(idx).every(r=>r.ok))
  return {keys,idx}
}
async function verifyFK(){
  const fk=await rows(`select conrelid::regclass::text child,confrelid::regclass::text parent,
    array(select attname::text from unnest(conkey) with ordinality k(n,o) join pg_attribute a on a.attrelid=conrelid and a.attnum=k.n order by o) ck,
    array(select attname::text from unnest(confkey) with ordinality k(n,o) join pg_attribute a on a.attrelid=confrelid and a.attnum=k.n order by o) pk
    from pg_constraint where connamespace='public'::regnamespace and contype='f'`)
  assert.equal(fk.length,79)
  for(const f of fk){
    const nonnull=f.ck.map(k=>'c.'+quote(k)+' IS NOT NULL').join(' AND ')
    const join=f.ck.map((k,i)=>'c.'+quote(k)+'=p.'+quote(f.pk[i])).join(' AND ')
    assert.equal((await rows('select 1 from '+f.child+' c where '+nonnull+' and not exists(select 1 from '+f.parent+' p where '+join+') limit 1')).length,0)
  }
  console.log('PASS 79 foreign keys, no orphans')
}
const target=new URL('postgresql://127.0.0.1:5432/'+name)
target.username=cfg.user
target.password=cfg.password
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|temp|tmp|path|pathext|appdata|localappdata|userprofile|comspec|windir)$/i.test(k)))
Object.assign(env,{DATABASE_URL:target.href,MB_MIGRATION_CLONE:name,DOTENV_CONFIG_PATH:'.env.nonexistent-rehearsal',
  ENABLE_MOCK_PAYMENTS:'false',NODE_ENV:'test',CHECKPOINT_DISABLE:'1',PRISMA_HIDE_UPDATE_MESSAGE:'1'})
function child(...args){
  const result=cp.spawnSync(process.execPath,args,{env,windowsHide:true,encoding:'utf8'})
  if(result.status!==0){
    console.error('Stopped',args[0],result.status,result.error?.code,
      (result.stdout+result.stderr).match(/\bP\d{4}\b|\bSQLSTATE \w+/g))
    process.exit(1)
  }
  console.log('PASS',args.join(' '))
}
async function run(){
  if(process.argv[2]!=='--execute')return
  const admin=new Client({...cfg,database:'postgres'})
  await admin.connect()
  await identity(admin,'postgres')
  const [info]=(await admin.query('select datdba=(select oid from pg_roles where rolname=current_user) owned, pg_stat_get_db_numbackends(oid) sessions from pg_database where datname=$1',[ref])).rows
  assert.ok(info.owned&&info.sessions===0)
  await admin.query('CREATE DATABASE '+quote(name)+' TEMPLATE '+quote(ref))
  console.log('Created',name)
  await admin.end()
  await db.connect()
  await identity(db,name)
  await history(31)
  const before=await snapshot(), base=await catalog()
  assert.ok(base.idx.length===191&&base.keys.length===133)
  const events='public."SubscriptionEvent"'
  for(const {field,action} of indexes){
    const result=await rows(`select 1 from ${events} where action=$1 and metadata->>$2::text is not null
      group by metadata->>$2::text having count(*)>1 limit 1`,[action,field])
    assert.equal(result.length,0)
  }
  for(const check of checks)assert.equal((await rows('select 1 from '+events+' where not ('+check+') limit 1')).length,0)
  console.log('PASS no duplicate keys or invalid evidence. Relevant events:',
    (await rows('select count(*) from '+events+' where action=any($1::text[])',[indexes.map(i=>i.action)]))[0].count)
  await identity(db,name)
  child('node_modules/prisma/build/index.js','migrate','deploy','--config','prisma.config.ts')
  await history(35)
  const after=await catalog()
  const added=['synthetic_capture_evidence_metadata_check','synthetic_activation_metadata_check','provider_payment_evidence_metadata_check']
  assert.equal(after.keys.length,136)
  assert.equal(after.idx.length,203)
  assert.deepEqual(after.keys.filter(k=>!added.includes(k.conname)),base.keys)
  assert.deepEqual(after.idx.filter(i=>!indexes.some(k=>k.index===i.relname)),base.idx)
  console.log('PASS 136 keys and checks, 203 valid indexes')
  await verifyFK()
  assert.deepEqual(await snapshot(),before)
  await identity(db,name)
  await evidenceTests()
  await identity(db,name)
  child('scripts/test-return-reports.mjs','--migration-clone')
  await history(35)
  assert.deepEqual(await snapshot(),before)
  await db.end()
  console.log('PASS migration rehearsal',name)
}
run().catch(e=>{console.error('Stopped',e.code||e.name,e.stack?.split('\n').find(l=>l.includes('rehearse-migrations.cjs:')));process.exit(1)})

async function evidenceTests(){
  await db.query('BEGIN')
  try{
    // Copy the deployed checks and indexes without creating a real subscription.
    await db.query('CREATE TEMP TABLE evidence (LIKE public."SubscriptionEvent" INCLUDING ALL) ON COMMIT DROP')
    const insert=(action,obj)=>db.query(`insert into evidence (id,"subscriptionId",action,"actorType",metadata)
      values ($1,'fixture',$2,'SYSTEM',$3)`,[crypto.randomUUID(),action,obj])
    async function reject(fn,code){
      await db.query('SAVEPOINT probe')
      await assert.rejects(fn,{code})
      await db.query('ROLLBACK TO probe')
      await db.query('RELEASE probe')
    }
    const fixture=(action,tag)=>{
      const synthetic=action.startsWith('SYNTHETIC_'), active=action.endsWith('_ACTIVATED')
      const id=(synthetic?'mock_':'')+tag
      return {mode:'TEST',synthetic,currency:'INR',amountMinor:100,realMoneyCollected:false,
        paymentId:'payment_'+tag,gatewayOrderId:'order_'+id,gatewayPaymentId:'pay_'+id,evidenceId:'evidence_'+tag,
        signatureVerified:synthetic,databaseVerified:true,providerVerified:!synthetic,
        verificationSource:'PROVIDER_API_RECONCILIATION',providerApiReconciled:!synthetic,
        subscriptionActivationAllowed:false,paymentMarkedPaid:active,subscriptionActivated:active,
        productionActivationAllowed:false,autoRenew:false}
    }
    for(const action of new Set(indexes.map(i=>i.action))){
      const obj=fixture(action,'1234567890')
      await insert(action,obj)
      await reject(()=>insert(action,{}),'23514')
      for(const {field} of indexes.filter(i=>i.action===action)){
        const alt=fixture(action,'0987654321')
        alt[field]=obj[field]
        await reject(()=>insert(action,alt),'23505')
      }
    }
    const capture='PROVIDER_TEST_CAPTURE_VERIFIED'
    await insert(capture,{...fixture(capture,'1111111111'),signatureVerified:true,
      verificationSource:'CHECKOUT_SIGNATURE',providerApiReconciled:false})
    await reject(()=>insert(capture,{...fixture(capture,'2222222222'),signatureVerified:true}),'23514')
    const eventId='evt_'+crypto.randomUUID()
    const webhook=()=>db.query(`insert into public."PaymentWebhookEvent"
      (id,gateway,"gatewayMode","gatewayEventId","eventType","payloadHash","updatedAt")
      values ($1,'RAZORPAY','TEST',$2,'payment.failed',$3,now())`,[crypto.randomUUID(),eventId,sha(eventId)])
    await webhook()
    await reject(webhook,'23505')
    console.log('PASS all 12 unique key probes, invalid metadata, signature/API evidence and webhook event-ID deduplication')
  }finally{await db.query('ROLLBACK')}
}

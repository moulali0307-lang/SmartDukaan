// Dedicated to this checksum-pinned custom archive. Run from apps/api.
const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto')
const dump='C:/Users/music/ManaBusiness-Backups/ManaBusiness-Staging-20261229-154047.dump'
const bin='C:/Program Files/PostgreSQL/18/bin/'
const digest=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const original=[dump,dump+'.7z',dump+'.sha256.txt'].map(digest)
assert.ok(fs.readFileSync(dump+'.sha256.txt','utf16le').replace(/\s/g,'').toLowerCase().includes(original[0]))
assert.equal(original[0],'bbd16a42cf6d17b0dadbc63de750ed2d34e4a974a2b7d9eddc1cc1eec87b3c98')
const sql=cp.execFileSync(bin+'pg_restore.exe',['--no-owner','--no-privileges','--no-statistics','-f','-',dump],{maxBuffer:128*1024*1024}).toString('latin1')

const lines=sql.split('\n'), counts=new Map(), migrations=new Map(), indexes=[], constraints=[]
let table=null,removed=0
for(let i=0;i<lines.length;i++){
  const line=lines[i].replace(/\r$/,'')
  if(table){
    if(line==='\\.'){table=null;continue}
    counts.set(table,counts.get(table)+1)
    if(table==='_prisma_migrations'){
      const [,checksum,finished,name,,rolled]=line.split('\t')
      assert.ok(finished!=='\\N' && rolled==='\\N' && !migrations.has(name))
      migrations.set(name,checksum)
    }
    continue
  }
  if(line.startsWith('COPY ')){
    table=/^COPY public\."?(\w+)"? \(.+\) FROM stdin;$/.exec(line)?.[1]
    assert.ok(table&&!counts.has(table))
    counts.set(table,0)
  }else if(/^ALTER TABLE ONLY public\.[\w"]+ ALTER COLUMN [\w"]+ SET \(pg_attver=\d+\);$/.test(line)){
    lines[i]=''; removed++
  }else{
    assert.ok(!line.includes('pg_attver'))
    const index=/^CREATE (?:UNIQUE )?INDEX "?([\w]+)"? ON /.exec(line)
    if(index)indexes.push(index[1])
    const key=/^    ADD CONSTRAINT "?(\w+)"? /.exec(line)
    if(key)constraints.push(key[1])
  }
}
assert.ok(!table && removed===639 && counts.size===54 && migrations.size===31)
assert.equal(indexes.length,137)
assert.equal(constraints.length,133)
const total=[...counts.values()].reduce((a,b)=>a+b,0)
assert.equal(total,153375)
const dirs=fs.readdirSync('prisma/migrations',{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name)
const missing=dirs.filter(n=>!migrations.has(n))
const changed=[...migrations].filter(([n,hash])=>!dirs.includes(n)||digest('prisma/migrations/'+n+'/migration.sql')!==hash)
console.log({removed,tables:counts.size,total,migrations:migrations.size,missing,localChecksumDifferences:changed.length})
const {Client}=require('pg')
const uri=new URL(require('dotenv').parse(fs.readFileSync('.env')).DATABASE_URL)
assert.ok(['localhost','127.0.0.1'].includes(uri.hostname)&&uri.port==='5432')
const cfg={host:'127.0.0.1',port:5432,user:decodeURIComponent(uri.username),password:decodeURIComponent(uri.password)}
const name='mb_recovery_'+new Date().toISOString().replace(/\D/g,'')+'_'+crypto.randomBytes(5).toString('hex')
const quote=s=>'"'+s.replaceAll('"','""')+'"'
async function connect(database){
  assert.ok(database==='postgres'||database===name)
  const db=new Client({...cfg,database})
  await db.connect()
  const r=(await db.query("select current_database() db,inet_server_addr() ip,inet_server_port() port,current_setting('server_version') ver")).rows[0]
  assert.ok(r.db===database&&r.ip===cfg.host&&r.port===5432&&r.ver==='18.6')
  return db
}
async function run(){
  if(process.argv[2]!=='--execute')return
  const admin=await connect('postgres')
  assert.ok(/^mb_recovery_\d{17}_[0-9a-f]{10}$/.test(name))
  await admin.query('CREATE DATABASE '+quote(name)+" TEMPLATE template0 ENCODING 'UTF8'")
  console.log('Created',name)
  await admin.end()
  const db=await connect(name)
  const rows=async q=>(await db.query(q)).rows
  assert.equal((await rows("select * from pg_tables where schemaname='public'")).length,0)
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)))
  env.PGPASSWORD=cfg.password
  const guard="DO $$ BEGIN IF current_database() <> '"+name+"' OR inet_server_addr() <> '127.0.0.1'::inet OR inet_server_port() <> 5432 THEN RAISE EXCEPTION 'wrong target'; END IF; END $$;\n"
  const restore=cp.spawnSync(bin+'psql.exe',['-X','-w','-h',cfg.host,'-p','5432','-U',cfg.user,'-d',name,
    '-q','--single-transaction','-v','ON_ERROR_STOP=1','-f','-'],{env,windowsHide:true,input:Buffer.from(guard+lines.join('\n'),'latin1')})
  if(restore.status!==0){
    console.error('Stopped at',restore.stderr?.toString().match(/stdin>?:\d+/)?.[0]||'psql',restore.error?.code||restore.status)
    process.exit(1)
  }
  console.log('Restore committed')
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const tables=await rows("select tablename from pg_tables where schemaname='public'")
  assert.equal(tables.length,counts.size)
  for(const {tablename:t} of tables){
    assert.ok(counts.has(t))
    assert.equal((await rows('select count(*)::int n from public.'+quote(t)))[0].n,counts.get(t))
  }
  console.log('All table counts matched',total)
  const history=await rows('select migration_name,checksum,finished_at,rolled_back_at from public._prisma_migrations')
  assert.equal(history.length,migrations.size)
  for(const m of history)assert.ok(m.finished_at&&!m.rolled_back_at&&migrations.get(m.migration_name)===m.checksum)
  const keys=await rows("select conname,contype,convalidated,conenforced from pg_constraint where connamespace='public'::regnamespace and contype in ('p','u','f','c','x')")
  assert.deepEqual(keys.map(k=>k.conname).sort(),constraints.sort())
  assert.ok(keys.every(k=>k.convalidated&&k.conenforced))
  const idx=await rows("select c.relname,i.indisvalid,i.indisready,i.indislive from pg_index i join pg_class c on c.oid=i.indexrelid where c.relnamespace='public'::regnamespace")
  assert.deepEqual(idx.map(i=>i.relname).sort(),indexes.concat(keys.filter(k=>k.contype==='p').map(k=>k.conname)).sort())
  assert.ok(idx.every(i=>i.indisvalid&&i.indisready&&i.indislive))
  const seq=await rows("select * from pg_sequences where schemaname='public'")
  assert.equal(seq.length,0)
  assert.equal((await rows("select 1 from pg_type where typnamespace='public'::regnamespace and typtype='e'")).length,24)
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
  await db.query('COMMIT')
  await db.end()
  assert.deepEqual([dump,dump+'.7z',dump+'.sha256.txt'].map(digest),original)
  console.log('Verified',name,{migrations:history.length,keys:keys.length,foreignKeys:fk.length,indexes:idx.length,sequences:seq.length,orphans:0,originalsUnchanged:true})
}
run().catch(e=>{console.error('Stopped',e.code||e.name,e.stack?.split('\n').find(l=>l.includes('rehearse-staging-restore.cjs:')));process.exit(1)})

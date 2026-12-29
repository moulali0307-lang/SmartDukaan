// Offline configuration inspection only. Never load .env files or log values.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8').replace(/^\uFEFF/,''));
const hosting=json('../../web/vercel.json');
const profile=json('../../mobile/eas.json').build.production;
const mobile=json('../../mobile/app.json').expo;
function url(value){
  try{return new URL(value)}catch{return null}
}
function httpsOrigin(value){
  const u=url(value);
  return u?.protocol==='https:' && u.origin===value && !u.hostname.includes('*') &&
    !/(localhost|\.invalid|\.example|\.test|example\.com|127\.0\.0\.1|\[::1\])$/i.test(u.hostname);
}
function inspect(env,part){
  const failures=[];
  function check(valid,label){if(!valid)failures.push(label)}
  if(part==='api'){
    check(env.NODE_ENV==='production','NODE_ENV');
    const db=url(env.DATABASE_URL);
    check(db && ['postgres:','postgresql:'].includes(db.protocol) && db.hostname &&
      !/^(localhost|127\.|\[::1\])/.test(db.hostname) && db.username && db.password &&
      db.pathname.length>1 && !/test/i.test(db.pathname) &&
      !['host','port','database','user','password','options','ssl'].some(k=>db.searchParams.has(k)),
      'DATABASE_URL target and credentials');
    check(db?.searchParams.getAll('sslmode').length===1 && db.searchParams.get('sslmode')==='verify-full',
      'DATABASE_URL explicit verify-full TLS profile');
    check(env.WEB_ORIGIN?.split(',').every(s=>httpsOrigin(s.trim())),'WEB_ORIGIN');
    for(const name of ['JWT_SECRET','OTP_HASH_SECRET'])check(env[name]?.trim().length>=32,name);
    check(env.JWT_SECRET!==env.OTP_HASH_SECRET,'independent secrets');
    check(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.includes('@'),'password reset delivery');
    check(env.ENABLE_MOCK_PAYMENTS==='false','mock payment disablement');
    for(const key of ['ENABLE_RAZORPAY_TEST_ORDERS','ENABLE_POS_TEST_SPLIT_PAYMENTS','ENABLE_PROVIDER_WEBHOOK_INBOX',
        'ENABLE_MERCHANT_TEST_EXECUTION','ENABLE_PROVIDER_WEBHOOK_RECONCILIATION',
        'ENABLE_PROVIDER_API_RECONCILIATION','ENABLE_PROVIDER_PAYMENT_VERIFICATION',
        'ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION','ENABLE_MOCK_SCHEDULER',
        'ENABLE_SYNTHETIC_CAPTURE_PERSISTENCE','ENABLE_SYNTHETIC_CAPTURE_VALIDATION',
        'ENABLE_SYNTHETIC_CAPTURE_VERIFICATION','ENABLE_SYNTHETIC_ORDER_LINKING',
        'ENABLE_SYNTHETIC_PAYMENT_WORKFLOW','ENABLE_SYNTHETIC_RECONCILIATION',
        'ENABLE_SYNTHETIC_SUBSCRIPTION_ACTIVATION','OFFLINE_CASH_SYNC_ENABLED']){
      check(!env[key]||env[key]==='false',key);
    }
  }
  if(part==='web'){
    for(const key of ['VITE_OFFLINE_CASH_ENABLED','VITE_OFFLINE_CASH_CAPTURE_ENABLED']){
      check(!env[key]||env[key]==='false',key);
    }
    check(httpsOrigin(env.VITE_PUBLIC_SITE_URL) && !/staging/i.test(env.VITE_PUBLIC_SITE_URL),'VITE_PUBLIC_SITE_URL production origin');
    check(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(env.VITE_PUBLIC_CONTACT_EMAIL??'') &&
      !/@(?:example\.com|.*\.(invalid|test|example))$/i.test(env.VITE_PUBLIC_CONTACT_EMAIL),'VITE_PUBLIC_CONTACT_EMAIL');
    check(httpsOrigin(env.VITE_API_URL) && !/staging/i.test(env.VITE_API_URL),'VITE_API_URL production origin');
    check(!hosting.rewrites.some(r=>/staging/i.test(r.destination)),'Vercel staging rewrite');
    check(hosting.outputDirectory==='dist'&&hosting.framework==='vite','Vite hosting settings');
  }
  if(part==='mobile'){
    check(httpsOrigin(env.EXPO_PUBLIC_WEB_URL)&&!/staging/i.test(env.EXPO_PUBLIC_WEB_URL),'EXPO_PUBLIC_WEB_URL production origin');
    check(profile.android.buildType==='app-bundle'&&profile.ios.simulator===false,'native distribution targets');
    check(mobile.android.permissions.includes('android.permission.CAMERA')&&
      mobile.ios.infoPlist.NSCameraUsageDescription,'camera declarations');
  }
  return failures;
}
const part=process.argv[2];
if(part==='--self-test'){
  const good={NODE_ENV:'production',WEB_ORIGIN:'https://shop.synthetic.local',
    JWT_SECRET:crypto.randomUUID(),OTP_HASH_SECRET:crypto.randomUUID(),
    RESEND_API_KEY:crypto.randomUUID(),EMAIL_FROM:'demo@example.invalid',ENABLE_MOCK_PAYMENTS:'false'};
  const target=new URL('postgresql://db.synthetic.local/shop?sslmode=verify-full');
  target.username='fixture';target.password=crypto.randomUUID();
  good.DATABASE_URL=target.href;
  assert.deepEqual(inspect(good,'api'),[]);
  for(const overrides of [{JWT_SECRET:''},{OTP_HASH_SECRET:good.JWT_SECRET},{ENABLE_POS_TEST_SPLIT_PAYMENTS:'true'},
    {WEB_ORIGIN:'http://localhost'},{DATABASE_URL:target.href.replace('verify-full','disable')},{DATABASE_URL:'malformed'}]){
    assert.ok(inspect({...good,...overrides},'api').length);
  }
  assert.deepEqual(inspect({EXPO_PUBLIC_WEB_URL:good.WEB_ORIGIN},'mobile'),[]);
  assert.ok(inspect({VITE_API_URL:'http://localhost'},'web').includes('VITE_API_URL production origin'));
  for(const key of ['ENABLE_PROVIDER_SUBSCRIPTION_ACTIVATION','ENABLE_SYNTHETIC_PAYMENT_WORKFLOW',
      'ENABLE_PROVIDER_PAYMENT_VERIFICATION','ENABLE_MOCK_SCHEDULER','OFFLINE_CASH_SYNC_ENABLED']){
    assert.ok(inspect({...good,[key]:'true'},'api').includes(key));
  }
  assert.ok(inspect({VITE_OFFLINE_CASH_ENABLED:'true'},'web').includes('VITE_OFFLINE_CASH_ENABLED'));
  const missing=inspect({},'web');
  assert.ok(missing.includes('VITE_PUBLIC_SITE_URL production origin') && missing.includes('VITE_PUBLIC_CONTACT_EMAIL'));
  const configured=inspect({VITE_PUBLIC_SITE_URL:good.WEB_ORIGIN,VITE_PUBLIC_CONTACT_EMAIL:'demo@synthetic.local'},'web');
  assert.ok(!configured.some(label=>label.includes('VITE_PUBLIC')));
  console.log('PASS offline synthetic configuration checks');
}else{
  assert.ok(['api','web','mobile'].includes(part),'Use api, web, mobile or --self-test');
  const failures=inspect(process.env,part);
  console.log(part,failures.length?'HOLD: '+failures.join(', '):'offline checks passed');
  if(failures.length)process.exitCode=1;
}

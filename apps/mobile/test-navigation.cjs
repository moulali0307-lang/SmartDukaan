// Exercise the installed WebView dispatcher and app callbacks with no native links.
const fs=require('node:fs'), ts=require('typescript'), assert=require('node:assert/strict');
const opened=[];
const native=new Proxy({
  Linking:{canOpenURL:async()=>true,openURL:async url=>opened.push(url)},
  StyleSheet:{create:s=>s}
},{get:(o,k)=>o[k]||k});
const react={createElement:(type,props,...children)=>({type,props,children}),
  useRef:()=>({current:null}),useState:v=>[v,()=>{}]};
function load(file,origin,dev=false){
  const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022
  }}).outputText;
  const out={};
  const modules={react,'react-native':native,'react-native-webview':'WebView','./WebView.styles':{}};
  new Function('exports','require','process','__DEV__',js)(out,k=>modules[k]||require(k),
    {env:{EXPO_PUBLIC_WEB_URL:origin}},dev);
  return out;
}
const {createOnShouldStartLoadWithRequest:dispatcher}=load('node_modules/react-native-webview/src/WebViewShared.tsx');
function render(origin,dev=false){
  const tree=load('App.tsx',origin,dev).default();
  const views=[];
  function walk(x){if(x?.children){views.push(x);x.children.forEach(walk)}}
  walk(tree);return views;
}
(async()=>{
  const origin='https://app.example.invalid';
  const web=render(origin).find(v=>v.type==='WebView').props;
  assert.equal(web.source.uri,origin);
  assert.equal(web.mixedContentMode,'never');
  let decision;
  const navigate=dispatcher(v=>decision=v,web.originWhitelist,web.onShouldStartLoadWithRequest);
  for(const [url,allow,external] of [[origin+'/billing',true,false],['http://app.example.invalid',false,false],
      ['tel:0000',false,false],['https://other.example.invalid',false,false],
      ['https://user@app.example.invalid',false,false],['https://wa.me:8443/',false,false],
      ['https://wa.me/',false,true],['https://api.whatsapp.com/send',false,true]]){
    opened.length=0;
    navigate({nativeEvent:{url,lockIdentifier:1}});
    await new Promise(r=>setImmediate(r));
    assert.equal(decision,allow,url);
    assert.equal(opened.length,external?1:0,'External dispatch '+url);
  }
  for(const value of ['', 'http://app.example.invalid','https://user@app.example.invalid']){
    assert.ok(!render(value).some(v=>['WebView','TextInput'].includes(v.type)));
  }
  assert.ok(render('',true).some(v=>v.type==='TextInput'));
  console.log('PASS mocked WebView request dispatch, trusted startup, preview fallback and WhatsApp handoff');
})();

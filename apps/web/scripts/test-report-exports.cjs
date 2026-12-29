const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const options={title:'Sales',shopName:'Synthetic',currency:'INR',timezone:'Asia/Kolkata',
 from:'2026-12-29',to:'2026-12-29',metrics:[{key:'netSales',value:'-118.25'}],
 sections:[{name:'Daily',rows:[{sales:'-118.25',orders:0}]}],notes:[]};
function load(name){
 const js=ts.transpileModule(fs.readFileSync('src/services/report'+name+'.ts','utf8'),
 {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const out={};
 new Function('exports','require',js)(out,require);
 return out['exportReport'+name];
}
(async()=>{
 const pdf=load('Pdf'),excel=load('Excel');
 const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'mana-export-'));
 process.chdir(dir);
 await pdf(options);
 const bytes=fs.readFileSync(fs.readdirSync('.')[0]);
 assert.ok(bytes.toString().startsWith('%PDF')&&bytes.includes('-118.25'));
 console.log('PASS PDF negative amount');
 let blob;
 URL.createObjectURL=b=>{blob=b;return 'blob:test'};
 global.document={createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 await excel(options);
 const book=new (require('exceljs').Workbook)();
 await book.xlsx.load(await blob.arrayBuffer());
 assert.ok(book.worksheets.length>=2 && book.worksheets.every(ws=>JSON.stringify(ws.getSheetValues()).includes('-118.25')));
 console.log('PASS XLSX summary and detail negative amount');
})();

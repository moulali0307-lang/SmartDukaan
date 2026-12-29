import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join,resolve} from "node:path"
import pages from "../src/publicPages.json" with {type:"json"}

const cwd=mkdtempSync(join(tmpdir(),"mana-seo-"))
mkdirSync(join(cwd,"dist"))
const site="https://retail.example.invalid"
const read=file=>readFileSync(join(cwd,"dist",file),"utf8")
for(const origin of ["",site]){
  writeFileSync(join(cwd,"dist/index.html"),readFileSync("index.html"))
  execFileSync(process.execPath,[resolve("scripts/public-seo.mjs")],{cwd,env:{
    ...process.env,VITE_PUBLIC_SITE_URL:origin,VITE_GOOGLE_SITE_VERIFICATION:"test_token",
    VITE_PUBLIC_CONTACT_EMAIL:"test@example.invalid"
  }})
  assert.match(read("workspace.html"),/noindex/)
  for(const [path,[title]] of Object.entries(pages)){
    const html=read(path+"/index.html")
    assert.ok(html.includes("<title>"+title))
    assert.ok(html.includes("test_token"))
    assert.equal(html.includes('rel="canonical" href="'+site+path+'"'),!!origin)
    assert.equal(html.includes("noindex"),!origin)
    assert.equal(read("sitemap.xml").includes("<loc>"+site+path+"</loc>"),!!origin)
    const graph=JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1])
    assert.equal(graph["@graph"][1].name,"Shaik Moulali")
  }
  assert.equal(read("robots.txt").includes("Sitemap: "+site),!!origin)
}
console.log("PASS configured and unconfigured public SEO")

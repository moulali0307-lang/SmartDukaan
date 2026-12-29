import pages from "../src/publicPages.json"
const log:string[]=[]
const endpoint="/__mb_pos_result/"+new URLSearchParams(location.search).get("nonce")
async function run(){
  for(const path of [...Object.keys(pages),"/login","/register","/reports"]){
    const frame=document.createElement("iframe")
    frame.src=path
    frame.width="320"
    frame.height="800"
    document.body.append(frame)
    await new Promise(resolve=>frame.onload=resolve)
    const doc=frame.contentDocument!
    for(let i=0;i<100 && !doc.querySelector("h1, form");i++)await new Promise(r=>setTimeout(r,100))
    if(path==="/reports" && frame.contentWindow?.location.pathname!=="/login") throw Error("Protected route exposed")
    if(path in pages && (!doc.querySelector("h1") || !doc.querySelector('a[href="/register"]') || !doc.querySelector('a[href="/login"]')))throw Error("Navigation missing "+path)
    if(path==="/pricing"){
      for(let i=0;i<50 && !doc.querySelector(".sp-price");i++)await new Promise(r=>setTimeout(r,100))
      const price=()=>doc.querySelector(".sp-price")?.textContent
      if(!price()?.includes("120"))throw Error("Monthly price missing")
      doc.querySelector<HTMLButtonElement>(".sp-cycle button:last-child")!.click()
      await new Promise(r=>setTimeout(r,150))
      if(!price()?.includes("999") || !doc.querySelector(".sp-choose:disabled"))throw Error("Yearly price or checkout gate")
    }
    for(const width of [320,375,768,1280]){
      frame.width=String(width)
      await new Promise(r=>setTimeout(r,100))
      const html=doc.documentElement
      if(html.scrollWidth>html.clientWidth+1) throw Error(Array.from(doc.querySelectorAll("*")).filter(el=>el.getBoundingClientRect().right>html.clientWidth+1).slice(0,5).map(el=>el.className).join(",")+path+" overflow at "+width+" by "+(html.scrollWidth-html.clientWidth))
    }
    log.push("PASS "+path+" navigation and page widths")
    frame.remove()
  }
}
run().then(()=>({ok:true,log})).catch(error=>({ok:false,log,error:String(error)}))
  .then(result=>fetch(endpoint,{method:"POST",body:JSON.stringify(result)}))

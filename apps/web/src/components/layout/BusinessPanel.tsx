import { useEffect, useState } from "react";
import { Building2, Store, Users, Wallet, ShoppingBag, RefreshCw } from "lucide-react";
import { apiRequest } from "../../services/api";
import "./BusinessPanel.css";
type Overview = {name:string;initialized:boolean;currency:string;shops:{id:string;name:string;status:string}[];shopLimit:number;userLimit:number;activeUsers:number;grossSales:string;orders:number};
export default function BusinessPanel() {
 const [data,setData]=useState<Overview|null>(null);
 const [error,setError]=useState("");
 const [revision,setRevision]=useState(0);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 useEffect(()=>{const controller=new AbortController(); setError(""); apiRequest<{success:boolean;data:Overview}>("/api/business/overview",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setData(r.data);}).catch(()=>{if(!controller.signal.aborted)setError("Business overview unavailable.");}); return ()=>controller.abort();},[revision]);
 async function initialize(){setBusy(true);setNotice("");try{await apiRequest("/api/business/initialize",{method:"POST",body:JSON.stringify({})});setRevision(v=>v+1);}catch{setNotice("Unable to initialize business. Please check access and try again.");}finally{setBusy(false);}}
 const money=(amount:string,currency:string)=>{try{return new Intl.NumberFormat("en-IN",{style:"currency",currency}).format(Number(amount));}catch{return `${currency} ${amount}`;}};
 return <section className="sd-biz"><header className="sd-biz-head"><div><span className="sd-biz-kicker"><Building2 size={17}/> BUSINESS MANAGEMENT</span><h2>{data?.name || "Business overview"}</h2><p>Manage your shops and monitor business performance.</p></div><button type="button" className="sd-biz-refresh" onClick={()=>setRevision(v=>v+1)} aria-label="Refresh business overview"><RefreshCw size={18}/></button></header>
 {error ? <p role="alert" className="sd-biz-message">{error}</p> : !data ? <p className="sd-biz-message">Loading business overview...</p> : <><div className="sd-biz-grid">
 {([{label:"Total shops",value:data.shops.length,detail:data.shopLimit ? `Plan limit: ${data.shopLimit}` : "Plan not configured",Icon:Store,tone:"blue"},{label:"Active users",value:data.activeUsers,detail:data.userLimit ? `Plan limit: ${data.userLimit}` : "Plan not configured",Icon:Users,tone:"purple"},{label:"Lifetime gross sales",value:money(data.grossSales,data.currency),detail:"Before returns",Icon:Wallet,tone:"green"},{label:"Total orders",value:data.orders,detail:"Completed sales",Icon:ShoppingBag,tone:"orange"}]).map(({label,value,detail,Icon,tone})=><article key={label} className={`sd-biz-stat sd-biz-${tone}`}><div className="sd-biz-stat-top"><span>{label}</span><Icon size={22}/></div><strong>{value}</strong><small>{detail}</small></article>)}
 </div><div className="sd-biz-locations"><h3>Business locations</h3>{data.shops.map(s=><div className="sd-biz-shop" key={s.id}><span className="sd-biz-shop-icon"><Store size={20}/></span><strong>{s.name}</strong><span className="sd-biz-status">{s.status}</span></div>)}<div className="sd-biz-footer">{!data.initialized && <button type="button" disabled={busy} onClick={initialize}>{busy?"Initializing...":"Initialize business"}</button>}<small>Shop creation and switching are not enabled yet.</small></div>{notice && <p role="alert">{notice}</p>}</div></>}
 </section>;
}
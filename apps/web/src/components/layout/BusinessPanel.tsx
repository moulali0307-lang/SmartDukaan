import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
type Overview = {name:string;initialized:boolean;currency:string;shops:{id:string;name:string;status:string}[];shopLimit:number;userLimit:number;activeUsers:number;grossSales:string;orders:number};
export default function BusinessPanel() {
 const [data,setData]=useState<Overview|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{const controller=new AbortController(); apiRequest<{success:boolean;data:Overview}>("/api/business/overview",{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setData(r.data);}).catch(()=>{if(!controller.signal.aborted)setError("Business overview unavailable.");}); return ()=>controller.abort();},[]);
 return <section style={{border:"1px solid #94a3b8",borderRadius:12,padding:16,margin:"12px 0"}}><h3>Business overview</h3>{error ? <p>{error}</p> : !data ? <p>Loading...</p> : <><strong>{data.name}</strong><p>Shops: {data.shops.length} / {data.shopLimit || "Not configured"} | Active users: {data.activeUsers} / {data.userLimit || "Not configured"}</p><p>Lifetime gross sales (before returns): {data.currency} {data.grossSales} | Orders: {data.orders}</p><ul>{data.shops.map(s=><li key={s.id}>{s.name} - {s.status}</li>)}</ul><small>Shop creation and switching are not enabled yet.</small></>}</section>;
}
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../services/api";
import "./SubscriptionBanner.css";
type Access = { reminder?: { kind: string; message: string } | null; status: string; planName: string | null; enforcementEnabled: boolean; eligible: boolean; canWrite: boolean; daysRemaining: number | null };
export default function SubscriptionBanner({ owner }: { owner: boolean }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      try {
        const response = await apiRequest<{ data: Access }>("/api/subscription-access/current", { signal: controller.signal });
        if (!controller.signal.aborted) { setAccess(response.data); setFailed(false); }
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { busy = false; }
    }
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  if (failed) return <div className="sd-sub-banner">Subscription status temporarily unavailable.</div>;
  if (!access || (access.status === "ACTIVE" && (access.daysRemaining ?? 0) > 7)) return null;
  return <div className={`sd-sub-banner ${access.canWrite ? "" : "sd-sub-blocked"}`} role="status"><div><strong>{access.planName ?? "Subscription"}  -  {access.status.replace(/_/g, " ")}</strong><div>{access.daysRemaining !== null ? `${access.daysRemaining} days remaining. ` : ""}{!access.canWrite ? "Read-only access. " : !access.enforcementEnabled ? "Preview mode: business operations remain available. " : ""}</div></div>{owner && access.reminder && <div className="sd-renewal-reminder">{access.reminder.message}</div>}{owner ? <Link to="/subscription">Manage subscription</Link> : <span>Contact store owner</span>}</div>;
}
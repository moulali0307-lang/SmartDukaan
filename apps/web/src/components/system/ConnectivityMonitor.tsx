import { useEffect, useRef, useState } from "react";
import "./ConnectivityMonitor.css";

export default function ConnectivityMonitor() {
  const [online, setOnline] = useState(navigator.onLine);
  const [restored, setRestored] = useState(false);

  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const disconnect = () => {
      window.clearTimeout(timer.current);
      setOnline(false);
      setRestored(false);
    };

    const reconnect = () => {
      setOnline(true);
      setRestored(true);

      window.clearTimeout(timer.current);

      timer.current = window.setTimeout(() => {
        setRestored(false);
      }, 4000);
    };

    window.addEventListener("offline", disconnect);
    window.addEventListener("online", reconnect);

    return () => {
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("online", reconnect);
      window.clearTimeout(timer.current);
    };
  }, []);

  if (online && !restored) return null;

  return (
    <div
      className={
        "sd-connectivity " +
        (online ? "sd-connected" : "sd-disconnected")
      }
      role="status"
      aria-live="polite"
    >
      <span className="sd-connectivity-dot" />

      <div>
        <strong>
          {online
            ? "Network connection restored"
            : "You are offline"}
        </strong>

        <small>
          {online
            ? "Check pending transactions before retrying."
            : "Avoid submitting payments or sales until connected."}
        </small>
      </div>
    </div>
  );
}
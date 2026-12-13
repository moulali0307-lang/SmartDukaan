import {
  useEffect,
  useRef,
  useState
} from "react";

import {
  CloudOff,
  CloudUpload,
  RefreshCw,
  CheckCircle,
  AlertTriangle
} from "lucide-react";

import {
  getOfflineCashSales
} from "../../services/offline/offlineCashQueue";

import type {
  OfflineCashSale
} from "../../services/offline/offlineCashQueue";

import {
  offlineCashEnabled,
  synchronizeOfflineCashSales
} from "../../services/offline/offlineCashSync";

import {
  getSharedSessionId,
  getAccessToken
} from "../../services/api";

import "./OfflineCashPanel.css";

interface Props {
  storeId: string;
  userId: string;
  disabled: boolean;
  money: (amount: number) => string;
}

export default function OfflineCashPanel({
  storeId,
  userId,
  disabled,
  money
}: Props) {

  const [sales, setSales] =
    useState<OfflineCashSale[]>([]);

  const [online, setOnline] =
    useState(navigator.onLine);

  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState("");

  const lock = useRef(false);

  useEffect(() => {

    let active = true;
    const session = getSharedSessionId();

    const valid = () =>
      active &&
      !!getAccessToken() &&
      session === getSharedSessionId();

    setSales([]);

    async function refresh() {
      try {
        const rows = await getOfflineCashSales(
          storeId,
          userId
        );

        if (valid()) setSales(rows);

      } catch {
        if (valid()) {
          setMessage("Local queue storage unavailable.");
        }
      }
    }

    async function autoSync() {

      if (!valid()) return;

      setOnline(navigator.onLine);

      if (
        offlineCashEnabled &&
        !disabled &&
        navigator.onLine &&
        !lock.current
      ) {

        lock.current = true;
        setBusy(true);

        try {

          await synchronizeOfflineCashSales(
            storeId,
            userId
          );

        } catch {

          if (valid()) {
            setMessage(
              "Synchronization paused. Pending records preserved."
            );
          }

        } finally {

          lock.current = false;

          if (valid()) setBusy(false);
        }
      }

      await refresh();
    }

    const update = () => {
      void autoSync();
    };

    void refresh();

    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("focus", update);

    const timer = window.setInterval(update, 30000);

    return () => {

      active = false;

      window.clearInterval(timer);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("focus", update);
    };

  }, [storeId, userId, disabled]);

  async function syncNow() {

    if (
      lock.current ||
      disabled ||
      !online ||
      !offlineCashEnabled
    ) return;

    const session = getSharedSessionId();

    lock.current = true;
    setBusy(true);
    setMessage("");

    try {

      await synchronizeOfflineCashSales(
        storeId,
        userId
      );

      const rows = await getOfflineCashSales(
        storeId,
        userId
      );

      if (session !== getSharedSessionId()) return;

      setSales(rows);
      setMessage("Synchronization check completed.");

    } catch {

      if (session === getSharedSessionId()) {
        setMessage(
          "Unable to synchronize. Pending records preserved."
        );
      }

    } finally {

      lock.current = false;

      if (session === getSharedSessionId()) {
        setBusy(false);
      }
    }
  }

  const pending = sales.filter(
    sale =>
      sale.status === "PENDING" ||
      sale.status === "SYNCING"
  );

  const review = sales.filter(
    sale => sale.status === "REVIEW_REQUIRED"
  );

  const synced = sales.filter(
    sale => sale.status === "SYNCED"
  );

  const pendingTotal = pending.reduce(
    (sum, sale) => sum + sale.totalAmount,
    0
  );

  return (
    <section className="mb-cash-panel">

      <div className="mb-cash-heading">

        <div className="mb-cash-title">
          {online
            ? <CloudUpload size={21} />
            : <CloudOff size={21} />
          }

          <div>
            <strong>Offline Cash Transactions</strong>
            <small>
              {online ? "Connected" : "Offline mode"}
            </small>
          </div>
        </div>

        <span className={
          online
            ? "mb-cash-online"
            : "mb-cash-offline"
        }>
          {online ? "Online" : "Offline"}
        </span>

      </div>

      {!offlineCashEnabled && (
        <div className="mb-cash-notice">
          Offline checkout is not enabled.
          Synchronization is in protected test mode.
        </div>
      )}

      <div className="mb-cash-stats">

        <div>
          <small>Pending</small>
          <strong>{pending.length}</strong>
        </div>

        <div>
          <small>Needs review</small>
          <strong>{review.length}</strong>
        </div>

        <div>
          <small>Synced</small>
          <strong>{synced.length}</strong>
        </div>

      </div>

      <div className="mb-cash-total">
        <span>Pending transaction value</span>
        <strong>{money(pendingTotal)}</strong>
      </div>

      <div className="mb-cash-actions">

        <button
          type="button"
          disabled={
            busy ||
            disabled ||
            !online ||
            !offlineCashEnabled ||
            pending.length === 0
          }
          onClick={() => void syncNow()}
        >
          <RefreshCw size={15} />
          {busy ? "Synchronizing..." : "Sync Now"}
        </button>

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? "Hide Records" : "View Records"}
        </button>

      </div>

      {message && <p role="status">{message}</p>}

      {expanded && (
        <div className="mb-cash-records">

          {!sales.length && (
            <p>No offline cash transactions.</p>
          )}

          {sales.map(sale => (

            <article key={sale.requestId}>

              <div className="mb-cash-record-heading">

                <strong>{money(sale.totalAmount)}</strong>

                <span>
                  {sale.status === "SYNCED" && (
                    <CheckCircle size={15} />
                  )}

                  {sale.status === "REVIEW_REQUIRED" && (
                    <AlertTriangle size={15} />
                  )}

                  {sale.status.replaceAll("_", " ")}
                </span>

              </div>

              <small>
                {new Date(sale.createdAt).toLocaleString()}
              </small>

              <small>
                Reference: {sale.requestId}
              </small>

              <small>
                Products: {sale.items.length}
                {" | "}
                Attempts: {sale.attempts}
              </small>

              {sale.invoiceNumber && (
                <small>
                  Invoice: {sale.invoiceNumber}
                </small>
              )}

              {sale.reviewReason && (
                <p>{sale.reviewReason}</p>
              )}

              {sale.status === "REVIEW_REQUIRED" && (
                <p>
                  Manager review required.
                  Do not collect payment again.
                </p>
              )}

            </article>
          ))}

        </div>
      )}

      <small className="mb-cash-footer">
        Pending records are not confirmed invoices.
        Server confirmation is required.
      </small>

    </section>
  );
}
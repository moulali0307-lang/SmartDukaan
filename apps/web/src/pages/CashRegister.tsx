import { useStoreCurrency } from "../context/StoreCurrencyContext";
import CashRegisterHistory from "../components/cash-register/CashRegisterHistory";
import { useEffect, useRef, useState } from "react";
import { ApiRequestError } from "../services/api";
import {
  getTodayRegister,
  getCashBalance,
  openCashRegister,
  recordCashMovement,
  closeCashRegister,
} from "../services/cashRegister.api";

import type {
  CashRegister as Register,
  CashBalance,
  CashMovementType,
} from "../services/cashRegister.api";

import "./CashRegister.css";

type Action = "OPEN" | "CASH_IN" | "CASH_OUT" | "CLOSE";

const validAmount = /^\d{1,10}(\.\d{1,2})?$/;

export default function CashRegister() {
  const { money, currency } = useStoreCurrency();

  const formatCash = (
    value: string | number | null | undefined
  ) => money(value ?? 0);

  const [register, setRegister] = useState<Register | null>(null);
  const [balance, setBalance] = useState<CashBalance | null>(null);
  const [date, setDate] = useState("");
  const [timezone, setTimezone] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [ready, setReady] = useState(false);

  const lock = useRef(false);
  const movementRequest = useRef<{
    key: string;
    id: string;
  } | null>(null);

  async function load() {
    setLoading(true);
    setReady(false);
    setError("");

    try {
      const today = await getTodayRegister();

      setDate(today.businessDate);
      setTimezone(today.timezone);
      setRegister(today.data);
      setBalance(null);

      try {
        const live = await getCashBalance();

        setRegister(
          today.data?.id === live.data.register.id
            ? today.data
            : live.data.register
        );

        setBalance(live.data.balance);
        setTimezone(live.data.timezone);
      } catch (err) {
        if (
          !(err instanceof ApiRequestError) ||
          err.status !== 404
        ) {
          throw err;
        }

        if (today.data?.status === "OPEN") {
          throw new Error("Register changed. Refresh again.");
        }
      }

      setReady(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load register"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function showAction(next: Action) {
    setAction(next);
    setAmount("");
    setNotes("");
    setError("");
    setMessage("");
  }

  const expected = balance?.expectedCash ?? register?.expectedCash;
  const difference = validAmount.test(amount) && expected != null
    ? Math.round(Number(amount) * 100) -
      Math.round(Number(expected) * 100)
    : null;

  async function submit() {
    if (!action || lock.current || !ready) return;

    if (!validAmount.test(amount)) {
      setError("Enter a valid amount with up to two decimal places.");
      return;
    }

    const reason = notes.trim();

    if (
      (action === "CASH_IN" || action === "CASH_OUT") &&
      (Number(amount) <= 0 || reason.length < 3)
    ) {
      setError("Enter a positive amount and a valid reason.");
      return;
    }

    if (
      action === "CLOSE" &&
      difference !== null &&
      difference !== 0 &&
      reason.length < 3
    ) {
      setError("Explain the cash shortage or excess.");
      return;
    }

    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      if (action === "OPEN") {
        await openCashRegister(amount, reason);
      } else if (action === "CLOSE" && register) {
        await closeCashRegister(register.id, amount, reason);
      } else if (
        action === "CASH_IN" ||
        action === "CASH_OUT"
      ) {
        const key = JSON.stringify([
          register?.id, action, amount, reason
        ]);

        if (movementRequest.current?.key !== key) {
          movementRequest.current = {
            key,
            id: crypto.randomUUID(),
          };
        }

        await recordCashMovement(
          action as CashMovementType,
          amount,
          reason,
          movementRequest.current.id
        );

        movementRequest.current = null;
      }

      setAction(null);
      setMessage("Cash register updated successfully.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Operation failed"
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const isOpen = register?.status === "OPEN";
  const isToday = register?.businessDate === date;

  const stats = [
    ["Opening Cash", register?.openingCash, "blue"],
    ["Cash Collections", balance?.cashCollections ?? register?.cashCollections, "green"],
    ["Cash Payments", balance?.cashPayments ?? register?.cashPayments, "orange"],
    ["Manual Cash In", balance?.manualCashIn ?? register?.manualCashIn, "green"],
    ["Manual Cash Out", balance?.manualCashOut ?? register?.manualCashOut, "red"],
  ] as const;

  return (
    <section className="cr-page sd-signature-workspace">
      <header className="cr-header">
        <div>
          <h2>Cash Register</h2>
          <p>Manage daily cash and reconcile your register.</p>
        </div>

        <button
          className="cr-btn cr-secondary"
          disabled={loading || busy}
          onClick={() => void load()}
        >
          {loading ? "Refreshing..." : "Refresh Balance"}
        </button>
      </header>

      {error && <div role="alert" className="cr-error">{error}</div>}
      {message && <div role="status" className="cr-success">{message}</div>}

      <div className="cr-session">
        <div>
          <small>Business Date {timezone && `(${timezone})`}</small>
          <strong>{register?.businessDate || date || "-"}</strong>
        </div>

        <div>
          <small>Opened By</small>
          <strong>{register?.openedBy?.name || "-"}</strong>
        </div>

        <span className={`cr-status ${isOpen ? "open" : "closed"}`}>
          {!ready ? "Unavailable" : register?.status || "NOT OPENED"}
        </span>
      </div>

      {isOpen && !isToday && (
        <div className="cr-error">
          A previous day's register is still open.
          Close it before opening today's register.
        </div>
      )}

      <div className="cr-stats">
        {stats.map(([label, value, color]) => (
          <article className="cr-card" key={label}>
            <span className={`cr-dot ${color}`} />
            <small>{label}</small>
            <h3>{ready && value != null ? formatCash(value) : "-"}</h3>
          </article>
        ))}
      </div>

      <div className="cr-balance">
        <small>Expected Cash Balance</small>
        <h2>{ready && expected != null ? formatCash(expected) : "-"}</h2>
        <p>Calculated from recorded cash transactions.</p>
      </div>

      <div className="cr-actions">
        {!register && (
          <button
            className="cr-btn cr-green"
            disabled={!ready || busy || loading}
            onClick={() => showAction("OPEN")}
          >
            + Open Register
          </button>
        )}

        {isOpen && (
          <>
            <button
              className="cr-btn cr-green"
              disabled={!ready || !isToday || busy}
              onClick={() => showAction("CASH_IN")}
            >
              + Cash In
            </button>

            <button
              className="cr-btn cr-red"
              disabled={!ready || !isToday || busy}
              onClick={() => showAction("CASH_OUT")}
            >
              - Cash Out
            </button>

            <button
              className="cr-btn cr-dark"
              disabled={!ready || busy || !balance}
              onClick={() => showAction("CLOSE")}
            >
              Close Register
            </button>
          </>
        )}
      </div>

      {register?.status === "CLOSED" && (
        <div className="cr-panel">
          <h3>Closing Summary</h3>
          <p>Actual Cash: {formatCash(register.actualCash)}</p>
          <p>Difference: {formatCash(register.difference)}</p>
          <p>Closed By: {register.closedBy?.name || "-"}</p>
        </div>
      )}

      <div className="cr-panel">
        <h3>Recent Cash Movements</h3>

        <div className="cr-table-wrap">
          <table className="cr-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Reason</th>
                <th>Amount</th>
                <th>User</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {(register?.movements ?? []).map(item => (
                <tr key={item.id}>
                  <td>{item.type === "CASH_IN" ? "Cash In" : "Cash Out"}</td>
                  <td>{item.reason}</td>
                  <td className={item.type === "CASH_IN" ? "cr-positive" : "cr-negative"}>
                    {item.type === "CASH_IN" ? "+" : "-"}
                    {formatCash(item.amount)}
                  </td>
                  <td>{item.user?.name || "-"}</td>
                  <td>{(timezone ? new Date(item.createdAt).toLocaleString(undefined, { timeZone: timezone }) : "-")}</td>
                </tr>
              ))}

              {!register?.movements?.length && (
                <tr>
                  <td colSpan={5} className="cr-empty">
                    No cash movements available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CashRegisterHistory key={message} />

      {action && (
        <div className="cr-overlay">
          <form
            className="cr-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cash register operation"
            onSubmit={event => {
              event.preventDefault();
              void submit();
            }}
          >
            <h3>{{
              OPEN: "Open Cash Register",
              CASH_IN: "Record Cash In",
              CASH_OUT: "Record Cash Out",
              CLOSE: "Close Cash Register",
            }[action]}</h3>

            {error && <div role="alert" className="cr-error">{error}</div>}

            <label htmlFor="cr-amount">
              {action === "CLOSE" ? "Actual Closing Cash" : "Amount"} ({currency})
            </label>

            <input
              id="cr-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              disabled={busy}
              onChange={event => setAmount(event.target.value)}
              required
            />

            <label htmlFor="cr-notes">Notes / Reason</label>
            <textarea
              id="cr-notes"
              value={notes}
              maxLength={500}
              disabled={busy}
              onChange={event => setNotes(event.target.value)}
              placeholder="Enter details"
            />

            {action === "CLOSE" && (
              <div className="cr-reconcile">
                <p>Expected: {formatCash(expected)}</p>
                <p>Actual: {validAmount.test(amount) ? formatCash(amount) : "-"}</p>
                <strong>
                  {difference === null
                    ? "Enter actual cash"
                    : difference === 0
                    ? "Cash matched"
                    : `${difference < 0 ? "Shortage" : "Excess"}: ${formatCash(Math.abs(difference) / 100)}`}
                </strong>
              </div>
            )}

            <div className="cr-modal-actions">
              <button
                type="button"
                className="cr-btn cr-secondary"
                disabled={busy}
                onClick={() => setAction(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="cr-btn cr-green"
                disabled={busy || !ready}
              >
                {busy ? "Processing..." : "Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

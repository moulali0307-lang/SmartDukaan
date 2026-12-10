import { useStoreCurrency } from "../../context/StoreCurrencyContext";
import { useEffect, useState } from "react";
import {
  getCashRegisterHistory,
} from "../../services/cashRegister.api";

import type {
  CashRegister,
} from "../../services/cashRegister.api";

export default function CashRegisterHistory() {
  const { money } = useStoreCurrency();

  const formatCash = (
    value: string | number | null | undefined
  ) => money(value ?? 0);

  const [records, setRecords] = useState<CashRegister[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("ALL");

  async function loadHistory() {
    setLoading(true);
    setError("");

    try {
      const response = await getCashRegisterHistory();
      const data = response.data;

      if (Array.isArray(data)) {
        setRecords(data as CashRegister[]);
      } else if (
        data &&
        typeof data === "object" &&
        "records" in data &&
        Array.isArray(data.records)
      ) {
        setRecords(data.records as CashRegister[]);
      } else {
        throw new Error("Unexpected history response format");
      }
    } catch (err) {
      setRecords([]);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load history"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  const filtered = records.filter(record => {
    return (
      (!date || record.businessDate === date) &&
      (status === "ALL" || record.status === status)
    );
  });

  const closed = records.filter(
    record => record.status === "CLOSED"
  );

  const matched = closed.filter(
    record =>
      record.difference != null &&
      Number(record.difference) === 0
  ).length;

  const differences = closed.filter(
    record =>
      record.difference != null &&
      Number(record.difference) !== 0
  ).length;

  return (
    <section className="cr-panel">
      <div className="cr-history-header">
        <div>
          <h3>Cash Register History</h3>
          <small>Review recent daily cash records</small>
        </div>

        <button
          className="cr-btn cr-secondary"
          disabled={loading}
          onClick={() => void loadHistory()}
        >
          {loading ? "Loading..." : "Refresh History"}
        </button>
      </div>

      {error && (
        <div className="cr-error" role="alert">
          {error}
        </div>
      )}

      <div className="cr-history-stats">
        <article className="cr-card">
          <small>Recent Sessions</small>
          <h3>{loading || error ? "-" : records.length}</h3>
        </article>

        <article className="cr-card">
          <small>Matched Cash</small>
          <h3 className="cr-positive">
            {loading || error ? "-" : matched}
          </h3>
        </article>

        <article className="cr-card">
          <small>Cash Differences</small>
          <h3 className="cr-negative">
            {loading || error ? "-" : differences}
          </h3>
        </article>
      </div>

      <div className="cr-history-filters">
        <input
          type="date"
          aria-label="Business date"
          value={date}
          onChange={event => setDate(event.target.value)}
        />

        <select
          aria-label="Register status"
          value={status}
          onChange={event => setStatus(event.target.value)}
        >
          <option value="ALL">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="CLOSED">Closed</option>
        </select>

        <button
          className="cr-btn cr-secondary"
          onClick={() => {
            setDate("");
            setStatus("ALL");
          }}
        >
          Clear Filters
        </button>
      </div>

      <div className="cr-table-wrap">
        <table className="cr-table">
          <thead>
            <tr>
              <th>Business Date</th>
              <th>Opened By</th>
              <th>Opening Cash</th>
              <th>Expected Cash</th>
              <th>Actual Cash</th>
              <th>Difference</th>
              <th>Status</th>
              <th>Closed By</th>
            </tr>
          </thead>

          <tbody>
            {!loading && !error && filtered.map(record => (
              <tr key={record.id}>
                <td>{record.businessDate}</td>
                <td>{record.openedBy?.name || "-"}</td>
                <td>{formatCash(record.openingCash)}</td>

                <td>
                  {record.expectedCash != null
                    ? formatCash(record.expectedCash)
                    : "-"}
                </td>

                <td>
                  {record.actualCash != null
                    ? formatCash(record.actualCash)
                    : "-"}
                </td>

                <td className={
                  record.difference == null
                    ? ""
                    : Number(record.difference) < 0
                    ? "cr-negative"
                    : "cr-positive"
                }>
                  {record.difference != null
                    ? formatCash(record.difference)
                    : "-"}
                </td>

                <td>
                  <span className={
                    `cr-status ${
                      record.status === "OPEN"
                        ? "open"
                        : "closed"
                    }`
                  }>
                    {record.status}
                  </span>
                </td>

                <td>{record.closedBy?.name || "-"}</td>
              </tr>
            ))}

            {(loading || error || !filtered.length) && (
              <tr>
                <td colSpan={8} className="cr-empty">
                  {loading
                    ? "Loading history..."
                    : error
                    ? "History unavailable"
                    : "No matching records found."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

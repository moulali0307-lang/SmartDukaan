import RefundConfirmation from "./RefundConfirmation";
import type { RefundRecord } from "../../services/salesReturns.api";

import ReturnReceipt from "./ReturnReceipt";
import type { SalesReturnRecord } from "../../services/salesReturns.api";

import { useEffect, useState } from "react";
import {
  History,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import {
  getSalesReturnHistory,
  formatReturnMoney,
} from "../../services/salesReturns.api";

import type {
  ReturnHistory as HistoryData,
} from "../../services/salesReturns.api";

export default function ReturnHistory() {
  const [confirmRefund, setConfirmRefund] = useState<RefundRecord | null>(null);
  const [receipt, setReceipt] = useState<SalesReturnRecord | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const [data, setData] =
    useState<HistoryData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setData(null);

    getSalesReturnHistory(search, page, 20)
      .then(result => {
        if (active) setData(result);
      })
      .catch(err => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load return history."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [search, page, revision]);

  const records = data?.records ?? [];
  const refunds = records.flatMap(item => item.refunds);

  const completedAmount = refunds
    .filter(item => item.status === "COMPLETED")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  const pendingAmount = refunds
    .filter(item => item.status === "PENDING")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  return (
    <div className="sr-panel sr-history">

  {confirmRefund && (
    <RefundConfirmation
      refund={confirmRefund}
      onClose={() => setConfirmRefund(null)}
      onSuccess={() => {
        setConfirmRefund(null);
        setRevision(value => value + 1);
      }}
    />
  )}

  {receipt && (
    <ReturnReceipt
      record={receipt}
      onClose={() => setReceipt(null)}
    />
  )}

      <div className="sr-history-heading">
        <h3>
          <History size={20} />
          Return History
        </h3>

        <button
          type="button"
          className="sr-secondary"
          disabled={loading}
          onClick={() => setRevision(value => value + 1)}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <div className="sr-history-stats">

        <div className="sr-history-stat">
          <span>Matching Returns</span>
          <strong>{data?.pagination.total ?? "-"}</strong>
        </div>

        <div className="sr-history-stat">
          <span>Completed Refunds - This Page</span>
          <strong className="sr-status-completed">
            {data ? formatReturnMoney(completedAmount) : "-"}
          </strong>
        </div>

        <div className="sr-history-stat">
          <span>Pending Refunds - This Page</span>
          <strong className="sr-status-pending">
            {data ? formatReturnMoney(pendingAmount) : "-"}
          </strong>
        </div>

      </div>

      <form
        className="sr-search"
        onSubmit={event => {
          event.preventDefault();
          setPage(1);
          setSearch(query.trim());
          setRevision(value => value + 1);
        }}
      >
        <input
          value={query}
          maxLength={100}
          aria-label="Search return history"
          placeholder="Return number, invoice or customer"
          onChange={event => setQuery(event.target.value)}
        />

        <button
          className="sr-primary"
          type="submit"
          disabled={loading}
        >
          <Search size={16} />
          Search
        </button>

        <button
          type="button"
          className="sr-secondary"
          onClick={() => {
            setQuery("");
            setSearch("");
            setPage(1);
          }}
        >
          Clear
        </button>
      </form>

      {error && (
        <div className="sr-error" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <div className="sr-empty">
          Loading return history...
        </div>
      )}

      {!loading && !error && records.length === 0 && (
        <div className="sr-empty">
          No sales returns found.
        </div>
      )}

      {!loading && !error && records.length > 0 && (
        <div className="sr-table-wrap sr-history-table">
          <table className="sr-table">

            <thead>
              <tr>
                <th>Return Number</th>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Refund Amount</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Processed By</th>
                <th>Date</th><th>Action</th>
              </tr>
            </thead>

            <tbody>
              {records.map(item => (
                <tr key={item.id}>

                  <td>
                    <strong>{item.returnNumber}</strong>
                    <small>{item.items.length} products</small>
                  </td>

                  <td>
                    {item.sale?.invoiceNumber ?? "-"}
                  </td>

                  <td>
                    {item.sale?.customerName || "Walk-in"}
                  </td>

                  <td>
                    <strong>
                      {formatReturnMoney(item.totalAmount)}
                    </strong>
                  </td>

                  <td>
                    {item.refunds.map(refund => (
                      <div key={refund.id}>
                        {refund.method}
                      </div>
                    ))}
                  </td>

                  <td>
                    {item.refunds.map(refund => (
  <div key={refund.id}>
    <span
      className={
        "sr-status sr-status-" +
        refund.status.toLowerCase()
      }
    >
      {refund.status}
    </span>

    {refund.status === "PENDING" &&
      refund.method !== "CASH" && (
        <button
          type="button"
          className="sr-primary sr-confirm-trigger"
          onClick={() => setConfirmRefund(refund)}
        >
          Confirm Refund
        </button>
      )}
  </div>
))}
                  </td>

                  <td>{item.user?.name ?? "-"}</td>

                  <td>
                    {new Date(item.createdAt)
                      .toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}
                  </td>

                <td>
  <button
    type="button"
    className="sr-secondary"
    onClick={() => setReceipt(item)}
  >
    View Receipt
  </button>
</td>
</tr>
              ))}
            </tbody>

          </table>
        </div>
      )}

      {data && !loading && (
        <div className="sr-pagination">

          <span>
            Page {data.pagination.page} of{" "}
            {Math.max(1, data.pagination.totalPages)}
          </span>

          <div>
            <button
              type="button"
              className="sr-secondary"
              disabled={page <= 1}
              onClick={() => setPage(value => value - 1)}
            >
              <ChevronLeft size={16} />
              Previous
            </button>

            <button
              type="button"
              className="sr-secondary"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage(value => value + 1)}
            >
              Next
              <ChevronRight size={16} />
            </button>
          </div>

        </div>
      )}

    </div>
  );
}
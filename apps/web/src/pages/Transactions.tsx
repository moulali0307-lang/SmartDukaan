import { useStoreCurrency } from "../context/StoreCurrencyContext";
import InvoiceHistory from "../components/billing/InvoiceHistory";
import { exportReportExcel } from "../services/reportExcel";
import { exportReportPdf } from "../services/reportPdf";

import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../services/api";
import "./Transactions.css";

interface Transaction {
  id: string;
  type: string;
  direction: "IN" | "OUT";
  title: string;
  reference: string | null;
  paymentMethod: string;
  amount: string;
  transactionDate: string;
}

interface TransactionData {
  currency: string;
  timezone: string;
  businessDate: string;
  period: { from: string; to: string };
  summary: {
    moneyIn: string;
    moneyOut: string;
    netCashFlow: string;
    totalTransactions: number;
  };
  paymentBreakdown: {
    paymentMethod: string;
    moneyIn: string;
    moneyOut: string;
    count: number;
  }[];
  transactions: Transaction[];
  truncated: boolean;
  warnings: string[];
}





const typeLabels: Record<string, string> = {
  SALE_COLLECTION: "Sales Collection",
  SUPPLIER_PAYMENT: "Supplier Payment",
  CUSTOMER_REPAYMENT: "Customer Repayment",
  OPERATING_EXPENSE: "Operating Expense",
};

export default function Transactions() {
  const { currency, money: formatMoney } = useStoreCurrency();

  const money = (value: string | undefined) =>
    value === undefined ? "Unavailable" : formatMoney(value);

  const [timezone, setTimezone] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [direction, setDirection] = useState("ALL");
  const [method, setMethod] = useState("ALL");
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<TransactionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const pageSize = 20;

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setData(null);
    setPage(1);

    if (timezone && (!from || !to || from > to)) {
      setError("Please select a valid date range.");
      setLoading(false);
      return;
    }

    const query = new URLSearchParams({ direction, method });
    if (timezone) {
      query.set("from", from);
      query.set("to", to);
    }

    apiRequest<{ data: TransactionData }>(
      `/api/transactions?${query}`
    )
      .then(result => {
        if (!active) return;

        const resultData = result.data;

        if (!resultData.timezone || !resultData.businessDate) {
          throw new Error("Store timezone unavailable");
        }

        if (!timezone) {
          setTimezone(resultData.timezone);
          setFrom(resultData.period.from);
          setTo(resultData.period.to);
        } else {
          setData(resultData);
        }
      })
      .catch(err => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load transactions."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };

  }, [from, to, direction, method, refresh, timezone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return (data?.transactions ?? []).filter(item =>
      [
        item.title,
        item.reference ?? "",
        item.paymentMethod,
        typeLabels[item.type] ?? item.type,
      ].some(value => value.toLowerCase().includes(q))
    );
  }, [data, search]);

  const totalPages = Math.max(
    1, Math.ceil(filtered.length / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  async function downloadTransactions(
    format: "excel" | "pdf" | "csv"
  ) {
    if (!data || exporting || loading) return;

    setExporting(true);
    setExportError("");

    try {
      const rows = filtered.map(item => ({
        date: new Date(item.transactionDate)
          .toLocaleString("en-IN", {
            timeZone: timezone,
          }),
        transaction: item.title,
        type: typeLabels[item.type] ?? item.type,
        reference: item.reference ?? "",
        paymentMethod: item.paymentMethod,
        direction: item.direction,
        amount: item.amount,
      }));

      const options = {
        title: "Transactions Report",
        currency: data.currency,
        timezone: data.timezone,
        from,
        to,

        metrics: [
          {
            key: "moneyIn",
            value: data.summary.moneyIn,
          },
          {
            key: "moneyOut",
            value: data.summary.moneyOut,
          },
          {
            key: "netCashFlow",
            value: data.summary.netCashFlow,
          },
          {
            key: "totalTransactions",
            value: data.summary.totalTransactions,
          },
          {
            key: "exportedRecords",
            value: rows.length,
          },
          {
            key: "directionFilter",
            value: direction,
          },
          {
            key: "paymentFilter",
            value: method,
          },
          {
            key: "searchFilter",
            value: search || "None",
          },
        ],

        sections: [
          {
            name: "Transactions",
            rows,
          },
          {
            name: "Payment Breakdown",
            rows: data.paymentBreakdown.map(item => ({
              ...item,
            })),
          },
        ],

        notes: [
          ...data.warnings,

          "Summary totals follow date, direction and payment filters.",
          "Search filters exported transaction rows only.",
          ...(data.truncated
            ? ["Partial export: only the latest 500 records were loaded."]
            : []),
        ],
      };

      if (format === "excel") {
        await exportReportExcel(options);

      } else if (format === "pdf") {

        const profile = await apiRequest<{
          data: {
            store: { name: string };
          };
        }>("/api/auth/me");

        const shopName = profile.data?.store?.name;

        if (!shopName) {
          throw new Error("Store name unavailable");
        }

        await exportReportPdf({
          ...options,
          shopName,
        });

      } else {

        function csv(value: unknown) {
          let text = String(value ?? "");

          if (
            /^[\s]*[=+\-@]/.test(text) &&
            !/^-?\d+(\.\d+)?$/.test(text)
          ) {
            text = "'" + text;
          }

          return '"' + text.replace(/"/g, '""') + '"';
        }

        const lines = [
          csv(options.title),
          [csv("Currency"), csv(currency)].join(","),
          [csv("Timezone"), csv(timezone)].join(","),
          [csv("From"), csv(from)].join(","),
          [csv("To"), csv(to)].join(","),
          "",
          '"Metric","Value"',
          ...options.metrics.map(item =>
            [csv(item.key), csv(item.value)].join(",")
          ),
        ];

        for (const section of options.sections) {
          const keys = [...new Set(
            section.rows.flatMap(row => Object.keys(row))
          )];

          lines.push("");
          lines.push(csv(section.name));
          lines.push(keys.map(csv).join(","));

          for (const row of section.rows) {
            const record = row as Record<string, unknown>;

            lines.push(
              keys.map(key => csv(record[key])).join(",")
            );
          }
        }

        lines.push("");
        lines.push(csv("Report Notes"));

        for (const note of options.notes) {
          lines.push(csv(note));
        }

        const blob = new Blob(
          ["\uFEFF" + lines.join("\r\n")],
          { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = `transactions-${from}-${to}.csv`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

    } catch (error) {
      console.error("Transaction export failed", error);

      setExportError(
        "Unable to export transactions. Please retry."
      );

    } finally {
      setExporting(false);
    }
  }

  const cards = [
    {
      label: "Total Money In",
      value: money(data?.summary.moneyIn),
      icon: "â†™",
      color: "green",
      note: "Recorded collections",
    },
    {
      label: "Total Money Out",
      value: money(data?.summary.moneyOut),
      icon: "â†—",
      color: "red",
      note: "Recorded payments",
    },
    {
      label: "Net Cash Flow",
      value: money(data?.summary.netCashFlow),
      icon: currency,
      color: "blue",
      note: "Money in minus money out",
    },
    {
      label: "Total Transactions",
      value: data?.summary.totalTransactions.toLocaleString("en-IN")
        ?? "Unavailable",
      icon: "â‰¡",
      color: "purple",
      note: "Selected date and payment filters",
    },
  ];

  return (
    <section className="txn-page sd-signature-workspace">
      <InvoiceHistory />

      <div className="txn-heading">
        <div>
          <span className="txn-eyebrow">
            FINANCIAL MANAGEMENT
          </span>
          <h2>Transaction History</h2>
          <p>Track your business collections and payments.</p>
          {timezone && (
            <small>{currency} | {timezone}</small>
          )}
        </div>

        <button className="txn-primary"
          disabled={loading}
          onClick={() => setRefresh(v => v + 1)}>
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

            <div className="txn-export-toolbar">

        <div>
          <strong>Export Transactions</strong>
          <small>
            Download the loaded, matching transaction records.
          </small>
        </div>

        <div className="txn-export-actions">

          <button
            className="txn-excel"
            disabled={!data || loading || exporting}
            onClick={() => downloadTransactions("excel")}>
            Download Excel
          </button>

          <button
            className="txn-pdf"
            disabled={!data || loading || exporting}
            onClick={() => downloadTransactions("pdf")}>
            Download PDF
          </button>

          <button
            disabled={!data || loading || exporting}
            onClick={() => downloadTransactions("csv")}>
            Download CSV
          </button>

        </div>

        {exporting && <small>Preparing report...</small>}

      </div>

      {exportError && (
        <div className="txn-error" role="alert">
          {exportError}
        </div>
      )}

<div className="txn-filters">

        <label>From Date
          <input type="date" value={from}
            onChange={e => setFrom(e.target.value)} />
        </label>

        <label>To Date
          <input type="date" value={to}
            onChange={e => setTo(e.target.value)} />
        </label>

        <label>Payment Method
          <select value={method}
            onChange={e => setMethod(e.target.value)}>
            <option value="ALL">All Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
          </select>
        </label>

        <button onClick={() => {
          setTimezone("");
          setFrom("");
          setTo("");
          setData(null);
          setRefresh(v => v + 1);
          setDirection("ALL");
          setMethod("ALL");
          setSearch("");
          setPage(1);
        }}>
          Reset Filters
        </button>

      </div>

      {error && (
        <div className="txn-error" role="alert">{error}</div>
      )}

      <div className="txn-cards">
        {cards.map(card => (
          <article className={`txn-card ${card.color}`}
            key={card.label}>

            <div className="txn-card-icon">{card.icon}</div>
            <span>{card.label}</span>
            <strong>{loading ? "..." : card.value}</strong>
            <small>{card.note}</small>

          </article>
        ))}
      </div>

      <article className="txn-panel">

        <h3>Payment Method Breakdown</h3>

        <div className="txn-methods">
          {data?.paymentBreakdown.map(item => (
            <div className="txn-method"
              key={item.paymentMethod}>

              <h4>{item.paymentMethod}</h4>

              <div>
                <span>Money In</span>
                <strong className="txn-in">
                  {money(item.moneyIn)}
                </strong>
              </div>

              <div>
                <span>Money Out</span>
                <strong className="txn-out">
                  {money(item.moneyOut)}
                </strong>
              </div>

              <small>{item.count} transactions</small>

            </div>
          ))}
        </div>

        {!loading && !data?.paymentBreakdown.length && (
          <p>No payment records available.</p>
        )}

      </article>

      <article className="txn-panel">

        <div className="txn-table-heading">
          <h3>All Transactions</h3>

          <input
            type="search"
            placeholder="Search name, invoice, method..."
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="txn-tabs">
          {[
            ["ALL", "All Transactions"],
            ["IN", "Money In"],
            ["OUT", "Money Out"],
          ].map(([value, label]) => (
            <button key={value}
              aria-pressed={direction === value}
              className={direction === value ? "active" : ""}
              onClick={() => setDirection(value ?? "ALL")}>
              {label}
            </button>
          ))}
        </div>

        {data?.truncated && (
          <div className="txn-warning">
            Showing the latest 500 records only.
            Select a shorter date range for complete history.
          </div>
        )}

        <div className="txn-table-wrap">
          <table className="txn-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Transaction</th>
                <th>Reference</th>
                <th>Payment</th>
                <th>Direction</th>
                <th>Amount</th>
              </tr>
            </thead>

            <tbody>
              {visible.map(item => (
                <tr key={item.id}>
                  <td>
                    {new Date(item.transactionDate)
                      .toLocaleString("en-IN", {
                        timeZone: timezone,
                      })}
                  </td>

                  <td>
                    <strong>{item.title}</strong>
                    <small>
                      {typeLabels[item.type] ?? item.type}
                    </small>
                  </td>

                  <td>{item.reference ?? "-"}</td>

                  <td>
                    <span className="txn-method-badge">
                      {item.paymentMethod}
                    </span>
                  </td>

                  <td>
                    <span className={
                      item.direction === "IN"
                        ? "txn-direction incoming"
                        : "txn-direction outgoing"
                    }>
                      {item.direction === "IN"
                        ? "Money In" : "Money Out"}
                    </span>
                  </td>

                  <td className={
                    item.direction === "IN"
                      ? "txn-in" : "txn-out"
                  }>
                    <strong>
                      {item.direction === "IN" ? "+" : "-"}
                      {money(item.amount)}
                    </strong>
                  </td>
                </tr>
              ))}

              {!visible.length && (
                <tr>
                  <td colSpan={6} className="txn-empty">
                    {loading
                      ? "Loading transactions..."
                      : error
                        ? "Transactions unavailable."
                        : "No matching transactions found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="txn-pagination">

          <small>
            {filtered.length
              ? `${(currentPage - 1) * pageSize + 1} - ${Math.min(currentPage * pageSize, filtered.length)}`
              : "0"}
            {" of "}{filtered.length} loaded records
          </small>

          <div>
            <button disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}>
              Previous
            </button>

            <span>{currentPage} / {totalPages}</span>

            <button disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}>
              Next
            </button>
          </div>

        </div>

      </article>

      {!!data?.warnings.length && (
        <article className="txn-panel txn-notes">
          <h3>Financial Notes</h3>
          {data.warnings.map(note => (
            <p key={note}>{note}</p>
          ))}
          <p>Search filters the loaded table only, not summary totals.</p>
        </article>
      )}

    </section>
  );
}

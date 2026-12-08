import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, Download, Printer, Truck, RefreshCw
} from "lucide-react";
import { apiRequest } from "../services/api";
import "./SupplierStatement.css";

interface Transaction {
  id: string;
  purchaseId: string;
  invoiceNumber: string;
  transactionDate: string;
  type: "PURCHASE" | "PAYMENT";
  method: string | null;
  amount: string;
  runningBalance: string;
}

interface StatementData {
  supplier: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    address: string | null;
    isActive: boolean;
  };
  summary: {
    totalPurchases: string;
    totalPaid: string;
    outstanding: string;
    invoiceCount: number;
  };
  transactions: Transaction[];
}

const money = (value: string | number) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR"
  });

function dateKey(value: string) {
  const date = new Date(value);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

export default function SupplierStatement() {

  const { supplierId } = useParams();

  const [data, setData] = useState<StatementData | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setData(null);

    apiRequest<{ data: StatementData }>(
      `/api/purchases/ledger/${encodeURIComponent(supplierId || "")}`
    ).then(response => {
      if (active) setData(response.data);
    }).catch(err => {
      if (active) setError(err instanceof Error
        ? err.message : "Unable to load statement");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };

  }, [supplierId, refresh]);

  const transactions = data?.transactions || [];

  const invalidDates = !!from && !!to && from > to;

  const rows = invalidDates ? [] : transactions.filter(t => {
    const day = dateKey(t.transactionDate);

    return (!from || day >= from) &&
      (!to || day <= to);
  });

  const previous = from
    ? transactions.filter(t => dateKey(t.transactionDate) < from)
    : [];

  const opening = previous.length
    ? previous[previous.length - 1].runningBalance : "0";

  const closing = rows.length
    ? rows[rows.length - 1].runningBalance : opening;

  function exportCSV() {

    if (!data || invalidDates) return;

    const escape = (value: unknown) => {
      let text = String(value ?? "");

      if (/^[\s]*[=+\-@]/.test(text) ||
          /^[\t\r\n]/.test(text)) {
        text = "'" + text;
      }

      return '"' + text.replace(/"/g, '""') + '"';
    };

    const records = [
      ["Supplier", data.supplier.name],
      ["From", from || "All dates"],
      ["To", to || "All dates"],
      ["Opening Balance", opening],
      [],
      [
        "Date", "Invoice", "Type", "Method",
        "Purchase Amount", "Payment Amount", "Balance"
      ],
      ...rows.map(t => [
        dateKey(t.transactionDate),
        t.invoiceNumber,
        t.type,
        t.method || "",
        t.type === "PURCHASE" ? t.amount : "0",
        t.type === "PAYMENT" ? t.amount : "0",
        t.runningBalance
      ]),
      [],
      ["Closing Balance", closing]
    ];

    const csv = records.map(row =>
      row.map(escape).join(",")
    ).join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "supplier-statement-" +
      dateKey(new Date().toISOString()) + ".csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="ss-page">

      <div className="ss-toolbar ss-no-print">
        <Link to="/supplier-ledger">
          <ArrowLeft size={17} /> Back to Supplier Ledger
        </Link>

        <button disabled={loading}
          onClick={() => setRefresh(v => v + 1)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {error && <div className="ss-error">{error}</div>}

      {loading && <p>Loading supplier statement...</p>}

      {data && (
        <div className="ss-print">

          <div className="ss-heading">
            <div className="ss-identity">
              <div className="ss-avatar"><Truck size={28} /></div>
              <div>
                <small>SMART DUKAAN - SUPPLIER ACCOUNTS</small>
                <h2>{data.supplier.name}</h2>
                <p>Supplier Account Statement</p>
                <p>{data.supplier.phone || ""}</p>
                <p>{data.supplier.address || ""}</p>
                <p>GSTIN: {data.supplier.gstin || "-"}</p>
              </div>
            </div>

            <span>{data.supplier.isActive ? "Active" : "Inactive"}</span>
          </div>

          <p className="ss-note">All-time account summary</p>

          <div className="ss-cards">
            <div>
              <span>Total Purchases</span>
              <strong>{money(data.summary.totalPurchases)}</strong>
            </div>
            <div>
              <span>Total Paid</span>
              <strong className="ss-green">
                {money(data.summary.totalPaid)}
              </strong>
            </div>
            <div>
              <span>Current Outstanding</span>
              <strong className="ss-orange">
                {money(data.summary.outstanding)}
              </strong>
            </div>
          </div>

          <div className="ss-panel">

            <div className="ss-filters ss-no-print">
              <label>From Date
                <input type="date" value={from}
                  onChange={e => setFrom(e.target.value)} />
              </label>

              <label>To Date
                <input type="date" value={to}
                  onChange={e => setTo(e.target.value)} />
              </label>

              <button onClick={() => {
                setFrom("");
                setTo("");
              }}>Clear</button>

              <button disabled={invalidDates}
                onClick={() => window.print()}>
                <Printer size={16} /> Print PDF
              </button>

              <button className="ss-primary"
                disabled={invalidDates}
                onClick={exportCSV}>
                <Download size={16} /> Export CSV
              </button>
            </div>

            {invalidDates && (
              <div className="ss-error">
                From date must be before or equal to To date.
              </div>
            )}

            {!invalidDates && (
              <>
                <h3>Transaction History</h3>

                <p className="ss-note">
                  Period: {from || "Beginning"} to {to || "Latest"}
                </p>

                <div className="ss-opening">
                  Opening Balance
                  <strong>{money(opening)}</strong>
                </div>

                <div className="ss-table-wrap">
                  <table className="ss-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Invoice / Reference</th>
                        <th>Transaction</th>
                        <th>Purchase (+)</th>
                        <th>Payment (-)</th>
                        <th>Balance</th>
                      </tr>
                    </thead>

                    <tbody>
                      {rows.map(t => (
                        <tr key={`${t.type}-${t.id}`}>
                          <td>{dateKey(t.transactionDate)}</td>
                          <td>{t.invoiceNumber}</td>
                          <td>{t.type === "PURCHASE"
                            ? "Purchase"
                            : `${t.method || ""} Payment`}</td>

                          <td>{t.type === "PURCHASE"
                            ? money(t.amount) : "-"}</td>

                          <td className="ss-green">
                            {t.type === "PAYMENT"
                              ? money(t.amount) : "-"}
                          </td>

                          <td><strong>{money(t.runningBalance)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {!rows.length && (
                    <p className="ss-empty">
                      No transactions for the selected period.
                    </p>
                  )}
                </div>

                <div className="ss-closing">
                  Closing Balance
                  <strong>{money(closing)}</strong>
                </div>
              </>
            )}
          </div>

          <p className="ss-note">
            Received purchases and recorded supplier payments only.
            Dates follow the browser's local time zone.
          </p>

        </div>
      )}
    </section>
  );
}
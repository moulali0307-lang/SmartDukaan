import { useEffect, useState } from "react";
import {
  Users, ShoppingBag, Wallet, Clock,
  Search, Download, RefreshCw, ArrowLeft
} from "lucide-react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import "./SupplierLedger.css";

interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  isActive: boolean;
  invoiceCount: number;
  totalPurchases: string;
  totalPaid: string;
  outstanding: string;
}

interface LedgerData {
  summary: {
    totalSuppliers: number;
    activeSuppliers: number;
    totalInvoices: number;
    totalPurchases: string;
    totalPaid: string;
    outstanding: string;
    pendingSuppliers: number;
  };
  suppliers: Supplier[];
}

const money = (value: string | number) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR"
  });

export default function SupplierLedger() {

  const [data, setData] = useState<LedgerData | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    apiRequest<{ data: LedgerData }>(
      "/api/purchases/ledger/summary"
    ).then(response => {
      if (active) setData(response.data);
    }).catch(err => {
      if (active) setError(err instanceof Error
        ? err.message : "Unable to load supplier ledger");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [refresh]);

  const suppliers = (data?.suppliers || []).filter(s => {

    const q = search.trim().toLowerCase();

    const matches =
      s.name.toLowerCase().includes(q) ||
      (s.phone || "").includes(q);

    if (!matches) return false;

    if (filter === "PENDING")
      return Number(s.outstanding) > 0;

    if (filter === "PAID")
      return s.invoiceCount > 0 &&
        Number(s.outstanding) === 0;

    if (filter === "ACTIVE") return s.isActive;
    if (filter === "INACTIVE") return !s.isActive;

    return true;
  });

  const summary = data?.summary;

  function exportCSV() {

    const escape = (value: unknown) => {
      let text = String(value ?? "");

      if (/^[\s]*[=+\-@]/.test(text) ||
          /^[\t\r\n]/.test(text)) {
        text = "'" + text;
      }

      return '"' + text.replace(/"/g, '""') + '"';
    };

    const rows = [
      [
        "Supplier", "Phone", "Status", "Invoices",
        "Total Purchases", "Total Paid", "Outstanding"
      ],
      ...suppliers.map(s => [
        s.name,
        s.phone || "",
        s.isActive ? "Active" : "Inactive",
        s.invoiceCount,
        s.totalPurchases,
        s.totalPaid,
        s.outstanding
      ])
    ];

    const csv = rows.map(row =>
      row.map(escape).join(",")
    ).join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "supplier-ledger-" +
      new Date().toISOString().slice(0, 10) + ".csv";

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const cards = [
    {
      label: "Total Suppliers",
      value: summary?.totalSuppliers ?? 0,
      icon: Users,
      color: "purple"
    },
    {
      label: "Total Purchases",
      value: money(summary?.totalPurchases || 0),
      icon: ShoppingBag,
      color: "blue"
    },
    {
      label: "Total Paid",
      value: money(summary?.totalPaid || 0),
      icon: Wallet,
      color: "green"
    },
    {
      label: "Outstanding",
      value: money(summary?.outstanding || 0),
      icon: Clock,
      color: "orange"
    }
  ];

  return (
    <section className="sl-page">

      <Link to="/suppliers" className="sl-back">
        <ArrowLeft size={16} /> Back to Suppliers
      </Link>

      <div className="sl-heading">
        <div>
          <small>SUPPLIER ACCOUNT MANAGEMENT</small>
          <h2>Supplier Ledger</h2>
          <p>Track purchases, payments and outstanding balances.</p>
        </div>

        <div className="sl-actions">
          <button disabled={loading}
            onClick={() => setRefresh(v => v + 1)}>
            <RefreshCw size={16} /> Refresh
          </button>

          <button className="sl-primary"
            disabled={loading || !!error || !suppliers.length}
            onClick={exportCSV}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {error && <div className="sl-error" role="alert">{error}</div>}

      <div className="sl-cards">
        {cards.map(card => (
          <div className="sl-card" key={card.label}>
            <div className={`sl-icon ${card.color}`}>
              <card.icon size={22} />
            </div>
            <span>{card.label}</span>
            <strong>{error || !data ? "-" : card.value}</strong>
          </div>
        ))}
      </div>

      <div className="sl-panel">
        <div className="sl-panel-heading">
          <div>
            <h3>Supplier Accounts</h3>
            <p>{suppliers.length} supplier records</p>
          </div>
          <span className="sl-pending">
            {summary?.pendingSuppliers ?? 0} pending suppliers
          </span>
        </div>

        <div className="sl-filters">
          <div className="sl-search">
            <Search size={18} />
            <input
              placeholder="Search supplier or phone..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select value={filter}
            onChange={e => setFilter(e.target.value)}>
            <option value="ALL">All Suppliers</option>
            <option value="PENDING">Outstanding Balance</option>
            <option value="PAID">Fully Paid</option>
            <option value="ACTIVE">Active Suppliers</option>
            <option value="INACTIVE">Inactive Suppliers</option>
          </select>
        </div>

        <div className="sl-table-wrap">
          <table className="sl-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Invoices</th>
                <th>Total Purchases</th>
                <th>Total Paid</th>
                <th>Outstanding</th>
                <th>Payment Status</th>
<th>Action</th>
              </tr>
            </thead>

            <tbody>
              {!loading && !error && suppliers.map(s => (
                <tr key={s.id}>
                  <td>
                    <div className="sl-supplier">
                      <div className="sl-avatar">
                        {s.name.split(" ").slice(0, 2)
                          .map(w => w[0]).join("").toUpperCase()}
                      </div>
                      <div>
                        <strong>{s.name}</strong>
                        <small>{s.phone || "No phone number"}</small>
                        {!s.isActive && <small>Inactive</small>}
                      </div>
                    </div>
                  </td>
                  <td>{s.invoiceCount}</td>
                  <td>{money(s.totalPurchases)}</td>
                  <td className="sl-paid">{money(s.totalPaid)}</td>
                  <td className="sl-due">{money(s.outstanding)}</td>
                  <td>
                    <span className={
                      Number(s.outstanding) > 0
                        ? "sl-status pending"
                        : Number(s.outstanding) < 0
                          ? "sl-status pending"
                          : "sl-status paid"
                    }>
                      {Number(s.outstanding) < 0
                        ? "Review Balance"
                        : s.invoiceCount === 0
                          ? "No Purchases"
                          : Number(s.outstanding) === 0
                            ? "Fully Paid"
                            : Number(s.totalPaid) === 0
                              ? "Unpaid" : "Partial Payment"}
                    </span>
                  </td>
<td>
  <Link
    className="sl-statement-link"
    to={`/supplier-ledger/${encodeURIComponent(s.id)}`}
  >
    View Statement
  </Link>
</td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && <div className="sl-empty">Loading supplier accounts...</div>}

          {!loading && !error && !suppliers.length && (
            <div className="sl-empty">
              <Users size={38} />
              <h3>No supplier records found</h3>
              <p>Add suppliers or change your search filters.</p>
            </div>
          )}
        </div>
      </div>

      <p className="sl-note">
        Balances include received purchases only.
        Draft and cancelled purchases are excluded.
        Summary cards show all suppliers; CSV exports filtered rows.
      </p>
    </section>
  );
}
import CreditLedger from "../components/CreditLedger";
import CreditTransactionForm from "../components/CreditTransactionForm";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./Udhaar.css";

interface CustomerBalance {
  id: string;
  name: string;
  phone: string | null;
  totalCredit: number;
  totalPaid: number;
  outstanding: number;
}

interface CreditSummary {
  totalOutstanding: number;
  totalCreditCustomers: number;
  customers: CustomerBalance[];
}

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(value);

export default function Udhaar() {
  const [data, setData] = useState<CreditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [accountStatus, setAccountStatus] = useState("ALL");
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string | null>(null);
  const [transactionType, setTransactionType] = useState<"CREDIT" | "REPAYMENT" | null>(null);

  async function loadSummary() {
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest<{
        success: boolean;
        data: CreditSummary;
      }>("/api/credit/summary");

      setData(response.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load credit data"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSummary();
  }, []);

  // SD PREMIUM UDHAAR V1
  const totalCredit = (data?.customers ?? []).reduce(
    (sum, customer) => sum + customer.totalCredit, 0
  );

  const totalCollected = (data?.customers ?? []).reduce(
    (sum, customer) => sum + customer.totalPaid, 0
  );

  const recoveryRate = totalCredit > 0
    ? Math.min(100, Math.max(0, totalCollected / totalCredit * 100))
    : 0;

  const customers = (data?.customers ?? []).filter(customer => {
    const matchesSearch =
      customer.name.toLowerCase().includes(search.toLowerCase()) ||
      (customer.phone ?? "").includes(search);

    const matchesStatus =
      accountStatus === "ALL" ||
      (accountStatus === "PENDING" && customer.outstanding > 0) ||
      (accountStatus === "SETTLED" && customer.outstanding === 0);

    return matchesSearch && matchesStatus;
  });

  return (
    <section className="udhaar-page">
      {ledgerCustomerId && (
        <CreditLedger
          key={ledgerCustomerId}
          customerId={ledgerCustomerId}
          onClose={() => setLedgerCustomerId(null)}
        />
      )}

      {transactionType && (
        <CreditTransactionForm
          key={transactionType}
          type={transactionType}
          onClose={() => setTransactionType(null)}
          onSuccess={() => void loadSummary()}
        />
      )}

      <div className="udhaar-heading">
        <div>
          <span className="udhaar-label">CUSTOMER ACCOUNTS</span>
          <h2>Udhaar Management</h2>
          <p>Manage customer credit and outstanding payments.</p>
        </div>

        <div className="udhaar-action-buttons">
  <button onClick={() => setTransactionType("CREDIT")}>
    + Add Credit
  </button>
  <button
    className="udhaar-receive-button"
    onClick={() => setTransactionType("REPAYMENT")}
  >
    Receive Payment
  </button>
</div>
<button onClick={() => void loadSummary()} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="udhaar-error">{error}</div>}

      <div className="udhaar-stats">
        <article>
          <span>Total Outstanding</span>
          <strong>{data ? money(data.totalOutstanding) : "-"}</strong>
          <small>Pending customer payments</small>
        </article>

        <article>
          <span>Credit Customers</span>
          <strong>{data?.totalCreditCustomers ?? "-"}</strong>
          <small>Customers with pending balances</small>
        </article>

        <article>
          <span>Total Payments Collected</span>
          <strong>
            {data ? money(data.customers.reduce(
              (sum, c) => sum + c.totalPaid, 0
            )) : "-"}
          </strong>
          <small>Repayments from all credit accounts</small>
        </article>

        <article>
          <span>Total Credit</span>
          <strong>{data ? money(totalCredit) : "-"}</strong>
          <small>Total credit issued to customers</small>
        </article>
      </div>

      <div className="udhaar-recovery">
  <div className="udhaar-recovery-heading">
    <h3>Credit Recovery Overview</h3>
    <strong>
      {data && totalCredit > 0
        ? `${recoveryRate.toFixed(1)}%`
        : "-"}
    </strong>
  </div>

  <div
    className="udhaar-recovery-track"
    role="progressbar"
    aria-label="Credit recovery"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={recoveryRate}
  >
    <div
      className="udhaar-recovery-fill"
      style={{ width: `${recoveryRate}%` }}
    />
  </div>

  <div className="udhaar-recovery-footer">
    <span>
      Collected: {data ? money(totalCollected) : "-"}
    </span>
    <span>
      Outstanding: {data ? money(data.totalOutstanding) : "-"}
    </span>
  </div>
</div>

<div className="udhaar-panel">
        <div className="udhaar-toolbar">
          <h3>Customer Credit Accounts</h3>
          <input
            placeholder="Search name or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div className="udhaar-account-filters">
  {["ALL", "PENDING", "SETTLED"].map(status => (
    <button
      key={status}
      type="button"
      className={accountStatus === status ? "active" : ""}
      onClick={() => setAccountStatus(status)}
    >
      {status === "ALL" ? "All Accounts" :
       status === "PENDING" ? "Pending" : "Settled"}
    </button>
  ))}
</div>
<div className="udhaar-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Total Credit</th>
                <th>Total Paid</th>
                <th>Outstanding</th>
                <th>Status</th>
<th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(customer => (
                <tr key={customer.id}>
                  <td>
  <div className="udhaar-customer-name">
    <span className="udhaar-avatar" aria-hidden="true">
      {customer.name.trim().split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0))
        .join("")
        .toUpperCase()}
    </span>
    <b>{customer.name}</b>
  </div>
</td>
                  <td>{customer.phone || "-"}</td>
                  <td>{money(customer.totalCredit)}</td>
                  <td className="udhaar-paid">
                    {money(customer.totalPaid)}
                  </td>
                  <td className="udhaar-due">
                    {money(customer.outstanding)}
                  </td>
                  <td>
                    <span className={customer.outstanding === 0 ? "udhaar-settled" : "udhaar-status"}>{customer.outstanding === 0 ? "Settled" : "Pending"}</span>
                  </td>
<td>
  <button
    type="button"
    className="udhaar-ledger-button"
    onClick={() => setLedgerCustomerId(customer.id)}
  >
    View Ledger
  </button>
</td>
                </tr>
              ))}

              {!customers.length && (
                <tr>
                  <td colSpan={7} className="udhaar-empty">
                    {loading
                      ? "Loading accounts..."
                      : error
                      ? "Unable to load accounts"
                      : "No matching accounts found"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
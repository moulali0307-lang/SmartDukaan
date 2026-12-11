import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { ShoppingBag as SdPurchaseBag, Wallet as SdPurchaseWallet, Clock as SdPurchaseClock, FileText as SdPurchaseFile, Plus as SdPurchasePlus, RefreshCw as SdPurchaseRefresh } from "lucide-react";
import SupplierPaymentForm from "../components/SupplierPaymentForm";
import PurchaseDetails from "../components/PurchaseDetails";
import PurchaseForm from "../components/PurchaseForm";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./Purchases.css";

interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierInvoice: string | null;
  supplier: { id: string; name: string };
  purchaseDate: string;
  totalAmount: string | number;
  status: "DRAFT" | "RECEIVED" | "CANCELLED";
  payments: { amount: string | number }[];
  _count: { items: number };
}


export default function Purchases() {
  const { money } = useStoreCurrency();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);

  const [cancelling, setCancelling] = useState<string | null>(null);

  async function cancelPurchase(id: string) {

    if (cancelling) return;

    const confirmed = window.confirm(
      "Cancel this draft purchase? This action cannot be undone."
    );

    if (!confirmed) return;

    setCancelling(id);
    setMessage("");
    setError("");

    try {
      await apiRequest(
        `/api/purchases/${encodeURIComponent(id)}/cancel`,
        { method: "POST" }
      );

      setMessage("Purchase cancelled successfully.");
      setRefresh(v => v + 1);

    } catch (err) {
      setError(err instanceof Error
        ? err.message
        : "Unable to cancel purchase");
    } finally {
      setCancelling(null);
    }
  }

  const [paymentPurchase, setPaymentPurchase] = useState<Purchase | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    apiRequest<{ success: boolean; data: Purchase[] }>(
      "/api/purchases"
    ).then(response => {
      if (active) setPurchases(response.data);
    }).catch(err => {
      if (active) setError(err instanceof Error
        ? err.message : "Unable to load purchases");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [refresh]);

  async function receive(purchase: Purchase) {
    if (receiving) return;

    if (!window.confirm(
      "Confirm goods received? Inventory stock will be updated."
    )) return;

    setReceiving(purchase.id);
    setError("");
    setMessage("");

    try {
      await apiRequest(`/api/purchases/${purchase.id}/receive`, {
        method: "POST"
      });

      setMessage("Purchase received successfully.");
      setRefresh(v => v + 1);
    } catch (err) {
      setError(err instanceof Error
        ? err.message : "Unable to receive purchase");
    } finally {
      setReceiving(null);
    }
  }

  const received = purchases.filter(p => p.status === "RECEIVED");

  const total = received.reduce(
    (sum, p) => sum + Number(p.totalAmount), 0
  );

  const paid = received.reduce(
    (sum, p) => sum + p.payments.reduce(
      (amount, payment) => amount + Number(payment.amount), 0
    ), 0
  );

  const filtered = purchases.filter(p => {
    const q = search.toLowerCase().trim();

    return (
      status === "ALL" || p.status === status
    ) && [
      p.invoiceNumber,
      p.supplierInvoice || "",
      p.supplier.name
    ].some(value => value.toLowerCase().includes(q));
  });

  return (
    <section className="pur-page sd-signature-workspace">
      {paymentPurchase && (
        <SupplierPaymentForm
          purchaseId={paymentPurchase.id}
          supplierName={paymentPurchase.supplier.name}
          invoiceNumber={paymentPurchase.invoiceNumber}
          totalAmount={Number(paymentPurchase.totalAmount)}
          paidAmount={paymentPurchase.payments.reduce(
            (sum, p) => sum + Number(p.amount), 0
          )}
          onClose={() => setPaymentPurchase(null)}
          onSuccess={() => {
            setMessage("Supplier payment recorded successfully.");
            setRefresh(v => v + 1);
          }}
        />
      )}
      {selectedPurchase && (
        <PurchaseDetails
          purchaseId={selectedPurchase}
          onClose={() => setSelectedPurchase(null)}
        />
      )}
      {showForm && (
        <PurchaseForm
          onClose={() => setShowForm(false)}
          onSuccess={() => {
            setMessage("Purchase draft created successfully.");
            setRefresh(v => v + 1);
          }}
        />
      )}
      <div className="pur-heading">
        <div>
          <span className="pur-eyebrow">PURCHASE MANAGEMENT</span>
          <h2>Purchase Invoices</h2>
          <p>Manage purchases, incoming stock and supplier payments.</p>
        </div>

        <div className="pur-heading-actions">
  <button
    type="button"
    className="pur-refresh"
    disabled={loading}
    onClick={() => setRefresh(v => v + 1)}
  >
    <SdPurchaseRefresh size={16} />
    Refresh
  </button>

  <button
    type="button"
    className="pur-primary pur-new-button"
    onClick={() => setShowForm(true)}
  >
    <SdPurchasePlus size={18} />
    New Purchase
  </button>
</div>
      </div>

      <div className="pur-stats">
        {[
          ["Received Purchases", money(total), "blue"],
          ["Total Paid", money(paid), "green"],
          ["Outstanding", money(total - paid), "orange"],
          ["Draft Invoices", String(purchases.filter(
            p => p.status === "DRAFT"
          ).length), "purple"]
        ].map(([label, value, color]) => (
          <article className="pur-stat" key={label}>
            <span className={`pur-stat-icon ${color}`}>
  {color === "blue" ? <SdPurchaseBag size={22} /> :
   color === "green" ? <SdPurchaseWallet size={22} /> :
   color === "orange" ? <SdPurchaseClock size={22} /> :
   <SdPurchaseFile size={22} />}
</span>
            <p>{label}</p>
            <strong>{value}</strong>
            <small>Loaded purchase records</small>
          </article>
        ))}
      </div>

      {error && <div className="pur-error" role="alert">{error}</div>}
      {message && <div className="pur-success" role="status">{message}</div>}

      <div className="pur-panel">
        <div className="pur-toolbar">
          <h3>Purchase History</h3>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search invoices or suppliers..."
            aria-label="Search purchases"
          />
        </div>

        <div className="pur-filters">
          {["ALL", "DRAFT", "RECEIVED", "CANCELLED"].map(item => (
            <button key={item}
              className={status === item ? "selected" : ""}
              onClick={() => setStatus(item)}>
              {item}
            </button>
          ))}
        </div>

        <div className="pur-table-wrap">
          <table className="pur-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Supplier</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Outstanding</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map(p => {
                const payment = p.payments.reduce(
                  (sum, item) => sum + Number(item.amount), 0
                );

                return (
                  <tr key={p.id}>
                    <td title={p.invoiceNumber}>
                      <strong>{p.invoiceNumber.slice(0, 16)}</strong>
                      <small>{p.supplierInvoice || ""}</small>
                    </td>
                    <td>{p.supplier.name}</td>
                    <td>{new Date(p.purchaseDate).toLocaleDateString("en-IN")}</td>
                    <td>{p._count.items}</td>
                    <td>{money(Number(p.totalAmount))}</td>
                    <td>{money(payment)}</td>
                    <td>{p.status === "RECEIVED"
                      ? money(Number(p.totalAmount) - payment)
                      : "-"}</td>
                    <td>
                      <span className={`pur-status ${p.status.toLowerCase()}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>
                      <button
  type="button"
  className="pd-view"
  style={{ marginRight: 8 }}
  onClick={() => setSelectedPurchase(p.id)}
>
  View Invoice
</button>
{p.status === "RECEIVED" &&
  Math.round((Number(p.totalAmount) - payment) * 100) > 0 && (
    <button
      type="button"
      className="pur-primary"
      style={{ marginRight: 8 }}
      disabled={loading}
      onClick={() => setPaymentPurchase(p)}
    >
      Record Payment
    </button>
)}
{p.status === "DRAFT" && (
  <button
    type="button"
    className="pur-cancel"
    disabled={loading || cancelling !== null}
    onClick={() => cancelPurchase(p.id)}
  >
    {cancelling === p.id ? "Cancelling..." : "Cancel"}
  </button>
)}
{p.status === "DRAFT" ? (
                        <button className="pur-primary"
                          disabled={receiving !== null || loading}
                          onClick={() => void receive(p)}>
                          {receiving === p.id ? "Receiving..." : "Receive"}
                        </button>
                      ) : "-"}
                    </td>
                  </tr>
                );
              })}

              {!filtered.length && (
                <tr>
                  <td colSpan={9} className="pur-empty">
                    {loading ? "Loading purchases..." :
                      error ? "Unable to load purchases" :
                      "No purchase invoices found"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="pur-footer">
          Showing {filtered.length} of {purchases.length} loaded invoices
        </p>
      </div>
    </section>
  );
}

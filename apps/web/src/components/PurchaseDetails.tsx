import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./PurchaseDetails.css";

interface PurchaseDetailsData {
  id: string;
  invoiceNumber: string;
  supplierInvoice: string | null;
  purchaseDate: string;
  status: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  notes: string | null;

  supplier: {
    name: string;
    phone: string | null;
    gstin: string | null;
    address: string | null;
  };

  items: {
    id: string;
    productName: string;
    quantity: string;
    unitCost: string;
    taxRate: string;
    taxAmount: string;
    totalAmount: string;
  }[];

  payments: {
    id: string;
    amount: string;
    method: string;
    createdAt: string;
  }[];
}

const money = (value: string | number) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR"
  });

export default function PurchaseDetails({
  purchaseId,
  onClose
}: {
  purchaseId: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<PurchaseDetailsData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setData(null);
    setError("");

    apiRequest<{ data: PurchaseDetailsData }>(
      `/api/purchases/${encodeURIComponent(purchaseId)}`
    ).then(response => {
      if (active) setData(response.data);
    }).catch(err => {
      if (active) setError(err instanceof Error
        ? err.message : "Unable to load invoice");
    });

    return () => { active = false; };
  }, [purchaseId]);

  const paid = data?.payments.reduce(
    (sum, payment) => sum + Number(payment.amount), 0
  ) || 0;

  return (
    <div className="pd-overlay">
      <div className="pd-modal" role="dialog"
        aria-modal="true" aria-labelledby="pd-title">

        <div className="pd-actions">
          <button onClick={onClose}>Close</button>
          <button disabled={!data}
            onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>

        {error && <p role="alert">{error}</p>}
        {!data && !error && <p>Loading invoice...</p>}

        {data && (
          <div className="pd-print">
            <div className="pd-heading">
              <div>
                <small>SMART DUKAAN</small>
                <h2 id="pd-title">Purchase Record</h2>
                <p>{data.invoiceNumber}</p>
              </div>
              <strong>{data.status}</strong>
            </div>

            <div className="pd-info">
              <div>
                <small>SUPPLIER DETAILS</small>
                <h3>{data.supplier.name}</h3>
                <p>{data.supplier.phone}</p>
                <p>{data.supplier.address}</p>
                <p>GSTIN: {data.supplier.gstin || "-"}</p>
              </div>

              <div>
                <small>INVOICE DETAILS</small>
                <p>Date: {new Date(
                  data.purchaseDate
                ).toLocaleDateString("en-IN")}</p>
                <p>Supplier Invoice: {data.supplierInvoice || "-"}</p>
              </div>
            </div>

            <div className="pd-table-wrap">
              <table className="pd-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Unit Cost</th>
                    <th>GST %</th>
                    <th>GST Amount</th>
                    <th>Total</th>
                  </tr>
                </thead>

                <tbody>
                  {data.items.map(item => (
                    <tr key={item.id}>
                      <td>{item.productName}</td>
                      <td>{Number(item.quantity)}</td>
                      <td>{money(item.unitCost)}</td>
                      <td>{Number(item.taxRate)}%</td>
                      <td>{money(item.taxAmount)}</td>
                      <td>{money(item.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pd-summary">
              <p>Subtotal <strong>{money(data.subtotal)}</strong></p>
              <p>Discount <strong>{money(data.discountAmount)}</strong></p>
              <p>GST Amount <strong>{money(data.taxAmount)}</strong></p>
              <h3>Total <strong>{money(data.totalAmount)}</strong></h3>
              <p>Paid <strong>{money(paid)}</strong></p>
              <p>Outstanding <strong>{
                data.status === "RECEIVED"
                  ? money(Number(data.totalAmount) - paid)
                  : "-"
              }</strong></p>
            </div>

            {data.payments.length > 0 && (
              <>
                <h3>Payment History</h3>
                <table className="pd-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Method</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map(payment => (
                      <tr key={payment.id}>
                        <td>{new Date(payment.createdAt)
                          .toLocaleDateString("en-IN")}</td>
                        <td>{payment.method}</td>
                        <td>{money(payment.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {data.notes && <p>Notes: {data.notes}</p>}

            <div className="pd-footer">
              Internal purchase record generated by Smart Dukaan.
              Not a supplier-issued GST tax invoice.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
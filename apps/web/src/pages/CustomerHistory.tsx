import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./CustomerHistory.css";

interface Sale {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  totalAmount: number | string;
  payments: {
    id: string;
    method: string;
    amount: number | string;
  }[];
}

interface HistoryData {
  customer: {
    name: string;
    phone: string | null;
  };
  totalPurchases: number | string;
  totalOrders: number;
  sales: Sale[];
}

interface Props {
  customerId: string;
  onClose: () => void;
}

function money(value: number | string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(Number(value));
}

export default function CustomerHistory({
  customerId,
  onClose
}: Props) {
  const [data, setData] = useState<HistoryData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setData(null);

    apiRequest<{ success: boolean; data: HistoryData }>(
      `/api/customers/${encodeURIComponent(customerId)}/sales`
    )
      .then(result => {
        if (active) setData(result.data);
      })
      .catch(err => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load purchase history"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [customerId]);

  return (
    <section className="sd-ch-panel">
      <header className="sd-ch-header">
        <div>
          <h2>Customer Purchase History</h2>
          <p>{data?.customer.name}</p>
          <small>{data?.customer.phone}</small>
        </div>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>

      {loading && <p>Loading purchase history...</p>}
      {error && <p role="alert">{error}</p>}

      {data && (
        <>
          <div className="sd-ch-stats">
            <article>
              <span>Total Purchases</span>
              <strong>{money(data.totalPurchases)}</strong>
            </article>

            <article>
              <span>Total Orders</span>
              <strong>{data.totalOrders}</strong>
            </article>

            <article>
              <span>Average Order Value</span>
              <strong>
                {money(data.totalOrders
                  ? Number(data.totalPurchases) / data.totalOrders
                  : 0)}
              </strong>
            </article>
          </div>

          <h3>Recent Invoices</h3>

          <div className="sd-customer-table-wrap">
            <table className="sd-customer-table">
              <thead>
                <tr>
                  <th>Invoice Number</th>
                  <th>Date</th>
                  <th>Payment Method</th>
                  <th>Total Amount</th>
                </tr>
              </thead>

              <tbody>
                {data.sales.length === 0 && (
                  <tr>
                    <td colSpan={4}>No purchases found.</td>
                  </tr>
                )}

                {data.sales.map(sale => (
                  <tr key={sale.id}>
                    <td>{sale.invoiceNumber}</td>
                    <td>
                      {new Date(sale.createdAt)
                        .toLocaleDateString("en-IN")}
                    </td>
                    <td>
                      {sale.payments.map(p =>
                        `${p.method}: ${money(p.amount)}`
                      ).join(", ") || "-"}
                    </td>
                    <td>{money(sale.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

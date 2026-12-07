import { printCreditReceipt, sendCreditReminder } from "../utils/creditReceipt";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./CreditLedger.css";

interface CreditEntry {
  id: string;
  type: "CREDIT" | "REPAYMENT";
  amount: number | string;
  paymentMethod: string | null;
  notes: string | null;
  createdAt: string;
  dueDate: string | null;
}

interface LedgerData {
  customer: {
    id: string;
    name: string;
    phone: string | null;
  };
  totalCredit: number;
  totalPaid: number;
  outstanding: number;
  entries: CreditEntry[];
}

interface Props {
  customerId: string;
  onClose: () => void;
}

const money = (value: number | string) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

export default function CreditLedger({
  customerId,
  onClose,
}: Props) {
  const [data, setData] = useState<LedgerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadLedger() {
      try {
        const result = await apiRequest<{
          success: boolean;
          data: LedgerData;
        }>(
          "/api/credit/customers/" +
          encodeURIComponent(customerId)
        );

        if (active) setData(result.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load ledger"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadLedger();

    return () => {
      active = false;
    };
  }, [customerId]);

  return (
    <div className="ledger-overlay">
      <section
        className="ledger-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Customer credit ledger"
      >
        <header className="ledger-header">
          <div>
            <span>CUSTOMER CREDIT ACCOUNT</span>
            <h2>{data?.customer.name ?? "Credit Ledger"}</h2>
            <p>{data?.customer.phone ?? ""}</p>
          </div>
          <button onClick={onClose}>Close</button>
        </header>

        {loading && <p>Loading transaction history...</p>}
        {error && <p className="ledger-error">{error}</p>}

        {data && (
          <>
            <div className="ledger-stats">
              <article>
                <span>Total Credit</span>
                <strong>{money(data.totalCredit)}</strong>
              </article>
              <article>
                <span>Total Repaid</span>
                <strong>{money(data.totalPaid)}</strong>
              </article>
              <article>
                <span>Outstanding</span>
                <strong>{money(data.outstanding)}</strong>
              </article>
            </div>

            <div className="ledger-actions">
  <button
    className="ledger-whatsapp"
    disabled={!data.customer.phone || data.outstanding <= 0}
    onClick={() => sendCreditReminder(
      data.customer.name,
      data.customer.phone,
      data.outstanding
    )}
  >
    WhatsApp Payment Reminder
  </button>
</div>
<h3>Transaction History</h3>
            <p>Latest 100 transactions</p>

            <div className="ledger-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Transaction</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Due Date</th>
                    <th>Notes</th><th>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map(entry => (
                    <tr key={entry.id}>
                      <td>
                        {new Date(entry.createdAt)
                          .toLocaleDateString("en-IN")}
                      </td>
                      <td>
                        <span className={
                          entry.type === "CREDIT"
                            ? "ledger-credit"
                            : "ledger-repaid"
                        }>
                          {entry.type === "CREDIT"
                            ? "Credit"
                            : "Repayment"}
                        </span>
                      </td>
                      <td>{money(entry.amount)}</td>
                      <td>{entry.paymentMethod ?? "-"}</td>
                      <td>
                        {entry.dueDate
                          ? new Date(entry.dueDate)
                              .toLocaleDateString("en-IN")
                          : "-"}
                      </td>
                      <td>{entry.notes || "-"}</td><td>
  {entry.type === "REPAYMENT" ? (
    <button
      className="ledger-print"
      onClick={() => printCreditReceipt({
        id: entry.id,
        customerName: data.customer.name,
        customerPhone: data.customer.phone,
        amount: entry.amount,
        paymentMethod: entry.paymentMethod,
        createdAt: entry.createdAt,
      })}
    >
      Print Receipt
    </button>
  ) : "-"}
</td>
                    </tr>
                  ))}

                  {!data.entries.length && (
                    <tr>
                      <td colSpan={7}>No transactions found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
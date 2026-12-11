import { Printer, X } from "lucide-react";

import {
  formatReturnMoney,
} from "../../services/salesReturns.api";

import type {
  SalesReturnRecord,
} from "../../services/salesReturns.api";

interface Props {
  record: SalesReturnRecord;
  onClose: () => void;
}

export default function ReturnReceipt({
  record,
  onClose,
}: Props) {

  const completed = record.refunds.length > 0 &&
    record.refunds.every(
      refund => refund.status === "COMPLETED"
    );

  return (
    <div className="sr-receipt-overlay">

      <div
        className="sr-receipt-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Sales return receipt"
      >

        <div className="sr-receipt-actions">

          <button
            type="button"
            className="sr-primary"
            onClick={() => window.print()}
          >
            <Printer size={17} />
            Print / Save PDF
          </button>

          <button
            type="button"
            className="sr-secondary"
            onClick={onClose}
            aria-label="Close receipt"
          >
            <X size={18} />
          </button>

        </div>

        <div className="sr-print-receipt">

          <header className="sr-receipt-header">
            <h2>MANA BUSINESS</h2>
            <h3>Sales Return Receipt</h3>
            <p>
              {completed
                ? "Refund Completed"
                : "Return Recorded - Refund Not Confirmed"}
            </p>
          </header>

          <div className="sr-receipt-info">

            <p>
              <strong>Return No:</strong>{" "}
              {record.returnNumber}
            </p>

            <p>
              <strong>Original Invoice:</strong>{" "}
              {record.sale?.invoiceNumber ?? "-"}
            </p>

            <p>
              <strong>Customer:</strong>{" "}
              {record.sale?.customerName || "Walk-in"}
            </p>

            <p>
              <strong>Date:</strong>{" "}
              {new Date(record.createdAt)
                .toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}
            </p>

            <p>
              <strong>Processed By:</strong>{" "}
              {record.user?.name ?? "-"}
            </p>

          </div>

          <table className="sr-receipt-table">

            <thead>
              <tr>
                <th>Product</th>
                <th>Qty</th>
                <th>Condition</th>
                <th>Amount</th>
              </tr>
            </thead>

            <tbody>
              {record.items.map(item => (
                <tr key={item.saleItemId}>

                  <td>{item.productName}</td>

                  <td>
                    {item.quantity} {item.unit}
                  </td>

                  <td>{item.condition}</td>

                  <td>
                    {formatReturnMoney(item.refundAmount)}
                  </td>

                </tr>
              ))}
            </tbody>

          </table>

          <div className="sr-receipt-totals">

            <p>
              <span>Subtotal</span>
              <strong>
                {formatReturnMoney(record.subtotal)}
              </strong>
            </p>

            <p>
              <span>Discount adjustment</span>
              <strong>
                -{formatReturnMoney(record.discountAmount)}
              </strong>
            </p>

            <p>
              <span>GST adjustment</span>
              <strong>
                {formatReturnMoney(record.taxAmount)}
              </strong>
            </p>

            <p className="sr-receipt-grand-total">
              <span>Total Refund Amount</span>
              <strong>
                {formatReturnMoney(record.totalAmount)}
              </strong>
            </p>

          </div>

          <div className="sr-receipt-info">

            {record.refunds.map(refund => (
              <div key={refund.id}>

                <p>
                  <strong>Payment Method:</strong>{" "}
                  {refund.method}
                </p>

                <p>
                  <strong>Refund Status:</strong>{" "}
                  {refund.status}
                </p>

                <p>
                  <strong>Amount:</strong>{" "}
                  {formatReturnMoney(refund.amount)}
                </p>

                {refund.reference && (
                  <p>
                    <strong>Reference:</strong>{" "}
                    {refund.reference}
                  </p>
                )}

              </div>
            ))}

            <p>
              <strong>Return Reason:</strong>{" "}
              {record.reason}
            </p>

            {record.notes && (
              <p>
                <strong>Notes:</strong>{" "}
                {record.notes}
              </p>
            )}

          </div>

          <footer className="sr-receipt-footer">

            {!completed && (
              <p>
                This receipt records the return only.
                It is not proof of completed payment.
              </p>
            )}

            <p>Thank you for shopping with us.</p>
            <small>Powered by Mana Business</small>

          </footer>

        </div>
      </div>
    </div>
  );
}
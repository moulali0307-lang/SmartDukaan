import { useRef, useState } from "react";
import { Wallet, X, CheckCircle } from "lucide-react";

import {
  confirmSalesRefund,
  formatReturnMoney,
} from "../../services/salesReturns.api";

import type {
  RefundRecord,
} from "../../services/salesReturns.api";

interface Props {
  refund: RefundRecord;
  onClose: () => void;
  onSuccess: () => void;
}

export default function RefundConfirmation({
  refund,
  onClose,
  onSuccess,
}: Props) {
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const busyRef = useRef(false);

  async function handleConfirm() {
    if (busyRef.current || !confirmed) return;

    if (
      reference.trim().length < 3 ||
      reference.trim().length > 150
    ) {
      setError("Enter a valid payment reference.");
      return;
    }

    if (
      refund.status !== "PENDING" ||
      refund.method === "CASH"
    ) {
      setError("This refund cannot be confirmed.");
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      await confirmSalesRefund(
        refund.id,
        reference.trim()
      );

      onSuccess();

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to confirm refund."
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="sr-receipt-overlay">

      <div
        className="sr-panel sr-confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-confirm-title"
      >

        <div className="sr-confirm-header">

          <div className="sr-heading-icon">
            <Wallet size={24} />
          </div>

          <div>
            <h3 id="sr-confirm-title">
              Confirm Refund
            </h3>
            <small>Record external payment confirmation</small>
          </div>

          <button
            type="button"
            className="sr-secondary"
            disabled={busy}
            onClick={onClose}
            aria-label="Close confirmation"
          >
            <X size={18} />
          </button>

        </div>

        <div className="sr-total">
          <span>Refund Amount</span>
          <strong>
            {formatReturnMoney(refund.amount)}
          </strong>
        </div>

        <div className="sr-summary-row">
          <span>Payment Method</span>
          <strong>{refund.method}</strong>
        </div>

        <div className="sr-summary-row">
          <span>Current Status</span>
          <span className="sr-status sr-status-pending">
            PENDING
          </span>
        </div>

        <form
          onSubmit={event => {
            event.preventDefault();
            void handleConfirm();
          }}
        >

          <label htmlFor="sr-payment-reference">
            Payment Transaction Reference
          </label>

          <input
            id="sr-payment-reference"
            value={reference}
            maxLength={150}
            disabled={busy}
            placeholder="Enter UPI or card refund reference"
            onChange={event =>
              setReference(event.target.value)
            }
            required
          />

          <label className="sr-confirm-check">

            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={event =>
                setConfirmed(event.target.checked)
              }
            />

            <span>
              I confirm that this refund has already
              been paid to the customer.
            </span>

          </label>

          <div className="sr-warning">
            This action records an external payment.
            Mana Business does not transfer money.
          </div>

          {error && (
            <div className="sr-error" role="alert">
              {error}
            </div>
          )}

          <div className="sr-confirm-actions">

            <button
              type="button"
              className="sr-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="sr-primary"
              disabled={
                busy ||
                !confirmed ||
                reference.trim().length < 3
              }
            >
              <CheckCircle size={17} />
              {busy
                ? "Confirming..."
                : "Confirm Refund"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}
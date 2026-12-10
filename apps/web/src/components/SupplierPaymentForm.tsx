import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./SupplierPaymentForm.css";

interface Props {
  purchaseId: string;
  supplierName: string;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  onClose: () => void;
  onSuccess: () => void;
}


export default function SupplierPaymentForm({
  purchaseId,
  supplierName,
  invoiceNumber,
  totalAmount,
  paidAmount,
  onClose,
  onSuccess
}: Props) {
  const { money, currency } = useStoreCurrency();

  const outstanding = Math.max(
    0, Math.round((totalAmount - paidAmount) * 100) / 100
  );

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);

  const submitting = useRef(false);
  const reference = useRef("");
  const payload = useRef("");

  const payment = Number(amount) || 0;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (submitting.current) return;

    setError("");

    if (
      !/^\d{1,10}(\.\d{1,2})?$/.test(amount) ||
      payment <= 0 ||
      payment > outstanding
    ) {
      setError("Enter a valid payment within the outstanding balance");
      return;
    }

    if (!reference.current) {
      reference.current = crypto.randomUUID();

      payload.current = JSON.stringify({
        amount,
        method,
        notes,
        reference: reference.current
      });
    }

    submitting.current = true;
    setSaving(true);
    setAttempted(true);

    try {
      await apiRequest(
        `/api/purchases/${encodeURIComponent(purchaseId)}/payments`,
        {
          method: "POST",
          body: payload.current
        }
      );

      onSuccess();
      onClose();

    } catch (err) {
      setError(err instanceof Error
        ? err.message : "Unable to record payment");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="sp-overlay">
      <div className="sp-modal" role="dialog"
        aria-modal="true" aria-labelledby="sp-title">

        <div className="sp-header">
          <div>
            <small>SUPPLIER PAYMENT</small>
            <h2 id="sp-title">Record Payment</h2>
            <p>{supplierName}</p>
            <small>{invoiceNumber}</small>
          </div>

          <button disabled={saving || attempted}
            onClick={onClose} aria-label="Close">X</button>
        </div>

        <div className="sp-summary">
          <div>
            <span>Invoice Total</span>
            <strong>{money(totalAmount)}</strong>
          </div>
          <div>
            <span>Already Paid</span>
            <strong>{money(paidAmount)}</strong>
          </div>
          <div>
            <span>Outstanding Balance</span>
            <strong className="sp-outstanding">
              {money(outstanding)}
            </strong>
          </div>
        </div>

        {error && <div className="sp-error" role="alert">{error}</div>}

        <form onSubmit={submit}>
          <fieldset disabled={saving || attempted}>
            <label>Payment Amount ({currency})
              <input type="number"
                required min="0.01"
                max={outstanding}
                step="0.01"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="Enter payment amount" />
            </label>

            <button type="button" className="sp-full"
              onClick={() => setAmount(outstanding.toFixed(2))}>
              Pay Full Balance
            </button>

            <label>Payment Method</label>

            <div className="sp-methods">
              {["CASH", "UPI", "CARD"].map(item => (
                <button type="button" key={item}
                  className={method === item ? "active" : ""}
                  onClick={() => setMethod(item)}>
                  {item}
                </button>
              ))}
            </div>

            <label>Payment Notes
              <textarea rows={3} maxLength={1000}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Transaction details or remarks" />
            </label>
          </fieldset>

          <div className="sp-balance">
            <span>Balance After Payment</span>
            <strong>{money(Math.max(0, outstanding - payment))}</strong>
          </div>

          <p className="sp-note">
            Record an actual payment already made to the supplier.
            This does not transfer money.
          </p>

          {attempted && error && (
            <p className="sp-note">
              Retry with the same payment reference to prevent
              duplicate recording. Do not create another payment
              until this attempt is resolved.
            </p>
          )}

          <div className="sp-actions">
            <button type="button" disabled={saving || attempted}
              onClick={onClose}>Cancel</button>

            <button type="submit"
              disabled={saving || payment <= 0 || payment > outstanding}>
              {saving ? "Recording..." :
                attempted ? "Retry Payment Record" : "Record Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./CreditTransactionForm.css";

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  isActive: boolean;
}

interface Props {
  type: "CREDIT" | "REPAYMENT";
  onClose: () => void;
  onSuccess: () => void;
}

export default function CreditTransactionForm({
  type,
  onClose,
  onSuccess,
}: Props) {
  const { currency } = useStoreCurrency();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reference, setReference] = useState(
    () => crypto.randomUUID()
  );

  useEffect(() => {
    let active = true;

    const timer = setTimeout(async () => {
      setLoading(true);

      try {
        const result = await apiRequest<{
          success: boolean;
          data: Customer[];
        }>(
          "/api/customers?status=all&q=" +
          encodeURIComponent(search)
        );

        if (active) {
          setCustomers(result.data.filter(
            c => type === "REPAYMENT" || c.isActive
          ));
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load customers"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, type]);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (saving) return;

    const value = Number(amount);

    if (!customerId || !Number.isFinite(value) || value <= 0) {
      setError("Select customer and enter a valid amount.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      await apiRequest("/api/credit/entries", {
        method: "POST",
        body: JSON.stringify({
          customerId,
          type,
          amount: value,
          reference,
          notes: notes.trim(),
          ...(type === "REPAYMENT"
            ? { paymentMethod: method }
            : {}),
          ...(type === "CREDIT" && dueDate
            ? { dueDate: new Date(
                dueDate + "T23:59:59"
              ).toISOString() }
            : {}),
        }),
      });

      setReference(crypto.randomUUID());
      onSuccess();
      onClose();

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save transaction"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="credit-overlay">
      <form
        className="credit-form"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label="Credit transaction"
      >
        <div className="credit-form-heading">
          <div>
            <h2>
              {type === "CREDIT"
                ? "Add Customer Credit"
                : "Receive Payment"}
            </h2>
            <p>Record a customer account transaction.</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            X
          </button>
        </div>

        {error && (
          <div className="credit-form-error">{error}</div>
        )}

        <fieldset disabled={saving}>
          <label>Search Customer</label>
          <input
            placeholder="Customer name or phone"
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setCustomerId("");
            }}
          />

          <label>Select Customer</label>
          <select
            required
            value={customerId}
            onChange={e => setCustomerId(e.target.value)}
          >
            <option value="">
              {loading ? "Loading..." : "Choose customer"}
            </option>

            {customers.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} - {c.phone || "No phone"}
              </option>
            ))}
          </select>

          <label>Amount ({currency})</label>
          <input
            required
            type="number"
            min="0.01"
            step="0.01"
            max="9999999999.99"
            value={amount}
            placeholder="0.00"
            onChange={e => setAmount(e.target.value)}
          />

          {type === "REPAYMENT" && (
            <>
              <label>Payment Method</label>
              <select
                value={method}
                onChange={e => setMethod(e.target.value)}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
              </select>
            </>
          )}

          {type === "CREDIT" && (
            <>
              <label>Due Date (Optional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
              />
            </>
          )}

          <label>Notes</label>
          <textarea
            value={notes}
            maxLength={500}
            placeholder="Enter transaction details..."
            onChange={e => setNotes(e.target.value)}
          />
        </fieldset>

        <div className="credit-form-actions">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving || loading}
          >
            {saving ? "Saving..." : "Save Transaction"}
          </button>
        </div>
      </form>
    </div>
  );
}

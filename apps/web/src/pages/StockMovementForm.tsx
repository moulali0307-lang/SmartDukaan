import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../services/api";

interface Props {
  product: {
    id: string;
    name: string;
    stock: string | number;
    unit: string;
  };
  type: "STOCK_IN" | "STOCK_OUT";
  onClose: () => void;
  onSuccess: () => void;
}

export default function StockMovementForm({
  product,
  type,
  onClose,
  onSuccess,
}: Props) {
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);

  const currentStock = Number(product.stock);
  const qty = Number(quantity);
  const isStockIn = type === "STOCK_IN";

  const wholeUnit = ["pcs", "dozen"].includes(
    product.unit
  );

  const newStock = Math.round(
    (currentStock + (isStockIn ? qty : -qty)) * 1000
  ) / 1000;

  const valid =
    quantity.trim() !== "" &&
    Number.isFinite(qty) &&
    qty > 0 &&
    /^\d+(\.\d{1,3})?$/.test(quantity) &&
    (!wholeUnit || Number.isInteger(qty)) &&
    newStock >= 0 &&
    newStock <= 999999999.999 &&
    reason.trim().length >= 3;

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!valid || lock.current || blocked) return;

    if (!window.confirm("Confirm this stock movement?")) {
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");

    try {
      const response = await apiRequest<{
        success: boolean;
      }>("/api/inventory/movements", {
        method: "POST",
        body: JSON.stringify({
          productId: product.id,
          type,
          quantity: qty,
          reason: reason.trim(),
        }),
      });

      if (!response.success) {
        throw new Error("Stock update not confirmed");
      }

      onSuccess();
    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to update stock") +
        ". Close this form and verify stock before retrying."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="sd-movement-overlay">
      <section
        className="sd-movement-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="movement-title"
      >
        <div className="sd-movement-heading">
          <h3 id="movement-title">
            {isStockIn ? "Stock In" : "Stock Out"}
          </h3>

          <button
            type="button"
            aria-label="Close"
            disabled={saving}
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </div>

        <div className="sd-movement-product">
          <strong>{product.name}</strong>
          <p>
            Current stock: {currentStock} {product.unit}
          </p>
        </div>

        <form onSubmit={submit}>
          <label>
            Quantity ({product.unit})
            <input
              type="number"
              min={wholeUnit ? 1 : 0.001}
              step={wholeUnit ? 1 : 0.001}
              value={quantity}
              disabled={saving || blocked}
              required
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>

          <label>
            Reason
            <textarea
              value={reason}
              rows={3}
              minLength={3}
              maxLength={500}
              disabled={saving || blocked}
              required
              placeholder={
                isStockIn
                  ? "New purchase or supplier delivery"
                  : "Damaged, expired or returned stock"
              }
              onChange={(e) => setReason(e.target.value)}
            />
          </label>

          <div className="sd-movement-summary">
            <span>Estimated new stock</span>
            <strong>
              {valid
                ? `${newStock} ${product.unit}`
                : "--"}
            </strong>
          </div>

          {error && (
            <p className="sd-inventory-error" role="alert">
              {error}
            </p>
          )}

          <div className="sd-movement-actions">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
            >
              Close
            </button>

            <button
              type="submit"
              className="sd-movement-save"
              disabled={!valid || saving || blocked}
            >
              {saving ? "Saving..." : "Confirm Stock Update"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
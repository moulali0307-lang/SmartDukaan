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
  onClose: () => void;
  onSuccess: () => void;
}

export default function StockAdjustmentForm({
  product,
  onClose,
  onSuccess,
}: Props) {
  const [actual, setActual] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  const currentStock = Number(product.stock);
  const actualStock = Number(actual);

  const difference =
    Math.round((actualStock - currentStock) * 1000) / 1000;

  const wholeUnit = ["pcs", "dozen"].includes(product.unit);

  const valid =
    actual.trim() !== "" &&
    /^\d+(\.\d{1,3})?$/.test(actual) &&
    Number.isFinite(actualStock) &&
    actualStock >= 0 &&
    actualStock <= 999999999.999 &&
    (!wholeUnit || Number.isInteger(actualStock)) &&
    difference !== 0 &&
    reason.trim().length >= 3;

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!valid || lock.current || blocked) return;

    if (!window.confirm(
      `Change stock from ${currentStock} to ${actualStock} ${product.unit}?`
    )) {
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");

    try {
      const response = await apiRequest<{
        success: boolean;
      }>("/api/inventory/adjustments", {
        method: "POST",
        body: JSON.stringify({
          productId: product.id,
          expectedStock: currentStock,
          actualStock,
          reason: reason.trim(),
        }),
      });

      if (!response.success) {
        throw new Error("Adjustment not confirmed");
      }

      onSuccess();
    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to adjust stock") +
        ". Close this form and verify current stock before retrying."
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
        aria-labelledby="adjustment-title"
      >
        <div className="sd-movement-heading">
          <h3 id="adjustment-title">Adjust Physical Stock</h3>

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
            Current system stock:
            {" "}{currentStock} {product.unit}
          </p>
        </div>

        <form onSubmit={submit}>
          <label>
            Actual physical stock ({product.unit})
            <input
              type="number"
              min={0}
              max={999999999.999}
              step={wholeUnit ? 1 : 0.001}
              value={actual}
              disabled={saving || blocked}
              placeholder="Enter counted stock"
              required
              onChange={(e) => setActual(e.target.value)}
            />
          </label>

          <label>
            Adjustment reason
            <textarea
              rows={3}
              minLength={3}
              maxLength={500}
              value={reason}
              disabled={saving || blocked}
              placeholder="Physical count, missing stock..."
              required
              onChange={(e) => setReason(e.target.value)}
            />
          </label>

          <div className="sd-movement-summary">
            <span>Stock difference</span>
            <strong className={
              difference < 0
                ? "sd-adjustment-negative"
                : "sd-adjustment-positive"
            }>
              {actual.trim() !== "" &&
              Number.isFinite(actualStock) &&
              actualStock >= 0
                ? `${difference > 0 ? "+" : ""}${difference} ${product.unit}`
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
              className="sd-adjustment-save"
              disabled={!valid || saving || blocked}
            >
              {saving ? "Saving..." : "Confirm Adjustment"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
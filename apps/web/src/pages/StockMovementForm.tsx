import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../services/api";

interface PendingMovement {
  requestId: string;
  productId: string;
  type: "STOCK_IN" | "STOCK_OUT";
  quantity: number;
  reason: string;
}

function readPending(key: string, productId: string, type: PendingMovement["type"]): PendingMovement | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object") throw new Error("Invalid pending stock request");
  const p = value as Partial<PendingMovement>;
  if (p.productId !== productId || p.type !== type ||
      typeof p.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(p.requestId) ||
      typeof p.quantity !== "number" || !Number.isFinite(p.quantity) || p.quantity <= 0 ||
      typeof p.reason !== "string") throw new Error("Invalid pending stock request");
  return p as PendingMovement;
}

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
  const key = "mb-stock-pending-v1:" + product.id + ":" + type;
  const [initial] = useState(() => {
    try { return { pending: readPending(key, product.id, type), failed: false }; }
    catch { return { pending: null, failed: true }; }
  });
  const [pending, setPending] = useState<PendingMovement | null>(initial.pending);
  const [quantity, setQuantity] = useState(initial.pending ? String(initial.pending.quantity) : "");
  const [reason, setReason] = useState(initial.pending?.reason ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(initial.failed ? "Pending movement storage unavailable. Verify stock history before proceeding." : "");
  const [blocked, setBlocked] = useState(initial.failed);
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

    if ((!valid && !pending) || lock.current || blocked) return;

    if (!window.confirm(pending ? "Retry the same stock movement request?" : "Confirm this stock movement?")) {
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");

    try {
      const stored = readPending(key, product.id, type);
      if (stored && (!pending || stored.requestId !== pending.requestId)) {
        setBlocked(true);
        throw new Error("Another pending request exists. Close and reopen this form.");
      }
      const request: PendingMovement = pending ?? {
        requestId: crypto.randomUUID(),
        productId: product.id,
        type,
        quantity: qty,
        reason: reason.trim(),
      };
      // Save before sending. If storage is unavailable, no movement is sent.
      localStorage.setItem(key, JSON.stringify(request));
      setPending(request);
      const response = await apiRequest<{
        success: boolean;
      }>("/api/inventory/movements", {
        method: "POST",
        body: JSON.stringify(request),
      });

      if (!response.success) {
        throw new Error("Stock update not confirmed");
      }

      if (readPending(key, product.id, type)?.requestId === request.requestId) {
        localStorage.removeItem(key);
      }
      setPending(null);
      onSuccess();
    } catch (err: unknown) {
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to update stock") +
        ". Verify stock history or retry the same saved request. Do not create a second movement."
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
              disabled={saving || blocked || !!pending}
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
              disabled={saving || blocked || !!pending}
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

          {pending && (
            <p role="status">A saved stock request is pending verification. Retry uses the original request ID and details.</p>
          )}
          {error && (
            <p className="sd-inventory-error" role="alert">
              {error}
            </p>
          )}

          {pending && !saving && (
            <button type="button" onClick={() => {
              if (!window.confirm("Only discard after checking stock history and confirming the previous movement did not apply. Discard this pending request?")) return;
              try {
                if (readPending(key, product.id, type)?.requestId !== pending.requestId) throw new Error("Pending request changed");
                localStorage.removeItem(key);
                setPending(null);
                setError("");
              } catch { setBlocked(true); setError("Unable to safely discard pending movement."); }
            }}>Discard after verification</button>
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
              disabled={(!valid && !pending) || saving || blocked}
            >
              {saving ? "Saving..." : pending ? "Retry Saved Request" : "Confirm Stock Update"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

import { useRef, useState } from "react";
import { apiRequest } from "../services/api";
import "./ProductStatus.css";

interface Props {
  product: {
    id: string;
    name: string;
    stock: string | number;
    isActive: boolean;
  };
  onChanged: () => void;
}

export default function ProductStatusButton({
  product,
  onChanged,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);

  const hasStock =
    product.isActive && Number(product.stock) !== 0;

  async function changeStatus() {
    if (lock.current || hasStock || blocked) return;

    const nextStatus = !product.isActive;
    const action = nextStatus ? "Reactivate" : "Deactivate";

    if (!window.confirm(`${action} ${product.name}?`)) {
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");

    try {
      const response = await apiRequest<{
        success: boolean;
      }>(
        "/api/products/" +
        encodeURIComponent(product.id) +
        "/status",
        {
          method: "PATCH",
          body: JSON.stringify({
            isActive: nextStatus,
          }),
        }
      );

      if (!response.success) {
        throw new Error("Status update not confirmed");
      }

      onChanged();
    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to update status") +
        ". Refresh before retrying."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="sd-product-status-control">
      <button
        type="button"
        className={
          product.isActive
            ? "sd-deactivate-btn"
            : "sd-reactivate-btn"
        }
        disabled={saving || hasStock || blocked}
        title={
          hasStock
            ? "Only zero-stock products can be deactivated"
            : ""
        }
        onClick={changeStatus}
      >
        {saving
          ? "Updating..."
          : product.isActive
            ? "Deactivate"
            : "Reactivate"}
      </button>

      {error && (
        <small role="alert" className="sd-product-error">
          {error}
        </small>
      )}
    </div>
  );
}
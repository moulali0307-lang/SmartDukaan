import "./PremiumCatalog.css";
import ProductPhotoEditor from "../components/products/ProductPhotoEditor";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./ProductEditForm.css";

interface Product {
  imageUrl?: string | null;
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  purchasePrice: string | number;
  sellingPrice: string | number;
  stock: string | number;
  minStock: string | number;
  unit: string;
}

interface Props {
  canManagePhoto?: boolean;
  product: Product;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ProductEditForm({
  product,
  onClose,
  onSuccess,
  canManagePhoto = false,
}: Props) {
  const [imageUrl, setImageUrl] =
    useState<string | null>(product.imageUrl ?? null);
  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku ?? "");
  const [barcode, setBarcode] =
    useState(product.barcode ?? "");

  const [purchase, setPurchase] =
    useState(String(product.purchasePrice));

  const [selling, setSelling] =
    useState(String(product.sellingPrice));

  const [minStock, setMinStock] =
    useState(String(product.minStock));

  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  const wholeUnit =
    ["pcs", "dozen"].includes(product.unit);

  const profit = Number(selling) - Number(purchase);

  const margin = Number(selling) > 0
    ? profit / Number(selling) * 100
    : 0;

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (lock.current || blocked) return;

    setError("");

    if (
      name.trim().length < 2 ||
      !/^\d+(\.\d{1,2})?$/.test(purchase) ||
      !/^\d+(\.\d{1,2})?$/.test(selling) ||
      !/^\d+(\.\d{1,3})?$/.test(minStock) ||
      Number(purchase) > 9999999999.99 ||
      Number(selling) > 9999999999.99 ||
      Number(minStock) > 999999999.999 ||
      (wholeUnit && !Number.isInteger(Number(minStock)))
    ) {
      setError("Please enter valid product details.");
      return;
    }

    const changes: Record<string, string | number | null> = {};

    if (name.trim() !== product.name)
      changes.name = name.trim();

    if ((sku.trim() || null) !== product.sku)
      changes.sku = sku.trim() || null;

    if ((barcode.trim() || null) !== product.barcode)
      changes.barcode = barcode.trim() || null;

    if (Number(purchase) !== Number(product.purchasePrice))
      changes.purchasePrice = Number(purchase);

    if (Number(selling) !== Number(product.sellingPrice))
      changes.sellingPrice = Number(selling);

    if (Number(minStock) !== Number(product.minStock))
      changes.minStock = Number(minStock);

    if (Object.keys(changes).length === 0) {
      setError("No changes to save.");
      return;
    }

    if (
      Number(selling) < Number(purchase) &&
      !window.confirm("Selling price is below purchase price. Continue?")
    ) {
      return;
    }

    lock.current = true;
    setSaving(true);

    try {
      const response = await apiRequest<{
        success: boolean;
      }>(
        "/api/products/" + encodeURIComponent(product.id),
        {
          method: "PATCH",
          body: JSON.stringify(changes),
        }
      );

      if (!response.success) {
        throw new Error("Update not confirmed");
      }

      onSuccess();
    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to update product") +
        ". Close and refresh before retrying."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="sd-edit-overlay">
      <section
        className="sd-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sd-edit-title"
      >
        <h2 id="sd-edit-title">Edit Product</h2>
        <p>Update product information and pricing.</p>

                {canManagePhoto && (
          <div className="sd-edit-photo-section">
            <ProductPhotoEditor
              productId={product.id}
              name={name}
              imageUrl={imageUrl}
              onChange={setImageUrl}
            />
            <small>Photo changes are saved immediately.</small>
          </div>
        )}

        <form onSubmit={submit}>
          <fieldset disabled={saving || blocked}>
            <label>
              Product Name
              <input
                value={name}
                required
                minLength={2}
                maxLength={150}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <div className="sd-edit-grid">
              <label>
                SKU
                <input
                  value={sku}
                  maxLength={100}
                  onChange={(e) => setSku(e.target.value)}
                />
              </label>

              <label>
                Barcode
                <input
                  value={barcode}
                  maxLength={100}
                  onChange={(e) => setBarcode(e.target.value)}
                />
              </label>

              <label>
                Purchase Price
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max="9999999999.99"
                  required
                  value={purchase}
                  onChange={(e) => setPurchase(e.target.value)}
                />
              </label>

              <label>
                Selling Price
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max="9999999999.99"
                  required
                  value={selling}
                  onChange={(e) => setSelling(e.target.value)}
                />
              </label>

              <label>
                Unit
                <input value={product.unit} readOnly />
              </label>

              <label>
                Minimum Stock
                <input
                  type="number"
                  min="0"
                  max="999999999.999"
                  step={wholeUnit ? "1" : "0.001"}
                  required
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                />
              </label>
            </div>

            <label>
              Available Stock
              <input
                value={`${product.stock} ${product.unit}`}
                readOnly
              />
            </label>

            <small>
              Use Inventory Management to adjust available stock.
            </small>
          </fieldset>

          <div className="sd-edit-profit">
            <span>Gross profit per unit</span>
            <strong>{profit.toFixed(2)}</strong>
            <span>Gross profit margin</span>
            <strong>{margin.toFixed(2)}%</strong>
          </div>

          {error && (
            <p className="sd-edit-error" role="alert">
              {error}
            </p>
          )}

          <div className="sd-edit-actions">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving || blocked}
              className="sd-edit-save"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
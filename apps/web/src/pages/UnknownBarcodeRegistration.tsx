import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Barcode, X } from "lucide-react";
import CategorySelect from "../components/products/CategorySelect";
import { apiRequest } from "../services/api";
import "./Products.css";

interface Props {
  barcode: string;
  onClose: () => void;
  onRegistered: (barcode: string) => void;
}

export default function UnknownBarcodeRegistration({
  barcode,
  onClose,
  onRegistered,
}: Props) {
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] =
    useState<string | null>(null);

  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [stock, setStock] = useState("1");
  const [minStock, setMinStock] = useState("0");
  const [unit, setUnit] = useState("pcs");

  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  const submitLock = useRef(false);

  function validNumber(
    value: string,
    places: number,
    max: number
  ) {
    return (
      new RegExp(
        "^\\d+(\\.\\d{1," + places + "})?$"
      ).test(value) &&
      Number.isFinite(Number(value)) &&
      Number(value) <= max
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (submitLock.current || blocked) return;

    setError("");

    if (
      !barcode.trim() ||
      barcode.length > 100 ||
      name.trim().length < 2 ||
      name.trim().length > 150 ||
      sku.trim().length > 100
    ) {
      setError("Check product name, SKU and barcode.");
      return;
    }

    if (
      !validNumber(purchasePrice, 2, 9999999999.99) ||
      !validNumber(sellingPrice, 2, 9999999999.99) ||
      !validNumber(stock, 3, 999999999.999) ||
      !validNumber(minStock, 3, 999999999.999)
    ) {
      setError("Enter valid prices and stock quantities.");
      return;
    }

    if (
      ["pcs", "dozen"].includes(unit) &&
      (
        !Number.isInteger(Number(stock)) ||
        !Number.isInteger(Number(minStock))
      )
    ) {
      setError("Pieces and dozens require whole quantities.");
      return;
    }

    if (Number(stock) <= 0) {
      setError("Enter opening stock greater than zero.");
      return;
    }

    if (
      Number(sellingPrice) < Number(purchasePrice) &&
      !window.confirm(
        "Selling price is below purchase price. Continue?"
      )
    ) {
      return;
    }

    submitLock.current = true;
    setSaving(true);

    try {
      const response = await apiRequest<{
        success: boolean;
      }>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          sku: sku.trim() || null,
          barcode: barcode.trim(),
          categoryId,
          purchasePrice: Number(purchasePrice),
          sellingPrice: Number(sellingPrice),
          stock: Number(stock),
          minStock: Number(minStock),
          unit,
        }),
      });

      if (!response.success) {
        throw new Error("Product registration not confirmed.");
      }
    } catch (err) {
      setBlocked(true);

      setError(
        (err instanceof Error
          ? err.message
          : "Unable to register product.") +
        " Close this form and verify the product before retrying."
      );

      return;
    } finally {
      submitLock.current = false;
      setSaving(false);
    }

    setBlocked(true);
    onRegistered(barcode.trim());
  }

  function closeForm() {
    if (!submitLock.current) {
      onClose();
    }
  }

  return (
    <div className="sd-product-overlay">
      <section
        className="sd-product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unknown-product-title"
      >
        <div className="sd-product-modal-header">
          <h2 id="unknown-product-title">
            Register New Product
          </h2>

          <button
            type="button"
            aria-label="Close registration"
            disabled={saving}
            onClick={closeForm}
          >
            <X size={22} />
          </button>
        </div>

        <div className="sd-register-barcode">
          <Barcode size={28} />
          <div>
            <small>Scanned Barcode</small>
            <strong>{barcode}</strong>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sd-product-form-grid">

            <label className="sd-product-field">
              <span>Product Name</span>
              <input
                autoFocus
                required
                maxLength={150}
                value={name}
                disabled={saving || blocked}
                onChange={e => setName(e.target.value)}
                placeholder="Enter product name"
              />
            </label>

            <CategorySelect
              value={categoryId}
              onChange={setCategoryId}
              disabled={saving || blocked}
            />

            <label className="sd-product-field">
              <span>SKU (Optional)</span>
              <input
                maxLength={100}
                value={sku}
                disabled={saving || blocked}
                onChange={e => setSku(e.target.value)}
              />
            </label>

            <label className="sd-product-field">
              <span>Barcode</span>
              <input value={barcode} readOnly />
            </label>

            <label className="sd-product-field">
              <span>Purchase Price</span>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={purchasePrice}
                disabled={saving || blocked}
                onChange={e =>
                  setPurchasePrice(e.target.value)
                }
              />
            </label>

            <label className="sd-product-field">
              <span>Selling Price</span>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={sellingPrice}
                disabled={saving || blocked}
                onChange={e =>
                  setSellingPrice(e.target.value)
                }
              />
            </label>

            <label className="sd-product-field">
              <span>Opening Stock</span>
              <input
                type="number"
                min="0.001"
                step="0.001"
                required
                value={stock}
                disabled={saving || blocked}
                onChange={e => setStock(e.target.value)}
              />
            </label>

            <label className="sd-product-field">
              <span>Minimum Stock</span>
              <input
                type="number"
                min="0"
                step="0.001"
                required
                value={minStock}
                disabled={saving || blocked}
                onChange={e => setMinStock(e.target.value)}
              />
            </label>

            <label className="sd-product-field">
              <span>Unit</span>
              <select
                value={unit}
                disabled={saving || blocked}
                onChange={e => setUnit(e.target.value)}
              >
                <option value="pcs">Pieces</option>
                <option value="kg">Kilograms</option>
                <option value="g">Grams</option>
                <option value="ltr">Litres</option>
                <option value="ml">Millilitres</option>
                <option value="dozen">Dozen</option>
              </select>
            </label>

          </div>

          {error && (
            <p className="sd-product-error" role="alert">
              {error}
            </p>
          )}

          <p className="sd-register-note">
            Product details will be saved to your store.
          </p>

          <div className="sd-product-form-actions">
            <button
              type="button"
              className="sd-product-secondary"
              disabled={saving}
              onClick={closeForm}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="sd-product-primary"
              disabled={saving || blocked}
            >
              {saving ? "Registering..." : "Save Product"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
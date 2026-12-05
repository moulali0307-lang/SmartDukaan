import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Package, Plus, Search, X } from "lucide-react";
import { apiRequest } from "../services/api";
import "./Products.css";

interface Product {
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

interface ProductResponse {
  success: boolean;
  data: Product[];
}

const initialForm = {
  name: "",
  sku: "",
  barcode: "",
  description: "",
  purchasePrice: "",
  sellingPrice: "",
  stock: "0",
  minStock: "0",
  unit: "pcs"
};

export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const response = await apiRequest<ProductResponse>(
          "/api/products?search=" +
          encodeURIComponent(search.trim())
        );

        if (active) setProducts(response.data);
      } catch (err) {
        if (active) {
          setProducts([]);
          setError(err instanceof Error
            ? err.message
            : "Unable to load products.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, refresh]);

  function update(key: keyof typeof initialForm, value: string) {
    setForm(previous => ({ ...previous, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setFormError("");
    setSuccess("");

    try {
      await apiRequest("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          description: form.description.trim() || null,
          purchasePrice: Number(form.purchasePrice),
          sellingPrice: Number(form.sellingPrice),
          stock: Number(form.stock),
          minStock: Number(form.minStock),
          unit: form.unit
        })
      });

      setSuccess("Product added successfully.");
      setForm(initialForm);
      setShowForm(false);
      setSearch("");
      setRefresh(value => value + 1);
    } catch (err) {
      setFormError(err instanceof Error
        ? err.message
        : "Unable to add product.");
    } finally {
      setSaving(false);
    }
  }

  function field(
    label: string,
    key: keyof typeof initialForm,
    type = "text",
    required = false,
    step = "0.01"
  ) {
    return (
      <label className="sd-product-field">
        <span>{label}</span>
        <input
          type={type}
          value={form[key]}
          required={required}
          min={type === "number" ? 0 : undefined}
          step={type === "number" ? step : undefined}
          onChange={event => update(key, event.target.value)}
        />
      </label>
    );
  }

  return (
    <section className="sd-products-page">
      <div className="sd-products-heading">
        <div>
          <h2>Products Management</h2>
          <p>Manage products, prices and available stock.</p>
        </div>

        <button
          className="sd-product-primary"
          onClick={() => {
            setFormError("");
            setSuccess("");
            setShowForm(true);
          }}
        >
          <Plus size={18} /> Add Product
        </button>
      </div>

      {success && (
        <p role="status" className="sd-product-success">
          {success}
        </p>
      )}

      <div className="sd-products-panel">
        <div className="sd-products-search">
          <Search size={20} />
          <input
            aria-label="Search products"
            placeholder="Search product, SKU or barcode..."
            value={search}
            maxLength={100}
            onChange={event => setSearch(event.target.value)}
          />
        </div>

        {loading ? (
          <p>Loading products...</p>
        ) : error ? (
          <p role="alert" className="sd-product-error">{error}</p>
        ) : products.length === 0 ? (
          <div className="sd-products-empty">
            <Package size={48} />
            <h3>No products found</h3>
            <p>Add a product or change your search.</p>
          </div>
        ) : (
          <div className="sd-products-table-wrap">
            <table className="sd-products-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Barcode</th>
                  <th>Purchase Price</th>
                  <th>Selling Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {products.map(product => (
                  <tr key={product.id}>
                    <td>
                      <strong>{product.name}</strong>
                      <small>{product.sku || "-"}</small>
                    </td>
                    <td>{product.barcode || "-"}</td>
                    <td>{Number(product.purchasePrice).toFixed(2)}</td>
                    <td>{Number(product.sellingPrice).toFixed(2)}</td>
                    <td>{product.stock} {product.unit}</td>
                    <td>
                      {Number(product.stock) === 0 ? (
                        <span className="sd-stock-low">Out of stock</span>
                      ) : Number(product.stock) <= Number(product.minStock) ? (
                        <span className="sd-stock-low">Low stock</span>
                      ) : (
                        <span className="sd-stock-good">In stock</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Showing {products.length} products (maximum 100 per search).</p>
          </div>
        )}
      </div>

      {showForm && (
        <div className="sd-product-overlay">
          <section
            className="sd-product-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
          >
            <div className="sd-product-modal-header">
              <h2 id="product-form-title">Add New Product</h2>
              <button
                type="button"
                aria-label="Close"
                disabled={saving}
                onClick={() => setShowForm(false)}
              >
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="sd-product-form-grid">
                {field("Product Name", "name", "text", true)}
                {field("SKU", "sku")}
                {field("Barcode", "barcode")}
                {field("Description", "description")}
                {field("Purchase Price", "purchasePrice", "number", true)}
                {field("Selling Price", "sellingPrice", "number", true)}
                {field("Opening Stock", "stock", "number", true, "0.001")}
                {field("Minimum Stock", "minStock", "number", true, "0.001")}

                <label className="sd-product-field">
                  <span>Unit</span>
                  <select
                    value={form.unit}
                    onChange={event => update("unit", event.target.value)}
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

              {formError && (
                <p role="alert" className="sd-product-error">
                  {formError}
                </p>
              )}

              <div className="sd-product-form-actions">
                <button
                  type="button"
                  className="sd-product-secondary"
                  disabled={saving}
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="sd-product-primary"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Product"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

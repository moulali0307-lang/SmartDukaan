import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./PurchaseForm.css";

interface Supplier {
  id: string;
  name: string;
}

interface Product {
  id: string;
  name: string;
  purchasePrice: string | number;
  isActive?: boolean;
}

interface Line {
  productId: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
}

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

const newLine = (): Line => ({
  productId: "",
  quantity: 1,
  unitCost: 0,
  taxRate: 0
});

const round = (n: number) => Math.round(n * 100) / 100;


export default function PurchaseForm({
  onClose, onSuccess
}: Props) {
  const { money } = useStoreCurrency();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoice, setSupplierInvoice] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<Line[]>([newLine()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    Promise.all([
      apiRequest<{ data: Supplier[] }>(
        "/api/suppliers?status=active"
      ),
      apiRequest<{
        data: Product[] | { products: Product[] }
      }>("/api/products")
    ]).then(([s, p]) => {
      if (!active) return;

      const list = Array.isArray(p.data)
        ? p.data : p.data?.products;

      if (!Array.isArray(s.data) || !Array.isArray(list)) {
        throw new Error("Unexpected supplier or product response");
      }

      setSuppliers(s.data);
      setProducts(list.filter(p => p.isActive !== false));
    }).catch(e => {
      if (active) setError(String(e.message || e));
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, []);

  function update(index: number, value: Partial<Line>) {
    setItems(old => old.map((item, i) =>
      i === index ? { ...item, ...value } : item
    ));
  }

  const subtotal = round(items.reduce(
    (s, i) => s + round(i.quantity * i.unitCost), 0
  ));

  const tax = round(items.reduce(
    (s, i) => s + round(
      round(i.quantity * i.unitCost) * i.taxRate / 100
    ), 0
  ));

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (saving || loading) return;

    setError("");

    if (!supplierId || items.some(i =>
      !i.productId || i.quantity <= 0 || i.unitCost <= 0
    )) {
      setError("Enter valid supplier and product details");
      return;
    }

    if (new Set(items.map(i => i.productId)).size !== items.length) {
      setError("Combine duplicate products into one line");
      return;
    }

    setSaving(true);

    try {
      await apiRequest("/api/purchases", {
        method: "POST",
        body: JSON.stringify({
          supplierId,
          supplierInvoice,
          notes,
          items
        })
      });

      onSuccess();
      onClose();

    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pf-overlay">
      <div className="pf-modal" role="dialog"
        aria-modal="true" aria-labelledby="pf-title">

        <div className="pf-header">
          <div>
            <small>PURCHASE MANAGEMENT</small>
            <h2 id="pf-title">New Purchase Invoice</h2>
            <p>Create a supplier purchase draft.</p>
          </div>
          <button disabled={saving} onClick={onClose}
            aria-label="Close">X</button>
        </div>

        {error && <div className="pf-error">{error}</div>}

        <form onSubmit={save}>
          <fieldset disabled={loading || saving}>

            <div className="pf-fields">
              <label>Supplier *
                <select required value={supplierId}
                  onChange={e => setSupplierId(e.target.value)}>
                  <option value="">Select Supplier</option>
                  {suppliers.map(s =>
                    <option key={s.id} value={s.id}>{s.name}</option>
                  )}
                </select>
              </label>

              <label>Supplier Invoice Number
                <input value={supplierInvoice} maxLength={100}
                  onChange={e => setSupplierInvoice(e.target.value)}
                  placeholder="Supplier bill number" />
              </label>
            </div>

            <h3>Purchase Products</h3>

            {items.map((item, index) => (
              <div className="pf-line" key={index}>
                <label>Product
                  <select required value={item.productId}
                    onChange={e => {
                      const p = products.find(
                        p => p.id === e.target.value
                      );
                      update(index, {
                        productId: e.target.value,
                        unitCost: Number(p?.purchasePrice || 0)
                      });
                    }}>
                    <option value="">Select Product</option>
                    {products.map(p =>
                      <option key={p.id} value={p.id}>{p.name}</option>
                    )}
                  </select>
                </label>

                <label>Quantity
                  <input type="number" required
                    min="0.001" max="100000" step="0.001"
                    value={item.quantity}
                    onChange={e => update(index, {
                      quantity: Number(e.target.value)
                    })} />
                </label>

                <label>Unit Cost
                  <input type="number" required
                    min="0.01" max="1000000" step="0.01"
                    value={item.unitCost}
                    onChange={e => update(index, {
                      unitCost: Number(e.target.value)
                    })} />
                </label>

                <label>GST %
                  <input type="number" required
                    min="0" max="100" step="0.01"
                    value={item.taxRate}
                    onChange={e => update(index, {
                      taxRate: Number(e.target.value)
                    })} />
                </label>

                <button type="button" className="pf-remove"
                  disabled={items.length === 1}
                  onClick={() => setItems(old =>
                    old.filter((_, i) => i !== index)
                  )}>Remove</button>
              </div>
            ))}

            <button type="button" className="pf-add"
              disabled={items.length >= 100}
              onClick={() => setItems(old => [...old, newLine()])}>
              + Add Product
            </button>

            <label>Purchase Notes
              <textarea rows={3} maxLength={1000}
                value={notes}
                onChange={e => setNotes(e.target.value)} />
            </label>
          </fieldset>

          <div className="pf-summary">
            <p>Subtotal <strong>{money(subtotal)}</strong></p>
            <p>GST Amount <strong>{money(tax)}</strong></p>
            <h3>Total <strong>{money(round(subtotal + tax))}</strong></h3>
          </div>

          <small>Stock updates only after receiving the purchase.</small>

          <div className="pf-actions">
            <button type="button" disabled={saving}
              onClick={onClose}>Cancel</button>

            <button type="submit"
              disabled={loading || saving || !suppliers.length || !products.length}>
              {loading ? "Loading..." : saving ? "Saving..." : "Save Draft"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

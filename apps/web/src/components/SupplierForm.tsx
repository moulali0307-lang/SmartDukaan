import { useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./SupplierForm.css";

export interface SupplierDetails {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  paymentTerms: number;
  notes: string | null;
  isActive: boolean;
}

interface Props {
  supplier: SupplierDetails | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function SupplierForm({
  supplier, onClose, onSuccess
}: Props) {
  const [form, setForm] = useState({
    name: supplier?.name || "",
    contactPerson: supplier?.contactPerson || "",
    phone: supplier?.phone || "",
    email: supplier?.email || "",
    gstin: supplier?.gstin || "",
    address: supplier?.address || "",
    paymentTerms: supplier?.paymentTerms || 0,
    notes: supplier?.notes || ""
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function update(key: keyof typeof form, value: string | number) {
    setForm(previous => ({ ...previous, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    setError("");

    if (form.name.trim().length < 2) {
      setError("Enter a valid supplier name");
      return;
    }

    const gstin = form.gstin.trim().toUpperCase();

    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      setError("Enter a valid GSTIN format");
      return;
    }

    setSaving(true);

    try {
      await apiRequest(
        supplier
          ? `/api/suppliers/${supplier.id}`
          : "/api/suppliers",
        {
          method: supplier ? "PUT" : "POST",
          body: JSON.stringify({
            ...form,
            name: form.name.trim(),
            gstin
          })
        }
      );

      onSuccess();
      onClose();

    } catch (err) {
      setError(err instanceof Error
        ? err.message
        : "Unable to save supplier");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sup-form-overlay">
      <div className="sup-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="supplier-form-title">

        <div className="sup-form-header">
          <div>
            <h2 id="supplier-form-title">
              {supplier ? "Edit Supplier" : "Add New Supplier"}
            </h2>
            <p>Enter supplier business and contact information.</p>
          </div>

          <button type="button" disabled={saving}
            onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>

        <form onSubmit={submit}>
          {error && <div className="sup-form-error" role="alert">{error}</div>}

          <div className="sup-form-grid">
            <label>
              Business Name *
              <input required maxLength={150}
                value={form.name}
                onChange={e => update("name", e.target.value)}
                placeholder="Supplier business name" />
            </label>

            <label>
              Contact Person
              <input maxLength={100}
                value={form.contactPerson}
                onChange={e => update("contactPerson", e.target.value)}
                placeholder="Contact person" />
            </label>

            <label>
              Phone Number
              <input type="tel" maxLength={20}
                value={form.phone}
                onChange={e => update("phone", e.target.value)}
                placeholder="Mobile number" />
            </label>

            <label>
              Email Address
              <input type="email"
                value={form.email}
                onChange={e => update("email", e.target.value)}
                placeholder="supplier@example.com" />
            </label>

            <label>
              GSTIN
              <input maxLength={15}
                value={form.gstin}
                onChange={e => update("gstin", e.target.value.toUpperCase())}
                placeholder="15-character GSTIN" />
            </label>

            <label>
              Payment Terms (Days)
              <input type="number" min={0} max={365}
                step={1} required
                value={form.paymentTerms}
                onChange={e => update("paymentTerms", Number(e.target.value))} />
            </label>

            <label className="sup-form-full">
              Business Address
              <textarea rows={3} maxLength={500}
                value={form.address}
                onChange={e => update("address", e.target.value)} />
            </label>

            <label className="sup-form-full">
              Additional Notes
              <textarea rows={3} maxLength={1000}
                value={form.notes}
                onChange={e => update("notes", e.target.value)} />
            </label>
          </div>

          <div className="sup-form-actions">
            <button type="button" disabled={saving}
              onClick={onClose}>Cancel</button>

            <button type="submit" disabled={saving}>
              {saving ? "Saving..." :
                supplier ? "Save Changes" : "Add Supplier"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
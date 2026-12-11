import { Truck as SdSupplierTruck, UserCheck as SdSupplierActive, UserX as SdSupplierInactive } from "lucide-react";
import { Link as SupplierLedgerLink } from "react-router-dom";
import { BookOpen as SupplierLedgerIcon } from "lucide-react";
import SupplierForm from "../components/SupplierForm";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./Suppliers.css";

interface Supplier {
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

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);

  async function toggleStatus(supplier: Supplier) {
    if (changingStatus) return;

    const action = supplier.isActive ? "deactivate" : "activate";

    if (!window.confirm(`Do you want to ${action} ${supplier.name}?`)) {
      return;
    }

    setChangingStatus(true);
    setError("");

    try {
      await apiRequest(`/api/suppliers/${supplier.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !supplier.isActive })
      });

      setRefresh(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed");
    } finally {
      setChangingStatus(false);
    }
  }

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const response = await apiRequest<{
          success: boolean;
          data: Supplier[];
        }>("/api/suppliers?status=all");

        if (active) setSuppliers(response.data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error
            ? err.message
            : "Unable to load suppliers");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 100);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  const activeCount = suppliers.filter(s => s.isActive).length;
  const inactiveCount = suppliers.length - activeCount;

  const filtered = suppliers.filter(s => {
    const q = search.trim().toLowerCase();

    const matchesSearch = [
      s.name, s.phone, s.contactPerson, s.gstin, s.email
    ].some(value => (value || "").toLowerCase().includes(q));

    const matchesStatus =
      status === "all" ||
      (status === "active" && s.isActive) ||
      (status === "inactive" && !s.isActive);

    return matchesSearch && matchesStatus;
  });

  return (
    <section className="sd-suppliers sd-signature-workspace">
<div className="supplier-ledger-toolbar">
  <SupplierLedgerLink
    to="/supplier-ledger"
    className="supplier-ledger-button"
  >
    <SupplierLedgerIcon size={18} />
    Supplier Ledger
  </SupplierLedgerLink>
</div>

      {showForm && (
        <SupplierForm
          supplier={editing}
          onClose={() => setShowForm(false)}
          onSuccess={() => setRefresh(v => v + 1)}
        />
      )}
      <div className="sup-heading">
        <div>
          <span className="sup-eyebrow">PURCHASE MANAGEMENT</span>
          <h2>Suppliers Management</h2>
          <p>Manage your suppliers and business relationships.</p>
        </div>
        <button className="sup-primary"
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}>
          + Add Supplier
        </button>
        <button
          className="sup-primary"
          disabled={loading}
          onClick={() => setRefresh(v => v + 1)}
        >
          Refresh
        </button>
      </div>

      <div className="sup-stats">
        <article className="sup-stat">
          <span className="sup-icon blue"><SdSupplierTruck size={22} /></span>
          <p>Loaded Suppliers</p>
          <strong>{suppliers.length}</strong>
          <small>Supplier records</small>
        </article>

        <article className="sup-stat">
          <span className="sup-icon green"><SdSupplierActive size={22} /></span>
          <p>Active Suppliers</p>
          <strong>{activeCount}</strong>
          <small>Available for purchases</small>
        </article>

        <article className="sup-stat">
          <span className="sup-icon orange"><SdSupplierInactive size={22} /></span>
          <p>Inactive Suppliers</p>
          <strong>{inactiveCount}</strong>
          <small>Inactive records</small>
        </article>
      </div>

      {error && <div className="sup-error">{error}</div>}

      <div className="sup-panel">
        <div className="sup-toolbar">
          <div>
            <h3>Supplier Directory</h3>
            <p>Search and view your suppliers.</p>
          </div>

          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search suppliers..."
            aria-label="Search suppliers"
          />
        </div>

        <div className="sup-filters">
          {["all", "active", "inactive"].map(item => (
            <button
              key={item}
              className={status === item ? "selected" : ""}
              onClick={() => setStatus(item)}
            >
              {item === "all" ? "All Suppliers" :
                item === "active" ? "Active" : "Inactive"}
            </button>
          ))}
        </div>

        <div className="sup-table-wrap">
          <table className="sup-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Contact Person</th>
                <th>Phone</th>
                <th>GSTIN</th>
                <th>Payment Terms</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map(s => (
                <tr key={s.id}>
                  <td>
                    <div className="sup-name">
                      <span className="sup-avatar">
                        {s.name.trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join("").toUpperCase()}
                      </span>
                      <div>
                        <strong>{s.name}</strong>
                        <small>{s.email || "No email"}</small>
                      </div>
                    </div>
                  </td>
                  <td>{s.contactPerson || "-"}</td>
                  <td>{s.phone || "-"}</td>
                  <td>{s.gstin || "-"}</td>
                  <td>{s.paymentTerms === 0
                    ? "Immediate"
                    : `${s.paymentTerms} days`}</td>
                  <td>
                    <span className={s.isActive
                      ? "sup-active" : "sup-inactive"}>
                      {s.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="sup-view"
                        onClick={() => setSelected(s)}>
                        View
                      </button>
                      <button className="sup-view"
                        onClick={() => {
                          setEditing(s);
                          setShowForm(true);
                        }}>
                        Edit
                      </button>
                      <button className="sup-view"
                        disabled={changingStatus}
                        onClick={() => void toggleStatus(s)}>
                        {s.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!filtered.length && (
                <tr>
                  <td colSpan={7} className="sup-empty">
                    {loading
                      ? "Loading suppliers..."
                      : error
                        ? "Unable to load suppliers"
                        : "No suppliers found"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="sup-footer">
          Showing {filtered.length} of {suppliers.length} loaded suppliers
        </div>
      </div>

      {selected && (
        <div className="sup-overlay">
          <div className="sup-modal" role="dialog"
            aria-modal="true" aria-label="Supplier details">
            <h2>{selected.name}</h2>
            <p>Contact: {selected.contactPerson || "-"}</p>
            <p>Phone: {selected.phone || "-"}</p>
            <p>Email: {selected.email || "-"}</p>
            <p>GSTIN: {selected.gstin || "-"}</p>
            <p>Address: {selected.address || "-"}</p>
            <p>Payment terms: {selected.paymentTerms} days</p>
            <p>Notes: {selected.notes || "-"}</p>
            <button className="sup-primary"
              onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

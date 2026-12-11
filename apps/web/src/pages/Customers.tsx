import CustomerHistory from "./CustomerHistory";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiRequest } from "../services/api";
import "./Customers.css";

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
}

interface CustomerResponse {
  success: boolean;
  data: Customer[];
}

const emptyForm = {
  name: "",
  phone: "",
  email: "",
  address: "",
  notes: ""
};

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const result = await apiRequest<CustomerResponse>(
          `/api/customers?q=${encodeURIComponent(search)}&status=${status}`
        );

        if (active) {
          setCustomers(result.data);
        }
      } catch (err) {
        if (active) {
          setCustomers([]);
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load customers"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    

  

  return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, status, reload]);

  async function saveCustomer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await apiRequest(
        editingId ? `/api/customers/${editingId}` : "/api/customers", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(form)
      });

      setForm(emptyForm);
      setShowForm(false);
      setSearch("");
      setStatus("all");
      setMessage(editingId
        ? "Customer updated successfully"
        : "Customer added successfully");
      setEditingId(null);
      setReload(value => value + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save customer"
      );
    } finally {
      setSaving(false);
    }
  }

  function editCustomer(customer: Customer) {
    setEditingId(customer.id);
    setForm({
      name: customer.name,
      phone: customer.phone || "",
      email: customer.email || "",
      address: customer.address || "",
      notes: customer.notes || ""
    });
    setError("");
    setMessage("");
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleCustomerStatus(customer: Customer) {
    if (saving) return;

    const action = customer.isActive ? "deactivate" : "activate";

    if (!window.confirm(`Are you sure you want to ${action} ${customer.name}?`)) {
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await apiRequest(`/api/customers/${customer.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          isActive: !customer.isActive
        })
      });

      setMessage("Customer status updated successfully");
      setReload(value => value + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update customer status"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="sd-customers sd-signature-workspace">
      {historyId && (
        <CustomerHistory
          customerId={historyId}
          onClose={() => setHistoryId(null)}
        />
      )}
      <div className="sd-customers-heading">
        <div>
          <h2>Customer Management</h2>
          <p>Manage your customers and contact information.</p>
        </div>

        <button
          className="sd-customer-primary"
          onClick={() => {
            setEditingId(null); setEditingId(null); setForm(emptyForm); setShowForm(true);
          }}
        >
          + Add Customer
        </button>
      </div>

      <div className="sd-customer-stats">
        <article>
          <span>Listed Customers</span>
          <strong>{customers.length}</strong>
        </article>

        <article>
          <span>Active Customers</span>
          <strong>
            {customers.filter(c => c.isActive).length}
          </strong>
        </article>

        <article>
          <span>Inactive Customers</span>
          <strong>
            {customers.filter(c => !c.isActive).length}
          </strong>
        </article>
      </div>

      {error && (
        <div role="alert" className="sd-customer-error">
          {error}
        </div>
      )}

      {message && (
        <div role="status" className="sd-customer-success">
          {message}
        </div>
      )}

      {showForm && (
        <form
          className="sd-customer-form"
          onSubmit={saveCustomer}
        >
          <h3>{editingId ? "Edit Customer" : "Add New Customer"}</h3>

          <div className="sd-customer-fields">
            <label>
              Customer Name *
              <input
                required
                minLength={2}
                maxLength={150}
                value={form.name}
                onChange={e =>
                  setForm({ ...form, name: e.target.value })
                }
              />
            </label>

            <label>
              Mobile Number
              <input
                type="tel"
                maxLength={20}
                value={form.phone}
                onChange={e =>
                  setForm({ ...form, phone: e.target.value })
                }
              />
            </label>

            <label>
              Email Address
              <input
                type="email"
                value={form.email}
                onChange={e =>
                  setForm({ ...form, email: e.target.value })
                }
              />
            </label>

            <label>
              Address
              <input
                maxLength={500}
                value={form.address}
                onChange={e =>
                  setForm({ ...form, address: e.target.value })
                }
              />
            </label>

            <label>
              Notes
              <textarea
                maxLength={1000}
                value={form.notes}
                onChange={e =>
                  setForm({ ...form, notes: e.target.value })
                }
              />
            </label>
          </div>

          <div className="sd-customer-actions">
            <button
              type="button"
              disabled={saving}
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="sd-customer-primary"
              disabled={saving}
            >
              {saving ? "Saving..." : editingId ? "Update Customer" : "Save Customer"}
            </button>
          </div>
        </form>
      )}

      <div className="sd-customer-panel">
        <div className="sd-customer-toolbar">
          <input
            aria-label="Search customers"
            placeholder="Search by name or mobile number..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          <select
            aria-label="Customer status"
            value={status}
            onChange={e => setStatus(e.target.value)}
          >
            <option value="all">All Customers</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className="sd-customer-table-wrap">
          <table className="sd-customer-table">
            <thead>
              <tr>
                <th>Customer Name</th>
                <th>Mobile Number</th>
                <th>Email</th>
                <th>Address</th>
                <th>Status</th><th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6}>Loading customers...</td>
                </tr>
              ) : error && customers.length === 0 ? (
                <tr>
                  <td colSpan={6}>Unable to display customers.</td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6}>No customers found.</td>
                </tr>
              ) : (
                customers.map(customer => (
                  <tr key={customer.id}>
                    <td>
                      <div className="sd-customer-name">
                        <span className="sd-customer-avatar">
                          {customer.name.slice(0, 2).toUpperCase()}
                        </span>
                        <strong>{customer.name}</strong>
                      </div>
                    </td>
                    <td>{customer.phone || "-"}</td>
                    <td>{customer.email || "-"}</td>
                    <td>{customer.address || "-"}</td>
                    <td>
                      <span className={
                        customer.isActive
                          ? "sd-customer-active"
                          : "sd-customer-inactive"
                      }>
                        {customer.isActive ? "Active" : "Inactive"}
                      </span></td>                    <td>
                      <div className="sd-customer-row-actions">
                        <button
                          type="button"
                          onClick={() => setHistoryId(customer.id)}
                        >
                          History
                        </button>
                        <button
                          disabled={saving}
                          onClick={() => editCustomer(customer)}
                        >
                          Edit
                        </button>

                        <button
                          disabled={saving}
                          className={customer.isActive
                            ? "sd-customer-deactivate"
                            : "sd-customer-activate"}
                          onClick={() => toggleCustomerStatus(customer)}
                        >
                          {customer.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td></tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./PosCustomerSelector.css";

export interface PosCustomer {
  id: string;
  name: string;
  phone: string | null;
  isActive: boolean;
}

interface Props {
  selectedCustomer: PosCustomer | null;
  onSelect: (customer: PosCustomer | null) => void;
}

export default function PosCustomerSelector({
  selectedCustomer,
  onSelect
}: Props) {
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    if (search.trim().length < 2) {
      setCustomers([]);
      setLoading(false);
      setError("");
      return;
    }

    setLoading(true);
    setError("");
    setCustomers([]);

    const timer = window.setTimeout(async () => {
      try {
        const result = await apiRequest<{
          success: boolean;
          data: PosCustomer[];
        }>(
          `/api/customers?status=active&q=${encodeURIComponent(search.trim())}`
        );

        if (active) {
          setCustomers(
            result.data.filter(customer => customer.isActive)
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Customer search failed"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  return (
    <section className="sd-pos-customer">
      <div className="sd-pos-customer-heading">
        <strong>Customer</strong>
        <span>Optional</span>
      </div>

      {selectedCustomer ? (
        <div className="sd-pos-selected">
          <div className="sd-pos-avatar">
            {selectedCustomer.name.slice(0, 2).toUpperCase()}
          </div>

          <div className="sd-pos-customer-info">
            <strong>{selectedCustomer.name}</strong>
            <small>
              {selectedCustomer.phone || "No mobile number"}
            </small>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setSearch("");
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <>
          <div className="sd-pos-walkin">
            Walk-in Customer
          </div>

          <input
            aria-label="Search customer"
            placeholder="Search name or mobile number..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          {loading && <small>Searching customers...</small>}

          {error && <p role="alert">{error}</p>}

          {!loading &&
            !error &&
            search.trim().length >= 2 &&
            customers.length === 0 && (
              <small>No customers found.</small>
            )}

          <div className="sd-pos-customer-results">
            {customers.map(customer => (
              <button
                type="button"
                key={customer.id}
                onClick={() => {
                  onSelect(customer);
                  setSearch("");
                  setCustomers([]);
                }}
              >
                <strong>{customer.name}</strong>
                <small>{customer.phone || "No mobile"}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

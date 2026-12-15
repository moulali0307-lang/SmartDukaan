import { useState } from "react";
import { Search, CreditCard, Users, CalendarClock } from "lucide-react";
import "./SubscriptionsPro.css";

type Subscription = {
  id: string;
  status: string;
  currency: string;
  agreedPrice: string;
  billingCycle: string;
  trialEndsAt: string | null;
  periodEndsAt: string | null;
  autoRenew: boolean;
  store: { name: string; country: string };
  plan: { name: string };
};

type Payment = {
  id: string;
  invoiceNumber: string;
  totalAmount: string;
  currency: string;
  status: string;
  paidAt: string | null;
  subscription: { store: { name: string } };
};

type DirectoryData = {
  total: number;
  subscriptions: Subscription[];
  payments: Payment[];
};

function money(value: string, currency: string) {
  const amount = Number(value);

  if (!String(value).trim() || !Number.isFinite(amount)) {
    return "-";
  }

  try {
    return new Intl.NumberFormat(
      currency === "INR" ? "en-IN" : "en",
      { style: "currency", currency }
    ).format(amount);
  } catch {
    return `${currency} ${value}`;
  }
}

function date(value: string | null) {
  if (!value) return "-";

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime())
    ? "-"
    : parsed.toLocaleDateString();
}

function statusLabel(value: string) {
  return value.replace(/_/g, " ");
}

function Status({ value }: { value: string }) {
  const tone =
    ["ACTIVE", "PAID", "SUCCESS", "SUCCEEDED"].includes(value)
      ? "green"
      : ["TRIAL", "PENDING", "PENDING_AUTHORIZATION"].includes(value)
      ? "amber"
      : ["EXPIRED", "FAILED", "CANCELLED", "SUSPENDED"].includes(value)
      ? "red"
      : "neutral";

  return (
    <span className={`mb-sp-status ${tone}`}>
      {statusLabel(value)}
    </span>
  );
}

export default function SubscriptionDirectory({
  data,
  busy
}: {
  data: DirectoryData | null;
  busy: boolean;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [country, setCountry] = useState("");
  const [plan, setPlan] = useState("");
  const [cycle, setCycle] = useState("");
  const [renewal, setRenewal] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [page, setPage] = useState(1);
  const [paymentPage, setPaymentPage] = useState(1);
  const [view, setView] = useState<"subscriptions" | "payments">(
    "subscriptions"
  );

  const pageSize = 10;

  const subscriptions = data?.subscriptions ?? [];
  const payments = data?.payments ?? [];

  const countries = [...new Set(
    subscriptions.map(item => item.store.country)
  )].sort();

  const plans = [...new Set(
    subscriptions.map(item => item.plan.name)
  )].sort();

  const statuses = [...new Set(
    subscriptions.map(item => item.status)
  )].sort();

  const paymentStatuses = [...new Set(
    payments.map(item => item.status)
  )].sort();

  const query = search.trim().toLowerCase();

  const filtered = subscriptions.filter(item =>
    `${item.store.name} ${item.store.country} ${item.plan.name} ${item.currency}`
      .toLowerCase().includes(query) &&
    (!status || item.status === status) &&
    (!country || item.store.country === country) &&
    (!plan || item.plan.name === plan) &&
    (!cycle || item.billingCycle === cycle) &&
    (!renewal || item.autoRenew === (renewal === "on"))
  );

  const paymentQuery = paymentSearch.trim().toLowerCase();

  const filteredPayments = payments.filter(item =>
    `${item.invoiceNumber} ${item.subscription.store.name} ${item.currency}`
      .toLowerCase().includes(paymentQuery) &&
    (!paymentStatus || item.status === paymentStatus)
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  const totalPaymentPages = Math.max(
    1, Math.ceil(filteredPayments.length / pageSize)
  );

  const currentPaymentPage = Math.min(paymentPage, totalPaymentPages);

  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const visiblePayments = filteredPayments.slice(
    (currentPaymentPage - 1) * pageSize,
    currentPaymentPage * pageSize
  );

  function resetFilters() {
    setSearch("");
    setStatus("");
    setCountry("");
    setPlan("");
    setCycle("");
    setRenewal("");
    setPage(1);
  }

  function filterSelect(
    label: string,
    value: string,
    options: string[],
    change: (value: string) => void
  ) {
    return (
      <label>
        {label}
        <select
          value={value}
          onChange={event => {
            change(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All</option>
          {options.map(option => (
            <option key={option} value={option}>
              {statusLabel(option)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function pagination(
    current: number,
    total: number,
    change: (page: number) => void
  ) {
    return (
      <div className="mb-sp-pagination">
        <button
          type="button"
          disabled={current <= 1 || busy}
          onClick={() => change(current - 1)}
        >
          Previous
        </button>
        <span>Page {current} of {total}</span>
        <button
          type="button"
          disabled={current >= total || busy}
          onClick={() => change(current + 1)}
        >
          Next
        </button>
      </div>
    );
  }

  return (
    <section className="mb-sp-directory">
      <header className="mb-sp-heading">
        <div>
          <small>CUSTOMER LIFECYCLE</small>
          <h2>Subscription records</h2>
          <p>Review customer plans and recorded payments.</p>
        </div>
        <CalendarClock size={30} />
      </header>

      <div className="mb-sp-tabs">
        <button
          type="button"
          aria-pressed={view === "subscriptions"}
          onClick={() => setView("subscriptions")}
        >
          <Users size={17} /> Customer subscriptions
        </button>

        <button
          type="button"
          aria-pressed={view === "payments"}
          onClick={() => setView("payments")}
        >
          <CreditCard size={17} /> Payment history
        </button>
      </div>

      {!data ? (
        <div className="mb-sp-empty" role="status">
          {busy
            ? "Loading subscription records..."
            : "Subscription records unavailable. Refresh to retry."}
        </div>
      ) : view === "subscriptions" ? (
        <>
          <div className="mb-sp-filters">
            <label className="mb-sp-search">
              Search subscriptions
              <div>
                <Search size={17} />
                <input
                  placeholder="Shop, country, plan..."
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </label>

            {filterSelect("Status", status, statuses, setStatus)}
            {filterSelect("Country", country, countries, setCountry)}
            {filterSelect("Plan", plan, plans, setPlan)}
            {filterSelect(
              "Billing cycle", cycle,
              ["MONTHLY", "YEARLY"], setCycle
            )}

            <label>
              Auto-renew setting
              <select
                value={renewal}
                onChange={event => {
                  setRenewal(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All</option>
                <option value="on">Enabled</option>
                <option value="off">Disabled</option>
              </select>
            </label>
          </div>

          <div className="mb-sp-result">
            <span>
              {filtered.length} matching / {subscriptions.length} loaded
              {" "}({data.total} platform total)
            </span>

            <button type="button" onClick={resetFilters}>
              Clear filters
            </button>
          </div>

          {visible.length > 0 && (
<div className="mb-sp-table-scroll">
            <table className="mb-sp-table">
              <thead>
                <tr>
                  <th>Shop / country</th>
                  <th>Plan / cycle</th>
                  <th>Agreed price</th>
                  <th>Status</th>
                  <th>Trial ends</th>
                  <th>Period ends</th>
                  <th>Auto-renew</th>
                </tr>
              </thead>

              <tbody>
                {visible.map(item => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.store.name}</strong>
                      <small>{item.store.country}</small>
                    </td>
                    <td>
                      <strong>{item.plan.name}</strong>
                      <small>{item.billingCycle}</small>
                    </td>
                    <td>
                      {money(item.agreedPrice, item.currency)}
                      <small>{item.currency}</small>
                    </td>
                    <td><Status value={item.status} /></td>
                    <td>{date(item.trialEndsAt)}</td>
                    <td>{date(item.periodEndsAt)}</td>
                    <td>
                      <span className={`mb-sp-status ${item.autoRenew ? "green" : "neutral"}`}>
                        {item.autoRenew ? "Enabled" : "Disabled"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
)}

          {!visible.length && (
            <div className="mb-sp-empty">
              {subscriptions.length
                ? "No subscriptions match these filters."
                : "No customer subscriptions found."}
            </div>
          )}

          {pagination(currentPage, totalPages, setPage)}
        </>
      ) : (
        <>
          <div className="mb-sp-filters">
            <label className="mb-sp-search">
              Search payment records
              <div>
                <Search size={17} />
                <input
                  placeholder="Invoice, shop, currency..."
                  value={paymentSearch}
                  onChange={event => {
                    setPaymentSearch(event.target.value);
                    setPaymentPage(1);
                  }}
                />
              </div>
            </label>

            <label>
              Payment status
              <select
                value={paymentStatus}
                onChange={event => {
                  setPaymentStatus(event.target.value);
                  setPaymentPage(1);
                }}
              >
                <option value="">All</option>
                {paymentStatuses.map(value => (
                  <option key={value} value={value}>
                    {statusLabel(value)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="mb-sp-result">
            {filteredPayments.length} matching / {payments.length} loaded
          </p>

          {visiblePayments.length > 0 && (
<div className="mb-sp-table-scroll">
            <table className="mb-sp-table">
              <thead>
                <tr>
                  <th>Invoice number</th>
                  <th>Shop</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Paid date</th>
                </tr>
              </thead>
              <tbody>
                {visiblePayments.map(item => (
                  <tr key={item.id}>
                    <td><strong>{item.invoiceNumber}</strong></td>
                    <td>{item.subscription.store.name}</td>
                    <td>
                      {money(item.totalAmount, item.currency)}
                      <small>{item.currency}</small>
                    </td>
                    <td><Status value={item.status} /></td>
                    <td>{date(item.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
)}

          {!visiblePayments.length && (
            <div className="mb-sp-empty">
              No matching payment records.
            </div>
          )}

          {pagination(
            currentPaymentPage,
            totalPaymentPages,
            setPaymentPage
          )}
        </>
      )}

      <div className="mb-sp-note">
        This workspace displays up to the latest 100 subscriptions
        and 100 payment records. Filters apply to loaded records only.
        Auto-renew settings do not confirm an active payment mandate.
        Recorded payments may include test transactions and are not
        verified live revenue.
      </div>
    </section>
  );
}
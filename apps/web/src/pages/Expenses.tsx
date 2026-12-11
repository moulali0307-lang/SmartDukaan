import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { useEffect, useState, useRef } from "react";
import { apiRequest } from "../services/api";
import "./Expenses.css";

const categories = [
  "RENT", "SALARY", "ELECTRICITY", "WATER",
  "INTERNET", "TRANSPORT", "MAINTENANCE",
  "MARKETING", "PACKAGING", "BANK_CHARGES", "OTHER"
];

interface Expense {
  id: string;
  title: string;
  category: string;
  amount: string;
  paymentMethod: string;
  expenseDate: string;
  notes?: string;
}

interface Summary {
  totalExpenses: string;
  expenseCount: number;
  categories: {
    category: string;
    amount: string;
    count: number;
  }[];
}




const categoryName = (value: string) =>
  value.replace(/_/g, " ").toLowerCase()
    .replace(/\b\w/g, char => char.toUpperCase());

export default function Expenses() {
  const { money, currency } = useStoreCurrency();
  const [timezone, setTimezone] = useState("");
  const [businessDate, setBusinessDate] = useState("");
  const today = () => businessDate;
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [locked, setLocked] = useState(false);

  const requestId = useRef("");
  const busy = useRef(false);

  const [form, setForm] = useState({
    title: "",
    category: "OTHER",
    amount: "",
    paymentMethod: "CASH",
    expenseDate: today(),
    reference: "",
    notes: ""
  });

  useEffect(() => {
    let active = true;

    apiRequest<{
      timezone: string;
      businessDate: string;
    }>("/api/expenses")
      .then(result => {
        if (!active) return;

        if (!result.timezone || !result.businessDate) {
          throw new Error("Store business date unavailable");
        }

        setTimezone(result.timezone);
        setBusinessDate(result.businessDate);
        setFrom(result.businessDate.slice(0, 7) + "-01");
        setTo(result.businessDate);
      })
      .catch(err => {
        if (!active) return;
        setError(err instanceof Error
          ? err.message
          : "Unable to load store timezone");
        setLoading(false);
      });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!from || !to || !timezone) return;

    let active = true;

    setLoading(true);
    setError("");
    setSummary(null);
    setExpenses([]);

    const query = new URLSearchParams({ from, to });

    Promise.all([
      apiRequest<{
        data: Expense[];
        truncated: boolean;
      }>(`/api/expenses?${query}`),

      apiRequest<{ data: Summary }>(
        `/api/expenses/summary?${query}`
      )
    ]).then(([list, totals]) => {
      if (!active) return;
      setExpenses(list.data);
      setTruncated(list.truncated);
      setSummary(totals.data);
    }).catch(err => {
      if (active) setError(
        err instanceof Error ? err.message : "Unable to load expenses"
      );
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [from, to, refresh, timezone]);

  const filtered = expenses.filter(item =>
    (filter === "ALL" || item.category === filter) &&
    `${item.title} ${item.category} ${item.paymentMethod}`
      .toLowerCase().includes(search.toLowerCase())
  );

  function openForm() {
    if (!timezone || !businessDate) return;
    requestId.current = crypto.randomUUID();

    setForm({
      title: "",
      category: "OTHER",
      amount: "",
      paymentMethod: "CASH",
      expenseDate: today(),
      reference: "",
      notes: ""
    });

    setFormError("");
    setLocked(false);
    setShowForm(true);
  }

  async function saveExpense() {
    if (busy.current) return;

    if (
      form.title.trim().length < 2 ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(form.amount) ||
      Number(form.amount) <= 0 ||
      !form.expenseDate
    ) {
      setFormError("Enter valid expense details.");
      return;
    }

    busy.current = true;
    setSaving(true);
    setLocked(true);
    setFormError("");

    try {
      await apiRequest("/api/expenses", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          requestId: requestId.current
        })
      });

      setShowForm(false);
      setLocked(false);
      setRefresh(value => value + 1);
    } catch (err) {
      setFormError(
        (err instanceof Error ? err.message : "Unable to save expense") +
        ". Retry with the same details to avoid duplicate expenses."
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function voidExpense(id: string) {
    const reason = window.prompt("Enter cancellation reason:");

    if (!reason || reason.trim().length < 3) return;

    if (!window.confirm("Cancel this expense?")) return;

    try {
      await apiRequest(`/api/expenses/${id}/void`, {
        method: "PATCH",
        body: JSON.stringify({ reason: reason.trim() })
      });

      setRefresh(value => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancellation failed");
    }
  }

  return (
    <section className="exp-page sd-signature-workspace">
      <div className="exp-heading">
        <div>
          <span className="exp-eyebrow">BUSINESS FINANCE</span>
          <h2>Expense Management</h2>
          <p>Track and manage your business operating expenses.</p>
          {timezone && (
            <small>
              {currency} | {timezone} | {businessDate}
            </small>
          )}
        </div>
        <button className="exp-primary" onClick={openForm} disabled={!timezone || !businessDate}>
          + Add Expense
        </button>
      </div>

      {error && <div className="exp-error">{error}</div>}

      <div className="exp-filters">
        <label>From
          <input type="date" value={from}
            onChange={e => setFrom(e.target.value)} />
        </label>

        <label>To
          <input type="date" value={to}
            onChange={e => setTo(e.target.value)} />
        </label>

        <button onClick={() => setRefresh(v => v + 1)}>
          Refresh
        </button>
      </div>

      <div className="exp-cards">
        <article>
          <span>Total Expenses</span>
          <strong>{summary ? money(summary.totalExpenses) : "â€”"}</strong>
          <small>Selected period</small>
        </article>

        <article>
          <span>Transactions</span>
          <strong>{summary?.expenseCount ?? "â€”"}</strong>
          <small>Active expense records</small>
        </article>

        <article>
          <span>Expense Categories</span>
          <strong>{summary?.categories.length ?? "â€”"}</strong>
          <small>Categories used</small>
        </article>
      </div>

      <div className="exp-panel">
        <h3>Category Breakdown</h3>

        {summary?.categories.map(item => (
          <div className="exp-breakdown" key={item.category}>
            <div>
              <span>{categoryName(item.category)}</span>
              <strong>{money(item.amount)}</strong>
            </div>

            <div className="exp-track">
              <div style={{
                width: `${Number(summary.totalExpenses) > 0
                  ? Number(item.amount) /
                    Number(summary.totalExpenses) * 100 : 0}%`
              }} />
            </div>
          </div>
        ))}

        {!loading && summary?.categories.length === 0 &&
          <p>No expenses in this period.</p>}
      </div>

      <div className="exp-panel">
        <h3>Expense History</h3>

        <div className="exp-filters">
          <input placeholder="Search expenses..."
            value={search}
            onChange={e => setSearch(e.target.value)} />

          <select value={filter}
            onChange={e => setFilter(e.target.value)}>
            <option value="ALL">All Categories</option>
            {categories.map(category => (
              <option key={category} value={category}>
                {categoryName(category)}
              </option>
            ))}
          </select>
        </div>

        {truncated && <p>Showing latest 500 records. Narrow the date range.</p>}

        <div className="exp-table-wrap">
          <table className="exp-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Expense</th>
                <th>Category</th>
                <th>Payment</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td>{new Date(item.expenseDate)
                    .toLocaleDateString("en-IN", {
                      timeZone: timezone
                    })}</td>
                  <td>{item.title}</td>
                  <td>{categoryName(item.category)}</td>
                  <td>{item.paymentMethod}</td>
                  <td>{money(item.amount)}</td>
                  <td>
                    <button className="exp-danger"
                      onClick={() => voidExpense(item.id)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ))}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="exp-empty">
                    {loading ? "Loading expenses..." :
                      error ? "Unable to load expenses" :
                      "No expenses found"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="exp-overlay">
          <form className="exp-modal" role="dialog"
            aria-modal="true" aria-label="Add expense"
            onSubmit={e => {
              e.preventDefault();
              void saveExpense();
            }}>

            <h2>Add New Expense</h2>

            {formError && <div className="exp-error">{formError}</div>}

            <fieldset disabled={locked}>
              <label>Expense Title
                <input required maxLength={150}
                  value={form.title}
                  placeholder="Example: Shop rent"
                  onChange={e => setForm({
                    ...form, title: e.target.value
                  })} />
              </label>

              <label>Category
                <select value={form.category}
                  onChange={e => setForm({
                    ...form, category: e.target.value
                  })}>
                  {categories.map(category => (
                    <option key={category} value={category}>
                      {categoryName(category)}
                    </option>
                  ))}
                </select>
              </label>

              <label>Amount ({currency})
                <input required inputMode="decimal"
                  value={form.amount}
                  onChange={e => setForm({
                    ...form, amount: e.target.value
                  })} />
              </label>

              <label>Payment Method
                <select value={form.paymentMethod}
                  onChange={e => setForm({
                    ...form, paymentMethod: e.target.value
                  })}>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
              </label>

              <label>Expense Date
                <input required type="date"
                  value={form.expenseDate}
                  onChange={e => setForm({
                    ...form, expenseDate: e.target.value
                  })} />
              </label>

              <label>Reference
                <input maxLength={100} value={form.reference}
                  onChange={e => setForm({
                    ...form, reference: e.target.value
                  })} />
              </label>

              <label>Notes
                <textarea maxLength={1000} value={form.notes}
                  onChange={e => setForm({
                    ...form, notes: e.target.value
                  })} />
              </label>
            </fieldset>

            <div className="exp-actions">
              <button type="button" disabled={saving || locked}
                onClick={() => setShowForm(false)}>
                Close
              </button>

              <button type="submit" className="exp-primary"
                disabled={saving}>
                {saving ? "Saving..." :
                  locked ? "Retry Save" : "Save Expense"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

import ReportDetails from "../components/ReportDetails";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./Reports.css";

interface ProfitSummary {
  netSales: string;
  totalOrders: number;
  knownCostOfGoods: string;
  missingCostItems: number;
  operatingExpenses: string;
  grossProfit: string | null;
  netProfit: string | null;
  netMargin: string | null;
}

interface Trend {
  month: string;
  netSales: string;
  operatingExpenses: string;
  netProfit: string | null;
}

interface Outstanding {
  totalReceivables: string;
  totalPayables: string;
  netOutstanding: string;
  pendingCustomers: number;
  pendingSuppliers: number;
}

const reportTypes = [
  { name: "Sales Report", path: "sales", icon: "↗" },
  { name: "Purchase Report", path: "purchases", icon: "▣" },
  { name: "Inventory Report", path: "inventory", icon: "▦" },
  { name: "Payment Report", path: "payments", icon: "₹" },
  { name: "GST Report", path: "gst", icon: "%" },
  { name: "Expense Report", path: "expenses", icon: "−" },
  { name: "Profit & Loss", path: "profit-loss", icon: "↗" },
  { name: "Outstanding Balances", path: "outstanding", icon: "⇄" },
];

const today = () =>
  new Date(Date.now() + 19800000)
    .toISOString().slice(0, 10);

function money(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "Unavailable";

  return Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
}

export default function Reports() {
  const [from, setFrom] = useState(today().slice(0, 7) + "-01");
  const [to, setTo] = useState(today());
  const [months, setMonths] = useState("6");

  const [profit, setProfit] = useState<ProfitSummary | null>(null);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [outstanding, setOutstanding] =
    useState<Outstanding | null>(null);

  const [warnings, setWarnings] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<unknown>(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setErrors([]);
    setWarnings([]);
    setProfit(null);
    setTrends([]);
    setOutstanding(null);

    const query = new URLSearchParams({ from, to });

    Promise.allSettled([
      apiRequest<{
        data: {
          summary: ProfitSummary;
          warnings: string[];
        };
      }>(`/api/reports/profit-loss?${query}`),

      apiRequest<{
        data: { trends: Trend[] };
      }>(`/api/reports/monthly-trends?months=${months}`),

      apiRequest<{
        data: { summary: Outstanding };
      }>("/api/reports/outstanding"),
    ] as const).then(([p, t, o]) => {
      if (!active) return;

      const failures: string[] = [];

      if (p.status === "fulfilled") {
        setProfit(p.value.data.summary);
        setWarnings(p.value.data.warnings ?? []);
      } else {
        failures.push("Profit and loss report unavailable.");
      }

      if (t.status === "fulfilled") {
        setTrends(t.value.data.trends);
      } else {
        failures.push("Monthly trends unavailable.");
      }

      if (o.status === "fulfilled") {
        setOutstanding(o.value.data.summary);
      } else {
        failures.push("Outstanding balances unavailable.");
      }

      setErrors(failures);
      setLoading(false);
    });

    return () => { active = false; };
  }, [from, to, months, refresh]);

  useEffect(() => {
    if (!selected) return;

    let active = true;

    setDetail(null);
    setDetailError("");
    setDetailLoading(true);

    const query = new URLSearchParams({ from, to });

    const endpoint = selected === "expenses"
      ? `/api/expenses/summary?${query}`
      : `/api/reports/${selected}?${query}`;

    apiRequest<{ data: unknown }>(endpoint)
      .then(result => {
        if (active) setDetail(result.data);
      })
      .catch(err => {
        if (active) setDetailError(
          err instanceof Error ? err.message : "Report unavailable"
        );
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => { active = false; };
  }, [selected, from, to, refresh]);

  const maxSales = Math.max(
    1,
    ...trends.map(item => Number(item.netSales))
  );

  const cards = [
    {
      label: "Net Sales",
      value: money(profit?.netSales),
      color: "blue",
      note: "Excluding GST"
    },
    {
      label: "Gross Profit",
      value: money(profit?.grossProfit),
      color: "green",
      note: "After product costs"
    },
    {
      label: "Operating Expenses",
      value: money(profit?.operatingExpenses),
      color: "orange",
      note: "Recorded expenses"
    },
    {
      label: "Net Operating Profit",
      value: money(profit?.netProfit),
      color: "purple",
      note: profit?.netMargin != null
        ? `Margin: ${profit.netMargin}%`
        : "Margin unavailable"
    },
  ];

  return (
    <section className="rpt-page">

      <div className="rpt-heading">
        <div>
          <span className="rpt-eyebrow">BUSINESS INTELLIGENCE</span>
          <h2>Reports & Analytics</h2>
          <p>Understand your business performance in one place.</p>
        </div>

        <button className="rpt-primary"
          onClick={() => setRefresh(v => v + 1)}>
          Refresh Reports
        </button>
      </div>

      <div className="rpt-filters">
        <label>From Date
          <input type="date" value={from}
            onChange={e => setFrom(e.target.value)} />
        </label>

        <label>To Date
          <input type="date" value={to}
            onChange={e => setTo(e.target.value)} />
        </label>

        <label>Trend Period
          <select value={months}
            onChange={e => setMonths(e.target.value)}>
            <option value="3">Last 3 months</option>
            <option value="6">Last 6 months</option>
            <option value="12">Last 12 months</option>
            <option value="24">Last 24 months</option>
          </select>
        </label>
      </div>

      {loading && <div className="rpt-notice">Loading reports...</div>}

      {errors.map(error => (
        <div key={error} className="rpt-error">{error}</div>
      ))}

      <div className="rpt-cards">
        {cards.map(card => (
          <article key={card.label}
            className={`rpt-card ${card.color}`}>
            <span>{card.label}</span>
            <strong>{loading ? "..." : card.value}</strong>
            <small>{card.note}</small>
          </article>
        ))}
      </div>

      {!!profit?.missingCostItems && (
        <div className="rpt-warning">
          {profit.missingCostItems} sale items have missing
          historical product costs. Profit cannot be calculated
          reliably for this period.
        </div>
      )}

      <div className="rpt-two-columns">

        <article className="rpt-panel">
          <h3>Monthly Sales Performance</h3>
          <p>Net sales excluding GST. Current month is partial.</p>

          <div className="rpt-chart">
            {trends.map(item => (
              <div className="rpt-chart-row" key={item.month}>
                <span>{item.month}</span>
                <div className="rpt-track">
                  <div style={{
                    width: `${Math.max(0,
                      Number(item.netSales) / maxSales * 100
                    )}%`
                  }} />
                </div>
                <strong>{money(item.netSales)}</strong>
              </div>
            ))}
          </div>

          {!loading && trends.length === 0 &&
            <p>No trend data available.</p>}
        </article>

        <article className="rpt-panel">
          <h3>Financial Outstanding</h3>
          <p>Current balances across all recorded dates.</p>

          <div className="rpt-balance">
            <span>Customer Receivables</span>
            <strong className="rpt-positive">
              {money(outstanding?.totalReceivables)}
            </strong>
          </div>

          <div className="rpt-balance">
            <span>Supplier Payables</span>
            <strong className="rpt-negative">
              {money(outstanding?.totalPayables)}
            </strong>
          </div>

          <div className="rpt-balance">
            <span>Net Outstanding Position</span>
            <strong>{money(outstanding?.netOutstanding)}</strong>
          </div>

          <small>Outstanding balances are not cash or profit.</small>
        </article>

      </div>

      <article className="rpt-panel">
        <h3>Monthly Profit Summary</h3>

        <div className="rpt-table-wrap">
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Net Sales</th>
                <th>Expenses</th>
                <th>Net Profit</th>
              </tr>
            </thead>
            <tbody>
              {trends.map(item => (
                <tr key={item.month}>
                  <td>{item.month}</td>
                  <td>{money(item.netSales)}</td>
                  <td>{money(item.operatingExpenses)}</td>
                  <td>{money(item.netProfit)}</td>
                </tr>
              ))}
              {!trends.length && (
                <tr><td colSpan={4}>No report data available.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

      <article className="rpt-panel">
        <h3>All Business Reports</h3>

        <div className="rpt-report-grid">
          {reportTypes.map(report => (
            <button key={report.path}
              className="rpt-report-button"
              onClick={() => setSelected(report.path)}>
              <span className="rpt-report-icon">{report.icon}</span>
              <span>{report.name}</span>
              <span className="rpt-arrow">›</span>
            </button>
          ))}
        </div>
      </article>

      {warnings.length > 0 && (
        <article className="rpt-panel rpt-accounting">
          <h3>Accounting Notes</h3>
          {warnings.map(warning => (
            <p key={warning}>{warning}</p>
          ))}
        </article>
      )}

      {selected && (
        <div className="rpt-overlay">
          <article className="rpt-modal" role="dialog"
            aria-modal="true" aria-label="Report details">

            <div className="rpt-heading">
              <h3>{reportTypes.find(r =>
                r.path === selected)?.name}</h3>

              <button onClick={() => setSelected("")}>Close</button>
            </div>

            {detailLoading && <p>Loading report...</p>}

            {detailError && (
              <div className="rpt-error">{detailError}</div>
            )}

            {detail !== null && (
              <ReportDetails
                data={detail}
                title={reportTypes.find(r =>
                  r.path === selected)?.name ?? "Business Report"}
                from={from}
                to={to}
              />
            )}
          </article>
        </div>
      )}

    </section>
  );
}

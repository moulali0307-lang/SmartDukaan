import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Wallet,
  ShoppingBag,
  Users,
  Package,
  TrendingUp,
  ReceiptText,
  AlertTriangle,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";

import SmartSlider from "../components/ui/SmartSlider";
import {
  getDashboardOverview,
  type DashboardOverview,
} from "../services/dashboard";

import "./PremiumDashboard.css";
import "./Dashboard.css";
import "./LuxuryDashboard.css";



const count = (value: number) =>
  new Intl.NumberFormat("en-IN").format(value);

export default function Dashboard() {
  const { money, currency } = useStoreCurrency();
  const [data, setData] =
    useState<DashboardOverview | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    getDashboardOverview()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load dashboard"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refresh]);

  const summary = data?.summary;

  const stats = [
    {
      title: "Today's Revenue",
      value: money(summary?.todayRevenue ?? 0),
      icon: Wallet,
      color: "blue",
      note: "Completed sales today",
    },
    {
      title: "Today's Orders",
      value: count(summary?.todayOrders ?? 0),
      icon: ShoppingBag,
      color: "purple",
      note: "Completed orders today",
    },
    {
      title: "Total Revenue",
      value: money(summary?.totalRevenue ?? 0),
      icon: TrendingUp,
      color: "green",
      note: "All-time completed sales",
    },
    {
      title: "Total Orders",
      value: count(summary?.totalOrders ?? 0),
      icon: ReceiptText,
      color: "blue",
      note: "All-time completed orders",
    },
    {
      title: "Active Customers",
      value: count(summary?.totalCustomers ?? 0),
      icon: Users,
      color: "purple",
      note: "Registered active customers",
    },
    {
      title: "Active Products",
      value: count(summary?.totalProducts ?? 0),
      icon: Package,
      color: "green",
      note: "Active product catalog",
    },
    {
      title: "Low Stock Items",
      value: count(summary?.lowStockCount ?? 0),
      icon: AlertTriangle,
      color: "orange",
      note: "Products requiring attention",
    },
  ];

  const chart = data?.salesChart ?? [];

  const maxSales = Math.max(
    1,
    ...chart.map((item) => item.sales)
  );

  const weeklyRevenue = chart.reduce(
    (sum, item) => sum + item.sales,
    0
  );

  return (
    <section className="sd-dashboard">
      <div className="sd-dashboard-heading">
        <div>
          <span className="sd-dashboard-eyebrow">
            BUSINESS OVERVIEW
          </span>

          <h2>Welcome back!</h2>

          <p>Currency: {currency}{data && ` | ${data.timezone} | ${data.businessDate}`}</p>
        </div>

        <button
          type="button"
          className="sd-date-button"
          disabled={loading}
          onClick={() => setRefresh((v) => v + 1)}
        >
          <RefreshCw size={17} />
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div role="alert" className="sd-dashboard-panel">
          <p>{error}</p>
          <button
            type="button"
            className="sd-date-button"
            onClick={() => setRefresh((v) => v + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {loading && !data && (
        <div role="status" className="sd-dashboard-panel">
          Loading your business statistics...
        </div>
      )}

      {data && (
        <>
          <p role="status">
            {error
              ? "Showing previously loaded data"
              : loading
                ? "Refreshing store data..."
                : "Store data loaded"}
          </p>
<div className="sd-luxury-revenue">
  <div className="sd-luxury-revenue-top">
    <span>Total Business Revenue</span>
    <Wallet size={26} />
  </div>

  <div className="sd-luxury-revenue-value">
    {money(data.summary.totalRevenue)}
  </div>

  <div className="sd-luxury-revenue-bottom">
    <div>
      <small>Today's Revenue</small>
      <strong>
        {money(data.summary.todayRevenue)}
      </strong>
      <small>
        {count(data.summary.todayOrders)} orders today
      </small>
    </div>

    <svg
      className="sd-luxury-chart"
      viewBox="0 0 240 90"
      role="img"
      aria-label="Last seven days sales"
    >
      {chart.map((item, index) => {
        const height = (item.sales / maxSales) * 80;

        return (
          <rect
            key={item.date}
            x={index * 34 + 4}
            y={85 - height}
            width={22}
            height={height}
            rx={5}
            fill="var(--sdp-accent)"
            opacity={0.4 + index * 0.1}
          >
            <title>
              {item.date}: {money(item.sales)}
            </title>
          </rect>
        );
      })}
    </svg>
  </div>
</div>

          <SmartSlider title="Business Statistics">
            {stats.map((stat) => {
              const Icon = stat.icon;
              const routes: Record<string, string> = {
              "Today's Revenue": "/transactions",
              "Today's Orders": "/transactions",
              "Total Revenue": "/reports",
              "Total Orders": "/transactions",
              "Active Customers": "/customers",
              "Active Products": "/products",
              "Low Stock Items": "/inventory",
            };

            const target = routes[stat.title] || "/";

              return (
                <Link
                  to={target}
                  className="sd-stat-card sd-stat-clickable"
                  key={stat.title}
                  aria-label={`View ${stat.title}`}
                >
                  <div className="sd-stat-top">
                    <span className="sd-stat-title">
                      {stat.title}
                    </span>

                    <span
                      className={`sd-stat-icon ${stat.color}`}
                    >
                      <Icon size={21} />
                    </span>
                  </div>

                  <h3>{stat.value}</h3>

                  <div className="sd-stat-bottom">
                    <span className="sd-stat-note">
                      {stat.note}
                    </span>
                  </div>
                </Link>
              );
            })}
          </SmartSlider>

          <div className="sd-dashboard-main-grid">
            <section className="sd-dashboard-panel sd-sales-panel">
              <div className="sd-panel-heading">
                <div>
                  <h3>Sales Performance</h3>
                  <p>Last 7 days</p>
                </div>
              </div>

              <div className="sd-sales-summary">
                <div>
                  <span>Seven-day revenue</span>
                  <strong>{money(weeklyRevenue)}</strong>
                </div>
              </div>

              <div className="sd-chart">
                <div className="sd-chart-y-labels">
                  {[1, 0.75, 0.5, 0.25, 0].map(
                    (ratio) => (
                      <span key={ratio}>
                        {money(maxSales * ratio)}
                      </span>
                    )
                  )}
                </div>

                <div className="sd-chart-content">
                  <div className="sd-chart-grid-lines">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>

                  <div className="sd-chart-bars">
                    {chart.map((item, index) => (
                      <div
                        className="sd-chart-column"
                        key={item.date}
                      >
                        <div className="sd-chart-bar-track">
                          <div
                            className={`sd-chart-bar ${
                              index === chart.length - 1
                                ? "highlight"
                                : ""
                            }`}
                            style={{
                              height: `${
                                (item.sales / maxSales) * 100
                              }%`,
                            }}
                            title={`${item.date}: ${money(
                              item.sales
                            )}`}
                          />
                        </div>

                        <span>
                          {new Date(
                            `${item.date}T00:00:00Z`
                          ).toLocaleDateString("en-IN", {
                            weekday: "short", timeZone: "UTC",
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="sd-dashboard-panel sd-stock-panel">
              <div className="sd-panel-heading">
                <div>
                  <h3>Low Stock Alerts</h3>
                  <p>Inventory monitoring</p>
                </div>

                <span className="sd-alert-count">
                  {summary?.lowStockCount ?? 0} items
                </span>
              </div>

              <div className="sd-stock-list">
                {data.lowStockProducts.length === 0 && (
                  <p>No low stock products.</p>
                )}

                {data.lowStockProducts.map((item) => (
                  <div
                    className="sd-stock-item"
                    key={item.id}
                  >
                    <div className="sd-stock-product-icon">
                      <Package size={19} />
                    </div>

                    <div className="sd-stock-info">
                      <strong>{item.name}</strong>
                      <span>{item.sku || "No SKU"}</span>
                    </div>

                    <span
                      className={`sd-stock-quantity ${
                        item.stock <= 0
                          ? "critical"
                          : "warning"
                      }`}
                    >
                      {item.stock} {item.unit} left
                    </span>
                  </div>
                ))}
              </div>

              <a
                className="sd-panel-link"
                href="/inventory"
              >
                View inventory <ArrowUpRight size={15} />
              </a>
            </section>
          </div>

          <section className="sd-dashboard-panel sd-transactions-panel">
            <div className="sd-panel-heading">
              <div>
                <h3>Recent Sales</h3>
                <p>Latest store invoices</p>
              </div>

              <a
                className="sd-panel-link"
                href="/transactions"
              >
                View all <ArrowUpRight size={15} />
              </a>
            </div>

            <div className="sd-table-wrap">
              <table className="sd-transactions-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {data.recentSales.length === 0 && (
                    <tr>
                      <td colSpan={5}>
                        No sales recorded yet.
                      </td>
                    </tr>
                  )}

                  {data.recentSales.map((sale) => (
                    <tr key={sale.id}>
                      <td className="sd-invoice-id">
                        {sale.invoiceNumber}
                      </td>

                      <td>
                        {sale.customerName || "Walk-in"}
                      </td>

                      <td>
                        {new Date(sale.createdAt).toLocaleString(undefined, { timeZone: data.timezone })}
                      </td>

                      <td className="sd-transaction-amount">
                        {money(sale.totalAmount)}
                      </td>

                      <td>
                        <span
                          className={`sd-status ${sale.status.toLowerCase()}`}
                        >
                          {sale.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}

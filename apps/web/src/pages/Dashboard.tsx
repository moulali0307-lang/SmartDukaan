import { useText } from "../i18n/language";
import {
  ArrowUpRight,
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  Clock3,
  MoreHorizontal,
  Package,
  ReceiptText,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";

import "./Dashboard.css";

const stats = [
  {
    title: "Total Sales",
    value: "₹24,580",
    change: "+12.8%",
    note: "Compared to yesterday",
    icon: Wallet,
    color: "blue",
    positive: true,
  },
  {
    title: "Total Orders",
    value: "156",
    change: "+8.2%",
    note: "Compared to yesterday",
    icon: ShoppingBag,
    color: "purple",
    positive: true,
  },
  {
    title: "Total Customers",
    value: "1,248",
    change: "+5.4%",
    note: "Compared to last month",
    icon: Users,
    color: "green",
    positive: true,
  },
  {
    title: "Low Stock Items",
    value: "12",
    change: "Needs attention",
    note: "Products running low",
    icon: Package,
    color: "orange",
    positive: false,
  },
];

const salesData = [
  { day: "Mon", height: 45 },
  { day: "Tue", height: 65 },
  { day: "Wed", height: 52 },
  { day: "Thu", height: 82 },
  { day: "Fri", height: 60 },
  { day: "Sat", height: 95 },
  { day: "Sun", height: 72 },
];

const transactions = [
  { id: "#SD-1058", customer: "Rahul Kumar", date: "Today, 10:42 AM", amount: "₹2,450", status: "Completed" },
  { id: "#SD-1057", customer: "Priya Sharma", date: "Today, 10:18 AM", amount: "₹1,280", status: "Completed" },
  { id: "#SD-1056", customer: "Arun Kumar", date: "Today, 09:55 AM", amount: "₹3,600", status: "Pending" },
  { id: "#SD-1055", customer: "Sneha Reddy", date: "Today, 09:30 AM", amount: "₹890", status: "Completed" },
];

const lowStock = [
  { name: "Basmati Rice 5kg", category: "Groceries", stock: "5 left", level: "critical" },
  { name: "Sunflower Oil 1L", category: "Cooking Oil", stock: "8 left", level: "warning" },
  { name: "Sugar 1kg", category: "Groceries", stock: "10 left", level: "warning" },
];

export default function Dashboard() {
  const tr = useText();
  return (
    <section className="sd-dashboard">
      <div className="sd-dashboard-heading">
        <div>
          <span className="sd-dashboard-eyebrow">{tr("BUSINESS OVERVIEW", "\u0C35\u0C4D\u0C2F\u0C3E\u0C2A\u0C3E\u0C30 \u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C41", "\u0935\u094D\u092F\u0935\u0938\u093E\u092F \u0935\u093F\u0935\u0930\u0923")}</span>
          <h2>{tr("Welcome back!", "\u0C38\u0C4D\u0C35\u0C3E\u0C17\u0C24\u0C02!", "\u0938\u094D\u0935\u093E\u0917\u0924 \u0939\u0948!")}</h2>
          <p>Here's what's happening with your store today.</p>
        </div>

        <button className="sd-date-button" type="button">
          <CalendarDays size={17} />
          Today
          <ChevronDown size={15} />
        </button>
      </div>

      <div className="sd-demo-notice">
        <span className="sd-demo-dot" />
        DEMO DATA — These figures are examples, not live store data.
      </div>

      <div className="sd-stats-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <article className="sd-stat-card" key={stat.title}>
              <div className="sd-stat-top">
                <span className="sd-stat-title">{stat.title === "Total Sales"
  ? tr("Total Sales", "\u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02 \u0C05\u0C2E\u0C4D\u0C2E\u0C15\u0C3E\u0C32\u0C41", "\u0915\u0941\u0932 \u092C\u093F\u0915\u094D\u0930\u0940")
  : stat.title === "Total Orders"
  ? tr("Total Orders", "\u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02 \u0C06\u0C30\u0C4D\u0C21\u0C30\u0C4D\u0C32\u0C41", "\u0915\u0941\u0932 \u0911\u0930\u094D\u0921\u0930")
  : stat.title === "Total Customers"
  ? tr("Total Customers", "\u0C35\u0C3F\u0C28\u0C3F\u0C2F\u0C4B\u0C17\u0C26\u0C3E\u0C30\u0C41\u0C32\u0C41", "\u0915\u0941\u0932 \u0917\u094D\u0930\u093E\u0939\u0915")
  : tr("Low Stock Items", "\u0C24\u0C15\u0C4D\u0C15\u0C41\u0C35 \u0C38\u0C4D\u0C1F\u0C3E\u0C15\u0C4D", "\u0915\u092E \u0938\u094D\u091F\u0949\u0915")}</span>
                <span className={`sd-stat-icon ${stat.color}`}>
                  <Icon size={21} />
                </span>
              </div>

              <h3>{stat.value}</h3>

              <div className="sd-stat-bottom">
                <span className={`sd-stat-change ${stat.positive ? "positive" : "attention"}`}>
                  {stat.positive ? <ArrowUpRight size={15} /> : <AlertTriangle size={14} />}
                  {stat.change}
                </span>
                <span className="sd-stat-note">{stat.note}</span>
              </div>
            </article>
          );
        })}
      </div>

      <div className="sd-dashboard-main-grid">
        <section className="sd-dashboard-panel sd-sales-panel">
          <div className="sd-panel-heading">
            <div>
              <h3>{tr("Sales Overview", "\u0C05\u0C2E\u0C4D\u0C2E\u0C15\u0C3E\u0C32 \u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C41", "\u092C\u093F\u0915\u094D\u0930\u0940 \u0915\u093E \u0935\u093F\u0935\u0930\u0923")}</h3>
              <p>{tr("Your weekly sales performance", "\u0C35\u0C3E\u0C30\u0C2A\u0C41 \u0C05\u0C2E\u0C4D\u0C2E\u0C15\u0C3E\u0C32\u0C41", "\u0938\u093E\u092A\u094D\u0924\u093E\u0939\u093F\u0915 \u092C\u093F\u0915\u094D\u0930\u0940")}</p>
            </div>
            <button className="sd-period-button" type="button">
              This week <ChevronDown size={15} />
            </button>
          </div>

          <div className="sd-sales-summary">
            <div>
              <span>{tr("Total revenue", "\u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02 \u0C06\u0C26\u0C3E\u0C2F\u0C02", "\u0915\u0941\u0932 \u0906\u092F")}</span>
              <strong>₹84,250</strong>
            </div>
            <span className="sd-sales-growth">
              <TrendingUp size={15} /> 12.8%
            </span>
          </div>

          <div className="sd-chart">
            <div className="sd-chart-y-labels">
              <span>₹10k</span>
              <span>₹7.5k</span>
              <span>₹5k</span>
              <span>₹2.5k</span>
              <span>₹0</span>
            </div>

            <div className="sd-chart-content">
              <div className="sd-chart-grid-lines">
                <span /><span /><span /><span /><span />
              </div>
              <div className="sd-chart-bars">
                {salesData.map((item) => (
                  <div className="sd-chart-column" key={item.day}>
                    <div className="sd-chart-bar-track">
                      <div
                        className={`sd-chart-bar ${item.day === "Sat" ? "highlight" : ""}`}
                        style={{ height: `${item.height}%` }}
                        title={`${item.day} demo sales`}
                      />
                    </div>
                    <span>{item.day}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <p className="sd-chart-caption">Illustrative weekly sales chart — demo figures</p>
        </section>

        <section className="sd-dashboard-panel sd-stock-panel">
          <div className="sd-panel-heading">
            <div>
              <h3>{tr("Low Stock Alerts", "\u0C38\u0C4D\u0C1F\u0C3E\u0C15\u0C4D \u0C39\u0C46\u0C1A\u0C4D\u0C1A\u0C30\u0C3F\u0C15\u0C32\u0C41", "\u0938\u094D\u091F\u0949\u0915 \u0905\u0932\u0930\u094D\u091F")}</h3>
              <p>Products that need attention</p>
            </div>
            <span className="sd-alert-count">12 items</span>
          </div>

          <div className="sd-stock-list">
            {lowStock.map((item) => (
              <div className="sd-stock-item" key={item.name}>
                <div className="sd-stock-product-icon">
                  <Package size={19} />
                </div>
                <div className="sd-stock-info">
                  <strong>{item.name}</strong>
                  <span>{item.category}</span>
                </div>
                <span className={`sd-stock-quantity ${item.level}`}>
                  {item.stock}
                </span>
              </div>
            ))}
          </div>

          <a className="sd-panel-link" href="/inventory">
            View inventory <ArrowUpRight size={15} />
          </a>
        </section>
      </div>

      <section className="sd-dashboard-panel sd-transactions-panel">
        <div className="sd-panel-heading">
          <div>
            <h3>{tr("Recent Transactions", "\u0C07\u0C1F\u0C40\u0C35\u0C32\u0C3F \u0C32\u0C3E\u0C35\u0C3E\u0C26\u0C47\u0C35\u0C40\u0C32\u0C41", "\u0939\u093E\u0932 \u0915\u0947 \u0932\u0947\u0928\u0926\u0947\u0928")}</h3>
            <p>Latest activity from your store</p>
          </div>
          <a className="sd-panel-link" href="/transactions">
            View all <ArrowUpRight size={15} />
          </a>
        </div>

        <div className="sd-table-wrap">
          <table className="sd-transactions-table">
            <thead>
              <tr>
                <th>{tr("Invoice ID", "\u0C2C\u0C3F\u0C32\u0C4D \u0C10\u0C21\u0C40", "\u092C\u093F\u0932 \u0906\u0908\u0921\u0940")}</th>
                <th>{tr("Customer", "\u0C35\u0C3F\u0C28\u0C3F\u0C2F\u0C4B\u0C17\u0C26\u0C3E\u0C30\u0C41", "\u0917\u094D\u0930\u093E\u0939\u0915")}</th>
                <th>{tr("Date", "\u0C24\u0C47\u0C26\u0C40", "\u0924\u093E\u0930\u0940\u0916")}</th>
                <th>{tr("Amount", "\u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02", "\u0930\u093E\u0936\u093F")}</th>
                <th>{tr("Status", "\u0C38\u0C4D\u0C25\u0C3F\u0C24\u0C3F", "\u0938\u094D\u0925\u093F\u0924\u093F")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.id}>
                  <td className="sd-invoice-id">{transaction.id}</td>
                  <td>{transaction.customer}</td>
                  <td className="sd-transaction-date">
                    <Clock3 size={14} /> {transaction.date}
                  </td>
                  <td className="sd-transaction-amount">{transaction.amount}</td>
                  <td>
                    <span className={`sd-status ${transaction.status.toLowerCase()}`}>
                      {transaction.status === "Completed" ? tr("Completed", "\u0C2A\u0C42\u0C30\u0C4D\u0C24\u0C3F", "\u092A\u0942\u0930\u094D\u0923") : transaction.status === "Pending" ? tr("Pending", "\u0C2A\u0C46\u0C02\u0C21\u0C3F\u0C02\u0C17\u0C4D", "\u0932\u0902\u092C\u093F\u0924") : transaction.status}
                    </span>
                  </td>
                  <td>
                    <button className="sd-more-button" type="button" aria-label={`More options for ${transaction.id}`}>
                      <MoreHorizontal size={19} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="sd-dashboard-footer-note">
        <ReceiptText size={15} />
        <span>SmartDukaan helps you manage your store, sales and inventory in one place.</span>
        <span className="sd-footer-demo">{tr("Sample dashboard", "\u0C28\u0C2E\u0C42\u0C28\u0C3E \u0C21\u0C3E\u0C37\u0C4D\u0C2C\u0C4B\u0C30\u0C4D\u0C21\u0C4D", "\u0928\u092E\u0942\u0928\u093E \u0921\u0948\u0936\u092C\u094B\u0930\u094D\u0921")}</span>
      </div>
    </section>
  );
}





